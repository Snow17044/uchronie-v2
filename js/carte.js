// Chargement du monde et dessin de la carte sur un canvas (rapide même avec beaucoup de pays).
import * as d3 from "https://cdn.jsdelivr.net/npm/d3@7/+esm";
import * as topojson from "https://cdn.jsdelivr.net/npm/topojson-client@3/+esm";

const URL_MONDE = "https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-50m.json";
const KM2_PAR_STERADIAN = 510072000 / (4 * Math.PI);
const L = 1600, H = 820; // repère de base de la projection

export async function chargerMonde() {
  const rep = await fetch(URL_MONDE);
  if (!rep.ok) throw new Error("Impossible de charger la carte du monde");
  const topo = await rep.json();
  const geoms = topo.objects.countries.geometries;
  const features = topojson.feature(topo, topo.objects.countries).features;
  const voisins = topojson.neighbors(geoms);
  return features.map((f, i) => ({
    i,
    nom: f.properties.name || `Territoire ${i}`,
    feature: f,
    voisins: voisins[i],
    km2: d3.geoArea(f) * KM2_PAR_STERADIAN,
    centre: pointEtiquette(f),
    coeur: plusGrandMorceau(f),
  }));
}

function plusGrandMorceau(f) {
  const g = f.geometry;
  if (!g || g.type !== "MultiPolygon") return f;
  let meilleur = f, aire = -1;
  for (const coords of g.coordinates) {
    const p = { type: "Feature", geometry: { type: "Polygon", coordinates: coords } };
    const a = d3.geoArea(p);
    if (a > aire) { aire = a; meilleur = p; }
  }
  return meilleur;
}

// Centre du plus grand morceau (évite que la France soit étiquetée en Guyane).
function pointEtiquette(f) {
  const g = f.geometry;
  if (!g) return [0, 0];
  if (g.type === "Polygon") return d3.geoCentroid(f);
  let meilleur = null, aire = -1;
  for (const coords of g.coordinates) {
    const p = { type: "Feature", geometry: { type: "Polygon", coordinates: coords } };
    const a = d3.geoArea(p);
    if (a > aire) { aire = a; meilleur = p; }
  }
  return d3.geoCentroid(meilleur);
}

const COULEURS = { mer: "#1f3242", merProfonde: "#16222e", grille: "rgba(236,232,220,0.05)", frontiere: "rgba(14,22,30,0.75)", vide: "#3a4652" };

export class Carte {
  constructor(canvas, geo, rappels) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.geo = geo;
    this.rappels = rappels; // { clic(i), survol(i|null, evt) }
    this.projection = d3.geoNaturalEarth1().fitExtent([[10, 10], [L - 10, H - 10]], { type: "Sphere" });
    const chemin = d3.geoPath(this.projection);
    this.chemin = chemin;
    this.sphere = new Path2D(chemin({ type: "Sphere" }));
    this.grille = new Path2D(chemin(d3.geoGraticule10()));
    this.chemins = geo.map((p) => new Path2D(chemin(p.feature) || ""));
    this.boites = geo.map((p) => chemin.bounds(p.feature));
    this.boitesCoeur = geo.map((p) => chemin.bounds(p.coeur));
    this.centres = geo.map((p) => this.projection(p.centre) || [0, 0]);
    this.toutes = new Path2D();
    for (const c of this.chemins) this.toutes.addPath(c);
    this.test = document.createElement("canvas").getContext("2d");
    this.t = d3.zoomIdentity;
    this.survolee = null;
    this.motifs = new Map();
    this.etat = null;

    this.zoom = d3.zoom().scaleExtent([1, 16])
      .on("zoom", (e) => { this.t = e.transform; this.planifier(); });
    d3.select(canvas).call(this.zoom).on("dblclick.zoom", null);

