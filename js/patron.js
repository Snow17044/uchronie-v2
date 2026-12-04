// Mode « Diriger une organisation » : le joueur ne dirige aucun pays.
// Il dirige une entreprise, une milice, un parti… qui s'implante où il veut dans le monde.
import { provincesDe, ennemis, noter, nomFr, dateTexte } from "./jeu.js";

const borner = (x, a, b) => Math.max(a, Math.min(b, x));
const arrondi = (x, n = 1) => Math.round(x * 10 ** n) / 10 ** n;

export const METIERS = {
  entreprise: {
    nom: "Entreprise", filiale: "filiale", gain: 1,
    aide: "Ouvre des filiales dans le monde entier et deviens une multinationale. Les pays riches et calmes rapportent le plus.",
    noms: ["Atlas Industries", "Nova Énergie", "Horizon Télécom", "Boréal Mines", "Orion Aéronautique"],
  },
  milice: {
    nom: "Milice", filiale: "brigade", gain: 0.7, risque: 0.006, pouvoir: "Coup d'État",
    aide: "Vends tes services, profite des guerres et du chaos, et tente un coup d'État dans les pays instables. Les États te pourchassent.",
    noms: ["Légion de l'Aube", "Brigades du Peuple", "Garde des Volontaires", "Compagnie Noire"],
  },
  parti: {
    nom: "Parti politique", filiale: "section", gain: 0.45, risque: 0.002, pouvoir: "Gagner les élections",
    aide: "Un mouvement international : implante des sections, gagne de l'influence, puis prends le pouvoir par les urnes.",
    noms: ["Mouvement de l'Avenir", "Internationale du Renouveau", "Union des Peuples", "Alliance Populaire"],
  },
  media: {
    nom: "Média", filiale: "rédaction", gain: 0.8,
    aide: "Un empire de presse : chaque rédaction rapporte de la publicité et rend ton nom plus célèbre.",
    noms: ["La Voix du Monde", "Écho International", "Radio Liberté", "Le Courrier Global"],
  },
  ong: {
    nom: "ONG humanitaire", filiale: "mission", gain: 0.55,
    aide: "Tes missions aident les pays en crise. Plus ta réputation est bonne, plus les dons affluent.",
    noms: ["Mains Tendues", "Secours Sans Frontières", "Fondation Espoir", "Croix du Sud"],
  },
  espions: {
    nom: "Agence de renseignement privée", filiale: "antenne", gain: 0.9, risque: 0.01,
    aide: "Tu vends des secrets au plus offrant. Très rentable dans les pays en guerre, mais chaque antenne peut être démasquée.",
    noms: ["Réseau Ombre", "Bureau 7", "Cellule Méridien", "Opération Nocturne"],
  },
  universite: {
    nom: "Université", filiale: "faculté", gain: 0.6,
    aide: "Ouvre des facultés dans le monde : frais d'inscription, prestige et progrès technologique pour les pays qui t'accueillent.",
    noms: ["Université Libre Internationale", "Institut Polytechnique Mondial", "Académie des Sciences", "Global Campus"],
  },
};

