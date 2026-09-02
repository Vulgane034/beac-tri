import express from 'express';
import 'express-async-errors'; // ⚠️ CRITIQUE : fait remonter les exceptions async (ZodError, Prisma) vers errorHandler au lieu de crasher le process
import cors from 'cors';
import helmet from 'helmet';
import path from 'path';
import rateLimit from 'express-rate-limit';
import { config } from './config.js';
import { prisma } from './db.js';
import { auditMiddleware }  from './middleware/audit.js';
import { requestId, requestLogger } from './middleware/requestLog.js';
import { renderMetrics } from './utils/metrics.js';
import authRoutes       from './routes/auth.js';
import dashboardRoutes  from './routes/dashboard.js';
import dayRoutes        from './routes/days.js';
import agentRoutes      from './routes/agents.js';
import entryRoutes      from './routes/entries.js';
import machineRoutes    from './routes/machines.js';
import differenceRoutes from './routes/differences.js';
import reportRoutes     from './routes/reports.js';
import settingsRoutes   from './routes/settings.js';
import absenceRoutes    from './routes/absences.js';
import auditRoutes      from './routes/audit.js';
import scanRoutes       from './routes/scan.js';
import mlRoutes         from './routes/ml.js';
import importRoutes     from './routes/import.js';
import { errorHandler } from './middleware/error.js';

const app = express();

// ── Sécurité ──────────────────────────────────────────────────────────────
// CSP désactivée ici : le frontend (SPA monolithique à scripts inline) est servi
// par ce même process (voir « Frontend » plus bas). En production derrière Nginx,
// les en-têtes CSP peuvent être posés au niveau du proxy si souhaité.
app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginResourcePolicy: { policy: 'cross-origin' },
}));

// Identifiant de corrélation (tôt, pour que tout log/erreur le porte).
app.use(requestId);

app.use(cors({
  origin: (origin, cb) => {
    // Toujours autoriser: Postman/curl (no origin), file:// (origin=null), origines configurées
    if (!origin || origin === 'null') return cb(null, true);
    if (config.corsOrigins.includes(origin)) return cb(null, true);
    if (config.nodeEnv !== 'production') return cb(null, true); // dev: tout autoriser
    cb(new Error(`CORS bloqué pour l'origine : ${origin}`));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));

// Rate limiting — attaque brute force sur le login
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 min
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Trop de tentatives de connexion. Réessayez dans 15 minutes.' },
});

// Rate limiting global — protection API générale
const globalLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 min
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Trop de requêtes. Ralentissez.' },
});

app.use(globalLimiter);
app.use(express.json({ limit: '20mb' }));
app.use(requestLogger); // log JSON structuré par requête (avec reqId)

// ── Audit automatique (après parsing body, avant routes) ──────────────────
app.use(auditMiddleware);

// ── Statique ──────────────────────────────────────────────────────────────
app.use('/uploads', express.static(path.resolve('uploads')));

// ── Health (liveness) — le process répond ──────────────────────────────────
app.get('/api/health', (req, res) => {
  res.json({ ok: true, message: 'SORTEX API — opérationnelle.', version: '2.0', env: config.nodeEnv });
});

// ── Readiness — la base de données est joignable ───────────────────────────
app.get('/api/ready', async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ ok: true, db: 'up' });
  } catch (err) {
    res.status(503).json({ ok: false, db: 'down', message: 'Base de données injoignable.' });
  }
});

// ── Métriques (format Prometheus) — à restreindre au réseau interne ─────────
app.get('/api/metrics', (req, res) => {
  res.set('Content-Type', 'text/plain; version=0.0.4');
  res.send(renderMetrics());
});

// ── Routes ────────────────────────────────────────────────────────────────
app.use('/api/auth/login', loginLimiter); // rate limit ciblé sur le login
app.use('/api/auth',        authRoutes);
app.use('/api/dashboard',   dashboardRoutes);
app.use('/api/days',        dayRoutes);
app.use('/api/agents',      agentRoutes);
app.use('/api/entries',     entryRoutes);
app.use('/api/machines',    machineRoutes);
app.use('/api/differences', differenceRoutes);
app.use('/api/reports',     reportRoutes);
app.use('/api/settings',    settingsRoutes);
app.use('/api/absences',    absenceRoutes);
app.use('/api/audit',       auditRoutes);
app.use('/api/scan',        scanRoutes);
app.use('/api/ml',          mlRoutes);
app.use('/api/import',      importRoutes);

// ── Frontend (déploiement natif sans Docker/Nginx) ─────────────────────────
// Sert la SPA et ses assets depuis la racine du projet : les postes de la salle
// accèdent à http://<ip-serveur>:4000/ — même origine que l'API, donc aucun
// problème de CORS ni d'URL localhost codée en dur.
// FRONTEND_DIR permet de pointer ailleurs (ex. copie dédiée en production).
const frontendDir = path.resolve(process.env.FRONTEND_DIR || '..');
app.use(express.static(frontendDir, { index: 'index.html', extensions: ['html'] }));

app.use(errorHandler);
export default app;
