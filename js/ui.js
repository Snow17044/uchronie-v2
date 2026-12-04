// Interface : accueil, choix du pays, panneau, tours, sauvegardes.
import { chargerMonde, Carte, echelle } from "./carte.js";
import { SCENARIOS } from "./donnees.js";
import * as J from "./jeu.js";
import * as Conteur from "./conteur.js";
import * as IA from "./ia.js";
import * as O from "./organisations.js";
import * as P from "./patron.js";

const $ = (s) => document.querySelector(s);
const CLE_SAUVEGARDES = "uchronie-v2-sauvegardes";
const echapper = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const nombre = (x, d = 0) => Number(x).toLocaleString("fr-FR", { maximumFractionDigits: d });

let geo = null, carte = null, etat = null;
let journalVue = "resume";
let mode = "politique", onglet = "nation", selection = null, choixPays = false, occupe = false;

// ---------- démarrage ----------
async function demarrer() {
  try {
    geo = await chargerMonde();
  } catch (e) {
    $("#chargement").textContent = "Impossible de charger la carte. Vérifie ta connexion internet puis recharge la page.";
    return;
  }
  $("#chargement").hidden = true;
  $("#accueil-contenu").hidden = false;
  carte = new Carte($("#carte"), geo, { clic: cliquer, survol: survoler });
  const apercu = J.nouvellePartie(geo, "2025");
  carte.dessiner(apercu, (i) => apercu.nations[apercu.provinces[i].owner]?.couleur || "#3a4652", null);
  $("#scenarios").innerHTML = SCENARIOS.map((s) =>
    `<button class="scenario" data-id="${s.id}" style="--c:${s.couleur || s.fusions?.[0]?.couleur || "var(--sable)"}"><strong>${echapper(s.titre)}</strong><span>${echapper(s.texte)}</span></button>`).join("");
  $("#scenarios").addEventListener("click", (e) => {
    const b = e.target.closest(".scenario");
    if (b) lancer(J.nouvellePartie(geo, b.dataset.id));
  });
  $("#b-jouer").onclick = () => lancer(J.nouvellePartie(geo, "2025"));
  $("#b-continuer").hidden = !sauvegardes().auto;
  $("#b-continuer").onclick = () => charger(sauvegardes().auto);
  $("#b-charger").onclick = fenetreSauvegardes;
  $("#b-nouvelle").onclick = montrerMondes;
  if (location.hash === "#nouvelle") { history.replaceState(null, "", location.pathname); montrerMondes(); }
  brancherJeu();
}

function lancer(e) {
  etat = e;
  $("#accueil").hidden = true;
  $("#hud").hidden = false;
  selection = null;
  choixPays = !etat.joueur && !etat.patron;
  if (choixPays) {
    $("#bandeau").hidden = false;
    $("#bandeau").textContent = "Clique sur le pays que tu veux diriger";
    onglet = "fiche";
  } else {
    $("#bandeau").hidden = true;
    onglet = "nation";
    if (etat.joueur) carte.centrerSur(coeur(etat.joueur));
    else mode = "relations";
  }
  rafraichir();
}

function choisirPays(id) {
  etat.joueur = id;
  choixPays = false;
  $("#bandeau").hidden = true;
  J.noter(etat, `Tu prends la tête de ${etat.nations[id].nom}`, "Le destin du pays est entre tes mains.", "moi", [id]);
  onglet = "nation";
  carte.centrerSur(coeur(id));
  sauver("auto");
  rafraichir();
}

// ---------- carte ----------
// Territoires principaux d'un pays (sans les petites îles lointaines) pour cadrer la carte.
function coeur(id) {
  const prov = J.provincesDe(etat, id).sort((a, b) => geo[b.i].km2 - geo[a.i].km2);
  if (!prov.length) return [];
  const [x0, y0] = carte.centres[prov[0].i];
  return prov.filter((p, k) => k === 0 || (geo[p.i].km2 > geo[prov[0].i].km2 * 0.05 && Math.hypot(carte.centres[p.i][0] - x0, carte.centres[p.i][1] - y0) < 250)).map((p) => p.i);
}
function cliquer(i) {
  if (!etat) return;
  if (i == null || !etat.provinces[i].owner) { selection = null; rafraichir(); return; }
  selection = i;
  onglet = "fiche";
  rafraichir();
}

function survoler(i, evt) {
  const bulle = $("#infobulle");
  if (i == null || !etat) { bulle.hidden = true; return; }
  const p = etat.provinces[i];
  const n = p.owner && etat.nations[p.owner];
  if (!n) { bulle.innerHTML = `<b>${echapper(p.nom)}</b><br>Terre sans maître`; }
  else {
    let t = `<b>${echapper(n.nom)}</b>${p.nom !== n.nom ? ` — ${echapper(p.nom)}` : ""}`;
    if (etat.joueur && n.id !== etat.joueur) {
      const r = J.rel(etat, etat.joueur, n.id);
      t += `<br>Relations : ${r > 0 ? "+" : ""}${r}${J.enGuerre(etat, etat.joueur, n.id) ? " · EN GUERRE" : J.sontAllies(etat, etat.joueur, n.id) ? " · allié" : ""}`;
    }
    if (p.occ) t += `<br>Occupé à ${p.occ.niveau} % par ${echapper(etat.nations[p.occ.par]?.nom)}`;
    bulle.innerHTML = t;
  }
  bulle.hidden = false;
  bulle.style.left = Math.min(evt.clientX + 14, innerWidth - 270) + "px";
  bulle.style.top = evt.clientY + 14 + "px";
}

function couleurs() {
  const moi = etat.joueur;
  return (i) => {
    const p = etat.provinces[i];
    if (!p.owner) return "#3a4652";
    const n = etat.nations[p.owner];
    if (mode === "politique") return n.couleur;
    if (mode === "relations") {
      if (etat.patron) {
        if (etat.patron.controle.includes(p.owner)) return "#a04a42";
        if (etat.patron.filiales.some((f) => f.pays === p.owner)) return "#c08a4a";
        return "#3d4955";
      }
      if (!moi) return n.couleur;
      if (p.owner === moi) return "#c08a4a";
      if (J.enGuerre(etat, moi, p.owner)) return "#7a2630";
      if (J.sontAllies(etat, moi, p.owner)) return "#4f73a3";
      return echelle.relation(J.rel(etat, moi, p.owner));
    }
    return n.couleur;
  };
}

const LEGENDES = {
  politique: "",
  implantations: [["#c08a4a", "Tes implantations"], ["#a04a42", "Pays que tu contrôles"], ["#3d4955", "Ailleurs"]].map(([c, t]) => `<span><i style="background:${c}"></i>${t}</span>`).join(""),
  relations: [["#c08a4a", "Ton pays"], ["#4f73a3", "Alliés"], ["#5f9068", "Amis"], ["#566270", "Neutres"], ["#a04a42", "Hostiles"], ["#7a2630", "En guerre"]].map(([c, t]) => `<span><i style="background:${c}"></i>${t}</span>`).join(""),
};

