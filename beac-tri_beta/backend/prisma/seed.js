/**
 * prisma/seed.js — BEAC Salle de Tri v2.1 — VERSION FINALE
 *
 * Noms exacts des modèles Prisma (tous en minuscules dans schema.prisma) :
 *   prisma.user · prisma.agent · prisma.machine · prisma.establishment
 *   prisma.calculationsetting · prisma.workmonth · prisma.workday
 *   prisma.dailyentry · prisma.machineusage
 *
 * updatedAt fourni uniquement sur les modèles qui l'ont :
 *   user ✓  agent ✓  calculationsetting ✓  workday ✓
 *   dailyentry ✓  machineusage ✓  differenceagent ✓  differenceestablishment ✓
 *
 * workmonth : PAS de updatedAt → non fourni
 * machine / establishment / absence : PAS de updatedAt → non fourni
 *
 * workmonth : PAS de openDaysCount ni legalHoursPerDay ni realSortingHours
 *   → seulement : label, year, month
 */

import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();
const NOW = new Date();

async function main() {

  // ─── 1. UTILISATEURS ──────────────────────────────────────────────────────
  console.log('▸ Utilisateurs…');
  for (const [username, fullName, role, pwd] of [
    ['admin',       'Administrateur Salle de Tri', 'ADMIN',      'Admin@2026' ],
    ['superviseur', 'Superviseur Salle de Tri',    'SUPERVISOR', 'Super@2026' ],
    ['saisie',      'Agent de Saisie',             'DATA_ENTRY', 'Saisie@2026'],
  ]) {
    const passwordHash = await bcrypt.hash(pwd, 10);
    await prisma.user.upsert({
      where:  { username },
      update: { passwordHash, fullName, role, isActive: true, updatedAt: NOW },
      create: { username, fullName, passwordHash, role, isActive: true, updatedAt: NOW },
    });
  }
  console.log('  ✓ 3 utilisateurs');

  // ─── 2. AGENTS ────────────────────────────────────────────────────────────
  console.log('▸ Agents…');
  const agentsData = [
    { matricule:'001', fullName:'BELINGA Marie',       grade:'Cadre',     function:'Chef Cellule Tri',  cell:'Tri',      centre:'' },
    { matricule:'002', fullName:'NGA ONGOLO Jeanne',   grade:'Assistant', function:'Agent de Tri',      cell:'Tri',      centre:'' },
    { matricule:'003', fullName:'NGO DUM Christine',   grade:'Assistant', function:'Agent de Tri',      cell:'Tri',      centre:'' },
    { matricule:'004', fullName:'MVOGO Joseph',        grade:'Cadre',     function:'Superviseur',       cell:'Contrôle', centre:'' },
    { matricule:'005', fullName:'NDOMO Claire',        grade:'Assistant', function:'Agent de Contrôle', cell:'Contrôle', centre:'' },
    { matricule:'006', fullName:'ATEBA Paul',          grade:'Assistant', function:'Agent de Tri',      cell:'Tri',      centre:'' },
    { matricule:'007', fullName:'OYONO Martine',       grade:'Assistant', function:'Agent de Tri',      cell:'Tri',      centre:'' },
    { matricule:'008', fullName:'MINKOE Albert',       grade:'Cadre',     function:'Chef Cellule Ctrl', cell:'Contrôle', centre:'' },
    { matricule:'009', fullName:'ESSAMA Rose',         grade:'Assistant', function:'Agent de Contrôle', cell:'Contrôle', centre:'' },
    { matricule:'010', fullName:'BIYONG François',     grade:'Assistant', function:'Agent de Tri',      cell:'Tri',      centre:'' },
  ];
  const agents = [];
  for (const d of agentsData) {
    const a = await prisma.agent.upsert({
      where:  { matricule: d.matricule },
      update: { fullName: d.fullName, grade: d.grade, function: d.function, cell: d.cell, centre: d.centre, updatedAt: NOW },
      create: { matricule: d.matricule, fullName: d.fullName, grade: d.grade, function: d.function, cell: d.cell, centre: d.centre, isActive: true, updatedAt: NOW },
    });
    agents.push(a);
  }
  console.log(`  ✓ ${agents.length} agents`);

  // ─── 3. MACHINES ──────────────────────────────────────────────────────────
  // machine : PAS de updatedAt dans schema
  console.log('▸ Machines…');
  const machines = [];
  for (const d of [
    { code:'M01', type:'Tri qualité',    objective: 5000 },
    { code:'M02', type:'Tri qualité',    objective: 5000 },
    { code:'M03', type:'Reconnaissance', objective: 8000 },
  ]) {
    const m = await prisma.machine.upsert({
      where:  { code: d.code },
      update: { type: d.type, objective: d.objective },
      create: { code: d.code, type: d.type, objective: d.objective, isActive: true },
    });
    machines.push(m);
  }
  console.log(`  ✓ ${machines.length} machines`);

  // ─── 4. ÉTABLISSEMENTS ────────────────────────────────────────────────────
  // establishment : PAS de updatedAt dans schema
  console.log('▸ Établissements…');
  for (const name of [
    'Siège DN', 'Agence Yaoundé', 'Agence Douala',
    'Agence Bafoussam', 'Agence Ngaoundéré', 'Agence Garoua',
  ]) {
    await prisma.establishment.upsert({
      where:  { name },
      update: {},
      create: { name, isActive: true },
    });
  }
  console.log('  ✓ 6 établissements');

  // ─── 5. PARAMÈTRES DE CALCUL ──────────────────────────────────────────────
  // modèle exact : prisma.calculationsetting  (tout en minuscules)
  // champs : key, value, description, updatedAt, updatedBy(optionnel)
  console.log('▸ Paramètres de calcul…');
  for (const s of [
    { key:'objectif_briques_journalier', value:'35',  description:'Objectif briques par agent par jour' },
    { key:'alert_low_threshold',         value:'50',  description:'Seuil alerte critique (% objectif)'  },
    { key:'alert_high_threshold',        value:'80',  description:'Seuil alerte modérée (% objectif)'   },
    { key:'legalHoursPerDay',            value:'8',   description:'Heures légales par jour'             },
    { key:'realSortingHours',            value:'7',   description:'Heures réelles de tri'               },
    { key:'recognized_weight',           value:'0.5', description:'Poids briques reconnues (min)'       },
    { key:'sorted_state_weight',         value:'0.5', description:'Poids tri état (min)'                },
    { key:'quality_manual_weight',       value:'0.6', description:'Poids qualité manuel (min)'          },
    { key:'quality_machine_weight',      value:'0.4', description:'Poids qualité machine (min)'         },
    { key:'control_manual_weight',       value:'0.6', description:'Poids contrôle manuel (min)'         },
    { key:'control_machine_weight',      value:'0.4', description:'Poids contrôle machine (min)'        },
  ]) {
    await prisma.calculationsetting.upsert({
      where:  { key: s.key },
      update: { value: s.value, description: s.description, updatedAt: NOW },
      create: { key: s.key, value: s.value, description: s.description, updatedAt: NOW },
    });
  }
  console.log('  ✓ 11 paramètres');

  // ─── 6. MOIS EN COURS ─────────────────────────────────────────────────────
  // workmonth : PAS de updatedAt, PAS de openDaysCount/legalHoursPerDay/realSortingHours
  // champs : label, year, month  (@@unique([year, month]))
  console.log('▸ Mois en cours…');
  const year  = NOW.getFullYear();
  const month = NOW.getMonth() + 1;
  const MOIS  = ['','Janvier','Février','Mars','Avril','Mai','Juin',
                 'Juillet','Août','Septembre','Octobre','Novembre','Décembre'];
  const monthLabel = `${MOIS[month]} ${year}`;

  const workMonth = await prisma.workmonth.upsert({
    where:  { year_month: { year, month } },
    update: { label: monthLabel },
    create: { label: monthLabel, year, month },
  });
  console.log(`  ✓ ${monthLabel}`);

  // ─── 7. JOURS OUVRÉS ──────────────────────────────────────────────────────
  // workday : A updatedAt → fourni
  // workday_status enum : OPEN | IN_PROGRESS | VALIDATED | CLOSED
  console.log('▸ Jours ouvrés…');
  const pad = n => String(n).padStart(2, '0');
  const createdDays = [];

  for (let d = 1; d <= NOW.getDate(); d++) {
    const dow = new Date(year, month - 1, d).getDay();
    if (dow === 0 || dow === 6) continue;
    const workDate = new Date(`${year}-${pad(month)}-${pad(d)}T00:00:00.000Z`);
    const status   = d === NOW.getDate() ? 'IN_PROGRESS' : 'VALIDATED';
    const day = await prisma.workday.upsert({
      where:  { workMonthId_workDate: { workMonthId: workMonth.id, workDate } },
      update: { status, updatedAt: NOW },
      create: { workMonthId: workMonth.id, workDate, status, updatedAt: NOW },
    });
    createdDays.push(day);
  }
  console.log(`  ✓ ${createdDays.length} jour(s)`);

  // ─── 8. DONNÉES EXEMPLE ───────────────────────────────────────────────────
  if (createdDays.length > 0) {
    console.log('▸ Données exemple…');
    const lastDay = createdDays[createdDays.length - 1];

    // dailyentry — valeurs réalistes EN BRIQUES (unité = objectif 35/agent/jour).
    // Répartition volontaire pour couvrir les 3 niveaux d'alerte (HIGH/MEDIUM/LOW).
    for (const [i, agent] of agents.entries()) {
      const entryData = {
        recognized:            4 + i,          // ~4 à 13
        sortedState:           3 + i,          // ~3 à 12
        qualityManual:         2 + (i % 2),
        qualityMachine:        2,
        controlManual:         1 + (i % 3),
        controlMachine:        1,
        legalHours:            8,
        otherActivitiesHours:  0.5,
        machineActivitiesHours: (i % 4 === 0) ? 1 : 0,
        annualLeaveHours:      0,
        legalLeaveHours:       0,
        sickLeaveHours:        (i === 1) ? 2 : 0,   // un agent en absence maladie
        permissionsDelayHours: (i === 4) ? 1 : 0,   // un agent avec permission/retard
        notes:                 '',
        updatedAt:             NOW,
      };
      await prisma.dailyentry.upsert({
        where:  { workDayId_agentId: { workDayId: lastDay.id, agentId: agent.id } },
        update: entryData,   // re-seed idempotent : rafraîchit les valeurs
        create: { workDayId: lastDay.id, agentId: agent.id, ...entryData },
      });
    }

    // machineusage : A updatedAt → fourni
    for (const [i, machine] of machines.entries()) {
      await prisma.machineusage.upsert({
        where:  { workDayId_machineId: { workDayId: lastDay.id, machineId: machine.id } },
        update: { updatedAt: NOW },
        create: {
          workDayId:  lastDay.id,
          machineId:  machine.id,
          bills10000: 120 * (i + 1),
          bills5000:  180 * (i + 1),
          bills2000:  75  * (i + 1),
          bills1000:  90  * (i + 1),
          bills500:   140 * (i + 1),
          usageHours: 5 + (i % 3),
          downHours:  i === 2 ? 1 : 0,
          notes:      '',
          updatedAt:  NOW,
        },
      });
    }
    console.log(`  ✓ ${agents.length} saisies + ${machines.length} machines`);
  }

  // ─── RÉSUMÉ ───────────────────────────────────────────────────────────────
  console.log('');
  console.log('╔════════════════════════════════════════════════╗');
  console.log('║   ✅  SEED TERMINÉ — BACKEND PRÊT             ║');
  console.log(`║   📅  ${monthLabel.padEnd(40)} ║`);
  console.log('╠════════════════════════════════════════════════╣');
  console.log('║   admin        Admin@2026    ADMIN            ║');
  console.log('║   superviseur  Super@2026    SUPERVISOR       ║');
  console.log('║   saisie       Saisie@2026   DATA_ENTRY       ║');
  console.log('╚════════════════════════════════════════════════╝');
}

main()
  .catch(e => { console.error('❌ Seed échoué :', e.message); process.exit(1); })
  .finally(() => prisma.$disconnect());
