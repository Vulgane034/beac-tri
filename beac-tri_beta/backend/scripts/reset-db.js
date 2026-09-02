import fs from 'fs';
import path from 'path';
const candidates = [path.resolve('dev.db'), path.resolve('prisma/dev.db')];
for (const file of candidates) {
  if (fs.existsSync(file)) { fs.rmSync(file, { force: true }); console.log('Base supprimée :', file); }
}
console.log('Relancez ensuite : npx prisma db push && npm run db:seed');