// ---------- panneau ----------
function rafraichir() {
  if (!etat) return;
  carte.dessiner(etat, couleurs(), selection);
  $("#legende").innerHTML = etat.patron && mode === "relations" ? LEGENDES.implantations : LEGENDES[mode];
  $('#modes [data-mode="relations"]').textContent = etat.patron ? "Implantations" : "Relations";
  $('#onglets [data-onglet="nation"]').textContent = etat.patron ? "Organisation" : "Pays";
  $('#onglets [data-onglet="allies"]').hidden = !!etat.patron;
  $("#ordres").placeholder = etat.patron ? "Ex. : ouvre une filiale au Brésil et développe-toi en Allemagne." : "Ex. : je lance un grand plan d'investissement et je propose une alliance au Brésil.";
  if (etat.patron && onglet === "allies") onglet = "nation";
  document.querySelectorAll("#onglets button").forEach((b) => b.classList.toggle("actif", b.dataset.onglet === onglet));
  document.querySelectorAll("#modes button").forEach((b) => b.classList.toggle("actif", b.dataset.mode === mode));
  $("#date").textContent = J.dateTexte(etat);
  $("#num-tour").textContent = `Tour ${etat.tour}`;
  $(".tour").hidden = choixPays;
  $("#onglets").hidden = choixPays;
  const moi = etat.joueur && etat.nations[etat.joueur];
  if (moi) {
    $("#pastille").style.background = moi.couleur;
    $("#mon-nom").textContent = moi.nom;
    const c = (nom, val, neg) => `<div class="${neg ? "neg" : ""}"><dt>${nom}</dt><dd>${val}</dd></div>`;
    $("#chiffres").innerHTML = c("Trésor", `${nombre(moi.tresor, 1)} Md$`, moi.tresor < 0) + c("PIB", `${nombre(moi.pib)} Md$`)
      + c("Soldats", `${nombre(moi.armee)} k`) + c("Stabilité", Math.round(moi.stabilite), moi.stabilite < 35) + c("Technologie", Math.round(moi.tech));
  } else if (etat.patron) {
    const pa = etat.patron;
    $("#pastille").style.background = "#c08a4a";
    $("#mon-nom").textContent = pa.nom;
    const c = (nom, val, neg) => `<div class="${neg ? "neg" : ""}"><dt>${nom}</dt><dd>${val}</dd></div>`;
    $("#chiffres").innerHTML = c("Argent", `${nombre(pa.argent, 1)} Md$`, pa.argent < 0) + c("Par mois", `${nombre(P.revenuMensuel(etat), 2)} Md$`)
      + c("Pays", pa.filiales.length) + c("Contrôlés", pa.controle.length) + c("Réputation", Math.round(pa.reputation), pa.reputation < 30);
  } else {
    $("#mon-nom").textContent = "Choisis ton pays";
    $("#chiffres").innerHTML = "";
  }
  const c = $("#contenu-onglet");
  if (choixPays) c.innerHTML = selection == null ? aideChoix() : fiche(etat.provinces[selection].owner, true);
  else if (onglet === "nation" && etat.patron) c.innerHTML = ongletPatron();
  else if (onglet === "nation") c.innerHTML = moi?.vivante ? ongletNation(moi) : finDePartie();
  else if (onglet === "conseiller" && etat.patron) c.innerHTML = ongletConseiller();
  else if (onglet === "conseiller") c.innerHTML = moi?.vivante ? ongletConseiller() : finDePartie();
  else if (onglet === "allies") c.innerHTML = moi?.vivante ? ongletAllies() : finDePartie();
  else if (onglet === "fiche") c.innerHTML = selection == null ? `<p class="petit">Clique sur un pays de la carte pour voir sa fiche, discuter avec lui ou l'attaquer.</p>` : fiche(etat.provinces[selection].owner, false);
  else c.innerHTML = journal();
  const bulles = c.querySelector(".bulles");
  if (bulles) bulles.scrollTop = bulles.scrollHeight;
}

// ---------- conseiller ----------
const bulle = (m) => `<div class="bulle ${m.de === "moi" ? "moi" : "eux"}">${m.nom ? `<b class="qui">${echapper(m.nom)}</b>` : ""}${echapper(m.texte)}</div>`;

