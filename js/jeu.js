// Règles du jeu : création de partie, économie, diplomatie, guerre, tours.
import { PAYS, RATTACHEMENTS, NON_JOUABLES, OTAN, OTSC, RELATIONS_2025, SCENARIOS } from "./donnees.js";
import { couleurNation } from "./carte.js";
import { moisPatron } from "./patron.js";
import { moisOrganisations, creerOrganisation, developper, dissoudre, trouverOrg, TYPES_ORG } from "./organisations.js";

export const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
export const ACTIONS_PAR_TOUR = 3;
const borner = (x, a, b) => Math.max(a, Math.min(b, x));
const hasard = (a, b) => a + Math.random() * (b - a);
const arrondi = (x, n = 1) => Math.round(x * 10 ** n) / 10 ** n;
const soldats = (k) => (k > 0 ? (k * 1000).toLocaleString("fr-FR") : "aucun");

// ---------- création ----------
export function nouvellePartie(geo, scenarioId) {
  const sc = SCENARIOS.find((s) => s.id === scenarioId) || SCENARIOS[0];
  const etat = {
    version: 2, scenario: sc.id, titreScenario: sc.titre, annee: sc.annee, mois: 0, tour: 1,
    joueur: null, nations: {}, provinces: [], relations: {}, alliances: [], guerres: [],
    journal: [], discussions: {}, organisations: [], actionsRestantes: ACTIONS_PAR_TOUR, actionsDuTour: [],
  };
  for (const p of geo) {
    if (NON_JOUABLES.has(p.nom)) { etat.provinces.push({ i: p.i, nom: nomFr(p.nom), owner: null, pop: 0, pib: 0 }); continue; }
    const d = PAYS[p.nom];
    const pop = d ? d.pop : borner(p.km2 * 25 / 1e6, 0.02, 25);
    const pib = d ? d.pib : pop * 4;
    const owner = RATTACHEMENTS[p.nom] && PAYS[RATTACHEMENTS[p.nom]] ? RATTACHEMENTS[p.nom] : p.nom;
    etat.provinces.push({ i: p.i, nom: nomFr(p.nom), origine: p.nom, owner, pop, pib, occ: null });
  }
  // Pays : un par propriétaire initial.
  for (const pr of etat.provinces) {
    if (!pr.owner || etat.nations[pr.owner]) continue;
    const d = PAYS[pr.owner] || {};
    etat.nations[pr.owner] = creerNation(pr.owner, nomFr(pr.owner), d);
  }
  recalculer(etat);
  for (const n of Object.values(etat.nations)) {
    const d = PAYS[n.id] || {};
    n.armee = Math.round(d.armee ?? (2 + n.pop * 1.5 + n.pib / 50));
    n.tresor = arrondi(n.pib * 0.05);
    n.tech = Math.round(borner(20 + 35 * Math.log10(Math.max(1, n.pib / Math.max(n.pop, 0.01))), 10, 95));
  }
  // Blocs et tensions.
  if (!sc.sansOtan) allianceBloc(etat, OTAN);
  allianceBloc(etat, OTSC);
  for (const [a, b, v] of RELATIONS_2025) if (etat.nations[a] && etat.nations[b]) setRel(etat, a, b, v);
  if (etat.nations.Russia && etat.nations.Ukraine) {
    etat.guerres.push({ a: "Russia", b: "Ukraine", debut: 0 });
    const ua = etat.provinces.find((p) => p.owner === "Ukraine");
    if (ua) ua.occ = { par: "Russia", niveau: 20 };
  }
  // Fusions du scénario.
  for (const f of sc.fusions || []) fusionner(etat, f);
  for (const [a, b] of sc.paix || []) faireLaPaix(etat, a, b, true);
  // Un pays absorbé par une fusion est remplacé par son nouveau propriétaire.
  const qui = (id) => (etat.nations[id]?.vivante ? id : etat.provinces.find((p) => p.origine === id)?.owner);
  for (const [a0, b0, v] of sc.relations || []) { const a = qui(a0), b = qui(b0); if (a && b) setRel(etat, a, b, v); }
  for (const [a0, b0] of sc.alliances || []) {
    const a = qui(a0), b = qui(b0);
    if (a && b && a !== b && !sontAllies(etat, a, b)) etat.alliances.push([a, b]);
  }
  for (const [a0, b0, occ] of sc.guerres || []) {
    const a = qui(a0), b = qui(b0);
    if (!a || !b || a === b || enGuerre(etat, a, b)) continue;
    etat.alliances = etat.alliances.filter(([x, y]) => cle(x, y) !== cle(a, b));
    etat.guerres.push({ a, b, debut: 0 });
    setRel(etat, a, b, -100);
    const cible = provincesDe(etat, b).sort((x, y) => y.pib - x.pib)[0];
    if (occ && cible) cible.occ = { par: a, niveau: occ };
  }
  for (const [id0, m] of Object.entries(sc.modifs || {})) {
    const n = etat.nations[qui(id0)];
    if (!n) continue;
    if (m.armee) n.armee = Math.round(n.armee * m.armee);
    if (m.tresor) n.tresor = arrondi(n.tresor * m.tresor);
    if (m.stabilite) n.stabilite = borner(n.stabilite + m.stabilite, 0, 100);
    if (m.tech) n.tech = borner(n.tech + m.tech, 0, 100);
  }
  colorierAtlas(etat, geo);
  noter(etat, "Début de partie", sc.texte, "info");
  return etat;
}

function creerNation(id, nom, d = {}) {
  return { id, nom, couleur: couleurNation(id), pop: 0, pib: 0, tresor: 0, armee: 0, tech: 40,
    stabilite: d.stab ?? 70, vivante: true, regime: "", note: "" };
}

