// Conteur et diplomates intégrés : 100 % gratuits, tout est calculé dans le navigateur.
import * as J from "./jeu.js";

const choisir = (liste) => liste[Math.floor(Math.random() * liste.length)];
const SAISONS = ["L'hiver", "L'hiver", "Le printemps", "Le printemps", "Le printemps", "L'été", "L'été", "L'été", "L'automne", "L'automne", "L'automne", "L'hiver"];

// ---------- chronique de fin de tour ----------
export function chronique(etat, evts, actions, messagesOrdres, avant) {
  const moi = etat.nations[etat.joueur];
  if (!moi?.vivante) return { titre: "La fin d'une nation", recit: "Ton pays a disparu des cartes. Les historiens se disputeront longtemps sur les raisons de sa chute." };
  const paras = [];
  const dPib = moi.pib - avant.pib, dStab = moi.stabilite - avant.stabilite;
  const saison = SAISONS[etat.mois];

  // 1. ambiance générale
  const humeur = moi.stabilite > 75 ? choisir(["règne un calme confiant", "la population regarde l'avenir avec optimisme", "les terrasses sont pleines et les sondages excellents"])
    : moi.stabilite > 50 ? choisir(["la vie suit son cours, entre espoirs et inquiétudes", "le pays avance, sans enthousiasme mais sans drame", "les débats sont vifs mais l'ordre tient"])
    : moi.stabilite > 30 ? choisir(["la colère monte dans les rues", "les grèves se multiplient et le gouvernement vacille", "la défiance envers le pouvoir n'a jamais été aussi forte"])
    : choisir(["le pays est au bord de l'explosion", "l'État peine à se faire obéir hors de la capitale", "des émeutes éclatent chaque semaine"]);
  paras.push(`${saison} ${etat.annee} en ${moi.nom} : ${humeur}.`);

  // 2. ce que le joueur a fait
  // (les ordres écrits sont déjà comptés dans les actions du tour)
  const faits = [...new Set(actions)].map((f) => f.replace(/[.\s]+$/, ""));
  if (faits.length) paras.push(`Le gouvernement a agi : ${faits.join(" ; ")}.`);
  else if (messagesOrdres.length) paras.push(messagesOrdres[0]);

  // 3. économie
  const pct = (dPib / Math.max(avant.pib, 1)) * 100;
  paras.push(pct > 1.2 ? `L'économie s'emballe : le PIB gagne ${pct.toFixed(1)} %. ${choisir(["Les usines tournent à plein.", "Les investisseurs affluent.", "Le chômage recule nettement."])}`
    : pct > 0.2 ? `L'économie progresse doucement (+${pct.toFixed(1)} %).`
    : pct > -0.5 ? "L'économie fait du surplace."
    : `L'économie recule (${pct.toFixed(1)} %). ${choisir(["Les faillites se multiplient.", "Les prix flambent.", "Les jeunes diplômés partent à l'étranger."])}`);
  if (moi.tresor < 0) paras.push("Les caisses de l'État sont vides : la dette inquiète et l'armée commence à manquer de tout.");
  if (Math.abs(dStab) >= 3) paras.push(dStab > 0 ? "Le climat social s'apaise nettement." : "Le climat social se dégrade nettement.");

  // 4. guerres
  const ens = J.ennemis(etat, moi.id);
  if (ens.length) {
    const occ = etat.provinces.filter((p) => p.owner === moi.id && p.occ).length;
    const tient = etat.provinces.filter((p) => p.occ?.par === moi.id).length;
    paras.push(`Sur le front contre ${ens.map((e) => etat.nations[e].nom).join(" et ")}, ${tient > occ ? "tes troupes ont l'avantage" : occ > tient ? "l'ennemi gagne du terrain" : "rien n'est décidé"}. ${choisir(["Les familles attendent des nouvelles.", "Les journaux comptent les victoires et taisent les pertes.", "Les généraux réclament plus de moyens."])}`);
  }

  // 5. le monde
  const autres = evts.filter((e) => !e.titre.includes(moi.nom));
  if (autres.length) paras.push(`Ailleurs dans le monde : ${autres.slice(0, 3).map((e) => e.titre).join(" ; ")}.`);

  const titre = ens.length ? choisir([`La guerre continue`, `Le pays sous les drapeaux`, `Nouvelles du front`])
    : pct > 1.2 ? choisir(["Des années dorées", "La prospérité", "Le grand essor"])
    : moi.stabilite < 35 ? choisir(["Le pays gronde", "Temps de crise", "Colère dans les rues"])
    : choisir([`${saison} ${etat.annee}`, "Le temps des choix", "Un monde en mouvement", "Chronique du royaume des possibles"]);
  return { titre, recit: paras.join("\n\n") };
}

