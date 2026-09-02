import PDFDocument from 'pdfkit';
import { config } from '../config.js';
import { computePositionRecap } from './calculations.js';

/* ─── Utilitaires ────────────────────────────────────────────────────────── */

function moisCourant() {
  return new Date().toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
}

// Séparateur de milliers avec espace normale (l'espace fine insécable de
// toLocaleString('fr-FR') n'est pas rendue par les polices PDF standard → « / »).
function fmtNum(n) {
  return (Number(n) || 0).toLocaleString('fr-FR').replace(/[  ]/g, ' ');
}

/** Numéro de référence documentaire officiel : <SIGLE CENTRE>/ST/<année>. */
function refNumber() {
  const sigle = (config.centre || 'BEAC')
    .replace(/[^A-Za-zÀ-ÿ ]/g, '')
    .split(/\s+/).filter(Boolean).map((w) => w[0].toUpperCase()).join('').slice(0, 4) || 'BEAC';
  return `${sigle}/ST/${new Date().getFullYear()}`;
}

function header(doc, title, subtitle, month) {
  const W = doc.page.width;
  const mois = month || moisCourant();
  // Bandeau BEAC officiel (pleine largeur, paysage ou portrait)
  doc.rect(0, 0, W, 90).fill('#0a1628');
  doc.fillColor('white').fontSize(9).font('Helvetica')
     .text('BANQUE DES ÉTATS DE L\'AFRIQUE CENTRALE', 30, 18)
     .text((config.centre || '').toUpperCase(), 30, 30);
  doc.fontSize(7).fillColor('#A7F3D0')
     .text('Source : saisies journalières · plateforme SORTEX', 30, 44);
  doc.fontSize(14).font('Helvetica-Bold')
     .text('SALLE DE TRI', 200, 22, { width: 200, align: 'center' });
  doc.fontSize(8).font('Helvetica')
     .text(`Mois de : ${mois}`, W - 220, 16, { width: 190, align: 'right' })
     .text(`Généré le : ${new Date().toLocaleDateString('fr-FR')} à ${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`, W - 220, 28, { width: 190, align: 'right' })
     .text(`Réf : ${refNumber()}`, W - 220, 40, { width: 190, align: 'right' });

  doc.fillColor('#0a1628').fontSize(13).font('Helvetica-Bold')
     .text(title, 30, 100, { align: 'center', width: W - 60 });
  if (subtitle) {
    doc.fillColor('#64748b').fontSize(9).font('Helvetica')
       .text(subtitle, 30, 118, { align: 'center', width: W - 60 });
  }
  doc.moveTo(30, 135).lineTo(W - 30, 135).strokeColor('#e2e8f0').lineWidth(1).stroke();
  doc.y = 145;
}

function tableRow(doc, cols, widths, isHeader = false, isTotal = false) {
  const x0 = 30;
  const rowH = isHeader ? 22 : 16;
  const y = doc.y;
  const totalW = widths.reduce((a, b) => a + b, 0);

  if (isHeader) doc.rect(x0, y, totalW, rowH).fill('#0a1628');
  else if (isTotal) doc.rect(x0, y, totalW, rowH).fill('#f0f4f9');
  else if ((doc._rowIndex || 0) % 2 === 1) doc.rect(x0, y, totalW, rowH).fill('#f8fafc');

  doc._rowIndex = (doc._rowIndex || 0) + 1;

  let x = x0;
  cols.forEach((col, i) => {
    doc.fillColor(isHeader ? 'white' : isTotal ? '#0a1628' : '#1e293b')
       .fontSize(isHeader ? 8 : 7.5)
       .font(isHeader || isTotal ? 'Helvetica-Bold' : 'Helvetica')
       .text(String(col ?? ''), x + 3, y + (isHeader ? 6 : 4), { width: widths[i] - 6, height: rowH - 2, ellipsis: true, lineBreak: false });
    x += widths[i];
  });

  doc.moveTo(x0, y + rowH).lineTo(x0 + totalW, y + rowH)
     .strokeColor('#e2e8f0').lineWidth(0.4).stroke();

  doc.y = y + rowH;
  // Pagination adaptée à la hauteur réelle de la page (corrige le débordement en paysage).
  if (doc.y > doc.page.height - 55) { doc.addPage(); doc.y = 30; doc._rowIndex = 0; }
}