// Couleurs d'atlas : deux pays voisins n'ont jamais la même couleur (sauf si une union garde la sienne).
export const PALETTE_ATLAS = ["#9a8f5e", "#8a7488", "#76906c", "#6d84a0", "#a07c5e", "#8c8a62", "#5f8c86", "#9a7470"];
export function colorierAtlas(etat, geo) {
  const voisins = new Map();
  for (const pr of etat.provinces) {
    if (!pr.owner) continue;
    const v = voisins.get(pr.owner) || new Set();
    for (const j of geo[pr.i].voisins) { const o = etat.provinces[j].owner; if (o && o !== pr.owner) v.add(o); }
    voisins.set(pr.owner, v);
  }
  const ordre = Object.values(etat.nations).filter((n) => n.vivante).sort((a, b) => (voisins.get(b.id)?.size || 0) - (voisins.get(a.id)?.size || 0) || b.pib - a.pib);
  const prises = new Map();
  for (const n of ordre) if (n.couleurFixe) prises.set(n.id, n.couleur);
  for (const n of ordre) {
    if (n.couleurFixe) continue;
    const autour = new Set([...(voisins.get(n.id) || [])].map((v) => prises.get(v)));
    let h = 0; for (const c of n.id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    let choix = PALETTE_ATLAS[h % PALETTE_ATLAS.length];
    for (let k = 0; k < PALETTE_ATLAS.length; k++) {
      const c = PALETTE_ATLAS[(h + k) % PALETTE_ATLAS.length];
      if (!autour.has(c)) { choix = c; break; }
    }
    n.couleur = choix; prises.set(n.id, choix);
  }
}

export function nomFr(nom) { return PAYS[nom]?.fr || nom; }

function allianceBloc(etat, liste) {
  const m = liste.filter((x) => etat.nations[x]);
  for (let i = 0; i < m.length; i++) for (let j = i + 1; j < m.length; j++) {
    ajouterAlliance(etat, m[i], m[j]);
    setRel(etat, m[i], m[j], 55);
  }
}

export function fusionner(etat, { id, nom, couleur, membres }) {
  const presents = membres.filter((m) => etat.nations[m]);
  if (!presents.length) return;
  const n = creerNation(id, nom);
  if (couleur) { n.couleur = couleur; n.couleurFixe = true; }
  let armee = 0, tresor = 0, techP = 0, pibT = 0, stab = 0;
  for (const m of presents) {
    const x = etat.nations[m];
    armee += x.armee; tresor += x.tresor; techP += x.tech * x.pib; pibT += x.pib; stab += x.stabilite;
  }
  n.armee = armee; n.tresor = tresor; n.tech = Math.round(techP / Math.max(pibT, 1)); n.stabilite = Math.round(stab / presents.length);
  etat.nations[id] = n;
  // L'union garde seulement les alliances de son plus grand membre.
  const chef = presents.reduce((a, b) => (etat.nations[b].pib > etat.nations[a].pib ? b : a));
  const garder = new Set(allies(etat, chef));
  for (const m of presents) remplacerNation(etat, m, id);
  etat.alliances = etat.alliances.filter(([a, b]) => (a !== id && b !== id) || garder.has(a === id ? b : a));
  recalculer(etat);
}

// Transfère tout (provinces, relations, guerres, alliances) de « ancien » vers « nouveau ».
function remplacerNation(etat, ancien, nouveau) {
  for (const pr of etat.provinces) {
    if (pr.owner === ancien) pr.owner = nouveau;
    if (pr.occ?.par === ancien) pr.occ.par = nouveau;
    if (pr.occ && pr.occ.par === pr.owner) pr.occ = null;
  }
  for (const k of Object.keys(etat.relations)) {
    const [a, b] = k.split("|");
    if (a !== ancien && b !== ancien) continue;
    const autre = a === ancien ? b : a;
    const v = etat.relations[k];
    delete etat.relations[k];
    if (autre !== nouveau) setRel(etat, nouveau, autre, Math.round((rel(etat, nouveau, autre) + v) / 2));
  }
  etat.alliances = dedoublonner(etat.alliances.map(([a, b]) => [a === ancien ? nouveau : a, b === ancien ? nouveau : b])).filter(([a, b]) => a !== b);
  etat.guerres = etat.guerres.map((g) => ({ ...g, a: g.a === ancien ? nouveau : g.a, b: g.b === ancien ? nouveau : g.b })).filter((g) => g.a !== g.b);
  etat.guerres = etat.guerres.filter((g, i) => etat.guerres.findIndex((h) => cle(h.a, h.b) === cle(g.a, g.b)) === i);
  delete etat.nations[ancien];
  if (etat.joueur === ancien) etat.joueur = nouveau;
}

function dedoublonner(paires) {
  const vu = new Set();
  return paires.filter(([a, b]) => { const k = cle(a, b); if (vu.has(k)) return false; vu.add(k); return true; });
}

// ---------- outils ----------
const cle = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
export function rel(etat, a, b) { return a === b ? 100 : etat.relations[cle(a, b)] ?? 0; }
export function setRel(etat, a, b, v) {
  if (a === b) return;
  v = Math.round(borner(v, -100, 100));
  if (v === 0) delete etat.relations[cle(a, b)]; else etat.relations[cle(a, b)] = v;
}
export function changerRel(etat, a, b, d) { setRel(etat, a, b, rel(etat, a, b) + d); }
export function sontAllies(etat, a, b) { return etat.alliances.some(([x, y]) => cle(x, y) === cle(a, b)); }
export function enGuerre(etat, a, b) { return etat.guerres.some((g) => cle(g.a, g.b) === cle(a, b)); }
export function allies(etat, a) { return etat.alliances.filter(([x, y]) => x === a || y === a).map(([x, y]) => (x === a ? y : x)); }
export function ennemis(etat, a) { return etat.guerres.filter((g) => g.a === a || g.b === a).map((g) => (g.a === a ? g.b : g.a)); }
function ajouterAlliance(etat, a, b) { if (a !== b && !sontAllies(etat, a, b)) etat.alliances.push([a, b]); }
function retirerAlliance(etat, a, b) { etat.alliances = etat.alliances.filter(([x, y]) => cle(x, y) !== cle(a, b)); }
export function provincesDe(etat, id) { return etat.provinces.filter((p) => p.owner === id); }
export function dateTexte(etat) { return `${MOIS[etat.mois]} ${etat.annee}`; }

export function noter(etat, titre, texte, type = "info", nations = []) {
  etat.journal.unshift({ date: dateTexte(etat), tour: etat.tour, titre, texte, type, nations });
  if (etat.journal.length > 300) etat.journal.length = 300;
}

// Décisions des pays (et du joueur) pendant le tour, pour le résumé du journal.
// poids : 3 = guerre, paix, conquête ; 2 = diplomatie ; 1 = gestion intérieure.
export function decision(etat, id, texte, poids = 1) {
  if (!id || etat.joueur === id) return;
  (etat.decisionsTour ||= []).push({ id, texte, poids });
}

export function recalculer(etat) {
  for (const n of Object.values(etat.nations)) { n.pop = 0; n.pib = 0; }
  for (const pr of etat.provinces) {
    const n = pr.owner && etat.nations[pr.owner];
    if (!n) continue;
    n.pop += pr.pop; n.pib += pr.pib;
  }
  for (const n of Object.values(etat.nations)) {
    n.pop = arrondi(n.pop, 2); n.pib = arrondi(n.pib, 1);
    if (n.vivante && n.pop === 0 && !provincesDe(etat, n.id).length) eliminer(etat, n.id);
  }
}

function eliminer(etat, id) {
  const n = etat.nations[id];
  n.vivante = false;
  etat.guerres = etat.guerres.filter((g) => g.a !== id && g.b !== id);
  etat.alliances = etat.alliances.filter(([a, b]) => a !== id && b !== id);
  for (const pr of etat.provinces) if (pr.occ?.par === id) pr.occ = null;
  noter(etat, `${n.nom} disparaît`, `${n.nom} n'a plus aucun territoire et cesse d'exister.`, "guerre", [id]);
}

export function puissance(n) { return n.armee * (0.6 + n.tech / 100); }

// ---------- actions du joueur sur sa nation ----------
export const ACTIONS_INTERIEURES = {
  recruter: {
    nom: "Recruter", aide: "+8 % de soldats",
    cout: (n) => arrondi(Math.max(10, n.armee * 0.08) * 0.12 * (0.5 + n.tech / 100)),
    faire(etat, n) { const k = Math.round(Math.max(10, n.armee * 0.08)); n.armee += k; n.stabilite -= 1; return `${k} 000 soldats rejoignent l'armée.`; },
  },
  investir: {
    nom: "Investir", aide: "+1,5 % de PIB",
    cout: (n) => arrondi(n.pib * 0.012),
    faire(etat, n) { for (const p of provincesDe(etat, n.id)) p.pib *= 1.015; n.stabilite += 1; recalculer(etat); return "Routes, usines et ports : l'économie accélère."; },
  },
  rechercher: {
    nom: "Recherche", aide: "+ technologie",
    cout: (n) => arrondi(n.pib * 0.01),
    faire(etat, n) { const g = arrondi(3 * (1 - n.tech / 120)); n.tech = borner(n.tech + g, 0, 100); return `Les laboratoires progressent (+${g} en technologie).`; },
  },
  stabiliser: {
    nom: "Stabiliser", aide: "+6 de stabilité",
    cout: (n) => arrondi(n.pib * 0.006),
    faire(etat, n) { n.stabilite = borner(n.stabilite + 6, 0, 100); return "Réformes et discours apaisent le pays."; },
  },
  demobiliser: {
    nom: "Démobiliser", aide: "−20 % de soldats, +stabilité",
    cout: () => 0,
    faire(etat, n) { const k = Math.round(n.armee * 0.2); n.armee -= k; n.stabilite = borner(n.stabilite + 3, 0, 100); return `${k} 000 soldats rentrent chez eux.`; },
  },
};

export function agirInterieur(etat, nom) {
  const n = etat.nations[etat.joueur];
  const a = ACTIONS_INTERIEURES[nom];
  const c = a.cout(n);
  if (c > n.tresor) return { ok: false, msg: `Il faut ${c} Md$ dans le trésor.` };
  n.tresor = arrondi(n.tresor - c);
  const msg = a.faire(etat, n);
  n.stabilite = borner(n.stabilite, 0, 100);
  etat.actionsDuTour.push(`${a.nom} (${c} Md$)`);
  return { ok: true, msg };
}

// ---------- diplomatie ----------
export function declarerGuerre(etat, a, b, raison = "") {
  if (a === b || enGuerre(etat, a, b)) return;
  const na = etat.nations[a], nb = etat.nations[b];
  retirerAlliance(etat, a, b);
  etat.guerres.push({ a, b, debut: etat.tour });
  setRel(etat, a, b, -100);
  decision(etat, a, `déclare la guerre à ${nb.nom}`, 3);
  noter(etat, `${na.nom} déclare la guerre à ${nb.nom}`, raison || `Les armées de ${na.nom} franchissent la frontière.`, "guerre", [a, b]);
  // Les alliés de la cible viennent l'aider (sauf s'ils sont aussi alliés de l'agresseur).
  for (const al of allies(etat, b)) {
    if (al === a || sontAllies(etat, al, a) || enGuerre(etat, al, a)) continue;
    if (al === etat.joueur) { noter(etat, "Appel aux armes", `${nb.nom}, ton allié, est attaqué par ${na.nom}. Tu peux lui déclarer la guerre depuis la fiche de ${na.nom}.`, "diplo", [al]); continue; }
    if (Math.random() < 0.7) {
      etat.guerres.push({ a: al, b: a, debut: etat.tour });
      setRel(etat, al, a, -90);
      decision(etat, al, `entre en guerre contre ${na.nom} pour défendre ${nb.nom}`, 3);
      noter(etat, `${etat.nations[al].nom} entre en guerre`, `Fidèle à son alliance, ${etat.nations[al].nom} se range aux côtés de ${nb.nom}.`, "guerre", [al, a]);
    }
  }
  for (const n of Object.values(etat.nations)) if (n.vivante && n.id !== a && n.id !== b) changerRel(etat, n.id, a, -6);
}

export function faireLaPaix(etat, a, b, silencieux = false) {
  if (!enGuerre(etat, a, b)) return;
  etat.guerres = etat.guerres.filter((g) => cle(g.a, g.b) !== cle(a, b));
  const cedees = [];
  for (const pr of etat.provinces) {
    if (!pr.occ) continue;
    const paire = (pr.owner === a && pr.occ.par === b) || (pr.owner === b && pr.occ.par === a);
    if (!paire) continue;
    if (pr.occ.niveau >= 60) { cedees.push(pr.nom); transferer(etat, pr, pr.occ.par); }
    else pr.occ = null;
  }
  setRel(etat, a, b, -40);
  decision(etat, etat.joueur === a ? b : a, `signe la paix avec ${etat.nations[etat.joueur === a ? a : b].nom}${cedees.length ? ` (cessions : ${cedees.join(", ")})` : ""}`, 3);
  recalculer(etat);
  if (!silencieux) noter(etat, `Paix entre ${etat.nations[a].nom} et ${etat.nations[b].nom}`,
    cedees.length ? `Le traité cède : ${cedees.join(", ")}.` : "Le traité rétablit les frontières d'avant-guerre.", "diplo", [a, b]);
}

// Chance qu'un pays dirigé par l'ordinateur accepte la paix avec « demandeur ».
export function chancePaix(etat, demandeur, cible) {
  const pertes = (id, par) => etat.provinces.filter((p) => p.owner === id && p.occ?.par === par).reduce((s, p) => s + p.occ.niveau * p.pib, 0) / Math.max(etat.nations[id].pib, 1);
  const subit = pertes(cible, demandeur), inflige = pertes(demandeur, cible);
  const g = etat.guerres.find((x) => cle(x.a, x.b) === cle(demandeur, cible));
  const duree = g ? etat.tour - g.debut : 0;
  const rapport = puissance(etat.nations[demandeur]) / Math.max(puissance(etat.nations[cible]), 1);
  return borner(0.15 + subit / 150 - inflige / 150 + duree * 0.02 + (rapport - 1) * 0.15 + (60 - etat.nations[cible].stabilite) / 200, 0.03, 0.95);
}

export function proposer(etat, type, cible) {
  const moi = etat.joueur, n = etat.nations[moi], c = etat.nations[cible];
  const r = rel(etat, moi, cible);
  let ok = false, msg = "";
  switch (type) {
    case "alliance": {
      if (enGuerre(etat, moi, cible)) return { ok: false, msg: "Fais d'abord la paix." };
      const p = borner((r - 25) / 60 + (puissance(n) / Math.max(puissance(c), 1) > 0.5 ? 0.1 : -0.2), 0.02, 0.95);
      ok = Math.random() < p;
      if (ok) { ajouterAlliance(etat, moi, cible); changerRel(etat, moi, cible, 15); msg = `${c.nom} accepte l'alliance !`; noter(etat, `Alliance ${n.nom} – ${c.nom}`, "Un pacte de défense mutuelle est signé.", "diplo", [moi, cible]); }
      else { changerRel(etat, moi, cible, -3); msg = `${c.nom} refuse l'alliance (relations ${r}).`; }
      break;
    }
    case "paix": {
      if (!enGuerre(etat, moi, cible)) return { ok: false, msg: "Vous n'êtes pas en guerre." };
      ok = (etat.offresPaix?.[cible] ?? -9) >= etat.tour - 1 || Math.random() < chancePaix(etat, moi, cible);
      if (ok && etat.offresPaix) delete etat.offresPaix[cible];
      if (ok) { faireLaPaix(etat, moi, cible); msg = `${c.nom} signe la paix.`; }
      else msg = `${c.nom} refuse la paix et continue le combat.`;
      break;
    }
    case "aide": {
      const montant = arrondi(Math.max(1, n.tresor * 0.1));
      if (n.tresor < 1) return { ok: false, msg: "Trésor vide." };
      n.tresor = arrondi(n.tresor - montant); c.tresor = arrondi(c.tresor + montant);
      changerRel(etat, moi, cible, borner(8 + montant / Math.max(c.pib, 1) * 400, 8, 30));
      ok = true; msg = `${montant} Md$ envoyés à ${c.nom}. Les relations s'améliorent.`;
      break;
    }
    case "commerce": {
      if (enGuerre(etat, moi, cible)) return { ok: false, msg: "Impossible en guerre." };
      ok = Math.random() < borner((r + 40) / 80, 0.05, 0.95);
      if (ok) {
        for (const id of [moi, cible]) for (const p of provincesDe(etat, id)) p.pib *= 1.006;
        recalculer(etat); changerRel(etat, moi, cible, 10);
        msg = `Accord commercial signé avec ${c.nom}.`;
        noter(etat, `Accord commercial ${n.nom} – ${c.nom}`, "Les échanges entre les deux pays augmentent.", "diplo", [moi, cible]);
      } else { msg = `${c.nom} refuse l'accord commercial.`; }
      break;
    }
    case "sanctions": {
      changerRel(etat, moi, cible, -20);
      for (const p of provincesDe(etat, cible)) p.pib *= 0.99;
      for (const p of provincesDe(etat, moi)) p.pib *= 0.997;
      recalculer(etat); ok = true; msg = `Sanctions contre ${c.nom}.`;
      noter(etat, `${n.nom} sanctionne ${c.nom}`, "Gel des avoirs et embargo commercial.", "diplo", [moi, cible]);
      break;
    }
    case "rompre": {
      retirerAlliance(etat, moi, cible); changerRel(etat, moi, cible, -25); ok = true;
      msg = `Alliance rompue avec ${c.nom}.`; noter(etat, `Fin de l'alliance ${n.nom} – ${c.nom}`, "", "diplo", [moi, cible]);
      break;
    }
    case "guerre": {
      declarerGuerre(etat, moi, cible); ok = true; msg = `Guerre déclarée à ${c.nom} !`;
      break;
    }
  }
  etat.actionsDuTour.push(`${type} → ${c.nom} : ${ok ? "réussi" : "échec"}`);
  return { ok, msg };
}

// Pays qui touchent ce pays (frontières terrestres), sans doublon.
export function voisinsDe(etat, geo, id) {
  const v = new Set();
  for (const p of provincesDe(etat, id)) for (const j of geo[p.i].voisins) {
    const o = etat.provinces[j]?.owner;
    if (o && o !== id && etat.nations[o]?.vivante) v.add(o);
  }
  return [...v];
}

// ---------- guerre ----------
export function estFrontiere(etat, geo, i, id) {
  return geo[i].voisins.some((v) => etat.provinces[v].owner === id || (etat.provinces[v].occ?.par === id && etat.provinces[v].occ.niveau >= 50));
}

export function attaquer(etat, geo, attaquant, i, parJoueur = false) {
  const pr = etat.provinces[i];
  const liberation = pr.owner === attaquant && pr.occ;
  const def = liberation ? pr.occ.par : pr.owner;
  const na = etat.nations[attaquant], nd = etat.nations[def];
  if (!nd || !enGuerre(etat, attaquant, def)) return { ok: false, msg: "Vous n'êtes pas en guerre." };
  if (na.armee < 5) return { ok: false, msg: "Armée trop faible." };
  const terre = liberation || estFrontiere(etat, geo, i, attaquant);
  const fronts = Math.max(1, ennemis(etat, def).length);
  const fa = na.armee * 0.25 * (0.6 + na.tech / 100) * hasard(0.7, 1.3) * (terre ? 1 : 0.55);
  const fd = (nd.armee * 0.25 / Math.sqrt(fronts)) * (0.6 + nd.tech / 100) * hasard(0.7, 1.3) * 1.25;
  const pa = Math.round(Math.min(na.armee * 0.3, fd * hasard(0.1, 0.2)));
  const pd = Math.round(Math.min(nd.armee * 0.3, fa * hasard(0.15, 0.25)));
  na.armee -= pa; nd.armee -= pd;
  let msg;
  if (fa > fd) {
    const gain = Math.round(borner(22 * fa / Math.max(fd, 1), 10, 60));
    pr.pib *= 0.97;
    if (liberation) {
      pr.occ.niveau -= gain;
      if (pr.occ.niveau <= 0) pr.occ = null;
      msg = `Contre-offensive réussie en ${pr.nom} ! ${pr.occ ? `Encore ${pr.occ.niveau} % occupé.` : "La province est libérée."} Pertes : ${soldats(pa)} contre ${soldats(pd)}.`;
    } else {
      if (pr.occ && pr.occ.par !== attaquant) {
        pr.occ.niveau -= gain;
        if (pr.occ.niveau <= 0) pr.occ = { par: attaquant, niveau: Math.max(5, -pr.occ.niveau) };
      } else pr.occ = { par: attaquant, niveau: Math.min(100, (pr.occ?.niveau || 0) + gain) };
      msg = `Victoire ${terre ? "" : "après un débarquement "}en ${pr.nom} ! Occupation ${pr.occ.par === attaquant ? pr.occ.niveau : 0} %. Pertes : ${soldats(pa)} contre ${soldats(pd)}.`;
    }
    if (pr.occ && pr.occ.par === attaquant && pr.occ.niveau >= 100) {
      transferer(etat, pr, attaquant);
      msg += ` ${pr.nom} passe sous le contrôle de ${na.nom}.`;
      decision(etat, attaquant, `s'empare de ${pr.nom}`, 3);
      noter(etat, `${na.nom} s'empare de ${pr.nom}`, `Après de durs combats, ${pr.nom} tombe aux mains de ${na.nom}.`, "guerre", [attaquant, def]);
      recalculer(etat);
    }
  } else {
    if (pr.occ?.par === attaquant) pr.occ.niveau = Math.max(0, pr.occ.niveau - 10);
    if (pr.occ && pr.occ.niveau <= 0) pr.occ = null;
    msg = `Défaite en ${pr.nom}. Pertes : ${soldats(pa)} contre ${soldats(pd)}.`;
  }
  if (parJoueur) { etat.actionsDuTour.push(`Attaque sur ${pr.nom} : ${fa > fd ? "victoire" : "défaite"}`); }
  na.stabilite = borner(na.stabilite - (fa > fd ? 0 : 2), 0, 100);
  return { ok: fa > fd, msg };
}

function transferer(etat, pr, vers) {
  const ancien = pr.owner;
  pr.owner = vers; pr.occ = null; pr.pib *= 0.85;
  if (etat.nations[ancien]) etat.nations[ancien].stabilite = borner(etat.nations[ancien].stabilite - 8, 0, 100);
}

// ---------- tour ----------
export function avancer(etat, geo, mois, ordres = "") {
  const evts = [];
  const debut = dateTexte(etat);
  const mesDecisions = [...etat.actionsDuTour];
  etat.decisionsTour = [];
  for (let m = 0; m < mois; m++) {
    unMois(etat, geo, evts);
    etat.mois++;
    if (etat.mois > 11) { etat.mois = 0; etat.annee++; }
  }
  resumerTour(etat, debut, mesDecisions, ordres);
  etat.tour++;
  etat.actionsRestantes = ACTIONS_PAR_TOUR;
  etat.actionsDuTour = [];
  recalculer(etat);
  return evts;
}

// Résumé du tour pour le journal : mes décisions et celles des autres pays.
function resumerTour(etat, debut, mesDecisions, ordres) {
  const groupes = new Map();
  for (const d of etat.decisionsTour || []) {
    const n = etat.nations[d.id];
    if (!n) continue;
    const k = d.id + "|" + d.texte;
    const g = groupes.get(k) || { id: d.id, nom: n.nom, texte: d.texte, poids: d.poids, fois: 0, pib: n.pib };
    g.fois++;
    groupes.set(k, g);
  }
  const monde = [...groupes.values()]
    .sort((a, b) => b.poids - a.poids || b.pib - a.pib)
    .slice(0, 40)
    .map(({ id, nom, texte, poids, fois }) => ({ id, nom, texte: fois > 1 && poids === 1 ? `${texte} (${fois} fois)` : texte, poids }));
  const qui = etat.patron ? etat.patron.nom : etat.nations[etat.joueur]?.nom;
  (etat.resumes ||= []).unshift({
    tour: etat.tour, debut, fin: dateTexte(etat), qui: qui || "",
    ordres: String(ordres || "").slice(0, 400), moi: mesDecisions, monde,
  });
  if (etat.resumes.length > 80) etat.resumes.length = 80;
  etat.decisionsTour = [];
}

function unMois(etat, geo, evts) {
  const vivantes = Object.values(etat.nations).filter((n) => n.vivante);
  for (const n of vivantes) {
    const guerre = ennemis(etat, n.id).length > 0;
    // Économie
    const croissance = 0.0018 * (n.stabilite - 35) / 50 + (n.tech - 50) / 40000 - (guerre ? 0.002 : 0) - (n.tresor < 0 ? 0.002 : 0);
    for (const p of provincesDe(etat, n.id)) p.pib *= 1 + croissance;
    n.tresor = arrondi(n.tresor + n.pib * 0.003 * (0.5 + n.stabilite / 100) - n.armee * 0.004 * (guerre ? 1.6 : 1), 2);
    // Stabilité : tend vers 65, baisse en guerre, avec des dettes ou sous occupation.
    const occupees = etat.provinces.filter((p) => p.owner === n.id && p.occ).length;
    n.stabilite += (65 - n.stabilite) * 0.03 - (guerre ? 0.6 : 0) - (n.tresor < 0 ? 1.5 : 0) - occupees * 0.8;
    n.stabilite = borner(n.stabilite, 0, 100);
    n.tech = borner(n.tech + 0.02, 0, 100);
    if (n.tresor < -n.pib * 0.1) { n.armee = Math.round(n.armee * 0.97); }
    if (n.id !== etat.joueur) cerveau(etat, geo, n, evts);
    if (n.stabilite < 15 && Math.random() < 0.04) revolte(etat, n, evts);
  }
  // Les relations s'apaisent ou se tendent lentement.
  for (const k of Object.keys(etat.relations)) {
    const [a, b] = k.split("|");
    if (enGuerre(etat, a, b)) continue;
    etat.relations[k] = Math.round(etat.relations[k] * 0.995);
    if (etat.relations[k] === 0) delete etat.relations[k];
  }
  moisOrganisations(etat, evts);
  moisPatron(etat, evts);
  if (Math.random() < 0.7) evenementAleatoire(etat, evts);
  recalculer(etat);
}

// Comportement des pays dirigés par l'ordinateur.
function cerveau(etat, geo, n, evts) {
  const ens = ennemis(etat, n.id);
  // Guerre : attaquer la province ennemie frontalière la plus facile.
  for (const e of ens) {
    if (!etat.nations[e]?.vivante) continue;
    if (Math.random() > 0.55) continue;
    const cibles = etat.provinces.filter((p) => (p.owner === e && estFrontiere(etat, geo, p.i, n.id)) || (p.owner === n.id && p.occ?.par === e));
    if (!cibles.length) continue;
    const cible = cibles[Math.floor(Math.random() * cibles.length)];
    const r = attaquer(etat, geo, n.id, cible.i);
    if (e === etat.joueur || n.id === etat.joueur) evts.push({ titre: cible.owner === n.id ? `${n.nom} contre-attaque en ${cible.nom}` : `${n.nom} attaque ${cible.nom}`, texte: r.msg, type: "guerre" });
  }
  // Paix si la guerre s'éternise ou tourne mal.
  for (const e of ens) {
    if (e === etat.joueur || !etat.nations[e]) continue;
    if (Math.random() < chancePaix(etat, e, n.id) * 0.025) {
      faireLaPaix(etat, n.id, e);
      evts.push({ titre: `Paix : ${n.nom} et ${etat.nations[e].nom}`, texte: "La guerre s'achève par un traité.", type: "diplo" });
    }
  }
  // Menace : un voisin hostile et plus fort pousse à s'armer.
  if (!ens.length && Math.random() < 0.08) {
    const menace = voisinsDe(etat, geo, n.id).map((v) => etat.nations[v])
      .find((v) => v && rel(etat, n.id, v.id) < -40 && puissance(v) > puissance(n) * 1.2);
    if (menace && n.tresor > 0) {
      n.armee += Math.round(n.armee * 0.04 + 2); n.tresor -= n.armee * 0.003;
      decision(etat, n.id, `s'arme face à la menace de ${menace.nom}`, 2);
    }
  }
  // Pays instable : réformes pour éviter la révolte.
  if (n.stabilite < 35 && n.tresor > n.pib * 0.01 && Math.random() < 0.25) {
    n.tresor -= n.pib * 0.006; n.stabilite = borner(n.stabilite + 4, 0, 100);
    if (n.pib > 100) decision(etat, n.id, "lance des réformes pour calmer le pays");
  }
  // Recherche quand le pays est en paix et a de l'argent.
  if (!ens.length && n.tech < 85 && n.tresor > n.pib * 0.06 && Math.random() < 0.06) {
    n.tresor -= n.pib * 0.01; n.tech = borner(n.tech + 1.5 * (1 - n.tech / 120), 0, 100);
    if (n.pib > 250) decision(etat, n.id, "investit dans la recherche");
  }
  // En guerre contre le joueur et en train de perdre : il propose la paix.
  if (etat.joueur && ens.includes(etat.joueur) && (etat.offresPaix?.[n.id] ?? -9) < etat.tour - 3 && Math.random() < 0.15) {
    const perdu = etat.provinces.filter((p) => p.owner === n.id && p.occ?.par === etat.joueur).reduce((s, p) => s + p.occ.niveau, 0);
    if (perdu >= 40 || puissance(n) < puissance(etat.nations[etat.joueur]) * 0.5) {
      (etat.offresPaix ||= {})[n.id] = etat.tour;
      decision(etat, n.id, "demande la paix", 3);
      noter(etat, `${n.nom} demande la paix`, `Affaibli, ${n.nom} propose de cesser les combats. Ouvre sa fiche pour accepter : la paix sera signée à coup sûr ce tour-ci et au suivant.`, "diplo", [n.id, etat.joueur]);
      evts.push({ titre: `${n.nom} demande la paix`, texte: "Ouvre sa fiche pour l'accepter.", type: "diplo" });
    }
  }
  // Gestion
  if (n.tresor > n.pib * 0.08 && Math.random() < 0.3) {
    if (ens.length || n.stabilite > 60 && Math.random() < 0.4) { n.armee += Math.round(n.armee * 0.03 + 2); n.tresor -= n.armee * 0.004; if (n.pib > 250) decision(etat, n.id, "renforce son armée"); }
    else { for (const p of provincesDe(etat, n.id)) p.pib *= 1.004; n.tresor *= 0.9; if (n.pib > 250) decision(etat, n.id, "investit dans son économie"); }
  }
  // Diplomatie entre pays dirigés par l'ordinateur (de temps en temps).
  if (Math.random() < 0.03) {
    // Partenaires possibles : pays avec qui les relations sont nettement bonnes ou mauvaises.
    const autres = [];
    for (const [k, v] of Object.entries(etat.relations)) {
      if (Math.abs(v) <= 20) continue;
      const [x, y] = k.split("|");
      const o = x === n.id ? y : y === n.id ? x : null;
      if (o && etat.nations[o]?.vivante) autres.push(etat.nations[o]);
    }
    const c = autres[Math.floor(Math.random() * autres.length)];
    const r = c && rel(etat, n.id, c.id);
    if (c && !enGuerre(etat, n.id, c.id)) {
      if (r > 55 && c.id !== etat.joueur && !sontAllies(etat, n.id, c.id) && !ens.length && Math.random() < 0.25) {
        ajouterAlliance(etat, n.id, c.id); changerRel(etat, n.id, c.id, 10);
        decision(etat, n.id, `s'allie avec ${c.nom}`, 2);
        noter(etat, `Alliance ${n.nom} – ${c.nom}`, "Un nouveau pacte de défense est signé.", "diplo", [n.id, c.id]);
      } else if (r > 20) {
        changerRel(etat, n.id, c.id, 4);
        for (const p of provincesDe(etat, n.id)) p.pib *= 1.002;
        for (const p of provincesDe(etat, c.id)) p.pib *= 1.002;
        decision(etat, n.id, `signe un accord commercial avec ${c.nom}`, 2);
        if (c.id === etat.joueur) noter(etat, `${n.nom} commerce avec toi`, `${n.nom} signe un accord commercial avec ton pays.`, "diplo", [n.id, c.id]);
      } else if (r < -45) {
        changerRel(etat, n.id, c.id, -5);
        for (const p of provincesDe(etat, c.id)) p.pib *= 0.997;
        decision(etat, n.id, `impose des sanctions à ${c.nom}`, 2);
        if (c.id === etat.joueur) noter(etat, `${n.nom} te sanctionne`, `${n.nom} impose des sanctions économiques à ton pays.`, "diplo", [n.id, c.id]);
      }
    }
  }
  // Agression opportuniste (rare).
  if (!ens.length && n.stabilite > 40 && Math.random() < 0.0025) {
    const voisins = new Set();
    for (const p of provincesDe(etat, n.id)) for (const v of geo[p.i].voisins) {
      const o = etat.provinces[v].owner;
      if (o && o !== n.id) voisins.add(o);
    }
    for (const v of voisins) {
      const c = etat.nations[v];
      if (!c?.vivante || sontAllies(etat, n.id, v)) continue;
      if (rel(etat, n.id, v) < -50 && puissance(n) > puissance(c) * 1.8) {
        declarerGuerre(etat, n.id, v, `Après des mois de tensions, ${n.nom} attaque ${c.nom}.`);
        evts.push({ titre: `${n.nom} attaque ${c.nom}`, texte: "Une nouvelle guerre éclate.", type: "guerre" });
        break;
      }
    }
  }
}

function revolte(etat, n, evts) {
  const prov = provincesDe(etat, n.id).filter((p) => p.origine && p.origine !== n.id && PAYS[p.origine] !== undefined);
  const p = prov.length ? prov[Math.floor(Math.random() * prov.length)] : null;
  if (!p) { n.stabilite += 10; evts.push({ titre: `Émeutes en ${n.nom}`, texte: "Le pouvoir vacille mais tient.", type: "crise" }); return; }
  const id = etat.nations[p.origine] ? `${p.origine}_${etat.tour}` : p.origine;
  const libre = creerNation(id, p.nom);
  libre.armee = Math.round(p.pop * 2 + 5); libre.tresor = arrondi(p.pib * 0.02); libre.tech = n.tech; libre.stabilite = 45;
  etat.nations[id] = libre;
  p.owner = id; p.occ = null;
  setRel(etat, id, n.id, -70);
  n.stabilite += 12;
  const t = `Profitant du chaos en ${n.nom}, ${p.nom} proclame son indépendance.`;
  decision(etat, id, `proclame son indépendance face à ${n.nom}`, 3);
  noter(etat, `Indépendance : ${p.nom}`, t, "crise", [n.id, id]);
  evts.push({ titre: `Indépendance : ${p.nom}`, texte: t, type: "crise" });
}

const EVENEMENTS = [
  { titre: "Boom technologique", texte: (n) => `Une vague d'innovations dope l'économie de ${n.nom}.`, effet: (e, n) => { n.tech += 2; for (const p of provincesDe(e, n.id)) p.pib *= 1.02; } },
  { titre: "Crise financière", texte: (n) => `Les marchés s'effondrent en ${n.nom}.`, effet: (e, n) => { n.stabilite -= 6; for (const p of provincesDe(e, n.id)) p.pib *= 0.97; } },
  { titre: "Catastrophe naturelle", texte: (n) => `Séisme, cyclone ou inondations : ${n.nom} est durement touché.`, effet: (e, n) => { n.tresor -= n.pib * 0.01; n.stabilite -= 3; } },
  { titre: "Grandes manifestations", texte: (n) => `Des foules immenses défilent dans les villes de ${n.nom}.`, effet: (e, n) => { n.stabilite -= 8; } },
  { titre: "Gisement découvert", texte: (n) => `On découvre d'immenses ressources dans le sous-sol de ${n.nom}.`, effet: (e, n) => { n.tresor += n.pib * 0.02; for (const p of provincesDe(e, n.id)) p.pib *= 1.01; } },
  { titre: "Élections surprises", texte: (n) => `Un nouveau gouvernement prend le pouvoir en ${n.nom}.`, effet: (e, n) => { n.stabilite += 4; } },
  { titre: "Scandale au sommet", texte: (n) => `Un scandale de corruption éclabousse le gouvernement de ${n.nom}.`, effet: (e, n) => { n.stabilite -= 5; } },
  { titre: "Exploit sportif", texte: (n) => `${n.nom} remporte une grande compétition internationale : fierté nationale.`, effet: (e, n) => { n.stabilite += 3; } },
];

function evenementAleatoire(etat, evts) {
  const vivantes = Object.values(etat.nations).filter((n) => n.vivante && n.pop > 0.3);
  // Plus de chances de tomber sur un grand pays ou sur le joueur.
  const poids = vivantes.map((n) => (n.id === etat.joueur ? 40 : 1) + Math.sqrt(n.pib) / 10);
  let t = Math.random() * poids.reduce((a, b) => a + b, 0), n = vivantes[0];
  for (let k = 0; k < vivantes.length; k++) { t -= poids[k]; if (t <= 0) { n = vivantes[k]; break; } }
  const ev = EVENEMENTS[Math.floor(Math.random() * EVENEMENTS.length)];
  ev.effet(etat, n);
  n.stabilite = borner(n.stabilite, 0, 100); n.tech = borner(n.tech, 0, 100);
  if (n.id === etat.joueur || n.pib > 600 || ennemis(etat, etat.joueur).includes(n.id) || allies(etat, etat.joueur).includes(n.id)) {
    const e = { titre: `${ev.titre} – ${n.nom}`, texte: ev.texte(n), type: n.id === etat.joueur ? "moi" : "info" };
    evts.push(e);
    noter(etat, e.titre, e.texte, e.type, [n.id]);
  }
}

// ---------- effets d'un accord ou d'un événement (bornés pour rester crédibles) ----------
export function trouverNation(etat, ref) {
  if (!ref) return null;
  if (etat.nations[ref]) return ref;
  const r = String(ref).toLowerCase().trim();
  const n = Object.values(etat.nations).find((x) => x.nom.toLowerCase() === r || x.id.toLowerCase() === r);
  return n ? n.id : null;
}
function trouverProvince(etat, ref) {
  const r = String(ref || "").toLowerCase().trim();
  return etat.provinces.find((p) => p.owner && (p.nom.toLowerCase() === r || (p.origine || "").toLowerCase() === r));
}

export function appliquerEffets(etat, r) {
  if (!r || typeof r !== "object") return;
  const limites = { tresor: 0.5, armee: 0.35, pib: 0.1 };
  for (const e of r.effets || []) {
    const id = trouverNation(etat, e.nation); const n = id && etat.nations[id];
    const d = Number(e.delta); if (!n || !isFinite(d)) continue;
    if (e.champ === "stabilite") n.stabilite = borner(n.stabilite + borner(d, -25, 25), 0, 100);
    else if (e.champ === "tech") n.tech = borner(n.tech + borner(d, -10, 10), 0, 100);
    else if (e.champ === "tresor") n.tresor = arrondi(n.tresor + borner(d, -Math.abs(n.tresor) * limites.tresor - 5, Math.abs(n.tresor) * limites.tresor + 5));
    else if (e.champ === "armee") n.armee = Math.max(0, Math.round(n.armee + borner(d, -n.armee * limites.armee, n.armee * limites.armee + 10)));
    else if (e.champ === "pib") { const f = 1 + borner(d / Math.max(n.pib, 1), -limites.pib, limites.pib); for (const p of provincesDe(etat, id)) p.pib *= f; }
  }
  for (const x of r.relations || []) { const a = trouverNation(etat, x.a), b = trouverNation(etat, x.b); if (a && b) changerRel(etat, a, b, borner(Number(x.delta) || 0, -40, 40)); }
  for (const x of r.alliances || []) { const a = trouverNation(etat, x.a), b = trouverNation(etat, x.b); if (a && b && a !== b && !enGuerre(etat, a, b)) { ajouterAlliance(etat, a, b); noter(etat, `Alliance ${etat.nations[a].nom} – ${etat.nations[b].nom}`, "", "diplo", [a, b]); } }
  for (const x of r.ruptures || []) { const a = trouverNation(etat, x.a), b = trouverNation(etat, x.b); if (a && b) retirerAlliance(etat, a, b); }
  for (const x of r.guerres || []) { const a = trouverNation(etat, x.agresseur), b = trouverNation(etat, x.cible); if (a && b && a !== b) declarerGuerre(etat, a, b, x.raison || ""); }
  for (const x of r.paix || []) { const a = trouverNation(etat, x.a), b = trouverNation(etat, x.b); if (a && b) faireLaPaix(etat, a, b); }
  for (const x of r.cessions || []) {
    const p = trouverProvince(etat, x.province), v = trouverNation(etat, x.vers);
    if (p && v && p.owner !== v) { const ancien = etat.nations[p.owner]; transferer(etat, p, v); noter(etat, `${p.nom} change de mains`, `${p.nom} passe de ${ancien?.nom ?? "?"} à ${etat.nations[v].nom}.`, "diplo", [v]); }
  }
  for (const x of r.nouvelles_nations || []) {
    const p = trouverProvince(etat, x.province); if (!p || !x.nom) continue;
    const id = "N_" + x.nom.replace(/\W+/g, "_") + "_" + etat.tour;
    const n = creerNation(id, x.nom); const ancien = etat.nations[p.owner];
    n.armee = Math.round(p.pop * 2 + 5); n.tresor = arrondi(p.pib * 0.03); n.tech = ancien?.tech ?? 40; n.stabilite = 50;
    etat.nations[id] = n; p.owner = id; p.occ = null;
    if (ancien) setRel(etat, id, ancien.id, -40);
    noter(etat, `Naissance de ${x.nom}`, `${p.nom} devient ${x.nom}.`, "crise", [id]);
  }
  for (const x of r.renommer || []) { const id = trouverNation(etat, x.nation); if (id && x.nom) etat.nations[id].nom = String(x.nom).slice(0, 40); }
  for (const x of r.fusions || []) {
    const membres = (x.membres || []).map((m) => trouverNation(etat, m)).filter(Boolean);
    if (membres.length >= 2 && x.nom) fusionner(etat, { id: "F_" + x.nom.replace(/\W+/g, "_"), nom: x.nom, membres });
  }
  recalculer(etat);
}

// ---------- ordres écrits ----------
export function ordresLocaux(etat, texte) {
  const t = texte.toLowerCase();
  const res = [];
  const moi = etat.joueur;
  const cites = Object.values(etat.nations).filter((n) => n.vivante && n.id !== moi && n.nom.length > 2 && t.includes(n.nom.toLowerCase()));
  const sauf = etat.actionsRestantes;
  etat.actionsRestantes = 99; // les ordres écrits ne consomment pas d'actions
  const essayer = (fn) => { const r = fn(); if (r?.msg) res.push(r.msg); };
  if (/recrut|mobilis|armée|soldat/.test(t)) essayer(() => agirInterieur(etat, "recruter"));
  if (/invest|économ|industri|usine/.test(t)) essayer(() => agirInterieur(etat, "investir"));
  if (/recherche|science|techno/.test(t)) essayer(() => agirInterieur(etat, "rechercher"));
  if (/réform|calm|stabil|apais/.test(t)) essayer(() => agirInterieur(etat, "stabiliser"));
  // Organisations : « je crée une milice en Ukraine », « fonde une entreprise nommée X »…
  const motsOrg = { entreprise: /entreprise|société|compagnie|multinationale|firme/, milice: /milice|groupe armé|paramilitaire|guérilla/, parti: /parti(?!r)/, media: /média|journal|chaîne|radio|télé/, universite: /université|école|institut/, espions: /espion|renseignement/, ong: /\bong\b|humanitaire|association|fondation/ };
  // Une phrase (ou un morceau séparé par « et ») = au plus une organisation.
  for (const bout of texte.split(/[.;\n]|,|\bet\b/i)) {
    const b = bout.toLowerCase();
    if (!/cré|fond|lanc|install|ouvr|monte/.test(b)) continue;
    const trouves = Object.entries(motsOrg).map(([type, re]) => [type, b.search(re)]).filter(([, i]) => i >= 0).sort((x, y) => x[1] - y[1]);
    if (!trouves.length) continue;
    const ou = cites.find((c) => b.includes(c.nom.toLowerCase()));
    const nom = (bout.match(/(?:nommée?|appelée?|baptisée?)\s+[«"]?\s*(.+?)\s*(?:[»"]|\s(?:en|au|aux|à|dans)\s|$)/i) || [])[1];
    essayer(() => creerOrganisation(etat, trouves[0][0], ou?.id || moi, nom));
  }
  for (const c of cites) {
    if (/guerre|attaqu|envahi/.test(t) && !enGuerre(etat, moi, c.id)) essayer(() => proposer(etat, "guerre", c.id));
    else if (/paix|armistice|cessez/.test(t) && enGuerre(etat, moi, c.id)) essayer(() => proposer(etat, "paix", c.id));
    else if (/allian|pacte/.test(t)) essayer(() => proposer(etat, "alliance", c.id));
    else if (/commerc|échange|accord/.test(t)) essayer(() => proposer(etat, "commerce", c.id));
    else if (/sanction|embargo/.test(t)) essayer(() => proposer(etat, "sanctions", c.id));
    else if (/aide|don|soutien/.test(t)) essayer(() => proposer(etat, "aide", c.id));
  }
  etat.actionsRestantes = sauf;
  if (!res.length) res.push("Tes conseillers prennent note de tes intentions, mais ne savent pas quoi faire. Essaie des ordres comme : recruter, investir, recherche, réformes, guerre à…, paix avec…, alliance avec…, commerce avec…, sanctions contre…, aide à….");
  return res;
}

