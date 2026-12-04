// Organisations que le joueur peut fonder : entreprises, milices, partis, médias…
// Chacune vit dans un pays (le sien ou un pays étranger) et agit chaque mois.
import { provincesDe, changerRel, enGuerre, noter, rel } from "./jeu.js";

const borner = (x, a, b) => Math.max(a, Math.min(b, x));
const arrondi = (x, n = 1) => Math.round(x * 10 ** n) / 10 ** n;

export const TYPES_ORG = {
  entreprise: {
    nom: "Entreprise", prix: 1,
    aide: "Rapporte de l'argent chaque mois et fait grandir l'économie du pays où elle s'installe. Nationalisée si ce pays entre en guerre contre toi.",
    noms: ["Atlas Industries", "Nova Énergie", "Horizon Télécom", "Boréal Mines", "Orion Aéronautique"],
  },
  milice: {
    nom: "Milice", prix: 1.2, risque: 0.012, etranger: "souvent",
    aide: "Chez toi : des volontaires armés renforcent l'armée, au prix d'un peu d'agitation. À l'étranger : sème le désordre et harcèle l'armée ennemie, mais peut être démasquée.",
    noms: ["Garde des Volontaires", "Brigades du Peuple", "Légion de l'Aube", "Front de Libération"],
  },
  parti: {
    nom: "Parti politique", prix: 0.8, risque: 0.006,
    aide: "Chez toi : soutient le gouvernement et la stabilité. À l'étranger : place des alliés au pouvoir et rapproche ce pays du tien.",
    noms: ["Parti du Renouveau", "Union Démocratique", "Mouvement de l'Avenir", "Alliance Populaire"],
  },
  media: {
    nom: "Média", prix: 0.7, risque: 0.003,
    aide: "Chez toi : rassure la population. À l'étranger : améliore l'image de ton pays et, en temps de guerre, démoralise l'ennemi.",
    noms: ["La Voix du Monde", "Écho International", "Radio Liberté", "Le Courrier Global"],
  },
  universite: {
    nom: "Université", prix: 0.9,
    aide: "Forme des chercheurs : ta technologie progresse chaque mois. À l'étranger, elle attire aussi la sympathie du pays hôte.",
    noms: ["Institut Polytechnique", "Académie des Sciences", "Université Libre", "Centre de Recherche Avancée"],
  },
  espions: {
    nom: "Réseau d'espions", prix: 1.1, risque: 0.015, etranger: "obligatoire",
    aide: "Uniquement à l'étranger : vole la technologie du pays visé et sabote son armée s'il est en guerre contre toi. Gros scandale s'il est démasqué.",
    noms: ["Réseau Ombre", "Cellule Méridien", "Opération Nocturne", "Bureau 7"],
  },
  ong: {
    nom: "ONG humanitaire", prix: 0.6,
    aide: "Aide la population du pays où elle agit : plus de stabilité là-bas et de bonnes relations avec ton pays.",
    noms: ["Mains Tendues", "Secours Sans Frontières", "Fondation Espoir", "Croix du Sud"],
  },
};

const base = (n) => Math.max(3, n.pib * 0.004);
export function coutCreation(n, type) { return arrondi(base(n) * TYPES_ORG[type].prix); }
export function coutDevelopper(n, o) { return arrondi(base(n) * TYPES_ORG[o.type].prix * (o.niveau + 1) * 0.8); }

const nomPays = (etat, id) => etat.nations[id]?.nom ?? "?";

export function creerOrganisation(etat, type, pays, nom) {
  const moi = etat.joueur, n = etat.nations[moi];
  const t = TYPES_ORG[type];
  if (!t) return { ok: false, msg: `Type d'organisation inconnu : ${type}.` };
  if (!pays) pays = moi;
  if (!etat.nations[pays]?.vivante) return { ok: false, msg: "Ce pays n'existe pas ou plus." };
  if (t.etranger === "obligatoire" && pays === moi) return { ok: false, msg: `Un ${t.nom.toLowerCase()} s'installe forcément à l'étranger.` };
  if (pays !== moi && type === "entreprise" && enGuerre(etat, moi, pays)) return { ok: false, msg: "Impossible d'installer une entreprise chez un ennemi." };
  const c = coutCreation(n, type);
  if (c > n.tresor) return { ok: false, msg: `Il faut ${c} Md$ dans le trésor.` };
  n.tresor = arrondi(n.tresor - c);
  etat.organisations ||= [];
  const propre = String(nom || "").trim().slice(0, 50) || t.noms[etat.organisations.length % t.noms.length];
  const o = { id: `O${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`, type, nom: propre, pays, niveau: 1, fonde: etat.tour };
  etat.organisations.push(o);
  const ou = pays === moi ? "dans ton pays" : `en ${nomPays(etat, pays)}`;
  const msg = `« ${o.nom} » (${t.nom.toLowerCase()}) voit le jour ${ou} (${c} Md$).`;
  etat.actionsDuTour.push(msg);
  noter(etat, `Nouvelle organisation : ${o.nom}`, msg, "moi", [moi, pays]);
  return { ok: true, msg, org: o };
}

export function developper(etat, id) {
  const n = etat.nations[etat.joueur];
  const o = (etat.organisations || []).find((x) => x.id === id);
  if (!o) return { ok: false, msg: "Organisation introuvable." };
  const c = coutDevelopper(n, o);
  if (c > n.tresor) return { ok: false, msg: `Il faut ${c} Md$ dans le trésor.` };
  n.tresor = arrondi(n.tresor - c);
  o.niveau++;
  const msg = `« ${o.nom} » passe au niveau ${o.niveau} (${c} Md$).`;
  etat.actionsDuTour.push(msg);
  return { ok: true, msg };
}