// ---------- diplomates : réponses aux messages du joueur ----------
const TONS = {
  ami: ["Cher ami, ", "Nous vous lisons toujours avec plaisir. ", "Votre message nous honore. "],
  neutre: ["Nous avons bien reçu votre message. ", "Le gouvernement a étudié votre proposition. ", "Merci pour ce message. "],
  hostile: ["Votre audace nous surprend. ", "Nous ne sommes pas dupes. ", "Épargnez-nous vos discours. "],
};

export function repondre(etat, id, message) {
  const moi = etat.joueur, n = etat.nations[id], m = message.toLowerCase();
  const r = J.rel(etat, moi, id);
  const ton = r > 30 ? "ami" : r < -30 ? "hostile" : "neutre";
  const debut = choisir(TONS[ton]);
  etat.accordsDuTour ||= {};
  const dejaAccord = etat.accordsDuTour[id] === etat.tour;
  const guerre = J.enGuerre(etat, moi, id);
  const fort = J.puissance(etat.nations[moi]) > J.puissance(n) * 1.5;

  const a = (texte, relation = 0, accord = null) => ({ reponse: debut + texte, relation, accord });
  if (dejaAccord && /allian|paix|commerc|accord|aide|argent|territoire|province/.test(m))
    return a("Nous avons déjà conclu un accord ce tour-ci. Laissons-le porter ses fruits avant d'aller plus loin.");

  if (/paix|armistice|cessez|trêve/.test(m)) {
    if (!guerre) return a("Nous ne sommes pas en guerre : la paix règne déjà entre nos peuples.", 2);
    return Math.random() < J.chancePaix(etat, moi, id)
      ? a("Assez de sang versé. Nous acceptons de signer la paix.", 10, { type: "paix" })
      : a(choisir(["La paix ? Quand nos armées auront atteint leurs objectifs.", "Pas tant que vos troupes occupent nos terres.", "Nous continuerons le combat."]), -2);
  }
  if (/allian|pacte|défense mutuelle/.test(m)) {
    if (guerre) return a("Une alliance avec ceux qui nous attaquent ? Commencez par signer la paix.", -3);
    if (J.sontAllies(etat, moi, id)) return a("Nous sommes déjà alliés, et fiers de l'être.", 3);
    return r > 40 || (r > 20 && Math.random() < 0.5)
      ? a("Nos destins sont liés. Nous acceptons cette alliance.", 10, { type: "alliance" })
      : a(r < 0 ? "Une alliance ? Il faudra d'abord gagner notre confiance." : "L'idée est intéressante, mais il est trop tôt. Renforçons d'abord nos liens.", 1);
  }
  if (/commerc|échange|accord|marché|exporter|importer/.test(m)) {
    if (guerre) return a("Nous ne commerçons pas avec l'ennemi.", -2);
    return r > -20 && Math.random() < 0.7
      ? a("Un accord commercial profitera à nos deux peuples. Signons.", 6, { type: "commerce" })
      : a("Nos industriels ne sont pas convaincus. Peut-être plus tard.", 0);
  }
  if (/aide|argent|prêt|financ|subvention/.test(m)) {
    if (r > 50 && n.tresor > 5 && Math.random() < 0.6)
      return a("Par amitié, nous vous versons une aide.", 3, { type: "aide", montant: Math.round(n.tresor * 0.1) });
    return a(choisir(["Nos caisses ne sont pas un puits sans fond.", "Nous avons nos propres difficultés.", "Une aide ? Que proposez-vous en échange ?"]), -1);
  }
  if (/territoire|province|céde|rends|donne/.test(m)) {
    const pr = J.provincesDe(etat, id).find((p) => m.includes(p.nom.toLowerCase()) && p.nom !== n.nom);
    if (pr && (fort && r > -10 || r > 70) && Math.random() < 0.35)
      return a(`Après de longues discussions, nous acceptons de vous céder ${pr.nom}.`, -10, { type: "cession", province: pr.nom, vers: moi });
    return a("Notre territoire n'est pas à vendre. N'insistez pas.", -8);
  }
  if (/menace|guerre|envahi|attaqu|ultimatum|détrui/.test(m)) {
    if (fort && r < 10 && Math.random() < 0.3) return a("Vos menaces nous font réfléchir… Nous ferons un geste.", -15, { type: "aide", montant: Math.round(n.tresor * 0.15) });
    if (!fort && r < -40 && Math.random() < 0.25) return a("Vous voulez la guerre ? Vous l'aurez.", -30, { type: "guerre", detail: "Excédé par les menaces, le gouvernement déclare la guerre." });
    return a(choisir(["Nous ne cédons pas aux menaces.", "Prenez garde : notre peuple sait se défendre.", "Ces paroles seront retenues contre vous."]), -12);
  }
  if (/merci|bravo|félicit|ami|respect|salut|bonjour/.test(m))
    return a(choisir(["Les mêmes sentiments nous animent.", "Puissent nos peuples rester proches.", "Nous apprécions ce geste."]), 4);
  return a(choisir(["Pouvez-vous préciser ce que vous proposez ? Paix, alliance, commerce, aide ?", "Nous attendons une proposition concrète.", "Votre message est flou. Que voulez-vous exactement ?"]), 0);
}

