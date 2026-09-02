/**
 * routes/import.js — Import de fichiers Excel (.xls / .xlsx) / CSV issus de
 * l'ancienne application VBA. Deux temps : APERÇU (structure) puis APPLICATION
 * (mapping colonnes → champs, intégration transactionnelle).
 *
 * Le mapping est fourni par l'utilisateur : aucune supposition sur la disposition
 * des colonnes du fichier source. Chaque application est atomique (tout ou rien
 * en mode strict).
 */
import express from 'express';
import multer  from 'multer';
import * as XLSX from 'xlsx';
import { prisma } from '../db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { assertDayEditable } from '../utils/workday.js';

const router = express.Router();
router.use(requireAuth);

const upload = multer({
  storage: multer.memoryStorage(),
  limits:  { fileSize: 20 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ok = /\.(xls|xlsx|csv)$/i.test(file.originalname);
    cb(ok ? null : new Error('Format non supporté (attendu .xls, .xlsx ou .csv).'), ok);
  },
});

const CAN_WRITE   = requireRole('ADMIN', 'SUPERVISOR', 'DATA_ENTRY');
const CAN_MANAGE  = requireRole('ADMIN', 'SUPERVISOR');
const num = (v) => { const n = Number(String(v ?? '').replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };
const str = (v) => String(v ?? '').trim();

function rowsFrom(buffer, sheet) {
  const wb = XLSX.read(buffer, { type: 'buffer', cellDates: true });
  const ws = wb.Sheets[sheet] || wb.Sheets[wb.SheetNames[0]];
  return XLSX.utils.sheet_to_json(ws, { defval: '' });
}

/**
 * Boucle d'application générique et transactionnelle.
 * @param handler async (tx, row, i) => void  (peut push dans `errors` via closure)
 */
async function applyRows(res, rows, strict, handler) {
  const applied = [];
  const errors  = [];
  try {
    await prisma.$transaction(async (tx) => {
      for (let i = 0; i < rows.length; i++) {
        const done = await handler(tx, rows[i], i, errors);
        if (done) applied.push(done);
      }
      if (strict && errors.length) {
        throw Object.assign(new Error(`Import annulé : ${errors.length} ligne(s) en erreur.`), { statusCode: 400 });
      }
    });
  } catch (err) {
    if (err.statusCode === 400) return res.status(400).json({ message: err.message, errors });
    throw err;
  }
  res.json({ applied: applied.length, imported: applied, errors });
}

// ── APERÇU ────────────────────────────────────────────────────────────────────
router.post('/preview', CAN_WRITE, upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ message: 'Fichier manquant.' });
  const wb = XLSX.read(req.file.buffer, { type: 'buffer', cellDates: true });
  const sheets = wb.SheetNames.map((name) => {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, blankrows: false, defval: '' });
    return { name, headers: (rows[0] || []).map(String), sampleRows: rows.slice(1, 6), totalRows: Math.max(0, rows.length - 1) };
  });
  res.json({ sheets });
});