/** Bloc de signatures officiel : Établi / Vérifié / Approuvé. */
function signatureBlock(doc) {
  const W = doc.page.width;
  if (doc.y > doc.page.height - 110) doc.addPage();
  const y = doc.y + 22;
  const cols = [
    { t: 'Établi par',  s: 'Agent de saisie' },
    { t: 'Vérifié par', s: 'Superviseur' },
    { t: 'Approuvé par', s: `Chef de Service · ${config.centre}` },
  ];
  const m = 30, gap = 20;
  const colW = (W - m * 2 - gap * 2) / 3;
  cols.forEach((c, i) => {
    const x = m + i * (colW + gap);
    doc.strokeColor('#94A3B8').lineWidth(0.5).moveTo(x, y + 30).lineTo(x + colW, y + 30).stroke();
    doc.fillColor('#0a1628').font('Helvetica-Bold').fontSize(8).text(c.t, x, y + 34, { width: colW });
    doc.fillColor('#64748b').font('Helvetica').fontSize(7).text(c.s, x, y + 44, { width: colW });
  });
  doc.y = y + 58;
}

/** Pied de page sur CHAQUE page : confidentialité, référence, pagination. */
function paginate(doc) {
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    const W = doc.page.width, H = doc.page.height;
    // Neutraliser la marge basse : écrire dans le pied ne doit PAS ajouter de page.
    const savedBottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc.fontSize(7).font('Helvetica').fillColor('#94A3B8');
    const yy = H - 24;
    doc.text(`Document confidentiel — BEAC ${config.centre} · Réf ${refNumber()}`, 30, yy, { width: W - 140, align: 'left', lineBreak: false });
    doc.text(`Page ${i - range.start + 1} / ${range.count}`, W - 110, yy, { width: 80, align: 'right', lineBreak: false });
    doc.page.margins.bottom = savedBottom;
  }
}

/** Clôture standard d'un rapport officiel : signatures + pagination + fin. */
function endReport(doc) {
  signatureBlock(doc);
  paginate(doc);
  doc.end();
}

/** Résumé lisible des motifs d'absence d'une ligne agent. */
function motifsAbsence(row) {
  const parts = [];
  if (row.annualLeaveHours)      parts.push(`CA ${Number(row.annualLeaveHours).toFixed(1)}h`);
  if (row.legalLeaveHours)       parts.push(`CL ${Number(row.legalLeaveHours).toFixed(1)}h`);
  if (row.sickLeaveHours)        parts.push(`Mal ${Number(row.sickLeaveHours).toFixed(1)}h`);
  if (row.permissionsDelayHours) parts.push(`Perm ${Number(row.permissionsDelayHours).toFixed(1)}h`);
  return parts.join(' · ');
}