const nomPays = (etat, id) => etat.nations[id]?.nom ?? "?";
const nouvelId = () => `F${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;

export function creerPatron(etat, type, nom) {
  const m = METIERS[type] || METIERS.entreprise;
  etat.patron = {
    type: METIERS[type] ? type : "entreprise",
    nom: String(nom || "").trim().slice(0, 50) || m.noms[Math.floor(Math.random() * m.noms.length)],
    argent: 25, reputation: 50, filiales: [], controle: [], fonde: etat.tour,
  };
  noter(etat, `Naissance de ${etat.patron.nom}`, `${m.nom} sans attache, ${etat.patron.nom} part à la conquête du monde avec 25 Md$.`, "moi", []);
  return etat.patron;
}

export function coutFiliale(etat, pays) { return arrondi(2 + Math.sqrt(etat.nations[pays]?.pib || 1) * 0.12); }
export function coutDevelopper(etat, f) { return arrondi(coutFiliale(etat, f.pays) * (f.niveau + 1) * 0.7); }
export function chancePouvoir(etat, f) {
  const h = etat.nations[f.pays];
  if (!h) return 0;
  return borner((f.niveau * 7 + (60 - h.stabilite) * 0.8 + (etat.patron.reputation - 50) * 0.2) / 100, 0.03, 0.75);
}

function payer(etat, c) {
  const p = etat.patron;
  if (c > p.argent) return false;
  p.argent = arrondi(p.argent - c);
  return true;
}

export function ouvrirFiliale(etat, pays) {
  const p = etat.patron, m = METIERS[p.type];
  if (!etat.nations[pays]?.vivante) return { ok: false, msg: "Ce pays n'existe pas ou plus." };
  if (p.filiales.some((f) => f.pays === pays)) return { ok: false, msg: `Tu as déjà une ${m.filiale} en ${nomPays(etat, pays)} : développe-la plutôt.` };
  const c = coutFiliale(etat, pays);
  if (!payer(etat, c)) return { ok: false, msg: `Il faut ${c} Md$ (tu as ${arrondi(p.argent)} Md$).` };
  p.filiales.push({ id: nouvelId(), pays, niveau: 1, fonde: etat.tour });
  const msg = `${p.nom} ouvre une ${m.filiale} en ${nomPays(etat, pays)} (${c} Md$).`;
  etat.actionsDuTour.push(msg);
  noter(etat, msg, "", "moi", [pays]);
  return { ok: true, msg };
}

export function developperFiliale(etat, id) {
  const p = etat.patron, f = p.filiales.find((x) => x.id === id);
  if (!f) return { ok: false, msg: "Introuvable." };
  const c = coutDevelopper(etat, f);
  if (!payer(etat, c)) return { ok: false, msg: `Il faut ${c} Md$ (tu as ${arrondi(p.argent)} Md$).` };
  f.niveau++;
  const msg = `${p.nom} se renforce en ${nomPays(etat, f.pays)} : niveau ${f.niveau} (${c} Md$).`;
  etat.actionsDuTour.push(msg);
  return { ok: true, msg };
}

export function fermerFiliale(etat, id) {
  const p = etat.patron, f = p.filiales.find((x) => x.id === id);
  if (!f) return { ok: false, msg: "Introuvable." };
  p.filiales = p.filiales.filter((x) => x !== f);
  const msg = `${p.nom} quitte ${nomPays(etat, f.pays)}.`;
  etat.actionsDuTour.push(msg);
  return { ok: true, msg };
}

// Coup d'État (milice) ou victoire électorale (parti).
export function prendrePouvoir(etat, id) {
  const p = etat.patron, m = METIERS[p.type], f = p.filiales.find((x) => x.id === id);
  if (!m.pouvoir || !f) return { ok: false, msg: "Impossible." };
  if (f.niveau < 3) return { ok: false, msg: "Il faut au moins le niveau 3 dans ce pays." };
  if (p.controle.includes(f.pays)) return { ok: false, msg: "Tu contrôles déjà ce pays." };
  const h = etat.nations[f.pays];
  const chance = chancePouvoir(etat, f);
  const c = arrondi(coutFiliale(etat, f.pays) * 1.5);
  if (!payer(etat, c)) return { ok: false, msg: `Il faut ${c} Md$ pour tenter le coup.` };
  let msg;
  if (Math.random() < chance) {
    p.controle.push(f.pays);
    if (p.type === "milice") { h.stabilite = borner(h.stabilite - 15, 0, 100); msg = `Coup d'État réussi ! ${p.nom} s'empare du pouvoir en ${h.nom}.`; }
    else { h.stabilite = borner(h.stabilite + 5, 0, 100); msg = `Victoire ! ${p.nom} remporte les élections en ${h.nom} et forme le gouvernement.`; }
    p.reputation = borner(p.reputation + (p.type === "milice" ? -8 : 6), 0, 100);
    noter(etat, msg, `Les caisses de l'État de ${h.nom} sont désormais à la disposition de ${p.nom}.`, "moi", [f.pays]);
  } else {
    if (p.type === "milice") { p.filiales = p.filiales.filter((x) => x !== f); p.reputation = borner(p.reputation - 10, 0, 100); msg = `Le coup d'État échoue en ${h.nom} : ta brigade est écrasée par l'armée.`; }
    else { f.niveau = Math.max(1, f.niveau - 1); msg = `Défaite électorale en ${h.nom}. Ta section perd des militants.`; }
    noter(etat, msg, "", "crise", [f.pays]);
  }
  etat.actionsDuTour.push(msg);
  return { ok: true, msg };
}

