/**
 * Route : /api/scan
 * OCR 100% LOCAL via Tesseract (microservice Python ocr_server.py).
 * Aucune donnée ne sort du réseau BEAC.
 */
import express from 'express';
import multer  from 'multer';
import fs      from 'fs';
import path    from 'path';
import fetch   from 'node-fetch';
import { prisma } from '../db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router  = express.Router();
router.use(requireAuth);

const OCR_SERVICE_URL = process.env.OCR_SERVICE_URL || 'http://localhost:5050';

// ── Stockage des uploads ──────────────────────────────────────────────────────
const uploadDir = path.resolve('uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename:    (req, file, cb) => cb(null, `${Date.now()}-${file.originalname}`),
});
const upload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (['image/jpeg','image/png','image/webp','application/pdf'].includes(file.mimetype))
      cb(null, true);
    else cb(new Error('Format non supporté. Utilisez JPG, PNG, WEBP ou PDF.'));
  },
});

// ── Appel OCR local ────────────────────────────────────────────────────────────
async function extractWithLocalOCR(filePath, mimeType, targetType, agents, machines, establishments) {
  const imageBuffer = fs.readFileSync(filePath);
  const base64      = imageBuffer.toString('base64');

  const payload = {
    file_b64:       base64,
    mime_type:      mimeType,
    target_type:    targetType,
    agents:         agents.map(a => ({ id: a.id, fullName: a.fullName, matricule: a.matricule })),
    machines:       machines.map(m => ({ id: m.id, code: m.code, type: m.type })),
    establishments: establishments.map(e => ({ id: e.id, name: e.name })),
  };

  let response;
  try {
    response = await fetch(`${OCR_SERVICE_URL}/ocr`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify(payload),
    });
  } catch (err) {
    throw new Error(
      `Impossible de contacter le service OCR local (${OCR_SERVICE_URL}). ` +
      `Assurez-vous que ocr_server.py est lancé. Erreur : ${err.message}`
    );
  }

  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(`Erreur OCR : ${data.error || 'Erreur inconnue du service OCR'}`);
  }

  const extracted = data.extracted;
  delete extracted._rawText;
  return extracted;
}

// ── POST /api/scan/upload ─────────────────────────────────────────────────────
router.post('/upload', requireRole('ADMIN','SUPERVISOR','DATA_ENTRY'), upload.single('file'), async (req, res) => {
  const { targetType, workDayId } = req.body;
  if (!req.file) return res.status(400).json({ message: 'Aucun fichier fourni.' });
  if (!['entries','machines','differences','absences'].includes(targetType))
    return res.status(400).json({ message: 'targetType invalide.' });

  try {
    const health = await fetch(`${OCR_SERVICE_URL}/health`, { timeout: 3000 });
    if (!health.ok) throw new Error();
  } catch {
    return res.status(503).json({
      message: `Service OCR local indisponible. Lancez ocr_server.py avant de numériser.`,
    });
  }

  const scan = await prisma.scanupload.create({
    data: {
      filename:     req.file.filename,
      originalName: req.file.originalname,
      mimeType:     req.file.mimetype,
      targetType,
      workDayId:    workDayId ? Number(workDayId) : null,
      status:       'PENDING',
      createdBy:    Number(req.user.sub),
    },
  });

  processAsync(scan.id, req.file.path, req.file.mimetype, targetType).catch(console.error);
  res.json({ scanId: scan.id, status: 'PENDING', message: 'Upload reçu, extraction OCR locale en cours…' });
});

// ── GET /api/scan/:id/status ──────────────────────────────────────────────────
router.get('/:id/status', async (req, res) => {
  const scan = await prisma.scanupload.findUnique({ where: { id: Number(req.params.id) } });
  if (!scan) return res.status(404).json({ message: 'Scan introuvable.' });
  res.json({
    id: scan.id, status: scan.status,
    extracted: scan.status === 'PROCESSED' ? JSON.parse(scan.extractedJson) : null,
    error:     scan.status === 'ERROR'     ? scan.errorMsg : null,
  });
});

// ── GET /api/scan/history ─────────────────────────────────────────────────────
router.get('/history', async (req, res) => {
  const scans = await prisma.scanupload.findMany({ orderBy: { createdAt: 'desc' }, take: 50 });
  res.json({ scans });
});

// ── GET /api/scan/ocr-status ──────────────────────────────────────────────────
router.get('/ocr-status', async (req, res) => {
  try {
    const health = await fetch(`${OCR_SERVICE_URL}/health`, { timeout: 3000 });
    const data   = await health.json();
    res.json({ available: true, ...data });
  } catch {
    res.json({ available: false, message: `Service OCR non disponible sur ${OCR_SERVICE_URL}. Lancez ocr_server.py.` });
  }
});