/* ─── RAPPORT RENDEMENT ─────────────────────────────────────────────────── */
export function createRendementPdf(data, month) {
  return new Promise((resolve) => {
    const doc = new PDFDocument({ margin: 24, size: 'A4', layout: 'landscape', bufferPages: true });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));

    header(doc, 'RAPPORT DE RENDEMENT DÉTAILLÉ', `Productivité individuelle par agent – ${month || moisCourant()}`, month);

    const widths = [88, 60, 30, 30, 34, 34, 34, 36, 30, 30, 30, 30, 30, 34, 36, 40, 40, 40, 44];
    const heads  = ['Agent', 'Fonction', 'Rec.', 'Tri ét.', 'Tri Q.M.', 'Tri Q.Mach', 'Ctrl M.', 'Ctrl Mach', 'Cong. ann.', 'Cong. lég.', 'Mal.', 'Perm.', 'H. lég.', 'H. eff.', 'Rend.', 'Volume', 'Cad. br/h', 'Écarts', 'Fiab.'];
    doc._rowIndex = 0;
    tableRow(doc, heads, widths, true);

    let totalRec = 0, totalTri = 0, totalCtrl = 0, totalEff = 0, totalMin = 0, totalVol = 0, totalEcarts = 0;
    (data.productivity || []).forEach((row) => {
      tableRow(doc, [
        row.agentName, row.function,
        row.recognized || 0, row.sortedState || 0, row.qualityManual || 0, row.qualityMachine || 0,
        row.controlManual || 0, row.controlMachine || 0,
        Number(row.annualLeaveHours || 0).toFixed(1), Number(row.legalLeaveHours || 0).toFixed(1),
        Number(row.sickLeaveHours || 0).toFixed(1), Number(row.permissionsDelayHours || 0).toFixed(1),
        Number(row.legalHours || 0).toFixed(1), Number(row.effectiveHours || 0).toFixed(2),
        `${Number(row.productivityRate || 0).toFixed(1)}%`,
        fmtNum(row.volume || 0), Number(row.cadence || 0).toFixed(1), row.ecarts || 0, `${Number(row.fiabilite || 0).toFixed(0)}%`,
      ], widths);
      totalRec += row.recognized || 0;
      totalTri += (row.sortedState || 0) + (row.qualityManual || 0) + (row.qualityMachine || 0);
      totalCtrl += (row.controlManual || 0) + (row.controlMachine || 0);
      totalEff += row.effectiveHours || 0;
      totalMin += row.equivalentMinutes || 0;
      totalVol += row.volume || 0;
      totalEcarts += row.ecarts || 0;
    });
    const avgRate = totalEff > 0 ? (totalMin / (totalEff * 60)) * 100 : 0;
    const fiabGlob = totalVol > 0 ? Math.max(0, 1 - totalEcarts / totalVol) * 100 : 100;
    tableRow(doc, ['TOTAL', '', totalRec, totalTri, '', '', totalCtrl, '', '', '', '', '', '', totalEff.toFixed(2), `${avgRate.toFixed(1)}%`, fmtNum(totalVol), '', totalEcarts, `${fiabGlob.toFixed(0)}%`], widths, false, true);

    doc.moveDown(1).fontSize(7.5).font('Helvetica').fillColor('#64748b')
      .text('Volume = briques triées. Cadence = briques / heure effective. Écarts = billets mal comptés (relevé des différences). Indice de fiabilité = 1 − écarts / volume. Un tri rapide mais avec écarts n\'est pas performant.', 24, doc.y, { width: 790 });

    endReport(doc);
  });
}

/* ─── RAPPORT ABSENTÉISME ───────────────────────────────────────────────── */
export function createAbsenteismePdf(data, month) {
  return new Promise((resolve) => {
    const doc = new PDFDocument({ margin: 30, size: 'A4', bufferPages: true });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));

    header(doc, "TAUX D'ABSENTÉISME", `Récapitulatif – ${month || moisCourant()}`, month);

    const widths = [150, 55, 68, 78, 66, 62, 82];
    doc._rowIndex = 0;
    tableRow(doc, ['Agent', 'H. Lég.', 'Justif. (h)', 'Non-just. (h)', 'Présence', 'Taux Abs.', 'Cap. perdue (br)'], widths, true);

    let totLegal = 0, totJust = 0, totNonJust = 0, totPres = 0, totCap = 0;
    (data.absenteeism || []).forEach((row) => {
      const legal = row.legalHours || 8;
      tableRow(doc, [
        row.agentName,
        legal.toFixed(1),
        (row.justifiees || 0).toFixed(1),
        (row.nonJustifiees || 0).toFixed(1),
        (row.presenceHours || 0).toFixed(1),
        `${(row.absenteeismRate || 0).toFixed(1)} %`,
        fmtNum(row.capacitePerdue || 0),
      ], widths);
      totLegal += legal; totJust += row.justifiees || 0; totNonJust += row.nonJustifiees || 0;
      totPres += row.presenceHours || 0; totCap += row.capacitePerdue || 0;
    });
    tableRow(doc, ['TOTAL', totLegal.toFixed(1), totJust.toFixed(1), totNonJust.toFixed(1), totPres.toFixed(1), '', fmtNum(Number(totCap.toFixed(1)))], widths, false, true);

    const tauxGlobal = totLegal > 0 ? (totNonJust / totLegal * 100).toFixed(1) : '0.0';
    doc.moveDown(1.2).fontSize(9).font('Helvetica-Bold').fillColor('#0a1628')
       .text(`Taux d'absentéisme global : ${tauxGlobal} %   |   Capacité de tri perdue : ${fmtNum(Number(totCap.toFixed(0)))} briques`, 30, doc.y, { align: 'center', width: 535 });
    doc.moveDown(0.4).fontSize(7.5).font('Helvetica').fillColor('#64748b')
       .text("Justifiées = congés annuels/légaux + maladie. Non justifiées = permissions/retards (base du taux d'absentéisme). Capacité perdue = (absences / heures légales) × objectif de tri.", 30, doc.y, { align: 'center', width: 535 });

    endReport(doc);
  });
}