function ongletConseiller() {
  const fil = etat.conseiller || [];
  return `<div class="entete"><h2>Ton conseiller</h2></div>
    <p class="petit">${IA.active() ? "Il connaît toute la situation : pose-lui n'importe quelle question." : `Sans IA, il donne une analyse simple. <button class="lien" data-ia>Activer l'IA</button> pour discuter vraiment.`}</p>
    <div class="chat">
      <div class="bulles">${fil.length ? fil.map(bulle).join("") : `<div class="bulle eux">${echapper(etat.patron ? P.conseilPatronHorsLigne(etat) : Conteur.conseilHorsLigne(etat, geo))}</div>`}</div>
      <form class="chat-ligne" data-conseil><input type="text" name="m" placeholder="Que dois-je faire ce tour-ci ?" autocomplete="off"><button>Demander</button></form>
    </div>
    <div class="actions-rapides">
      <button data-question="Fais-moi un point de situation et donne-moi tes 3 priorités pour ce tour.">Point de situation</button>
      <button data-question="Qui sont nos menaces les plus dangereuses, et comment s'en protéger ?">Menaces</button>
      ${etat.patron ? `<button data-question="Dans quels pays devrais-je m'implanter maintenant, et pourquoi ?">Où s'implanter</button>` : `<button data-question="Avec quels pays devrais-je m'allier, et pourquoi ?">Alliances</button>`}
    </div>`;
}

async function demanderConseiller(msg) {
  const fil = (etat.conseiller ||= []);
  fil.push({ de: "moi", texte: msg });
  occupe = true;
  rafraichir();
  attente();
  let texte = null;
  if (IA.active()) {
    try { texte = etat.patron ? await IA.conseillerPatron(etat, msg) : await IA.conseiller(etat, geo, msg); }
    catch (err) { avertirIA(err); }
  }
  if (!texte) {
    await new Promise((ok) => setTimeout(ok, 400));
    texte = etat.patron ? P.conseilPatronHorsLigne(etat) : Conteur.conseilHorsLigne(etat, geo);
  }
  fil.push({ de: "eux", texte });
  if (fil.length > 40) fil.splice(0, fil.length - 40);
  occupe = false;
  rafraichir();
}

// ---------- alliés ----------
function ongletAllies() {
  const moi = etat.joueur;
  const al = J.allies(etat, moi).map((id) => etat.nations[id]);
  if (!al.length) {
    const amis = Object.values(etat.nations).filter((n) => n.vivante && n.id !== moi && !J.enGuerre(etat, moi, n.id))
      .sort((a, b) => J.rel(etat, moi, b.id) - J.rel(etat, moi, a.id)).slice(0, 6);
    return `<div class="entete"><h2>Tes alliés</h2></div>
      <p>Tu n'as aucun allié pour l'instant. Ces pays t'apprécient : ouvre leur fiche pour leur proposer une alliance.</p>
      <ul class="liste">${amis.map((n) => ligneNation(n, `<span class="tag">+${J.rel(etat, moi, n.id)}</span>`)).join("")}</ul>`;
  }
  const fil = etat.conseilAllies || [];
  return `<div class="entete"><h2>Conseil des alliés</h2></div>
    <p class="petit">Parle à tous tes alliés à la fois. Pour négocier un accord avec un seul pays, ouvre sa fiche.</p>
    <div class="chat">
      <div class="bulles">${fil.map(bulle).join("") || `<p class="petit">Demande-leur leur avis, propose une stratégie commune, appelle-les à l'aide…</p>`}</div>
      <form class="chat-ligne" data-allies><input type="text" name="m" placeholder="Message à tous tes alliés…" autocomplete="off"><button>Envoyer</button></form>
    </div>
    <h3>Tes alliés (${al.length})</h3>
    <div class="puces">${al.map((n) => `<button class="puce" data-voir="${echapper(n.id)}" title="Relations ${J.rel(etat, moi, n.id)}"><i style="background:${n.couleur}"></i>${echapper(n.nom)}</button>`).join("")}</div>`;
}

async function parlerAuxAllies(msg) {
  const fil = (etat.conseilAllies ||= []);
  fil.push({ de: "moi", texte: msg });
  occupe = true;
  rafraichir();
  attente();
  let reps = null;
  if (IA.active()) {
    try { reps = await IA.conseilAllies(etat, msg); }
    catch (err) { avertirIA(err); }
  }
  if (!reps) {
    await new Promise((ok) => setTimeout(ok, 500));
    reps = Conteur.alliesHorsLigne(etat, msg);
  }
  for (const r of reps) {
    fil.push({ de: "eux", nom: etat.nations[r.id].nom, texte: r.texte });
    if (r.relation) J.changerRel(etat, etat.joueur, r.id, r.relation);
  }
  if (fil.length > 60) fil.splice(0, fil.length - 60);
  occupe = false;
  rafraichir();
}

function attente() {
  const bulles = $(".bulles");
  bulles?.insertAdjacentHTML("beforeend", `<div class="bulle eux"><span class="attente"></span>…</div>`);
  if (bulles) bulles.scrollTop = bulles.scrollHeight;
}

function aideChoix() {
  const gros = Object.values(etat.nations).filter((n) => n.vivante).sort((a, b) => b.pib - a.pib).slice(0, 12);
  return `<div class="choix-orga">
      <p><b>Pas envie d'un pays ?</b> Dirige une entreprise, une milice, un parti, un média… partout dans le monde.</p>
      <button class="principal" data-patron style="width:100%">Diriger une organisation</button>
    </div>
    <h2>Quel pays diriges-tu ?</h2>
    <p class="petit">Clique n'importe quel pays sur la carte, même le plus petit. Un petit pays est plus difficile… et plus amusant.</p>
    <h3>Grandes puissances</h3>
    <ul class="liste">${gros.map((n) => ligneNation(n)).join("")}</ul>`;
}

function ligneNation(n, extra = "") {
  return `<li data-voir="${echapper(n.id)}"><span class="pastille" style="background:${n.couleur}"></span>${echapper(n.nom)} ${extra}</li>`;
}

function stat(nom, valeur, jauge) {
  return `<div class="stat"><small>${nom}</small><b>${valeur}</b>${jauge != null ? `<div class="jauge"><div style="width:${Math.max(0, Math.min(100, jauge))}%"></div></div>` : ""}</div>`;
}

function blocStats(n) {
  return `<div class="stats">
    ${stat("Population", `${nombre(n.pop, n.pop < 10 ? 1 : 0)} M`)}
    ${stat("PIB", `${nombre(n.pib)} Md$`)}
    ${stat("Trésor", `${nombre(n.tresor, 1)} Md$`)}
    ${stat("Armée", `${nombre(n.armee)} 000`)}
    ${stat("Stabilité", Math.round(n.stabilite), n.stabilite)}
    ${stat("Technologie", Math.round(n.tech), n.tech)}
  </div>`;
}

function ongletNation(n) {
  const actions = Object.entries(J.ACTIONS_INTERIEURES).map(([k, a]) => {
    const c = a.cout(n);
    return `<button data-agir="${k}" ${c > n.tresor ? "disabled" : ""}><span>${a.nom}</span><small>${a.aide}, ${c} Md$</small></button>`;
  }).join("");
  const al = J.allies(etat, n.id).map((id) => etat.nations[id]);
  const en = J.ennemis(etat, n.id).map((id) => etat.nations[id]);
  const occ = etat.provinces.filter((p) => p.owner === n.id && p.occ);
  const prov = J.provincesDe(etat, n.id);
  return `<div class="entete"><span class="pastille" style="background:${n.couleur}"></span><h2>${echapper(n.nom)}</h2></div>
    ${blocStats(n)}
    <h3>Gouverner</h3>
    <div class="actions">${actions}</div>
    ${blocOrganisations(n)}
    ${en.length ? `<h3>En guerre contre</h3><ul class="liste">${en.map((x) => ligneNation(x, `<span class="tag guerre">guerre</span>`)).join("")}</ul>` : ""}
    ${occ.length ? `<h3>Territoires occupés par l'ennemi</h3><ul class="liste">${occ.map((p) => `<li data-province="${p.i}">${echapper(p.nom)} <span class="tag guerre">${p.occ.niveau} % ${echapper(etat.nations[p.occ.par]?.nom)}</span></li>`).join("")}</ul>` : ""}
    <h3>Alliés</h3>
    ${al.length ? `<p class="petit">${al.map((x) => echapper(x.nom)).join(", ")}. Parle-leur dans l'onglet « Alliés ».</p>` : `<p class="petit">Aucun allié. Clique sur un pays pour lui proposer une alliance.</p>`}
    ${prov.length > 1 ? `<h3>Territoires (${prov.length})</h3>
    <ul class="liste">${prov.filter((p) => p.nom !== n.nom).map((p) => `<li data-province="${p.i}">${echapper(p.nom)}${p.origine && J.nomFr(p.origine) !== n.nom ? ` <span class="tag">conquis</span>` : ""}</li>`).join("")}</ul>` : ""}`;
}

// ---------- mode « Diriger une organisation » ----------
function fenetrePatron() {
  const cartes = Object.entries(P.METIERS).map(([k, m], i) => `<label class="type-org">
      <input type="radio" name="type" value="${k}" ${i === 0 ? "checked" : ""}>
      <span><b>${m.nom}</b><small>${m.aide}</small>${m.pouvoir ? `<em>Peut prendre le pouvoir : ${m.pouvoir.toLowerCase()}</em>` : ""}</span>
    </label>`).join("");
  ouvrir(`<h2>Diriger une organisation</h2>
    <p class="petit">Tu ne diriges aucun pays : tu commences avec 25 Md$ et tu t'implantes où tu veux dans le monde.</p>
    <form id="f-patron">
      <div class="types-org">${cartes}</div>
      <label class="champ">Nom (facultatif)
        <input type="text" name="nom" maxlength="50" placeholder="Laisse vide pour un nom au hasard" autocomplete="off">
      </label>
      <div class="pied"><button type="button" data-fermer>Annuler</button><button class="principal">Commencer</button></div>
    </form>`);
  $("#f-patron").onsubmit = (e) => {
    e.preventDefault();
    P.creerPatron(etat, e.target.type.value, e.target.nom.value);
    fermer();
    choixPays = false;
    $("#bandeau").hidden = true;
    onglet = "nation";
    mode = "relations";
    sauver("auto");
    rafraichir();
  };
}

function ongletPatron() {
  const pa = etat.patron, m = P.METIERS[pa.type];
  const lignes = pa.filiales.slice().sort((a, b) => b.niveau - a.niveau).map((f) => {
    const h = etat.nations[f.pays], c = P.coutDevelopper(etat, f);
    const tient = pa.controle.includes(f.pays);
    const pouvoir = m.pouvoir && !tient && f.niveau >= 3
      ? `<button data-fil-pouvoir="${f.id}" class="guerre" title="${m.pouvoir} : ${Math.round(P.chancePouvoir(etat, f) * 100)} % de chances">${Math.round(P.chancePouvoir(etat, f) * 100)} %</button>` : "";
    return `<li class="org"><div><b>${echapper(h?.nom ?? "?")}</b><small>${m.filiale} niveau ${f.niveau}, ${nombre(P.revenuFiliale(etat, f), 2)} Md$/mois${tient ? ", pays contrôlé" : ""}</small></div>
      ${pouvoir}<button data-fil-dev="${f.id}" ${c > pa.argent ? "disabled" : ""} title="Développer : ${c} Md$">+ ${c} Md$</button>
      <button data-fil-fin="${f.id}" class="discret" title="Quitter ce pays" aria-label="Quitter ${echapper(h?.nom ?? "")}">\u2715</button></li>`;
  }).join("");
  return `<div class="entete"><span class="pastille" style="background:#c08a4a"></span><h2>${echapper(pa.nom)}</h2></div>
    <p class="sous">${m.nom}, sans pays d'attache</p>
    <div class="stats">
      ${stat("Argent", `${nombre(pa.argent, 1)} Md$`)}
      ${stat("Revenu", `${nombre(P.revenuMensuel(etat), 2)} Md$/mois`)}
      ${stat("Réputation", Math.round(pa.reputation), pa.reputation)}
    </div>
    <p class="petit">${m.aide}</p>
    <h3>Implantations${pa.filiales.length ? ` (${pa.filiales.length})` : ""}</h3>
    ${pa.filiales.length ? `<ul class="orgs">${lignes}</ul>` : `<p class="petit">Aucune pour l'instant. Ouvre ta première ${m.filiale} : clique sur un pays de la carte ou utilise le bouton ci-dessous.</p>`}
    <button class="principal" data-fil-ouvrir="" style="width:100%">Ouvrir une ${m.filiale}</button>
    ${m.pouvoir ? `<p class="petit">Au niveau 3 dans un pays, le bouton rouge tente « ${m.pouvoir} ». Un pays contrôlé te verse une part de ses richesses chaque mois.</p>` : ""}
    ${pa.controle.length ? `<h3>Pays contrôlés</h3><ul class="liste">${pa.controle.map((id) => ligneNation(etat.nations[id])).join("")}</ul>` : ""}`;
}

function fenetreFiliale() {
  const pa = etat.patron, m = P.METIERS[pa.type];
  const libres = Object.values(etat.nations).filter((x) => x.vivante && !pa.filiales.some((f) => f.pays === x.id)).sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
  ouvrir(`<h2>Ouvrir une ${m.filiale}</h2>
    <form id="f-filiale">
      <label class="champ">Dans quel pays ?
        <select name="pays">${libres.map((x) => `<option value="${echapper(x.id)}">${echapper(x.nom)} (${P.coutFiliale(etat, x.id)} Md$)</option>`).join("")}</select>
      </label>
      <p class="petit">Tu as ${nombre(pa.argent, 1)} Md$. Les grands pays coûtent plus cher mais rapportent davantage.</p>
      <div class="pied"><button type="button" data-fermer>Annuler</button><button class="principal">Ouvrir</button></div>
    </form>`);
  $("#f-filiale").onsubmit = (e) => {
    e.preventDefault();
    const r = P.ouvrirFiliale(etat, e.target.pays.value);
    toast(r.msg, !r.ok);
    if (r.ok) { fermer(); rafraichir(); }
  };
}

function fichePatron(id) {
  const pa = etat.patron, m = P.METIERS[pa.type];
  const f = pa.filiales.find((x) => x.id && x.pays === id);
  const tient = pa.controle.includes(id);
  let html = tient ? `<p><span class="tag allie">contrôlé par ${echapper(pa.nom)}</span></p>` : "";
  const ens = J.ennemis(etat, id).map((e) => etat.nations[e]?.nom);
  if (ens.length) html += `<p class="petit">En guerre contre : ${ens.map(echapper).join(", ")}</p>`;
  if (f) {
    const c = P.coutDevelopper(etat, f);
    html += `<h3>Ta ${m.filiale}</h3><p class="petit">Niveau ${f.niveau}, rapporte ${nombre(P.revenuFiliale(etat, f), 2)} Md$ par mois.</p>
      <div class="actions"><button data-fil-dev="${f.id}" ${c > pa.argent ? "disabled" : ""}><span>Développer</span><small>${c} Md$</small></button>
      ${m.pouvoir && !tient && f.niveau >= 3 ? `<button data-fil-pouvoir="${f.id}" class="guerre"><span>${m.pouvoir}</span><small>chance ≈ ${Math.round(P.chancePouvoir(etat, f) * 100)} %</small></button>` : ""}
      <button data-fil-fin="${f.id}"><span>Quitter le pays</span><small>l'argent investi est perdu</small></button></div>`;
  } else {
    const c = P.coutFiliale(etat, id);
    html += `<button class="principal" data-fil-ouvrir="${echapper(id)}" ${c > pa.argent ? "disabled" : ""} style="width:100%">Ouvrir une ${m.filiale} ici (${c} Md$)</button>`;
  }
  return html;
}