// Revenu mensuel d'une implantation (sans les pays contrôlés).
export function revenuFiliale(etat, f) {
  const p = etat.patron, m = METIERS[p.type], h = etat.nations[f.pays];
  if (!h?.vivante) return 0;
  const guerre = ennemis(etat, f.pays).length > 0;
  let r = 0.016 * Math.sqrt(h.pib) * f.niveau * m.gain;
  if (p.type === "entreprise") r *= (0.4 + h.stabilite / 100) * (guerre ? 0.5 : 1);
  if (p.type === "milice" || p.type === "espions") r *= guerre ? 2 : 1;
  if (p.type === "ong") r *= 0.5 + p.reputation / 100;
  if (p.type === "media") r *= 0.7 + p.reputation / 150;
  return r;
}

export function revenuMensuel(etat) {
  const p = etat.patron;
  let r = p.filiales.reduce((s, f) => s + revenuFiliale(etat, f), 0);
  for (const id of p.controle) { const h = etat.nations[id]; if (h?.vivante) r += h.pib * 0.0008; }
  return r;
}

export function moisPatron(etat, evts) {
  const p = etat.patron;
  if (!p) return;
  const m = METIERS[p.type];
  const signaler = (titre, texte, type = "moi", nations = []) => { evts.push({ titre, texte, type }); noter(etat, titre, texte, type, nations); };
  p.argent = arrondi(p.argent + revenuMensuel(etat), 2);
  for (const id of [...p.controle]) {
    const h = etat.nations[id];
    if (!h?.vivante) { p.controle = p.controle.filter((x) => x !== id); continue; }
    // Un pays mal gouverné finit par renverser son maître.
    if (h.stabilite < 20 && Math.random() < 0.03) {
      p.controle = p.controle.filter((x) => x !== id);
      signaler(`${h.nom} se libère de ${p.nom}`, `Révoltes et grèves : ${p.nom} est chassé du pouvoir en ${h.nom}.`, "crise", [id]);
    }
  }
  for (const f of [...p.filiales]) {
    const h = etat.nations[f.pays];
    const L = f.niveau;
    if (!h?.vivante) {
      p.filiales = p.filiales.filter((x) => x !== f);
      signaler(`${p.nom} perd sa ${m.filiale}`, `${nomPays(etat, f.pays)} a disparu de la carte.`);
      continue;
    }
    switch (p.type) {
      case "entreprise": for (const pr of provincesDe(etat, f.pays)) pr.pib *= 1 + 0.0002 * L; break;
      case "milice": h.stabilite -= 0.25 * L; p.reputation -= 0.03 * L; break;
      case "parti": h.stabilite += 0.04 * L; p.reputation += 0.02 * L; break;
      case "media": p.reputation += 0.04 * L; break;
      case "ong": h.stabilite += 0.12 * L; p.reputation += 0.06 * L; break;
      case "universite": h.tech = borner(h.tech + 0.02 * L, 0, 100); p.reputation += 0.02 * L; break;
    }
    h.stabilite = borner(h.stabilite, 0, 100);
    // Nationalisation d'une entreprise dans un pays en plein chaos.
    if (p.type === "entreprise" && h.stabilite < 25 && Math.random() < 0.01 * L && !p.controle.includes(f.pays)) {
      p.filiales = p.filiales.filter((x) => x !== f);
      signaler(`${h.nom} nationalise ${p.nom}`, `Dans le chaos, le gouvernement de ${h.nom} saisit ta filiale.`, "crise", [f.pays]);
      continue;
    }
    // Démantèlement par les autorités.
    if (m.risque && !p.controle.includes(f.pays) && Math.random() < m.risque * L * (0.5 + h.stabilite / 100) * (1.5 - p.reputation / 100)) {
      p.filiales = p.filiales.filter((x) => x !== f);
      p.reputation -= 5;
      signaler(`Coup de filet en ${h.nom}`, `La police de ${h.nom} démantèle la ${m.filiale} de ${p.nom}.`, "crise", [f.pays]);
    }
  }
  p.reputation = borner(p.reputation, 0, 100);
}