// Ordres déjà compris par l'IA : [{type, pays}]. Les règles du jeu décident toujours du résultat.
const INTERIEURES = ["recruter", "investir", "rechercher", "stabiliser", "demobiliser"];
export function ordresStructures(etat, liste) {
  const res = [];
  const moi = etat.joueur;
  const sauf = etat.actionsRestantes;
  etat.actionsRestantes = 99; // les ordres écrits ne consomment pas d'actions
  for (const o of liste) {
    const { type, pays } = o;
    let r = null;
    if (INTERIEURES.includes(type)) r = agirInterieur(etat, type);
    else if (type === "organisation") r = creerOrganisation(etat, TYPES_ORG[o.typeOrg] ? o.typeOrg : "entreprise", pays ? trouverNation(etat, pays) || "?" : moi, o.nom);
    else if (type === "developper_org" || type === "dissoudre_org") {
      const org = trouverOrg(etat, o.nom);
      r = org ? (type === "developper_org" ? developper(etat, org.id) : dissoudre(etat, org.id)) : { msg: `Organisation « ${o.nom} » introuvable.` };
    } else {
      const cible = trouverNation(etat, pays);
      if (!cible || cible === moi || !etat.nations[cible]?.vivante) { res.push(`Ordre « ${type} » ignoré : pays « ${pays} » introuvable.`); continue; }
      if (type === "guerre" && enGuerre(etat, moi, cible)) continue;
      if (type === "paix" && !enGuerre(etat, moi, cible)) continue;
      r = proposer(etat, type, cible);
      if (r?.msg) noter(etat, r.msg, "", "moi", [moi, cible]);
    }
    if (r?.msg) res.push(r.msg);
  }
  etat.actionsRestantes = sauf;
  return res;
}