export function dissoudre(etat, id) {
  const o = (etat.organisations || []).find((x) => x.id === id);
  if (!o) return { ok: false, msg: "Organisation introuvable." };
  etat.organisations = etat.organisations.filter((x) => x !== o);
  const msg = `« ${o.nom} » est dissoute.`;
  etat.actionsDuTour.push(msg);
  return { ok: true, msg };
}

// Trouve une organisation du joueur par son nom (pour les ordres écrits).
export function trouverOrg(etat, ref) {
  const r = String(ref || "").toLowerCase().trim();
  if (!r) return null;
  return (etat.organisations || []).find((o) => o.nom.toLowerCase() === r || o.nom.toLowerCase().includes(r) || r.includes(o.nom.toLowerCase())) || null;
}

// Effets d'un mois. Appelé par jeu.js à chaque mois.
export function moisOrganisations(etat, evts) {
  const orgs = etat.organisations;
  if (!orgs?.length || !etat.joueur) return;
  const moi = etat.joueur, n = etat.nations[moi];
  if (!n?.vivante) return;
  const signaler = (titre, texte, type = "moi", nations = [moi]) => { evts.push({ titre, texte, type }); noter(etat, titre, texte, type, nations); };
  for (const o of [...orgs]) {
    const h = etat.nations[o.pays];
    const t = TYPES_ORG[o.type];
    const L = o.niveau;
    const chezMoi = o.pays === moi;
    if (!h?.vivante) {
      etat.organisations = etat.organisations.filter((x) => x !== o);
      signaler(`${o.nom} disparaît`, `${nomPays(etat, o.pays)} n'existe plus : ${t.nom.toLowerCase()} « ${o.nom} » est dissoute.`);
      continue;
    }
    // Entretien (l'entreprise, elle, rapporte).
    if (o.type !== "entreprise") n.tresor = arrondi(n.tresor - base(n) * t.prix * 0.006 * L, 2);
    switch (o.type) {
      case "entreprise": {
        if (!chezMoi && enGuerre(etat, moi, o.pays)) {
          etat.organisations = etat.organisations.filter((x) => x !== o);
          signaler(`${h.nom} nationalise ${o.nom}`, `En guerre contre toi, ${h.nom} saisit tous les biens de « ${o.nom} ».`, "guerre", [moi, o.pays]);
          continue;
        }
        n.tresor = arrondi(n.tresor + base(n) * 0.035 * L * (0.4 + h.stabilite / 100), 2);
        for (const p of provincesDe(etat, o.pays)) p.pib *= 1 + 0.00025 * L;
        if (!chezMoi) changerRel(etat, moi, o.pays, Math.random() < 0.15 * L ? 1 : 0);
        break;
      }
      case "milice": {
        if (chezMoi) { n.armee += Math.max(1, Math.round(L * (1 + n.pop / 200))); n.stabilite -= 0.08 * L; }
        else {
          h.stabilite -= 0.35 * L;
          if (enGuerre(etat, moi, o.pays)) h.armee = Math.round(h.armee * (1 - 0.004 * L));
        }
        break;
      }
      case "parti": {
        if (chezMoi) n.stabilite += 0.15 * L;
        else { if (Math.random() < 0.35) changerRel(etat, moi, o.pays, Math.ceil(0.5 * L)); h.stabilite -= 0.05 * L; }
        break;
      }
      case "media": {
        if (chezMoi) n.stabilite += 0.1 * L;
        else {
          if (Math.random() < 0.3) changerRel(etat, moi, o.pays, Math.ceil(0.4 * L));
          if (enGuerre(etat, moi, o.pays)) h.stabilite -= 0.2 * L;
        }
        break;
      }
      case "universite": {
        n.tech = borner(n.tech + 0.025 * L * (1 - n.tech / 130), 0, 100);
        if (!chezMoi && Math.random() < 0.2) changerRel(etat, moi, o.pays, 1);
        break;
      }
      case "espions": {
        if (h.tech > n.tech) n.tech = borner(n.tech + Math.min(0.06 * L, (h.tech - n.tech) / 20), 0, 100);
        else n.tech = borner(n.tech + 0.01 * L, 0, 100);
        if (enGuerre(etat, moi, o.pays)) h.armee = Math.round(h.armee * (1 - 0.003 * L));
        break;
      }
      case "ong": {
        h.stabilite += 0.12 * L;
        if (!chezMoi && Math.random() < 0.3) changerRel(etat, moi, o.pays, Math.ceil(0.4 * L));
        break;
      }
    }
    h.stabilite = borner(h.stabilite, 0, 100);
    n.stabilite = borner(n.stabilite, 0, 100);
    // Démasquée ? (seulement les activités secrètes à l'étranger)
    if (!chezMoi && t.risque && Math.random() < t.risque * (0.6 + 0.4 * L)) {
      etat.organisations = etat.organisations.filter((x) => x !== o);
      const perte = o.type === "espions" || o.type === "milice" ? -30 : -12;
      changerRel(etat, moi, o.pays, perte);
      const ami = rel(etat, moi, o.pays);
      signaler(`Scandale : ${o.nom} démasqué`, `${h.nom} découvre que ${t.nom.toLowerCase()} « ${o.nom} » travaille pour toi et la démantèle. Relations ${perte} (maintenant ${ami}).`, "crise", [moi, o.pays]);
    }
  }
}

// Résumé court pour l'IA (conseiller, chronique).
export function resumeOrgs(etat) {
  const l = etat.organisations || [];
  if (!l.length) return "aucune";
  return l.map((o) => `${TYPES_ORG[o.type].nom} « ${o.nom} » niveau ${o.niveau} ${o.pays === etat.joueur ? "chez nous" : `en ${nomPays(etat, o.pays)}`}`).join(" ; ");
}