/* ─── RAPPORT MACHINES ──────────────────────────────────────────────────── */
export function createMachinesPdf(data, month) {
  return new Promise((resolve) => {
    const doc = new PDFDocument({ margin: 30, size: 'A4', layout: 'landscape', bufferPages: true });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));

    header(doc, "ÉTAT DU PARC DE MACHINES DE TRI", `Disponibilité, rejets et pannes – ${month || moisCourant()}`, month);

    const m = data.machines || [];
    // Synthèse parc
    const totReal = m.reduce((s, r) => s + (r.realisation || 0), 0);
    const totRej  = m.reduce((s, r) => s + (r.rejects || 0), 0);
    const totPan  = m.reduce((s, r) => s + (r.pannes || 0), 0);
    const dispoMoy = m.length ? m.reduce((s, r) => s + (r.usageRate || 0), 0) / m.length : 0;
    doc.fontSize(8).font('Helvetica').fillColor('#0a1628')
      .text(`Machines : ${m.length}   |   Disponibilité moyenne : ${dispoMoy.toFixed(1)} %   |   Rejets cumulés : ${fmtNum(totRej)} coupures   |   Pannes : ${totPan}`, 30, doc.y);
    doc.y += 10;

    const widths = [120, 70, 90, 80, 80, 95, 80, 90, 60];
    doc._rowIndex = 0;
    tableRow(doc, ['Machine', 'Type', 'Traité (coup.)', 'Objectif', 'Écart', 'Disponibilité', 'Rejets', 'Taux rejet', 'Pannes'], widths, true);

    m.forEach((row) => {
      tableRow(doc, [
        row.code, row.type,
        fmtNum(row.realisation), fmtNum(row.objective),
        `${row.gap >= 0 ? '+' : ''}${fmtNum(row.gap)}`,
        `${(row.usageRate || 0).toFixed(1)} %`,
        fmtNum(row.rejects),
        `${(row.tauxRejet || 0).toFixed(1)} %`,
        row.pannes || 0,
      ], widths);
    });
    const gap = totReal - m.reduce((s, r) => s + (r.objective || 0), 0);
    const tauxRejGlobal = (totReal + totRej) > 0 ? (totRej / (totReal + totRej) * 100) : 0;
    tableRow(doc, ['TOTAL', '', fmtNum(totReal), fmtNum(m.reduce((s, r) => s + (r.objective || 0), 0)), `${gap >= 0 ? '+' : ''}${fmtNum(gap)}`, `${dispoMoy.toFixed(1)} %`, fmtNum(totRej), `${tauxRejGlobal.toFixed(1)} %`, totPan], widths, false, true);

    doc.moveDown(0.8).fontSize(7).font('Helvetica').fillColor('#64748b')
      .text('Disponibilité = heures en service / (service + arrêt). Taux de rejet = coupures rejetées / traitées. Un taux de rejet anormal peut biaiser le comptage des non-valides.', 24, doc.y, { width: 790 });

    endReport(doc);
  });
}

