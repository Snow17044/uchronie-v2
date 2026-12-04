// IA du jeu : Syrius répond avec toutes SES IA (Groq, OpenRouter, Mistral, Gemini…) ; leurs clés restent
// cachées chez Vercel. Le joueur colle une fois une clé « site » de Syrius (limitée à l'adresse du jeu),
// gardée dans ce navigateur seulement. Si Syrius ne répond pas, le jeu reprend le conteur intégré.
import * as J from "./jeu.js";
import * as O from "./organisations.js";
import * as P from "./patron.js";

const CLE_STOCKAGE = "uchronie-v2-cles-ia";
const SYRIUS_URL = "https://syriusprojet1.vercel.app/api/v1/chat";

export function cles() {
  try { return JSON.parse(localStorage.getItem(CLE_STOCKAGE) || "{}") || {}; } catch { return {}; }
}
export function enregistrerCleSyrius(cle) {
  localStorage.setItem(CLE_STOCKAGE, JSON.stringify(cle.trim() ? { syrius: cle.trim() } : {}));
}
const cleSyrius = () => cles().syrius || "";
export const active = () => !!cleSyrius();

// Syrius n'accepte que des messages « user » / « assistant » (4 000 caractères chacun) :
// les consignes du jeu passent donc en tête du premier message.
async function appelSyrius(messages, cle = cleSyrius()) {
  const consignes = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
  const reste = messages.filter((m) => m.role !== "system").map((m) => ({ role: m.role, content: m.content }));
  while (reste.length && reste[0].role !== "user") reste.shift();
  if (consignes && reste.length) {
    const premier = reste[0];
    const place = 3950 - premier.content.length - 60;
    premier.content = `CONSIGNES DU JEU (à suivre exactement) :
${consignes.slice(0, Math.max(place, 1500))}

---
${premier.content}`.slice(0, 3990);
  }
  const stop = new AbortController();
  const minuteur = setTimeout(() => stop.abort(), 45000);
  try {
    const rep = await fetch(SYRIUS_URL, {
      method: "POST", signal: stop.signal,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${cle}` },
      body: JSON.stringify({ messages: reste }),
    });
    const corps = await rep.json().catch(() => ({}));
    if (rep.status === 401 || rep.status === 403) throw new Error(`Syrius : ${corps.error || "clé refusée"}`);
    if (!rep.ok) throw new Error(`Syrius : ${corps.error || "erreur " + rep.status}`);
    if (!corps.reply) throw new Error("Syrius : réponse vide");
    return corps.reply;
  } catch (e) {
    throw e.name === "AbortError" ? new Error("Syrius : trop lent") : e;
  } finally {
    clearTimeout(minuteur);
  }
}

function lireJSON(texte) {
  const debut = texte.indexOf("{"), fin = texte.lastIndexOf("}");
  if (debut < 0 || fin <= debut) throw new Error("réponse illisible");
  return JSON.parse(texte.slice(debut, fin + 1));
}

export async function demander(messages, { json = true } = {}) {
  if (!active()) throw new Error("IA non activée");
  const texte = await appelSyrius(messages);
  return json ? lireJSON(texte) : texte.trim();
}
export const derniereIA = () => "de Syrius";

// Vérifie une clé avec une toute petite question.
export async function tester(cle) {
  await appelSyrius([{ role: "user", content: "Réponds seulement : ok" }], cle);
}

// ---------- contexte du jeu ----------
const arrondi = (x, d = 0) => Number(x).toLocaleString("fr-FR", { maximumFractionDigits: d });
function fichePays(etat, id) {
  const n = etat.nations[id];
  return `${n.nom} : ${arrondi(n.pop)} M d'habitants, PIB ${arrondi(n.pib)} Md$, trésor ${arrondi(n.tresor, 1)} Md$, `
    + `armée ${arrondi(n.armee)} milliers de soldats, stabilité ${Math.round(n.stabilite)}/100, technologie ${Math.round(n.tech)}/100`;
}
function situation(etat, moi, id) {
  const r = Math.round(J.rel(etat, moi, id));
  const etatRel = J.enGuerre(etat, moi, id) ? "EN GUERRE" : J.sontAllies(etat, moi, id) ? "ALLIÉS" : "ni alliés ni en guerre";
  return `Relations entre nous : ${r} (de -100 à +100), ${etatRel}.`;
}

// ---------- diplomates ----------
export async function repondre(etat, id, message) {
  const moi = etat.joueur, n = etat.nations[id], joueur = etat.nations[moi];
  etat.accordsDuTour ||= {};
  const dejaAccord = etat.accordsDuTour[id] === etat.tour;
  const fort = J.puissance(joueur) > J.puissance(n) * 1.5, faible = J.puissance(n) > J.puissance(joueur) * 1.5;
  const provinces = J.provincesDe(etat, id).map((p) => p.nom).filter((nom) => nom !== n.nom).slice(0, 12);
  const allies = J.allies(etat, id).map((a) => etat.nations[a].nom).slice(0, 8);
  const fil = (etat.discussions[id] || []).slice(-10, -1); // sans le dernier message (envoyé à part)

  const systeme = `Tu joues le gouvernement de ce pays : ${n.nom}, dans Uchronie, un jeu de stratégie et d'histoire alternative. Nous sommes en ${J.dateTexte(etat)}.
Tu parles au dirigeant de ce pays : ${joueur.nom}. Reste dans ton rôle de chef d'État ou de diplomate : réaliste, fidèle aux intérêts, à l'histoire et au caractère de ton pays, en français, en 1 à 4 phrases.
Ton pays — ${fichePays(etat, id)}. Tes alliés : ${allies.join(", ") || "aucun"}.
Ton interlocuteur — ${fichePays(etat, moi)}.
${situation(etat, moi, id)} ${fort ? "Il est bien plus puissant que toi." : faible ? "Tu es bien plus puissant que lui." : "Vos forces sont comparables."}
${dejaAccord ? "Vous avez DÉJÀ conclu un accord ce tour-ci : n'en accepte aucun autre (accord = null)." : "Tu peux conclure au plus un accord, seulement si c'est vraiment dans ton intérêt."}
Accords possibles : "paix" (seulement si vous êtes en guerre), "alliance" (pas en guerre, relations bonnes), "commerce" (pas en guerre), "aide" (tu lui verses de l'argent, "montant" en Md$, au plus 15 % de ton trésor), "cession" (tu lui cèdes une de tes provinces, "province" parmi : ${provinces.join(", ") || "aucune"} — très rare), "guerre" (tu lui déclares la guerre, seulement s'il te menace gravement et que les relations sont très mauvaises).
Réponds UNIQUEMENT avec un objet JSON : {"reponse": "ton message", "relation": nombre entier de -15 à 15 (effet de ce message sur les relations), "accord": null ou {"type": "...", "montant": nombre, "province": "nom", "detail": "phrase courte"}}`;

  const messages = [{ role: "system", content: systeme }];
  for (const m of fil) messages.push({ role: m.de === "moi" ? "user" : "assistant", content: m.de === "moi" ? m.texte : JSON.stringify({ reponse: m.texte }) });
  messages.push({ role: "user", content: message });

  const r = await demander(messages);
  const reponse = String(r.reponse || "").trim();
  if (!reponse) throw new Error("réponse vide");
  return { reponse, relation: Number(r.relation) || 0, accord: verifierAccord(etat, id, r.accord, dejaAccord) };
}

// Les règles du jeu ont toujours le dernier mot sur ce que l'IA accepte.
function verifierAccord(etat, id, a, dejaAccord) {
  if (!a || typeof a !== "object" || dejaAccord) return null;
  const moi = etat.joueur, n = etat.nations[id];
  const guerre = J.enGuerre(etat, moi, id), allies = J.sontAllies(etat, moi, id);
  const type = String(a.type || "").toLowerCase();
  const detail = typeof a.detail === "string" ? a.detail.slice(0, 200) : "";
  if (type === "paix") return guerre ? { type, detail } : null;
  if (type === "alliance") return !guerre && !allies && J.rel(etat, moi, id) > 0 ? { type, detail } : null;
  if (type === "commerce") return guerre ? null : { type, detail };
  if (type === "aide") {
    const montant = Math.min(Number(a.montant) || 0, Math.max(n.tresor, 0) * 0.15);
    return montant > 0.05 ? { type, montant, detail } : null;
  }
  if (type === "cession") {
    const p = J.provincesDe(etat, id).find((x) => x.nom.toLowerCase() === String(a.province || "").toLowerCase() && x.nom !== n.nom);
    return p ? { type, province: p.nom, vers: moi, detail } : null;
  }
  if (type === "guerre") return !guerre && J.rel(etat, moi, id) < -40 ? { type, detail: detail || "Le gouvernement déclare la guerre." } : null;
  return null;
}

// ---------- ordres écrits ----------
const TYPES_ORDRES = ["recruter", "investir", "rechercher", "stabiliser", "demobiliser", "guerre", "paix", "alliance", "commerce", "sanctions", "aide", "rompre", "organisation", "developper_org", "dissoudre_org"];
export async function comprendreOrdres(etat, geo, texte) {
  const moi = etat.joueur;
  const voisins = [...new Set(J.provincesDe(etat, moi).flatMap((p) => geo[p.i].voisins).map((i) => etat.provinces[i]?.owner).filter((o) => o && o !== moi))]
    .map((o) => etat.nations[o]?.nom).filter(Boolean).slice(0, 20);
  const systeme = `Tu es le chef de cabinet du dirigeant de ce pays : ${etat.nations[moi].nom}, dans un jeu de stratégie (${J.dateTexte(etat)}). Traduis les ordres du dirigeant en actions du jeu.
Actions possibles (type) : recruter (renforcer l'armée), investir (économie), rechercher (technologie), stabiliser (réformes, calmer le pays), demobiliser (réduire l'armée), guerre, paix, alliance, commerce, sanctions, aide (envoyer de l'argent), rompre (une alliance). Les six dernières demandent "pays" : le nom exact d'un pays en français.
Organisations : organisation (fonder une organisation : "typeOrg" parmi entreprise, milice, parti, media, universite, espions, ong ; "pays" = pays où elle s'installe, vide pour notre pays ; "nom" = son nom si le dirigeant le donne, sinon un nom crédible), developper_org et dissoudre_org ("nom" de l'organisation existante).
Nos organisations : ${O.resumeOrgs(etat)}.
Pays voisins : ${voisins.join(", ") || "aucun"}.
Ne mets que les actions vraiment demandées, 6 au plus. Si un ordre est impossible dans le jeu, ne l'invente pas : explique-le dans "commentaire".
Réponds UNIQUEMENT en JSON : {"actions": [{"type": "...", "pays": "...", "typeOrg": "...", "nom": "..."}], "commentaire": "une ou deux phrases du chef de cabinet au dirigeant"}`;
  const r = await demander([{ role: "system", content: systeme }, { role: "user", content: texte }]);
  const actions = (Array.isArray(r.actions) ? r.actions : [])
    .filter((a) => a && TYPES_ORDRES.includes(String(a.type).toLowerCase()))
    .map((a) => ({ type: String(a.type).toLowerCase(), pays: a.pays ? String(a.pays) : "", typeOrg: String(a.typeOrg || "").toLowerCase().replace("é", "e"), nom: a.nom ? String(a.nom).slice(0, 50) : "" }))
    .slice(0, 6);
  return { actions, commentaire: typeof r.commentaire === "string" ? r.commentaire.slice(0, 400) : "" };
}

// ---------- chronique de fin de tour ----------
export async function chronique(etat, evts, actions, ordres, brouillon) {
  const moi = etat.nations[etat.joueur];
  const fronts = J.ennemis(etat, moi.id).map((e) => etat.nations[e].nom);
  const systeme = `Tu es le chroniqueur d'Uchronie, un jeu d'histoire alternative. Écris en français le récit de ce qui vient de se passer pour ce pays : ${moi.nom}, comme un bon journaliste ou un historien : vivant, concret, sérieux, avec des détails crédibles (lieux, réactions de la population, presse, opposition, pays étrangers).
Respecte strictement les faits donnés : n'invente aucune guerre, aucun traité, aucune conquête, aucun chiffre qui ne soit pas dans les faits. Tu peux inventer des anecdotes, des citations et des réactions.
3 à 5 courts paragraphes séparés par une ligne vide. Pas de titres de section, pas de listes, pas de markdown.
Réponds UNIQUEMENT en JSON : {"titre": "titre court et frappant", "recit": "le texte"}`;
  const faits = `Date : ${J.dateTexte(etat)}.
Pays du joueur — ${fichePays(etat, moi.id)}.
Ordres donnés par le dirigeant : ${ordres || "aucun ordre écrit"}.
Décisions appliquées : ${actions.length ? [...new Set(actions)].join(" ; ") : "aucune"}.
Guerres en cours : ${fronts.join(", ") || "aucune"}.
Organisations fondées par le joueur : ${O.resumeOrgs(etat)}.
Événements dans le monde : ${evts.slice(0, 10).map((e) => `${e.titre} (${e.texte})`).join(" ; ") || "rien de notable"}.
Résumé factuel du tour : ${brouillon}`;
  const r = await demander([{ role: "system", content: systeme }, { role: "user", content: faits }]);
  const titre = String(r.titre || "").trim(), recit = String(r.recit || "").trim();
  if (!titre || recit.length < 80) throw new Error("récit trop court");
  return { titre: titre.slice(0, 90), recit };
}

// ---------- conseiller ----------
function tableauStrategique(etat, geo) {
  const moi = etat.joueur, n = etat.nations[moi];
  const nom = (id) => etat.nations[id].nom;
  const force = (id) => Math.round(J.puissance(etat.nations[id]));
  const ens = J.ennemis(etat, moi), allies = J.allies(etat, moi);
  const voisins = J.voisinsDe(etat, geo, moi);
  const actions = Object.entries(J.ACTIONS_INTERIEURES).map(([, a]) => `${a.nom} (${a.aide}, ${a.cout(n)} Md$)`).join(", ");
  const occupees = etat.provinces.filter((p) => p.owner === moi && p.occ).map((p) => `${p.nom} (${p.occ.niveau} % par ${nom(p.occ.par)})`);
  const tenues = etat.provinces.filter((p) => p.occ?.par === moi).map((p) => `${p.nom} de ${nom(p.owner)} (${p.occ.niveau} %)`);
  const amis = Object.values(etat.nations).filter((x) => x.vivante && x.id !== moi && !allies.includes(x.id) && J.rel(etat, moi, x.id) > 30)
    .sort((a, b) => J.rel(etat, moi, b.id) - J.rel(etat, moi, a.id)).slice(0, 5);
  return `Date : ${J.dateTexte(etat)}, tour ${etat.tour}.
Notre pays — ${fichePays(etat, moi)}. Puissance militaire : ${force(moi)}.
Pas de limite d'actions par tour (seul le trésor limite). Actions possibles (onglet « Pays ») : ${actions}.
Guerres : ${ens.map((e) => `${nom(e)} (puissance ${force(e)}, chance de paix ≈ ${Math.round(J.chancePaix(etat, moi, e) * 100)} %)`).join(", ") || "aucune"}.
Nos provinces occupées : ${occupees.join(", ") || "aucune"}. Provinces ennemies que nous occupons : ${tenues.join(", ") || "aucune"}.
Alliés : ${allies.map((a) => `${nom(a)} (puissance ${force(a)})`).join(", ") || "aucun"}.
Voisins : ${voisins.map((v) => `${nom(v)} (relations ${J.rel(etat, moi, v)}, puissance ${force(v)}${J.sontAllies(etat, moi, v) ? ", allié" : ""}${J.enGuerre(etat, moi, v) ? ", en guerre" : ""})`).join(", ") || "aucun (île)"}.
Nos organisations (entreprises, milices, partis, médias, universités, espions, ONG) : ${O.resumeOrgs(etat)}.
Pays amis non alliés : ${amis.map((x) => `${x.nom} (+${J.rel(etat, moi, x.id)})`).join(", ") || "aucun"}.
Derniers événements : ${etat.journal.slice(0, 6).map((j) => j.titre).join(" ; ") || "aucun"}.`;
}

export async function conseiller(etat, geo, message) {
  const n = etat.nations[etat.joueur];
  const systeme = `Tu es le conseiller spécial du dirigeant de ce pays : ${n.nom}, dans Uchronie, un jeu de stratégie et d'histoire alternative. Tu le tutoies avec respect, tu es franc, lucide et concret, comme un vrai conseiller politique et militaire.
Appuie-toi UNIQUEMENT sur le tableau ci-dessous : n'invente aucun chiffre ni aucun événement. Recommande des choses faisables dans le jeu : les actions de l'onglet « Pays », la diplomatie depuis la fiche d'un pays (alliance, commerce, aide, sanctions, guerre, paix), fonder ou développer des organisations (entreprise, milice, parti, média, université, réseau d'espions, ONG) chez nous ou à l'étranger, attaquer une province frontalière en guerre, discuter avec un pays ou avec les alliés, écrire des ordres libres.
Réponds en français, en 3 à 6 phrases ou au plus 4 points courts commençant par « • ». Pas de titres, pas de markdown en gras.
TABLEAU DE LA SITUATION :
${tableauStrategique(etat, geo)}`;
  const fil = (etat.conseiller || []).slice(-9, -1);
  const messages = [{ role: "system", content: systeme }];
  for (const m of fil) messages.push({ role: m.de === "moi" ? "user" : "assistant", content: m.texte });
  messages.push({ role: "user", content: message });
  const texte = await demander(messages, { json: false });
  if (!texte) throw new Error("réponse vide");
  return texte.replace(/\*\*/g, "").slice(0, 1500);
}

// ---------- conseil des alliés ----------
export async function conseilAllies(etat, message) {
  const moi = etat.joueur, joueur = etat.nations[moi];
  const allies = J.allies(etat, moi);
  if (!allies.length) return [];
  const nom = (id) => etat.nations[id].nom;
  const fiches = allies.slice(0, 10).map((a) => `- ${fichePays(etat, a)} ; relations avec ${joueur.nom} : ${J.rel(etat, moi, a)} ; en guerre contre : ${J.ennemis(etat, a).map(nom).join(", ") || "personne"}`).join("\n");
  const systeme = `Uchronie, jeu de stratégie et d'histoire alternative, ${J.dateTexte(etat)}. Le dirigeant de ${joueur.nom} parle à ses alliés réunis en conseil.
${joueur.nom} — ${fichePays(etat, moi)} ; en guerre contre : ${J.ennemis(etat, moi).map(nom).join(", ") || "personne"}.
Les alliés présents :
${fiches}
Fais répondre les alliés les plus concernés (1 à 4), chacun fidèle à son pays, à ses intérêts et à son caractère, en 1 à 3 phrases, en français. Ils peuvent être d'accord, hésiter ou refuser. Ne fais pas parler ${joueur.nom}.
Réponds UNIQUEMENT en JSON : {"reponses": [{"pays": "nom exact de l'allié", "texte": "son message", "relation": nombre entier de -5 à 5}]}`;
  const fil = (etat.conseilAllies || []).slice(-8, -1)
    .map((m) => ({ role: m.de === "moi" ? "user" : "assistant", content: m.de === "moi" ? m.texte : `${m.nom} : ${m.texte}` }));
  const messages = [{ role: "system", content: systeme }, ...fusionnerTours(fil), { role: "user", content: message }];
  const r = await demander(messages);
  const res = [];
  for (const x of Array.isArray(r.reponses) ? r.reponses : []) {
    const id = J.trouverNation(etat, x?.pays);
    if (!id || !allies.includes(id) || res.some((y) => y.id === id) || typeof x.texte !== "string" || !x.texte.trim()) continue;
    res.push({ id, texte: x.texte.trim().slice(0, 600), relation: Math.max(-5, Math.min(5, Number(x.relation) || 0)) });
  }
  if (!res.length) throw new Error("aucun allié n'a répondu");
  return res.slice(0, 4);
}

// Plusieurs alliés répondent à la suite : on regroupe leurs messages pour garder l'alternance user/assistant.
function fusionnerTours(fil) {
  const out = [];
  for (const m of fil) {
    const d = out[out.length - 1];
    if (d && d.role === m.role) d.content += "\n" + m.content;
    else out.push({ ...m });
  }
  while (out.length && out[0].role !== "user") out.shift();
  if (out.length && out[out.length - 1].role === "user") out.pop();
  return out;
}

// ---------- mode « Diriger une organisation » ----------
export async function conseillerPatron(etat, message) {
  const p = etat.patron, m = P.METIERS[p.type];
  const systeme = `Tu es le bras droit de la personne qui dirige ${p.nom} (${m.nom.toLowerCase()} sans pays d'attache) dans Uchronie, un jeu de stratégie et d'histoire alternative. Tu la tutoies, tu es franc, malin et concret.
Appuie-toi UNIQUEMENT sur le tableau ci-dessous : n'invente aucun chiffre. Recommande des choses faisables dans le jeu : ouvrir une ${m.filiale} dans un pays (onglet « Organisation » ou clic sur un pays), développer ou fermer une implantation${m.pouvoir ? `, tenter « ${m.pouvoir} » là où on est au niveau 3 ou plus` : ""}, écrire des ordres libres.
Réponds en français, en 3 à 6 phrases ou au plus 4 points courts commençant par « • ». Pas de titres, pas de markdown en gras.
TABLEAU DE LA SITUATION :
${P.tableauPatron(etat)}`;
  const fil = (etat.conseiller || []).slice(-9, -1);
  const messages = [{ role: "system", content: systeme }];
  for (const x of fil) messages.push({ role: x.de === "moi" ? "user" : "assistant", content: x.texte });
  messages.push({ role: "user", content: message });
  const texte = await demander(messages, { json: false });
  if (!texte) throw new Error("réponse vide");
  return String(texte).trim();
}

export async function chroniquePatron(etat, evts, actions, ordres, brouillon) {
  const p = etat.patron, m = P.METIERS[p.type];
  const systeme = `Tu es le chroniqueur d'Uchronie, un jeu d'histoire alternative. Écris en français le récit de ce qui vient de se passer pour ${p.nom}, ${m.nom.toLowerCase()} sans pays d'attache que dirige le joueur, comme un bon journaliste d'investigation : vivant, concret, avec des détails crédibles (villes, rivaux, presse, gouvernements, employés ou militants).
Respecte strictement les faits donnés : n'invente aucune guerre, aucune implantation, aucun chiffre qui ne soit pas dans les faits. Tu peux inventer des anecdotes, des citations et des réactions.
3 à 5 courts paragraphes séparés par une ligne vide. Pas de titres de section, pas de listes, pas de markdown.
Réponds UNIQUEMENT en JSON : {"titre": "titre court et frappant", "recit": "le texte"}`;
  const faits = `${P.tableauPatron(etat)}
Ordres donnés : ${ordres || "aucun ordre écrit"}.
Décisions appliquées : ${actions.length ? [...new Set(actions)].join(" ; ") : "aucune"}.
Événements : ${evts.slice(0, 10).map((e) => `${e.titre} (${e.texte})`).join(" ; ") || "rien de notable"}.
Résumé factuel du tour : ${brouillon}`;
  const r = await demander([{ role: "system", content: systeme }, { role: "user", content: faits }]);
  const titre = String(r.titre || "").trim(), recit = String(r.recit || "").trim();
  if (!titre || recit.length < 80) throw new Error("récit trop court");
  return { titre: titre.slice(0, 90), recit };
}