// ── POST /api/scan/:id/apply ──────────────────────────────────────────────────
router.post('/:id/apply', requireRole('ADMIN','SUPERVISOR','DATA_ENTRY'), async (req, res) => {
  const scan = await prisma.scanupload.findUnique({ where: { id: Number(req.params.id) } });
  if (!scan) return res.status(404).json({ message: 'Scan introuvable.' });
  if (scan.status !== 'PROCESSED') return res.status(400).json({ message: 'Extraction non terminée.' });

  const extracted = JSON.parse(scan.extractedJson);

  // Application ATOMIQUE : tout ou rien. Un échec sur une ligne annule l'ensemble
  // (rollback) — pas de fiche partiellement appliquée.
  const results = await prisma.$transaction(async (tx) => {
    const out = [];

    if (scan.targetType === 'entries' && scan.workDayId) {
      for (const row of extracted.rows || []) {
        out.push(await tx.dailyentry.upsert({
          where: { workDayId_agentId: { workDayId: scan.workDayId, agentId: row.agentId } },
          update: row, create: { workDayId: scan.workDayId, ...row },
        }));
      }
    }
    if (scan.targetType === 'absences') {
      for (const row of extracted.rows || []) {
        out.push(await tx.absence.create({
          data: { agentId: row.agentId, motif: row.motif, debutAt: new Date(row.debutAt),
            finAt: new Date(row.finAt), minutes: row.minutes||0, jours: row.jours||0,
            comment: row.comment||'', createdBy: Number(req.user.sub) },
        }));
      }
    }
    if (scan.targetType === 'machines' && scan.workDayId) {
      for (const row of extracted.rows || []) {
        out.push(await tx.machineusage.upsert({
          where: { workDayId_machineId: { workDayId: scan.workDayId, machineId: row.machineId } },
          update: row, create: { workDayId: scan.workDayId, ...row },
        }));
      }
    }
    if (scan.targetType === 'differences' && scan.workDayId) {
      const estabs = await tx.establishment.findMany();
      const estMap = Object.fromEntries(estabs.map(e => [e.name.toLowerCase(), e.id]));
      for (const row of (extracted.establishments || [])) {
        const estId = estMap[row.name?.toLowerCase()];
        if (!estId) continue;
        out.push(await tx.differenceestablishment.upsert({
          where: { workDayId_establishmentId: { workDayId: scan.workDayId, establishmentId: estId } },
          update: row, create: { workDayId: scan.workDayId, establishmentId: estId, ...row },
        }));
      }
    }
    return out;
  });

  res.json({ applied: results.length, results });
});

// ── Traitement asynchrone ─────────────────────────────────────────────────────
async function processAsync(scanId, filePath, mimeType, targetType) {
  try {
    const agents         = await prisma.agent.findMany({ where: { isActive: true } });
    const machines       = await prisma.machine.findMany({ where: { isActive: true } });
    const establishments = await prisma.establishment.findMany({ where: { isActive: true } });

    const extracted = await extractWithLocalOCR(filePath, mimeType, targetType, agents, machines, establishments);

    await prisma.scanupload.update({
      where: { id: scanId },
      data:  { status: 'PROCESSED', extractedJson: JSON.stringify(extracted) },
    });
  } catch (err) {
    await prisma.scanupload.update({
      where: { id: scanId },
      data:  { status: 'ERROR', errorMsg: err.message || 'Erreur inconnue' },
    });
  }
}

export default router;

// ── POST /api/scan/upload-text ── Sauvegarde depuis OCR navigateur ────────────
router.post('/upload-text', requireRole('ADMIN','SUPERVISOR','DATA_ENTRY'), async (req, res) => {
  const { rawText, targetType, workDayId, extractedJson, originalName, mimeType } = req.body;
  if (!targetType) return res.status(400).json({ message: 'targetType manquant.' });
  try {
    const scan = await prisma.scanupload.create({
      data: {
        filename:     `browser-ocr-${Date.now()}.txt`,
        originalName: originalName || 'fiche.jpg',
        mimeType:     mimeType || 'image/jpeg',
        targetType,
        workDayId:    workDayId ? Number(workDayId) : null,
        status:       'PROCESSED',
        extractedJson: extractedJson || '{}',
        createdBy:    Number(req.user.sub),
      },
    });
    res.json({ scanId: scan.id, status: 'PROCESSED' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});