/* ─── RAPPORT POSITION MENSUELLE ────────────────────────────────────────── */
export function createPositionPdf(data, month) {
  return new Promise((resolve) => {
    const doc = new PDFDocument({ margin: 30, size: 'A4', bufferPages: true });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));

    header(doc, 'POSITION DES AGENTS DE LA SALLE DE TRI', `Heures effectives et absences – ${month || moisCourant()}`, month);

    const widths = [30, 175, 85, 195, 90];
    doc._rowIndex = 0;
    tableRow(doc, ['#', 'NOMS DES AGENTS', 'H. Effectives', 'Heures et motifs des absences', 'Total Absences'], widths, true);

    (data.position || []).forEach((row, i) => {
      tableRow(doc, [
        i + 1,
        row.agentName,
        Number(row.effectiveHours || 0).toFixed(1),
        motifsAbsence(row) || '—',
        Number(row.totalNonProductiveHours || 0).toFixed(1),
      ], widths);
    });

    // Récapitulatif RÉEL (calculé, plus aucune valeur codée en dur)
    const r = computePositionRecap(data.position || []);
    tableRow(doc, ['', 'TOTAL AGENTS', r.heuresEffectives.toFixed(1), '', r.heuresAbsences.toFixed(1)], widths, false, true);

    doc.moveDown(1).fontSize(8).font('Helvetica').fillColor('#0a1628');
    const fmt = (n) => Number(n).toLocaleString('fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
    const recap = [
      [`Heures effectives de travail : ${fmt(r.heuresEffectives)}`, `Autres travaux : ${fmt(r.autresTravaux)}`],
      [`Heures d'absences : ${fmt(r.heuresAbsences)}`,               `Total heures légales : ${fmt(r.totalLegales)}`],
      [`  dont Congés annuels : ${fmt(r.congesAnnuels)}`,            `Taux d'absentéisme : ${r.tauxAbsenteisme.toFixed(2)} %`],
      [`  dont Congés assimilés : ${fmt(r.congesAssimiles)}`, ''],
      [`  dont Absences maladie : ${fmt(r.maladie)}`, ''],
      [`  dont Permissions / retards : ${fmt(r.permissions)}`, ''],
    ];
    doc.y += 10;
    recap.forEach(([l, right]) => {
      doc.text(l, 30, doc.y);
      if (right) doc.text(right, 320, doc.y - 9);
      doc.y += 12;
    });

    endReport(doc);
  });
}