async function finDuTourPatron() {
  occupe = true;
  const b = $("#b-tour");
  b.disabled = true;
  b.innerHTML = `<span class="attente"></span>Le temps passe…`;
  const ordres = $("#ordres").value.trim();
  const mois = +$("#pas").value;
  try {
    const messagesOrdres = ordres ? P.ordresPatron(etat, ordres) : [];
    const actions = [...etat.actionsDuTour];
    const avant = { argent: etat.patron.argent };
    const evts = J.avancer(etat, geo, mois, ordres);
    const d = $("#date");
    d.classList.remove("tourne"); void d.offsetWidth; d.classList.add("tourne");
    if (IA.active()) {
      b.innerHTML = `<span class="attente"></span>Le monde réagit…`;
      try { evts.unshift(...await IA.reactionsMonde(etat, evts, actions, ordres)); }
      catch (err) { avertirIA(err); }
    }
    let { titre, recit } = P.chroniquePatron(etat, evts, actions, avant);
    let auteur = null;
    if (IA.active()) {
      b.innerHTML = `<span class="attente"></span>Le chroniqueur écrit…`;
      try { ({ titre, recit } = await IA.chroniquePatron(etat, evts, actions, ordres, recit)); auteur = IA.derniereIA(); }
      catch (err) { avertirIA(err); }
    }
    J.noter(etat, titre, recit, "recit", []);
    if (ordres) $("#ordres").value = "";
    sauver("auto");
    fenetreRecit(titre, recit, evts, messagesOrdres, auteur);
  } finally {
    occupe = false;
    b.disabled = false;
    b.textContent = "Fin du tour";
    rafraichir();
  }
}