// Ordres écrits, compris sans IA.
export function ordresPatron(etat, texte) {
  const p = etat.patron, res = [];
  const vivants = Object.values(etat.nations).filter((n) => n.vivante && n.nom.length > 2);
  for (const bout of texte.split(/[.;\n]|,|\bet\b/i)) {
    const b = bout.toLowerCase();
    const pays = vivants.filter((n) => b.includes(n.nom.toLowerCase()) || b.includes(nomFr(n.id).toLowerCase()));
    if (!pays.length) continue;
    for (const n of pays) {
      const f = p.filiales.find((x) => x.pays === n.id);
      let r = null;
      if (/coup|pouvoir|élection|gouvern|renvers/.test(b) && f) r = prendrePouvoir(etat, f.id);
      else if (/ferm|quitt|retir/.test(b) && f) r = fermerFiliale(etat, f.id);
      else if (/dévelop|renforc|agrandi|invest|augment/.test(b) && f) r = developperFiliale(etat, f.id);
      else if (!f) r = ouvrirFiliale(etat, n.id);
      else r = developperFiliale(etat, f.id);
      if (r?.msg) res.push(r.msg);
    }
  }
  if (!res.length) res.push(`Tes lieutenants n'ont pas compris. Essaie par exemple : « ouvre une ${METIERS[p.type].filiale} au Brésil », « développe-toi en Allemagne »${METIERS[p.type].pouvoir ? ", « prends le pouvoir au Mali »" : ""}.`);
  return res;
}

// Résumé factuel pour l'IA et pour le conseiller hors ligne.
export function tableauPatron(etat) {
  const p = etat.patron, m = METIERS[p.type];
  const lignes = p.filiales.map((f) => {
    const h = etat.nations[f.pays];
    return `${h?.nom} (niveau ${f.niveau}, rapporte ${arrondi(revenuFiliale(etat, f), 2)} Md$/mois, stabilité du pays ${Math.round(h?.stabilite ?? 0)}${ennemis(etat, f.pays).length ? ", en guerre" : ""}${m.pouvoir && f.niveau >= 3 && !p.controle.includes(f.pays) ? `, chance de prise de pouvoir ${Math.round(chancePouvoir(etat, f) * 100)} %` : ""})`;
  });
  const riches = Object.values(etat.nations).filter((n) => n.vivante && !p.filiales.some((f) => f.pays === n.id)).sort((a, b) => b.pib * b.stabilite - a.pib * a.stabilite).slice(0, 5);
  const guerres = etat.guerres.slice(0, 6).map((g) => `${nomPays(etat, g.a)} contre ${nomPays(etat, g.b)}`);
  return `Date : ${dateTexte(etat)}, tour ${etat.tour}.
Organisation du joueur : ${p.nom}, ${m.nom.toLowerCase()} sans pays d'attache.
Argent : ${arrondi(p.argent)} Md$. Revenu : ${arrondi(revenuMensuel(etat), 2)} Md$ par mois. Réputation : ${Math.round(p.reputation)}/100.
Implantations (${m.filiale}s) : ${lignes.join(" ; ") || "aucune"}.
Pays contrôlés : ${p.controle.map((id) => nomPays(etat, id)).join(", ") || "aucun"}.
Pays riches et stables où s'implanter : ${riches.map((n) => `${n.nom} (coût ${coutFiliale(etat, n.id)} Md$)`).join(", ")}.
Guerres dans le monde : ${guerres.join(" ; ") || "aucune"}.
Derniers événements : ${etat.journal.slice(0, 6).map((j) => j.titre).join(" ; ") || "aucun"}.`;
}