/* ─── RAPPORT DIFFÉRENCES ───────────────────────────────────────────────── */
export function createDifferencesPdf(data, month) {
  return new Promise((resolve) => {
    const doc = new PDFDocument({ margin: 30, size: 'A4', layout: 'landscape', bufferPages: true });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));

    header(doc, 'RELEVÉ DES DIFFÉRENCES CONSTATÉES', `Écarts de comptage — versements des banques et établissements – ${month || moisCourant()}`, month);

    const est = data.differences?.establishments || [];
    const ag  = data.differences?.agents || [];
    const fmt = fmtNum;
    const signe = (n) => `${n > 0 ? '+' : ''}${fmt(n)}`;
    const sens  = (n) => n > 0 ? 'Excédent' : n < 0 ? 'Déficit' : 'Conforme';

    // ── Synthèse fiduciaire ────────────────────────────────────────────────
    const T = est.reduce((a, r) => ({
      manquantVal: a.manquantVal + (r.manquantVal || 0),
      excedentVal: a.excedentVal + (r.excedentVal || 0),
      fauxNb: a.fauxNb + (r.fauxNb || 0),   fauxVal: a.fauxVal + (r.fauxVal || 0),
      nonEchNb: a.nonEchNb + (r.nonEchNb || 0), nonEchVal: a.nonEchVal + (r.nonEchVal || 0),
      net: a.net + (r.solde || 0),
    }), { manquantVal: 0, excedentVal: 0, fauxNb: 0, fauxVal: 0, nonEchNb: 0, nonEchVal: 0, net: 0 });
    const valeurAbsolue = T.manquantVal + T.excedentVal;

    doc.fontSize(9).font('Helvetica-Bold').fillColor('#0a1628').text('SYNTHÈSE', 30, doc.y);
    doc.y += 4;
    doc.fontSize(8).font('Helvetica').fillColor('#0a1628');
    const recap = [
      [`Établissements contrôlés : ${est.length}`,                         `Écart net (excédents - déficits) : ${signe(T.net)} FCFA`],
      [`Valeur absolue cumulée des écarts : ${fmt(valeurAbsolue)} FCFA`,    `dont déficits (manquants) : ${fmt(T.manquantVal)} FCFA`],
      [`Faux billets détectés : ${T.fauxNb} (${fmt(T.fauxVal)} FCFA)`,       `dont excédents : ${fmt(T.excedentVal)} FCFA`],
      [`Billets non échangeables : ${T.nonEchNb} (${fmt(T.nonEchVal)} FCFA)`, ''],
    ];
    recap.forEach(([l, r]) => { doc.text(l, 30, doc.y); if (r) doc.text(r, 430, doc.y - 9); doc.y += 12; });
    doc.moveDown(0.5);

    // ── Détail par établissement ───────────────────────────────────────────
    doc.fontSize(9).font('Helvetica-Bold').fillColor('#0a1628').text('PAR ÉTABLISSEMENT', 30, doc.y);
    doc.y += 6;
    const wE = [150, 55, 90, 55, 90, 55, 70, 95, 75];
    const headsE = ['Établissement', 'Manq. (nb)', 'Manq. FCFA', 'Excéd. (nb)', 'Excéd. FCFA', 'Faux (nb)', 'Non-éch. (nb)', 'Solde FCFA', 'Sens'];
    doc._rowIndex = 0;
    tableRow(doc, headsE, wE, true);
    est.forEach((r) => {
      tableRow(doc, [r.name, fmt(r.manquantNb), fmt(r.manquantVal), fmt(r.excedentNb), fmt(r.excedentVal), fmt(r.fauxNb), fmt(r.nonEchNb), signe(r.solde), sens(r.solde)], wE);
    });
    tableRow(doc, ['TOTAL', '', fmt(T.manquantVal), '', fmt(T.excedentVal), fmt(T.fauxNb), fmt(T.nonEchNb), signe(T.net), sens(T.net)], wE, false, true);

    // ── Ventilation par agent ──────────────────────────────────────────────
    if (ag.length) {
      doc.moveDown(1);
      doc.fontSize(9).font('Helvetica-Bold').fillColor('#0a1628').text('VENTILATION PAR AGENT', 30, doc.y);
      doc.y += 6;
      const wA = [200, 70, 90, 90, 90, 90];
      doc._rowIndex = 0;
      tableRow(doc, ['Agent', 'Faux (nb)', 'Non-éch. (nb)', 'Manq. FCFA', 'Excéd. FCFA', 'Solde FCFA'], wA, true);
      ag.forEach((r) => {
        tableRow(doc, [r.name, fmt(r.fauxNb), fmt(r.nonEchNb), fmt(r.manquantVal), fmt(r.excedentVal), signe(r.solde)], wA);
      });
    }

    doc.moveDown(0.8).fontSize(7).font('Helvetica').fillColor('#64748b')
      .text('Excédents et déficits ne sont jamais compensés sans détail. Écarts conservés au titre de la piste d\'audit. Validation : le rapport d\'écart n\'est pas validé par l\'agent contrôlé.', 24, doc.y, { width: 790 });

    endReport(doc);
  });
}

/* ─── RAPPORT BRIQUES (unité métier principale) ─────────────────────────── */
export function createBriquesPdf(data, month) {
  return new Promise((resolve) => {
    const doc = new PDFDocument({ margin: 24, size: 'A4', layout: 'landscape', bufferPages: true });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));

    header(doc, 'RAPPORT BRIQUES — PRODUCTION JOURNALIÈRE', `Objectif journalier : ${data.objectif} briques/agent – ${month || moisCourant()}`, month);

    const widths = [150, 90, 60, 70, 80, 80, 70, 80, 60, 70];
    const heads  = ['Agent', 'Fonction', 'Rec.', 'Tri état', 'Tri Q. man.', 'Tri Q. mach.', 'Ctrl man.', 'Ctrl mach.', 'Total', 'Score'];
    doc._rowIndex = 0;
    tableRow(doc, heads, widths, true);

    let totalRec = 0, totalSorted = 0, totalQM = 0, totalQMach = 0, totalCM = 0, totalCMach = 0, totalBriques = 0, scoreSum = 0;
    (data.entries || []).forEach((row) => {
      tableRow(doc, [
        row.agentName, row.function || '',
        row.recognized || 0, row.sortedState || 0, row.qualityManual || 0, row.qualityMachine || 0,
        row.controlManual || 0, row.controlMachine || 0, row.total || 0,
        `${Number(row.score || 0).toFixed(1)}%`,
      ], widths);
      totalRec += row.recognized || 0; totalSorted += row.sortedState || 0;
      totalQM += row.qualityManual || 0; totalQMach += row.qualityMachine || 0;
      totalCM += row.controlManual || 0; totalCMach += row.controlMachine || 0;
      totalBriques += row.total || 0; scoreSum += row.score || 0;
    });
    const avgScore = (data.entries || []).length ? scoreSum / data.entries.length : 0;
    tableRow(doc, ['TOTAL', '', totalRec, totalSorted, totalQM, totalQMach, totalCM, totalCMach, totalBriques, `${avgScore.toFixed(1)}%`], widths, false, true);

    doc.moveDown(1).fontSize(7.5).font('Helvetica').fillColor('#64748b')
      .text(`Objectif journalier par agent : ${data.objectif} briques. Score = production réalisée / objectif × 100.`, 24, doc.y, { width: 790 });

    endReport(doc);
  });
}