// ---------- conseiller (sans IA) ----------
// Analyse la situation avec les règles du jeu et donne 3 à 5 priorités concrètes.
export function conseilHorsLigne(etat, geo) {
  const moi = etat.nations[etat.joueur];
  if (!moi?.vivante) return "Il n'y a plus de pays à conseiller.";
  const points = [];
  const nom = (id) => etat.nations[id].nom;
  const ens = J.ennemis(etat, moi.id);
  for (const e of ens.slice(0, 2)) {
    const rapport = J.puissance(moi) / Math.max(J.puissance(etat.nations[e]), 1);
    const chance = Math.round(J.chancePaix(etat, moi.id, e) * 100);
    points.push(rapport < 0.9
      ? `${nom(e)} est plus fort que nous. Je proposerais la paix (chance ≈ ${chance} %) ou je recruterais avant de contre-attaquer.`
      : `Contre ${nom(e)}, nous avons l'avantage : attaque ses provinces frontalières depuis sa fiche, puis négocie la paix quand l'occupation dépasse 60 %.`);
  }
  if (moi.stabilite < 40) points.push(`La stabilité est basse (${Math.round(moi.stabilite)}). Utilise « Stabiliser » avant qu'une révolte n'éclate.`);
  if (moi.tresor < 0) points.push("Les caisses sont vides : évite de recruter, investis ou démobilise une partie de l'armée.");
  const voisins = J.voisinsDe(etat, geo, moi.id).filter((v) => !ens.includes(v));
  const menace = voisins.filter((v) => J.rel(etat, moi.id, v) < -30).sort((a, b) => J.puissance(etat.nations[b]) - J.puissance(etat.nations[a]))[0];
  if (menace) points.push(`Méfie-toi de ${nom(menace)} (relations ${J.rel(etat, moi.id, menace)}). Garde une armée solide et cherche des alliés autour de lui.`);
  const allies = J.allies(etat, moi.id);
  if (allies.length < 2) {
    const ami = Object.values(etat.nations).filter((n) => n.vivante && n.id !== moi.id && !allies.includes(n.id) && !ens.includes(n.id))
      .sort((a, b) => J.rel(etat, moi.id, b.id) - J.rel(etat, moi.id, a.id))[0];
    if (ami && J.rel(etat, moi.id, ami.id) > 20) points.push(`Nous avons peu d'alliés. ${ami.nom} nous apprécie (relations +${J.rel(etat, moi.id, ami.id)}) : propose-lui une alliance.`);
  }
  if (moi.tech < 55) points.push(`Notre technologie (${Math.round(moi.tech)}) est en retard : une action « Recherche » rendrait l'armée plus efficace.`);
  if (points.length < 3 && moi.tresor > 0) points.push("L'économie est la base de tout : « Investir » augmente le PIB et donc le trésor des prochains tours.");
  points.push(etat.actionsRestantes > 0
    ? `Il te reste ${etat.actionsRestantes} action${etat.actionsRestantes > 1 ? "s" : ""} ce tour-ci.`
    : "Tu as utilisé toutes tes actions : passe au tour suivant.");
  return points.slice(0, 5).map((p) => "• " + p).join("\n");
}

// ---------- conseil des alliés (sans IA) ----------
export function alliesHorsLigne(etat, message) {
  return J.allies(etat, etat.joueur).slice(0, 3).map((id) => {
    const r = repondre(etat, id, message);
    return { id, texte: r.reponse };
  });
}