// ---------- organisations ----------
function blocOrganisations(n) {
  const l = etat.organisations || [];
  const lignes = l.map((o) => {
    const t = O.TYPES_ORG[o.type], c = O.coutDevelopper(n, o);
    const ou = o.pays === n.id ? "chez toi" : `en ${echapper(etat.nations[o.pays]?.nom ?? "?")}`;
    return `<li class="org"><div><b>${echapper(o.nom)}</b><small>${t.nom}, niveau ${o.niveau}, ${ou}</small></div>
      <button data-org-dev="${o.id}" ${c > n.tresor ? "disabled" : ""} title="Développer : ${c} Md$">+ ${c} Md$</button>
      <button data-org-fin="${o.id}" class="discret" title="Dissoudre" aria-label="Dissoudre ${echapper(o.nom)}">✕</button></li>`;
  }).join("");
  return `<h3>Organisations${l.length ? ` (${l.length})` : ""}</h3>
    ${l.length ? `<ul class="orgs">${lignes}</ul>` : `<p class="petit">Fonde une entreprise, une milice, un parti, un média, une université, un réseau d'espions ou une ONG, chez toi ou à l'étranger.</p>`}
    <button class="secondaire" data-org-creer="" style="width:100%">Fonder une organisation</button>`;
}

function fenetreOrganisation(pays) {
  const n = etat.nations[etat.joueur];
  const pays0 = etat.nations[pays]?.vivante ? pays : n.id;
  const autres = Object.values(etat.nations).filter((x) => x.vivante && x.id !== n.id).sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
  const cartes = Object.entries(O.TYPES_ORG).map(([k, t], i) => `<label class="type-org">
      <input type="radio" name="type" value="${k}" ${i === 0 ? "checked" : ""}>
      <span><b>${t.nom}</b><small>${t.aide}</small><em>${O.coutCreation(n, k)} Md$${t.risque ? ", risque d'être démasqué" : ""}</em></span>
    </label>`).join("");
  ouvrir(`<h2>Fonder une organisation</h2>
    <form id="f-org">
      <div class="types-org">${cartes}</div>
      <label class="champ">Où ?
        <select name="pays"><option value="${echapper(n.id)}">Chez toi (${echapper(n.nom)})</option>${autres.map((x) => `<option value="${echapper(x.id)}" ${x.id === pays0 ? "selected" : ""}>${echapper(x.nom)}</option>`).join("")}</select>
      </label>
      <label class="champ">Nom (facultatif)
        <input type="text" name="nom" maxlength="50" placeholder="Laisse vide pour un nom au hasard" autocomplete="off">
      </label>
      <p class="petit">Trésor disponible : ${nombre(n.tresor, 1)} Md$. Chaque organisation coûte un peu d'entretien par mois, sauf l'entreprise qui rapporte.</p>
      <div class="pied"><button type="button" data-fermer>Annuler</button><button class="principal">Fonder</button></div>
    </form>`);
  $("#f-org").onsubmit = (e) => {
    e.preventDefault();
    const f = e.target;
    const r = O.creerOrganisation(etat, f.type.value, f.pays.value, f.nom.value);
    toast(r.msg, !r.ok);
    if (r.ok) { fermer(); onglet = "nation"; rafraichir(); }
  };
}

function fiche(id, pourChoisir) {
  const n = etat.nations[id];
  if (!n) return "";
  const p = etat.provinces[selection];
  const moi = etat.joueur;
  const regime = [];
  if (moi && id !== moi) {
    const r = J.rel(etat, moi, id);
    regime.push(`Relations : <b>${r > 0 ? "+" : ""}${r}</b>`);
  }
  let html = `<div class="entete"><span class="pastille" style="background:${n.couleur}"></span><h2>${echapper(n.nom)}</h2></div>
    ${p && p.nom !== n.nom ? `<p class="sous">Province : ${echapper(p.nom)}${p.occ ? ` · occupée à ${p.occ.niveau} % par ${echapper(etat.nations[p.occ.par]?.nom)}` : ""}</p>` : ""}
    ${regime.length ? `<p class="sous">${regime.join(" · ")}</p>` : ""}
    ${blocStats(n)}`;
  if (pourChoisir) return html + `<button class="principal" data-choisir="${echapper(id)}" style="width:100%">Diriger ${echapper(n.nom)}</button>`;
  if (etat.patron) return html + fichePatron(id);
  if (id === moi) {
    if (p?.occ && J.enGuerre(etat, moi, p.occ.par)) html += `<button class="principal" data-attaquer="${p.i}" style="width:100%">Contre-attaquer en ${echapper(p.nom)}</button>`;
    return html + `<p class="petit">C'est ton pays. Gère-le dans l'onglet « Mon pays ».</p>`;
  }
  const guerre = J.enGuerre(etat, moi, id), allie = J.sontAllies(etat, moi, id);
  const desactive = "";
  const enGuerreTags = J.ennemis(etat, id).map((e) => etat.nations[e].nom);
  if (guerre || allie || enGuerreTags.length) html += `<p>${guerre ? `<span class="tag guerre">en guerre contre toi</span> ` : ""}${allie ? `<span class="tag allie">ton allié</span> ` : ""}${enGuerreTags.length ? `<span class="petit">En guerre contre : ${enGuerreTags.map(echapper).join(", ")}</span>` : ""}</p>`;
  html += `<h3>Diplomatie</h3><div class="actions">`;
  if (guerre) {
    const terre = J.estFrontiere(etat, geo, p.i, moi);
    html += `<button data-attaquer="${p.i}" class="guerre" ${desactive}><span>Attaquer ${echapper(p.nom)}</span><small>${terre ? "par la frontière" : "débarquement (plus risqué)"}</small></button>
      ${(etat.offresPaix?.[id] ?? -9) >= etat.tour - 1 ? `<button data-proposer="paix" class="principal"><span>Accepter sa demande de paix</span><small>signée à coup sûr</small></button>` : `<button data-proposer="paix" ${desactive}><span>Proposer la paix</span><small>chance ≈ ${Math.round(J.chancePaix(etat, moi, id) * 100)} %</small></button>`}`;
  } else {
    html += allie
      ? `<button data-proposer="rompre" ${desactive}><span>Rompre l'alliance</span><small>relations −25</small></button>`
      : `<button data-proposer="alliance" ${desactive}><span>Proposer une alliance</span><small>défense mutuelle</small></button>`;
    html += `<button data-proposer="commerce" ${desactive}><span>Accord commercial</span><small>+PIB pour les deux</small></button>
      <button data-proposer="aide" ${desactive}><span>Envoyer une aide</span><small>10 % de ton trésor</small></button>
      <button data-proposer="sanctions" ${desactive}><span>Sanctions</span><small>affaiblit son économie</small></button>
      <button data-proposer="guerre" class="guerre" ${desactive}><span>Déclarer la guerre</span><small>ses alliés peuvent réagir</small></button>`;
  }
  html += `</div>`;
  html += `<button class="secondaire" data-org-creer="${echapper(id)}" style="width:100%;margin-top:.5rem">Fonder une organisation en ${echapper(n.nom)}</button>`;
  // Discussion
  const fil = etat.discussions[id] || [];
  html += `<h3>Discuter avec ${echapper(n.nom)} </h3>
    <div class="chat">
      <div class="bulles">${fil.map((m) => `<div class="bulle ${m.de === "moi" ? "moi" : "eux"}">${echapper(m.texte)}</div>`).join("") || `<p class="petit">Négocie un traité, menace, demande une province, propose un échange…</p>`}</div>
      <form class="chat-ligne" data-chat="${echapper(id)}"><input type="text" name="m" placeholder="Propose la paix, une alliance, du commerce…" autocomplete="off"><button>Envoyer</button></form>
    </div>`;
  return html;
}

