// Vraies IA gratuites.
// 1. Syrius d'abord : il répond avec SES IA (Groq, OpenRouter…) ; leurs clés restent cachées chez Vercel.
//    Le jeu n'a qu'une clé « site » de Syrius, qui ne marche que depuis l'adresse du jeu, avec un quota par jour.
// 2. Puis les clés perso éventuelles (Groq, Mistral, Gemini, OpenRouter), gardées dans ce navigateur seulement.
// 3. Si rien ne répond, le jeu reprend tout seul le conteur intégré (conteur.js).
import * as J from "./jeu.js";

const CLE_STOCKAGE = "uchronie-v2-cles-ia";
const SYRIUS_URL = "https://syriusprojet1.vercel.app/api/v1/chat";
// Clé « site » de Syrius : visible exprès, elle est refusée partout sauf sur l'adresse du jeu.
const SYRIUS_CLE_SITE = "";
const cleSyrius = () => cles().syrius || SYRIUS_CLE_SITE;
export const syriusBranche = () => !!cleSyrius();

export const FOURNISSEURS = [
  { id: "groq", nom: "Groq", url: "https://api.groq.com/openai/v1", modeles: ["openai/gpt-oss-120b", "openai/gpt-oss-20b"],
    lien: "https://console.groq.com/keys", aide: "Gratuit, très rapide (environ 1 000 messages par jour)." },
  { id: "mistral", nom: "Mistral", url: "https://api.mistral.ai/v1", modeles: ["mistral-small-latest"],
    lien: "https://console.mistral.ai/api-keys", aide: "Gratuit avec l'offre « Experiment », très bon en français." },
  { id: "gemini", nom: "Gemini (Google)", url: "https://generativelanguage.googleapis.com/v1beta/openai", modeles: ["gemini-flash-latest"],
    lien: "https://aistudio.google.com/apikey", aide: "Gratuit, sert de relais." },
  { id: "openrouter", nom: "OpenRouter", url: "https://openrouter.ai/api/v1",
    modeles: ["nvidia/nemotron-3-ultra-550b-a55b:free", "google/gemma-4-31b-it:free"],
    lien: "https://openrouter.ai/keys", aide: "Modèles « :free », environ 50 messages par jour." },
];

export function cles() {
  try { return JSON.parse(localStorage.getItem(CLE_STOCKAGE) || "{}") || {}; } catch { return {}; }
}
export function enregistrerCles(c) {
  const propre = {};
  for (const id of ["syrius", ...FOURNISSEURS.map((f) => f.id)]) if (typeof c[id] === "string" && c[id].trim()) propre[id] = c[id].trim();
  localStorage.setItem(CLE_STOCKAGE, JSON.stringify(propre));
}
export const active = () => syriusBranche() || FOURNISSEURS.some((f) => cles()[f.id]);

// Syrius n'accepte que des messages « user » / « assistant » (4 000 caractères chacun) :
// les consignes du jeu passent donc en tête du premier message.
async function appelSyrius(messages, cle = cleSyrius()) {
  const consignes = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
  const reste = messages.filter((m) => m.role !== "system").map((m) => ({ role: m.role, content: m.content }));
  if (consignes && reste.length) {
    const premier = reste[0];
    const place = 3950 - premier.content.length - 60;
    premier.content = `CONSIGNES DU JEU (à suivre exactement) :\n${consignes.slice(0, Math.max(place, 1500))}\n\n---\n${premier.content}`.slice(0, 3990);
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
  } finally {
    clearTimeout(minuteur);
  }
}

let dernier = null; // nom de la dernière IA qui a répondu
export const derniereIA = () => dernier;

async function appel(f, modele, cle, messages, { json, max }) {
  const corps = { model: modele, messages, temperature: 0.8, max_tokens: max };
  if (json) corps.response_format = { type: "json_object" };
  if (modele.startsWith("openai/gpt-oss")) corps.reasoning_effort = "low";
  const stop = new AbortController();
  const minuteur = setTimeout(() => stop.abort(), 30000);
  try {
    let rep = await fetch(`${f.url}/chat/completions`, {
      method: "POST", signal: stop.signal,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${cle}` },
      body: JSON.stringify(corps),
    });
    if (rep.status === 400 && json) { // certains modèles refusent le mode JSON : on réessaie sans
      delete corps.response_format;
      rep = await fetch(`${f.url}/chat/completions`, {
        method: "POST", signal: stop.signal,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${cle}` },
        body: JSON.stringify(corps),
      });
    }
    if (rep.status === 401 || rep.status === 403) throw Object.assign(new Error(`${f.nom} : clé refusée`), { cle: true });
    if (rep.status === 429) throw new Error(`${f.nom} : limite gratuite atteinte pour l'instant`);
    if (!rep.ok) throw new Error(`${f.nom} : erreur ${rep.status}`);
    const texte = (await rep.json())?.choices?.[0]?.message?.content;
    if (!texte) throw new Error(`${f.nom} : réponse vide`);
    return texte;
  } finally {
    clearTimeout(minuteur);
  }
}