    let depart = null;
    canvas.addEventListener("pointerdown", (e) => { depart = [e.clientX, e.clientY]; });
    canvas.addEventListener("click", (e) => {
      if (depart && Math.hypot(e.clientX - depart[0], e.clientY - depart[1]) > 5) return; // c'était un glisser
      this.rappels.clic(this.trouver(e));
    });
    canvas.addEventListener("pointermove", (e) => {
      if (e.buttons) return;
      const i = this.trouver(e);
      if (i !== this.survolee) { this.survolee = i; this.planifier(); }
      this.rappels.survol(i, e);
    });
    canvas.addEventListener("pointerleave", () => { this.survolee = null; this.planifier(); this.rappels.survol(null); });
    new ResizeObserver(() => this.redimensionner()).observe(canvas);
    this.redimensionner();
  }

  redimensionner() {
    const r = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(devicePixelRatio || 1, 2);
    this.cw = r.width; this.ch = r.height;
    this.canvas.width = Math.round(r.width * this.dpr);
    this.canvas.height = Math.round(r.height * this.dpr);
    this.s = Math.max(r.width / L, r.height / H) * 1.02; // la carte remplit l'écran
    this.ox = (r.width - L * this.s) / 2;
    this.oy = (r.height - H * this.s) / 2;
    this.zoom.extent([[0, 0], [r.width, r.height]]).translateExtent([[this.ox - 200, this.oy - 200], [this.ox + L * this.s + 200, this.oy + H * this.s + 200]]);
    this.planifier();
  }

  // point écran -> repère de base
  versBase(x, y) { return [((x - this.t.x) / this.t.k - this.ox) / this.s, ((y - this.t.y) / this.t.k - this.oy) / this.s]; }
  versEcran([bx, by]) { return [this.t.x + this.t.k * (this.ox + bx * this.s), this.t.y + this.t.k * (this.oy + by * this.s)]; }

  trouver(e) {
    const r = this.canvas.getBoundingClientRect();
    const [x, y] = this.versBase(e.clientX - r.left, e.clientY - r.top);
    let choix = null, aire = Infinity;
    for (let i = 0; i < this.boites.length; i++) {
      const [[a, b], [c, d]] = this.boites[i];
      if (x < a || x > c || y < b || y > d) continue;
      if (!this.test.isPointInPath(this.chemins[i], x, y)) continue;
      const s = (c - a) * (d - b);
      if (s < aire) { aire = s; choix = i; }
    }
    return choix;
  }

  centrerSur(indices) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const i of indices) {
      const [[a, b], [c, d]] = this.boitesCoeur[i];
      if (c - a > 800) continue; // territoire à cheval sur l'antiméridien
      x0 = Math.min(x0, a); y0 = Math.min(y0, b); x1 = Math.max(x1, c); y1 = Math.max(y1, d);
    }
    if (!isFinite(x0)) return;
    const largeurUtile = this.cw - 400; // laisse la place du panneau de droite
    const k = Math.max(1, Math.min(9, 0.55 * Math.min(largeurUtile / ((x1 - x0) * this.s), this.ch / ((y1 - y0) * this.s))));
    const cx = this.ox + (x0 + x1) / 2 * this.s, cy = this.oy + (y0 + y1) / 2 * this.s;
    const t = d3.zoomIdentity.translate(largeurUtile / 2, this.ch / 2).scale(k).translate(-cx, -cy);
    d3.select(this.canvas).transition().duration(800).call(this.zoom.transform, t);
  }

  motif(couleur) {
    if (this.motifs.has(couleur)) return this.motifs.get(couleur);
    const c = document.createElement("canvas");
    c.width = c.height = 8;
    const g = c.getContext("2d");
    g.strokeStyle = couleur; g.lineWidth = 2.2;
    g.beginPath(); g.moveTo(-2, 10); g.lineTo(10, -2); g.moveTo(-2, 2); g.lineTo(2, -2); g.moveTo(6, 10); g.lineTo(10, 6); g.stroke();
    const m = this.ctx.createPattern(c, "repeat");
    this.motifs.set(couleur, m);
    return m;
  }

  dessiner(etat, couleurs, selection) {
    this.etat = etat; this.couleurs = couleurs; this.selection = selection;
    // pré-calcul des couleurs et des étiquettes (une fois par changement, pas à chaque image)
    this.fills = this.geo.map((p) => couleurs(p.i));
    const parNation = new Map();
    for (const pr of etat.provinces) {
      if (!pr.owner) continue;
      const km2 = this.geo[pr.i].km2;
      const n = parNation.get(pr.owner) || { total: 0, max: -1, i: -1 };
      n.total += km2;
      if (km2 > n.max) { n.max = km2; n.i = pr.i; }
      parNation.set(pr.owner, n);
    }
    this.etiquettes = [];
    for (const [id, n] of parNation) {
      this.etiquettes.push({ id, i: n.i, taille: Math.max(7, Math.min(30, Math.sqrt(n.max) / 60)), nom: etat.nations[id].nom });
    }
    this.etiquettes.sort((a, b) => b.taille - a.taille);
    this.planifier();
  }

  planifier() {
    if (this.attente) return;
    this.attente = requestAnimationFrame(() => { this.attente = null; this.rendu(); });
  }

  rendu() {
    const { ctx, dpr, t, s } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = COULEURS.merProfonde;
    ctx.fillRect(0, 0, this.cw, this.ch);
    if (!this.etat) return;
    const k = t.k * s;
    ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * (t.x + t.k * this.ox), dpr * (t.y + t.k * this.oy));
    ctx.fillStyle = COULEURS.mer; ctx.fill(this.sphere);
    ctx.strokeStyle = COULEURS.grille; ctx.lineWidth = 1 / k; ctx.stroke(this.grille);

    const etat = this.etat, joueur = etat.joueur;
    for (let i = 0; i < this.chemins.length; i++) {
      ctx.fillStyle = this.fills[i];
      ctx.fill(this.chemins[i]);
    }
    // occupation : hachures à la couleur de l'occupant
    for (const pr of etat.provinces) {
      if (!pr.occ || pr.occ.niveau <= 0) continue;
      const motif = this.motif(etat.nations[pr.occ.par]?.couleur || "#000");
      motif.setTransform(new DOMMatrix().scale(1 / k)); // hachures de taille constante à l'écran
      ctx.globalAlpha = 0.45 + 0.55 * pr.occ.niveau / 100;
      ctx.fillStyle = motif;
      ctx.fill(this.chemins[pr.i]);
      ctx.globalAlpha = 1;
    }
    ctx.strokeStyle = COULEURS.frontiere; ctx.lineWidth = 0.8 / k; ctx.lineJoin = "round";
    ctx.stroke(this.toutes);

    // contour du pays du joueur, du pays choisi et du pays survolé
    const contour = (id, couleur, largeur) => {
      if (!id) return;
      ctx.strokeStyle = couleur; ctx.lineWidth = largeur / k;
      for (const pr of etat.provinces) if (pr.owner === id) ctx.stroke(this.chemins[pr.i]);
    };
    const proprio = (i) => (i == null ? null : etat.provinces[i]?.owner);
    if (this.survolee != null && proprio(this.survolee) !== joueur) contour(proprio(this.survolee), "rgba(236,232,220,0.6)", 1.3);
    if (this.selection != null) contour(proprio(this.selection), "#ece8dc", 2);
    contour(joueur, "#d9a05b", 2.4);

    // étiquettes (en coordonnées écran, taille stable quand on zoome)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    const prises = [];
    for (const e of this.etiquettes) {
      const taille = e.taille * Math.pow(t.k, 0.75) * Math.min(1.3, this.cw / 1400);
      if (taille < 9 && e.id !== joueur) continue;
      const [x, y] = this.versEcran(this.centres[e.i]);
      if (x < -100 || y < -50 || x > this.cw + 100 || y > this.ch + 50) continue;
      const tx = Math.min(taille, 34);
      ctx.font = `${e.id === joueur ? 700 : 600} ${tx}px "Libre Franklin", "Segoe UI", sans-serif`;
      const w = ctx.measureText(e.nom).width;
      const boite = [x - w / 2, y - tx / 2, x + w / 2, y + tx / 2];
      if (prises.some((b) => !(boite[2] < b[0] || boite[0] > b[2] || boite[3] < b[1] || boite[1] > b[3]))) continue;
      prises.push(boite);
      ctx.lineWidth = 3; ctx.strokeStyle = "rgba(14,22,30,0.6)"; ctx.strokeText(e.nom, x, y);
      ctx.fillStyle = e.id === joueur ? "#f0c27e" : "rgba(236,232,220,0.92)";
      ctx.fillText(e.nom, x, y);
    }
  }
}

// Palette de pays : tons profonds et saturés, lisibles sur la mer sombre.
export function couleurNation(id) {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const teinte = h % 360;
  const sat = 16 + (h >> 9) % 14;
  const lum = 42 + (h >> 13) % 10;
  return `hsl(${teinte} ${sat}% ${lum}%)`;
}

export const echelle = {
  relation: d3.scaleLinear().domain([-100, 0, 100]).range(["#a04a42", "#566270", "#5f9068"]).clamp(true),
  richesse: d3.scaleSequentialLog(d3.interpolateRgb("#4a4f4a", "#8fbf8a")).domain([1, 100]).clamp(true),
  armee: d3.scaleSequentialSqrt(d3.interpolateRgb("#4a4f55", "#c4574c")).domain([0, 2000]).clamp(true),
};