// ── SAISIES QUOTIDIENNES ──────────────────────────────────────────────────────
// meta : { sheet, workDayId, strict, mapping:{ keyCol, keyMode:'matricule'|'nom', recognized, sortedState, ... } }
router.post('/apply/entries', CAN_WRITE, upload.single('file'), async (req, res) => {
  const { sheet, workDayId, mapping = {}, strict = true } = JSON.parse(req.body.meta || '{}');
  if (!workDayId)        return res.status(400).json({ message: 'workDayId requis.' });
  if (!mapping.keyCol)   return res.status(400).json({ message: 'Colonne d\'identification de l\'agent requise.' });
  await assertDayEditable(workDayId);

  const agents = await prisma.agent.findMany();
  const byMat  = new Map(agents.map((a) => [String(a.matricule).toLowerCase().replace(/^0+/, ''), a]));
  const byName = new Map(agents.map((a) => [a.fullName.toLowerCase().trim(), a]));
  const FIELDS = ['recognized', 'sortedState', 'qualityManual', 'qualityMachine', 'controlManual', 'controlMachine'];

  await applyRows(res, rowsFrom(req.file.buffer, sheet), strict, async (tx, row, i, errors) => {
    const raw = str(row[mapping.keyCol]); if (!raw) return null;
    const agent = mapping.keyMode === 'nom' ? byName.get(raw.toLowerCase()) : byMat.get(raw.toLowerCase().replace(/^0+/, ''));
    if (!agent) { errors.push({ ligne: i + 2, raison: `Agent introuvable : « ${raw} »` }); return null; }
    const data = { legalHours: 8 };
    for (const f of FIELDS) data[f] = mapping[f] ? num(row[mapping[f]]) : 0;
    await tx.dailyentry.upsert({
      where: { workDayId_agentId: { workDayId: Number(workDayId), agentId: agent.id } },
      update: data, create: { workDayId: Number(workDayId), agentId: agent.id, ...data },
    });
    return agent.matricule;
  });
});

// ── AGENTS (référentiel) ──────────────────────────────────────────────────────
// meta : { sheet, strict, mapping:{ keyCol(=matricule), fullName, grade, function, cell, centre } }
router.post('/apply/agents', CAN_MANAGE, upload.single('file'), async (req, res) => {
  const { sheet, mapping = {}, strict = true } = JSON.parse(req.body.meta || '{}');
  if (!mapping.keyCol || !mapping.fullName) return res.status(400).json({ message: 'Colonnes matricule et nom requises.' });

  await applyRows(res, rowsFrom(req.file.buffer, sheet), strict, async (tx, row, i, errors) => {
    const matricule = str(row[mapping.keyCol]); const fullName = str(row[mapping.fullName]);
    if (!matricule) return null;
    if (!fullName) { errors.push({ ligne: i + 2, raison: 'Nom manquant.' }); return null; }
    const data = {
      fullName,
      grade:    str(row[mapping.grade]),
      function: str(row[mapping.function]),
      cell:     str(row[mapping.cell]),
      centre:   str(row[mapping.centre]),
    };
    await tx.agent.upsert({ where: { matricule }, update: data, create: { matricule, ...data } });
    return matricule;
  });
});

// ── MACHINES (utilisation) ────────────────────────────────────────────────────
// meta : { sheet, workDayId, strict, mapping:{ keyCol(=code), bills10000..bills500, usageHours, downHours } }
router.post('/apply/machines', CAN_WRITE, upload.single('file'), async (req, res) => {
  const { sheet, workDayId, mapping = {}, strict = true } = JSON.parse(req.body.meta || '{}');
  if (!workDayId)      return res.status(400).json({ message: 'workDayId requis.' });
  if (!mapping.keyCol) return res.status(400).json({ message: 'Colonne code machine requise.' });
  await assertDayEditable(workDayId);

  const machines = await prisma.machine.findMany();
  const byCode = new Map(machines.map((m) => [String(m.code).toLowerCase(), m]));
  const FIELDS = ['bills10000', 'bills5000', 'bills2000', 'bills1000', 'bills500', 'usageHours', 'downHours'];

  await applyRows(res, rowsFrom(req.file.buffer, sheet), strict, async (tx, row, i, errors) => {
    const raw = str(row[mapping.keyCol]); if (!raw) return null;
    const machine = byCode.get(raw.toLowerCase());
    if (!machine) { errors.push({ ligne: i + 2, raison: `Machine introuvable : « ${raw} »` }); return null; }
    const data = {};
    for (const f of FIELDS) data[f] = mapping[f] ? num(row[mapping[f]]) : 0;
    await tx.machineusage.upsert({
      where: { workDayId_machineId: { workDayId: Number(workDayId), machineId: machine.id } },
      update: data, create: { workDayId: Number(workDayId), machineId: machine.id, ...data },
    });
    return machine.code;
  });
});