function journal() {
  const choix = `<div class="vues-journal" role="tablist">
      <button data-jvue="resume" class="${journalVue === "resume" ? "actif" : ""}">Résumé des tours</button>
      <button data-jvue="tout" class="${journalVue === "tout" ? "actif" : ""}">Tous les événements</button>
    </div>`;
  if (journalVue === "resume") return choix + resumesTours();
  if (!etat.journal.length) return choix + `<p class="petit">Rien encore.</p>`;
  return choix + `<ul class="journal">${etat.journal.slice(0, 150).map((j) =>
    `<li class="${j.type}"><small>${echapper(j.date)}</small><strong>${echapper(j.titre)}</strong>${j.texte ? `<p>${echapper(j.texte)}</p>` : ""}</li>`).join("")}</ul>`;
}

function resumesTours() {
  const l = etat.resumes || [];
  if (!l.length) return `<p class="petit">Le résumé apparaît après ton premier tour : tes décisions d'un côté, celles des autres pays de l'autre.</p>`;
  const icone = { 3: "guerre", 2: "diplo", 1: "" };
  return l.map((r) => {
    const periode = r.debut === r.fin ? r.debut : `${r.debut} → ${r.fin}`;
    const moi = r.moi.length ? `<ul class="decisions">${r.moi.map((x) => `<li>${echapper(x)}</li>`).join("")}</ul>` : `<p class="petit">Aucune décision.</p>`;
    const monde = r.monde.length
      ? `<ul class="decisions">${r.monde.map((d) => `<li class="${icone[d.poids] || ""}"><b data-voir="${echapper(d.id)}">${echapper(d.nom)}</b> ${echapper(d.texte)}</li>`).join("")}</ul>`
      : `<p class="petit">Les autres pays n'ont rien décidé d'important.</p>`;
    return `<section class="resume-tour">
      <header><strong>Tour ${r.tour}</strong><small>${echapper(periode)}</small></header>
      <h4>${r.qui ? `Tes décisions (${echapper(r.qui)})` : "Tes décisions"}</h4>
      ${r.ordres ? `<p class="ordres-cites">« ${echapper(r.ordres)} »</p>` : ""}
      ${moi}
      <h4>Les autres pays</h4>
      ${monde}
    </section>`;
  }).join("");
}

function finDePartie() {
  return `<h2>Ton pays a disparu</h2><p>Les livres d'histoire se souviendront de toi. Tu peux continuer en choisissant un autre pays.</p>
    <button class="principal" id="b-autre-pays">Choisir un autre pays</button>`;
}

// ---------- événements de l'interface ----------
function brancherJeu() {
  $("#onglets").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) { onglet = b.dataset.onglet; rafraichir(); } });
  $("#modes").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) { mode = b.dataset.mode; rafraichir(); } });
  $("#b-tour").onclick = finDuTour;
  $("#b-sauver").onclick = () => fenetreSauvegardes(true);
  $("#b-menu").onclick = () => { sauver("auto"); location.reload(); };
  $("#b-nouvelle-jeu").onclick = () => {
    if (!confirm("Commencer une nouvelle partie ? Ta partie actuelle est gardée dans les sauvegardes (« Partie précédente »).")) return;
    if (etat?.joueur) sauver("Partie précédente");
    location.hash = "nouvelle";
    location.reload();
  };
  $("#fichier").onchange = importer;
  $("#contenu-onglet").addEventListener("click", (e) => {
    const t = e.target.closest("[data-agir],[data-proposer],[data-attaquer],[data-choisir],[data-voir],[data-province],[data-question],[data-ia],[data-org-creer],[data-org-dev],[data-org-fin],[data-patron],[data-fil-ouvrir],[data-fil-dev],[data-fil-fin],[data-fil-pouvoir],[data-jvue],#b-autre-pays");
    if (!t) return;
    if (t.dataset.ia != null) return fenetreIA();
    if (t.dataset.orgCreer != null) return fenetreOrganisation(t.dataset.orgCreer || etat.joueur);
    if (t.dataset.patron != null) return fenetrePatron();
    if (t.dataset.jvue) { journalVue = t.dataset.jvue; rafraichir(); return; }
    if (t.dataset.filOuvrir != null) {
      if (!t.dataset.filOuvrir) return fenetreFiliale();
      const r = P.ouvrirFiliale(etat, t.dataset.filOuvrir); toast(r.msg, !r.ok); rafraichir(); return;
    }
    if (t.dataset.filDev || t.dataset.filFin || t.dataset.filPouvoir) {
      if (t.dataset.filFin && !confirm("Quitter ce pays ? L'argent investi est perdu.")) return;
      if (t.dataset.filPouvoir && !confirm("Tenter de prendre le pouvoir ? En cas d'échec, tu peux perdre ton implantation.")) return;
      const r = t.dataset.filDev ? P.developperFiliale(etat, t.dataset.filDev) : t.dataset.filFin ? P.fermerFiliale(etat, t.dataset.filFin) : P.prendrePouvoir(etat, t.dataset.filPouvoir);
      toast(r.msg, !r.ok); rafraichir(); return;
    }
    if (t.dataset.orgDev || t.dataset.orgFin) {
      if (t.dataset.orgFin && !confirm("Dissoudre cette organisation ? L'argent investi est perdu.")) return;
      const r = t.dataset.orgDev ? O.developper(etat, t.dataset.orgDev) : O.dissoudre(etat, t.dataset.orgFin);
      toast(r.msg, !r.ok); rafraichir(); return;
    }
    if (t.dataset.question) { if (!occupe) demanderConseiller(t.dataset.question); return; }
    if (t.id === "b-autre-pays") { etat.joueur = null; lancer(etat); return; }
    if (t.dataset.choisir) return choisirPays(t.dataset.choisir);
    if (t.dataset.voir) {
      const pr = J.provincesDe(etat, t.dataset.voir).sort((a, b) => geo[b.i].km2 - geo[a.i].km2)[0];
      if (pr) { selection = pr.i; onglet = "fiche"; carte.centrerSur(coeur(t.dataset.voir)); rafraichir(); }
      return;
    }
    if (t.dataset.province) { selection = +t.dataset.province; onglet = "fiche"; carte.centrerSur([selection]); rafraichir(); return; }
    let r;
    if (t.dataset.agir) r = J.agirInterieur(etat, t.dataset.agir);
    else if (t.dataset.proposer) {
      const cible = etat.provinces[selection].owner;
      if (t.dataset.proposer === "guerre" && !confirm(`Déclarer la guerre à ${etat.nations[cible].nom} ?`)) return;
      r = J.proposer(etat, t.dataset.proposer, cible);
      if (r.ok || t.dataset.proposer !== "sanctions") J.noter(etat, r.msg, "", "moi", [etat.joueur, cible]);
    } else if (t.dataset.attaquer) {
      r = J.attaquer(etat, geo, etat.joueur, +t.dataset.attaquer, true);
      J.noter(etat, r.ok ? "Victoire" : "Revers militaire", r.msg, "guerre", [etat.joueur]);
    }
    if (r) toast(r.msg, !r.ok);
    rafraichir();
  });
  $("#contenu-onglet").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target.closest("[data-chat],[data-conseil],[data-allies]");
    if (!f) return;
    const msg = f.m.value.trim();
    if (!msg || occupe) return;
    if (f.dataset.chat) await envoyerMessage(f.dataset.chat, msg);
    else if (f.dataset.conseil != null) await demanderConseiller(msg);
    else await parlerAuxAllies(msg);
  });
}