/* ─── RAPPORT MENSUEL (agrégation sur le mois) ──────────────────────────── */
export function createMensuelPdf(data, month) {
  return new Promise((resolve) => {
    const doc = new PDFDocument({ margin: 24, size: 'A4', layout: 'landscape', bufferPages: true });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));

    header(doc, 'RAPPORT MENSUEL DE PRODUCTION', `${data.joursTotal} jours ouvrés · objectif ${data.objectif} briques/jour/agent – ${month || moisCourant()}`, month);

    const widths = [180, 80, 80, 90, 90, 90, 80];
    const heads  = ['Agent', 'Total briques', 'Jours présents', 'Objectif mois', 'Écart', 'Score moyen', 'H. absences'];
    doc._rowIndex = 0;
    tableRow(doc, heads, widths, true);

    let totalBriques = 0, totalJours = 0, totalObjectif = 0, totalAbsHours = 0, scoreSum = 0;
    (data.agentStats || []).forEach((row) => {
      const ecart = (row.totalBriques || 0) - (row.objectifMois || 0);
      tableRow(doc, [
        row.agentName, row.totalBriques || 0, row.joursPresents || 0, row.objectifMois || 0,
        `${ecart >= 0 ? '+' : ''}${ecart}`, `${Number(row.scoreMoyen || 0).toFixed(1)}%`,
        Number(row.totalAbsenceHours || 0).toFixed(1),
      ], widths);
      totalBriques += row.totalBriques || 0; totalJours += row.joursPresents || 0;
      totalObjectif += row.objectifMois || 0; totalAbsHours += row.totalAbsenceHours || 0;
      scoreSum += row.scoreMoyen || 0;
    });
    const avgScore = (data.agentStats || []).length ? scoreSum / data.agentStats.length : 0;
    const ecartTotal = totalBriques - totalObjectif;
    tableRow(doc, ['TOTAL', totalBriques, totalJours, totalObjectif, `${ecartTotal >= 0 ? '+' : ''}${ecartTotal}`, `${avgScore.toFixed(1)}%`, totalAbsHours.toFixed(1)], widths, false, true);

    doc.moveDown(1).fontSize(7.5).font('Helvetica').fillColor('#64748b')
      .text(`Classement par production décroissante. Objectif mensuel = jours présents × ${data.objectif} briques/jour.`, 24, doc.y, { width: 790 });

    endReport(doc);
  });
}

/* ─── Ancienne fonction conservée pour compat ───────────────────────────── */
export function createPdfBuffer(title, rows, headers) {
  return new Promise((resolve) => {
    const doc = new PDFDocument({ margin: 40, size: 'A4' });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.fontSize(14).font('Helvetica-Bold').text(title, { align: 'center' });
    doc.moveDown(0.5);
    doc.fontSize(9).font('Helvetica').text(headers.join(' | '));
    doc.moveDown(0.3);
    doc.text('─'.repeat(80));
    rows.forEach((row) => { doc.text(headers.map((h) => String(row[h] ?? '')).join(' | '), { lineGap: 2 }); });
    doc.end();
  });
}