function lireJSON(texte) {
  const debut = texte.indexOf("{"), fin = texte.lastIndexOf("}");
  if (debut < 0 || fin <= debut) throw new Error("réponse illisible");
  return JSON.parse(texte.slice(debut, fin + 1));
}

// Essaie chaque IA qui a une clé, dans l'ordre, jusqu'à ce qu'une réponde.
export async function demander(messages, { json = true, max = 700 } = {}) {
  const c = cles();
  const erreurs = [];
  if (syriusBranche()) {
    try {
      const texte = await appelSyrius(messages);
      const res = json ? lireJSON(texte) : texte;
      dernier = "de Syrius";
      return res;
    } catch (e) {
      erreurs.push(e.name === "AbortError" ? "Syrius : trop lent" : e.message);
    }
  }
  for (const f of FOURNISSEURS) {
    if (!c[f.id]) continue;
    for (const modele of f.modeles) {
      try {
        const texte = await appel(f, modele, c[f.id], messages, { json, max });
        const res = json ? lireJSON(texte) : texte;
        dernier = f.nom;
        return res;
      } catch (e) {
        erreurs.push(e.name === "AbortError" ? `${f.nom} : trop lent` : e.message);
        if (e.cle) break; // clé refusée : inutile d'essayer les autres modèles de ce service
      }
    }
  }
  throw new Error(erreurs.join(" ; ") || "aucune clé d'IA");
}

// Vérifie une clé avec une toute petite question.
export async function tester(id, cle) {
  if (id === "syrius") { await appelSyrius([{ role: "user", content: "Réponds seulement : ok" }], cle); return; }
  const f = FOURNISSEURS.find((x) => x.id === id);
  await appel(f, f.modeles[0], cle, [{ role: "user", content: "Réponds seulement : ok" }], { json: false, max: 20 });
}

// ---------- contexte du jeu ----------
const arrondi = (x, d = 0) => Number(x).toLocaleString("fr-FR", { maximumFractionDigits: d });
function fichePays(etat, id) {
  const n = etat.nations[id];
  return `${n.nom} : ${arrondi(n.pop)} M d'habitants, PIB ${arrondi(n.pib)} Md$, trésor ${arrondi(n.tresor, 1)} Md$, `
    + `armée ${arrondi(n.armee)} soldats, stabilité ${Math.round(n.stabilite)}/100, technologie ${Math.round(n.tech)}/100`;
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

  const r = await demander(messages, { max: 500 });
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
const TYPES_ORDRES = ["recruter", "investir", "rechercher", "stabiliser", "demobiliser", "guerre", "paix", "alliance", "commerce", "sanctions", "aide", "rompre"];
export async function comprendreOrdres(etat, geo, texte) {
  const moi = etat.joueur;
  const voisins = [...new Set(J.provincesDe(etat, moi).flatMap((p) => geo[p.i].voisins).map((i) => etat.provinces[i]?.owner).filter((o) => o && o !== moi))]
    .map((o) => etat.nations[o]?.nom).filter(Boolean).slice(0, 20);
  const systeme = `Tu es le chef de cabinet du dirigeant de ce pays : ${etat.nations[moi].nom}, dans un jeu de stratégie (${J.dateTexte(etat)}). Traduis les ordres du dirigeant en actions du jeu.
Actions possibles (type) : recruter (renforcer l'armée), investir (économie), rechercher (technologie), stabiliser (réformes, calmer le pays), demobiliser (réduire l'armée), guerre, paix, alliance, commerce, sanctions, aide (envoyer de l'argent), rompre (une alliance). Les six dernières demandent "pays" : le nom exact d'un pays en français.
Pays voisins : ${voisins.join(", ") || "aucun"}.
Ne mets que les actions vraiment demandées, 6 au plus. Si un ordre est impossible dans le jeu, ne l'invente pas : explique-le dans "commentaire".
Réponds UNIQUEMENT en JSON : {"actions": [{"type": "...", "pays": "..."}], "commentaire": "une ou deux phrases du chef de cabinet au dirigeant"}`;
  const r = await demander([{ role: "system", content: systeme }, { role: "user", content: texte }], { max: 400 });
  const actions = (Array.isArray(r.actions) ? r.actions : [])
    .filter((a) => a && TYPES_ORDRES.includes(String(a.type).toLowerCase()))
    .map((a) => ({ type: String(a.type).toLowerCase(), pays: a.pays ? String(a.pays) : "" }))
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
Événements dans le monde : ${evts.slice(0, 10).map((e) => `${e.titre} (${e.texte})`).join(" ; ") || "rien de notable"}.
Résumé factuel du tour : ${brouillon}`;
  const r = await demander([{ role: "system", content: systeme }, { role: "user", content: faits }], { max: 1100 });
  const titre = String(r.titre || "").trim(), recit = String(r.recit || "").trim();
  if (!titre || recit.length < 80) throw new Error("récit trop court");
  return { titre: titre.slice(0, 90), recit };
}