export function conseilPatronHorsLigne(etat) {
  const p = etat.patron, m = METIERS[p.type], pts = [];
  const r = revenuMensuel(etat);
  pts.push(`${p.nom} a ${arrondi(p.argent)} Md$ et gagne ${arrondi(r, 2)} Md$ par mois.`);
  if (!p.filiales.length) pts.push(`Tu n'es implanté nulle part : ouvre ta première ${m.filiale} depuis l'onglet « Organisation » ou en cliquant sur un pays.`);
  const meilleur = Object.values(etat.nations).filter((n) => n.vivante && !p.filiales.some((f) => f.pays === n.id) && coutFiliale(etat, n.id) <= p.argent)
    .sort((a, b) => Math.sqrt(b.pib) / coutFiliale(etat, b.id) - Math.sqrt(a.pib) / coutFiliale(etat, a.id))[0];
  if (meilleur) pts.push(`Bonne affaire : s'implanter en ${meilleur.nom} coûte ${coutFiliale(etat, meilleur.id)} Md$.`);
  if ((p.type === "milice" || p.type === "espions") && etat.guerres.length) pts.push(`Les guerres doublent tes revenus : vise les pays en guerre (${nomPays(etat, etat.guerres[0].a)}, ${nomPays(etat, etat.guerres[0].b)}…).`);
  if (m.pouvoir) {
    const cible = p.filiales.filter((f) => f.niveau >= 3 && !p.controle.includes(f.pays)).sort((a, b) => chancePouvoir(etat, b) - chancePouvoir(etat, a))[0];
    pts.push(cible ? `En ${nomPays(etat, cible.pays)}, la prise de pouvoir a ${Math.round(chancePouvoir(etat, cible) * 100)} % de chances.` : `Monte une implantation au niveau 3 pour tenter de prendre le pouvoir (« ${m.pouvoir} »).`);
  }
  if (p.reputation < 30) pts.push("Ta réputation est mauvaise : les autorités te traquent davantage.");
  return pts.slice(0, 5).map((x) => "• " + x).join("\n");
}

export function chroniquePatron(etat, evts, actions, avant) {
  const p = etat.patron;
  const gain = arrondi(p.argent - avant.argent);
  const titre = gain >= 0 ? `${p.nom} : +${gain} Md$` : `${p.nom} dans le rouge`;
  const parts = [];
  parts.push(actions.length ? `Les décisions du tour : ${actions.map((a) => a.replace(/\.$/, "")).join(" ; ")}.` : "Pas de grande décision ce tour-ci : la machine tourne.");
  parts.push(`Les caisses de ${p.nom} ${gain >= 0 ? "se remplissent" : "se vident"} : ${arrondi(p.argent)} Md$ aujourd'hui, réputation ${Math.round(p.reputation)}/100.`);
  const miens = evts.filter((e) => e.type === "moi" || e.type === "crise").slice(0, 3);
  if (miens.length) parts.push(miens.map((e) => `${e.titre}. ${e.texte}`).join(" "));
  const monde = evts.filter((e) => !miens.includes(e)).slice(0, 3);
  if (monde.length) parts.push(`Ailleurs dans le monde : ${monde.map((e) => e.titre).join(" ; ")}.`);
  return { titre, recit: parts.join("\n\n") };
}