async function envoyerMessage(id, msg) {
  const fil = (etat.discussions[id] ||= []);
  fil.push({ de: "moi", texte: msg });
  occupe = true;
  rafraichir();
  const bulles = $(".bulles");
  bulles?.insertAdjacentHTML("beforeend", `<div class="bulle eux"><span class="attente"></span>…</div>`);
  if (bulles) bulles.scrollTop = bulles.scrollHeight;
  try {
    let r = null;
    if (IA.active()) {
      try { r = await IA.repondre(etat, id, msg); }
      catch (err) { avertirIA(err); }
    }
    if (!r) {
      await new Promise((ok) => setTimeout(ok, 500 + Math.random() * 700));
      r = Conteur.repondre(etat, id, msg);
    }
    fil.push({ de: "eux", texte: r.reponse || "…" });
    if (Number.isFinite(r.relation)) J.changerRel(etat, etat.joueur, id, Math.max(-15, Math.min(15, r.relation)));
    if (r.accord?.type) appliquerAccord(id, r.accord);
    if (fil.length > 40) fil.splice(0, fil.length - 40);
  } catch (err) {
    fil.pop();
    toast("Pas de réponse : " + err.message, true);
  }
  occupe = false;
  rafraichir();
}

function appliquerAccord(id, a) {
  const moi = etat.joueur, n = etat.nations[id];
  (etat.accordsDuTour ||= {})[id] = etat.tour; // un seul accord par pays et par tour
  const effets = {};
  if (a.type === "alliance") effets.alliances = [{ a: moi, b: id }];
  else if (a.type === "paix") effets.paix = [{ a: moi, b: id }];
  else if (a.type === "guerre") effets.guerres = [{ agresseur: id, cible: moi, raison: a.detail }];
  else if (a.type === "cession" && a.province && a.vers) effets.cessions = [{ province: a.province, vers: a.vers }];
  else if (a.type === "aide" && a.montant) {
    const m = Math.max(0, Math.min(Number(a.montant) || 0, Math.max(n.tresor, 0) * 0.5));
    n.tresor -= m; etat.nations[moi].tresor += m;
    toast(`${n.nom} vous verse ${nombre(m, 1)} Md$.`);
  } else if (a.type === "commerce") {
    for (const x of [moi, id]) for (const p of J.provincesDe(etat, x)) p.pib *= 1.006;
  }
  J.appliquerEffets(etat, effets);
  J.noter(etat, `Accord avec ${n.nom} : ${a.type}`, a.detail || "", "diplo", [moi, id]);
  toast(`Accord conclu avec ${n.nom} (${a.type}).`);
}

// ---------- fin du tour ----------
async function finDuTour() {
  if (occupe || (!etat.joueur && !etat.patron)) return;
  if (etat.patron) return finDuTourPatron();
  occupe = true;
  const b = $("#b-tour");
  b.disabled = true;
  b.innerHTML = `<span class="attente"></span>Le temps passe…`;
  const ordres = $("#ordres").value.trim();
  const mois = +$("#pas").value;
  try {
    let messagesOrdres = [];
    if (ordres && IA.active()) {
      b.innerHTML = `<span class="attente"></span>Tes ministres lisent tes ordres…`;
      try {
        const { actions: liste, commentaire } = await IA.comprendreOrdres(etat, geo, ordres);
        messagesOrdres = J.ordresStructures(etat, liste);
        if (commentaire) messagesOrdres.unshift(commentaire);
      } catch (err) { avertirIA(err); messagesOrdres = J.ordresLocaux(etat, ordres); }
    } else if (ordres) messagesOrdres = J.ordresLocaux(etat, ordres);
    const actions = [...etat.actionsDuTour];
    const moi = etat.nations[etat.joueur];
    const avant = { pib: moi.pib, stabilite: moi.stabilite };
    b.innerHTML = `<span class="attente"></span>Le temps passe…`;
    const evts = J.avancer(etat, geo, mois, ordres);
    const d = $("#date");
    d.classList.remove("tourne"); void d.offsetWidth; d.classList.add("tourne");
    if (IA.active()) {
      b.innerHTML = `<span class="attente"></span>Le monde réagit…`;
      try { evts.unshift(...await IA.reactionsMonde(etat, evts, actions, ordres)); }
      catch (err) { avertirIA(err); }
    }
    let { titre, recit } = Conteur.chronique(etat, evts, actions, messagesOrdres, avant);
    let auteur = null;
    if (IA.active() && etat.nations[etat.joueur]?.vivante) {
      b.innerHTML = `<span class="attente"></span>Le chroniqueur écrit…`;
      try { ({ titre, recit } = await IA.chronique(etat, evts, actions, ordres, recit)); auteur = IA.derniereIA(); }
      catch (err) { avertirIA(err); }
    }
    J.noter(etat, titre, recit, "recit", [etat.joueur]);
    if (ordres) $("#ordres").value = "";
    sauver("auto");
    fenetreRecit(titre, recit, evts, ordres && IA.active() ? messagesOrdres : [], auteur);
  } finally {
    occupe = false;
    b.disabled = false;
    b.textContent = "Fin du tour";
    rafraichir();
  }
}