// ── DIFFÉRENCES (par établissement) ───────────────────────────────────────────
// meta : { sheet, workDayId, strict, mapping:{ keyCol(=nom établissement), minus10000..plus500 } }
router.post('/apply/differences', CAN_WRITE, upload.single('file'), async (req, res) => {
  const { sheet, workDayId, mapping = {}, strict = true } = JSON.parse(req.body.meta || '{}');
  if (!workDayId)      return res.status(400).json({ message: 'workDayId requis.' });
  if (!mapping.keyCol) return res.status(400).json({ message: 'Colonne établissement requise.' });
  await assertDayEditable(workDayId);

  const estabs = await prisma.establishment.findMany();
  const byName = new Map(estabs.map((e) => [e.name.toLowerCase().trim(), e]));
  const FIELDS = ['minus10000', 'minus5000', 'minus2000', 'minus1000', 'minus500', 'plus10000', 'plus5000', 'plus2000', 'plus1000', 'plus500'];

  await applyRows(res, rowsFrom(req.file.buffer, sheet), strict, async (tx, row, i, errors) => {
    const raw = str(row[mapping.keyCol]); if (!raw) return null;
    const est = byName.get(raw.toLowerCase());
    if (!est) { errors.push({ ligne: i + 2, raison: `Établissement introuvable : « ${raw} »` }); return null; }
    const data = {};
    for (const f of FIELDS) data[f] = mapping[f] ? num(row[mapping[f]]) : 0;
    await tx.differenceestablishment.upsert({
      where: { workDayId_establishmentId: { workDayId: Number(workDayId), establishmentId: est.id } },
      update: data, create: { workDayId: Number(workDayId), establishmentId: est.id, ...data },
    });
    return est.name;
  });
});

// ── ABSENCES ──────────────────────────────────────────────────────────────────
// meta : { sheet, strict, mapping:{ keyCol, keyMode, motif, debutAt, finAt, minutes, jours, comment } }
router.post('/apply/absences', CAN_WRITE, upload.single('file'), async (req, res) => {
  const { sheet, mapping = {}, strict = true } = JSON.parse(req.body.meta || '{}');
  if (!mapping.keyCol || !mapping.debutAt || !mapping.finAt) {
    return res.status(400).json({ message: 'Colonnes agent, début et fin requises.' });
  }
  const agents = await prisma.agent.findMany();
  const byMat  = new Map(agents.map((a) => [String(a.matricule).toLowerCase().replace(/^0+/, ''), a]));
  const byName = new Map(agents.map((a) => [a.fullName.toLowerCase().trim(), a]));

  await applyRows(res, rowsFrom(req.file.buffer, sheet), strict, async (tx, row, i, errors) => {
    const raw = str(row[mapping.keyCol]); if (!raw) return null;
    const agent = mapping.keyMode === 'nom' ? byName.get(raw.toLowerCase()) : byMat.get(raw.toLowerCase().replace(/^0+/, ''));
    if (!agent) { errors.push({ ligne: i + 2, raison: `Agent introuvable : « ${raw} »` }); return null; }
    const debut = new Date(str(row[mapping.debutAt]));
    const fin   = new Date(str(row[mapping.finAt]));
    if (isNaN(debut) || isNaN(fin)) { errors.push({ ligne: i + 2, raison: 'Dates début/fin invalides.' }); return null; }
    await tx.absence.create({
      data: {
        agentId: agent.id,
        motif:   str(row[mapping.motif]) || 'Autres Absences',
        debutAt: debut, finAt: fin,
        minutes: mapping.minutes ? num(row[mapping.minutes]) : 0,
        jours:   mapping.jours   ? num(row[mapping.jours])   : 0,
        comment: str(row[mapping.comment]),
        createdBy: Number(req.user.sub),
      },
    });
    return agent.matricule;
  });
});

export default router;
