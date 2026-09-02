import dotenv from 'dotenv';
dotenv.config();

const rawOrigins = process.env.CORS_ORIGIN || 'http://localhost:5500,http://localhost:5173';

export const config = {
  port:         Number(process.env.PORT || 4000),
  nodeEnv:      process.env.NODE_ENV || 'development',
  jwtSecret:    process.env.JWT_SECRET || 'change-this-secret-in-production',
  corsOrigins:  rawOrigins.split(',').map(s => s.trim()),
  ocrServiceUrl: process.env.OCR_SERVICE_URL || 'http://localhost:5050',
  // Centre/agence de déploiement — affiché sur les rapports officiels.
  // À personnaliser par installation (env CENTRE), ex. « Agence de Douala ».
  centre:       process.env.CENTRE || 'Direction Nationale Yaoundé',
};