// ---------- fenêtres ----------
function ouvrir(html) { $("#modal").innerHTML = html; $("#fond-modal").hidden = false; }
function fermer() { $("#fond-modal").hidden = true; }
$("#fond-modal").addEventListener("click", (e) => { if (e.target.id === "fond-modal" || e.target.closest("[data-fermer]")) fermer(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") fermer(); });

function fenetreRecit(titre, recit, evts = [], ordres = [], auteur = null) {
  ouvrir(`<h2>${echapper(titre)}</h2>
    ${ordres.length ? `<h3>Tes ordres</h3><ul>${ordres.map((m) => `<li>${echapper(m)}</li>`).join("")}</ul>` : ""}
    <p class="recit">${echapper(recit)}</p>
    ${auteur ? `<p class="petit">Récit écrit par l'IA ${echapper(auteur)}.</p>` : ""}
    ${evts.length ? `<h3>Dans le monde</h3><ul>${evts.slice(0, 12).map((e) => `<li><b>${echapper(e.titre)}</b> — ${echapper(e.texte)}</li>`).join("")}</ul>` : ""}
    <div class="pied"><button class="principal" data-fermer>Continuer</button></div>`);
}

// ---------- sauvegardes ----------
function sauvegardes() { try { return JSON.parse(localStorage.getItem(CLE_SAUVEGARDES) || "{}"); } catch { return {}; } }
function sauver(nom) {
  if (!etat) return;
  const s = sauvegardes();
  s[nom] = { ...etat, _quand: new Date().toISOString() };
  try { localStorage.setItem(CLE_SAUVEGARDES, JSON.stringify(s)); }
  catch { toast("Mémoire du navigateur pleine : supprime une ancienne sauvegarde.", true); }
}
function charger(e) {
  if (!e || e.version !== 2 || !Array.isArray(e.provinces) || e.provinces.length !== geo.length) return toast("Sauvegarde incompatible.", true);
  delete e._quand;
  for (const sc of SCENARIOS) for (const f of sc.fusions || []) if (e.nations[f.id]) e.nations[f.id].couleurFixe = true;
  J.colorierAtlas(e, geo);
  lancer(e);
}

function fenetreSauvegardes(enJeu = false) {
  const s = sauvegardes();
  const lignes = Object.entries(s).sort((a, b) => (b[1]._quand || "").localeCompare(a[1]._quand || "")).map(([nom, e]) =>
    `<li><span><b>${nom === "auto" ? "Sauvegarde automatique" : echapper(nom)}</b><br><small>${echapper(e.nations?.[e.joueur]?.nom || "pays non choisi")} · ${echapper(J.dateTexte(e))}</small></span>
      <button data-charger="${echapper(nom)}">Charger</button>${nom !== "auto" ? `<button class="danger" data-suppr="${echapper(nom)}">✕</button>` : ""}</li>`).join("");
  ouvrir(`<h2>Sauvegardes</h2>
    ${enJeu === true ? `<div class="champ"><label for="s-nom">Nouvelle sauvegarde</label><div class="chat-ligne"><input type="text" id="s-nom" value="${echapper((etat.nations[etat.joueur]?.nom || "Partie") + " " + J.dateTexte(etat))}"><button class="principal" id="s-ok">Sauver</button></div></div>` : ""}
    ${lignes ? `<ul class="sauvegardes">${lignes}</ul>` : `<p class="petit">Aucune sauvegarde dans ce navigateur.</p>`}
    <div class="pied">
      ${enJeu === true ? `<button id="s-export">Télécharger la partie (.json)</button>` : ""}
      <button id="s-import">Ouvrir un fichier…</button>
      <button data-fermer>Fermer</button>
    </div>`);
  $("#modal").onclick = (e) => {
    const c = e.target.closest("[data-charger]"), d = e.target.closest("[data-suppr]");
    if (c) { fermer(); charger(structuredClone(sauvegardes()[c.dataset.charger])); }
    if (d && confirm("Supprimer cette sauvegarde ?")) { const s2 = sauvegardes(); delete s2[d.dataset.suppr]; localStorage.setItem(CLE_SAUVEGARDES, JSON.stringify(s2)); fenetreSauvegardes(enJeu); }
  };
  const ok = $("#s-ok");
  if (ok) ok.onclick = () => { const nom = $("#s-nom").value.trim() || "Partie"; sauver(nom); toast("Partie sauvegardée."); fenetreSauvegardes(true); };
  const ex = $("#s-export");
  if (ex) ex.onclick = () => {
    const blob = new Blob([JSON.stringify(etat)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `uchronie-${(etat.nations[etat.joueur]?.nom || "partie").replace(/\W+/g, "-")}-${etat.annee}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  $("#s-import").onclick = () => $("#fichier").click();
}

async function importer(e) {
  const f = e.target.files[0];
  e.target.value = "";
  if (!f) return;
  try { fermer(); charger(JSON.parse(await f.text())); }
  catch { toast("Ce fichier n'est pas une sauvegarde d'Uchronie.", true); }
}

// ---------- intelligence artificielle ----------
function etiquetteIA() {}

// Fait défiler l'accueil jusqu'à la liste des mondes.
function montrerMondes() {
  const t = $("#titre-mondes");
  t.scrollIntoView({ behavior: "smooth", block: "start" });
  t.focus({ preventScroll: true });
}

let dernierAvertissement = 0;
function avertirIA(err) {
  if (Date.now() - dernierAvertissement < 60000) return; // pas plus d'un message par minute
  dernierAvertissement = Date.now();
  toast(`L'IA ne répond pas (${err.message}). Le conteur intégré prend le relais.`, true);
}

function fenetreIA() {
  const c = IA.cles();
  ouvrir(`<h2>Intelligence artificielle</h2>
    <p>Avec l'IA de Syrius, les pays et tes alliés te répondent vraiment, ton conseiller analyse la situation, tes ordres écrits sont compris et chaque tour est raconté. Syrius utilise toutes ses IA gratuites (Groq, OpenRouter, Mistral, Gemini…) sans jamais montrer leurs clés.</p>
    <form id="f-ia">
      <div class="champ">
        <label for="ia-syrius">Clé « site » de Syrius</label>
        <div class="chat-ligne"><input type="password" id="ia-syrius" name="syrius" value="${echapper(c.syrius || "")}" autocomplete="off" spellcheck="false" placeholder="sk_syr_…"><button type="button" id="ia-tester">Tester</button></div>
        <small class="petit" id="etat-syrius">${c.syrius ? "Clé enregistrée." : ""}</small>
      </div>
      <p class="petit">La clé reste dans ce navigateur, sur ce PC. Sans IA, ou si Syrius est à sa limite du jour, le conteur intégré prend le relais.</p>
      <div class="pied"><button type="button" data-fermer>Fermer</button><button class="principal">Enregistrer</button></div>
    </form>`);
  $("#f-ia").onsubmit = (e) => {
    e.preventDefault();
    IA.enregistrerCleSyrius($("#ia-syrius").value);
    etiquetteIA();
    fermer();
    toast(IA.active() ? "IA activée." : "IA désactivée : le conteur intégré reprend la main.");
    rafraichir();
  };
  $("#ia-tester").onclick = async () => {
    const cle = $("#ia-syrius").value.trim(), etatCle = $("#etat-syrius");
    if (!cle) { etatCle.textContent = "Colle d'abord la clé."; return; }
    etatCle.textContent = "Test en cours…";
    try { await IA.tester(cle); etatCle.textContent = "✓ La clé marche."; }
    catch (err) { etatCle.textContent = `✗ ${err.message}`; }
  };
}

function toast(msg, erreur = false) {
  const t = document.createElement("div");
  t.className = "toast" + (erreur ? " erreur" : "");
  t.textContent = msg;
  $("#toasts").append(t);
  setTimeout(() => t.remove(), 4200);
}

addEventListener("beforeunload", () => { if (etat?.joueur) sauver("auto"); });
demarrer();
