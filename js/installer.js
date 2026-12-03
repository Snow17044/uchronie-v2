// Installation du jeu comme une application (Chrome, Edge…) et mode hors ligne.
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}

const bouton = document.getElementById("b-installer");
const dejaInstalle = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone;
let demande = null;

// Le bouton est toujours là, sauf si le jeu tourne déjà comme application.
bouton.hidden = dejaInstalle();

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  demande = e;
});

window.addEventListener("appinstalled", () => {
  bouton.hidden = true;
  demande = null;
});

function navigateur() {
  const ua = navigator.userAgent;
  if (/Claude\//.test(ua)) return "claude";
  if (/Edg\//.test(ua)) return "edge";
  if (/OPR\//.test(ua)) return "autre";
  if (/Firefox\//.test(ua)) return "firefox";
  if (/Chrome\//.test(ua)) return "chrome";
  return "autre";
}

const ETAPES = {
  chrome: `<ol>
      <li>Clique sur les <strong>trois points ⋮</strong> en haut à droite de Chrome.</li>
      <li>Choisis <strong>« Caster, enregistrer et partager »</strong>.</li>
      <li>Clique sur <strong>« Installer la page en tant qu'application… »</strong>, puis sur <strong>« Installer »</strong>.</li>
    </ol>
    <p>Tu peux aussi cliquer sur la petite icône d'écran avec une flèche, tout à droite de la barre d'adresse.</p>`,
  edge: `<ol>
      <li>Clique sur les <strong>trois points …</strong> en haut à droite d'Edge.</li>
      <li>Choisis <strong>« Applications »</strong>.</li>
      <li>Clique sur <strong>« Installer ce site en tant qu'application »</strong>, puis sur <strong>« Installer »</strong>.</li>
    </ol>`,
  firefox: `<p>Firefox ne sait pas installer les jeux web comme des applications. Ouvre cette page dans <strong>Chrome</strong> ou <strong>Edge</strong> (Edge est déjà sur ton PC), puis clique de nouveau sur « Installer le jeu sur ce PC ».</p>`,
  claude: `<p>Tu es dans le navigateur intégré de Claude, qui ne peut pas installer d'application. Ouvre cette adresse dans <strong>Chrome</strong> ou <strong>Edge</strong> :</p>
    <p><strong>${location.origin + location.pathname}</strong></p>
    <p>puis clique de nouveau sur « Installer le jeu sur ce PC ».</p>`,
  autre: `<p>Ce navigateur ne sait peut-être pas installer les jeux web. Ouvre cette page dans <strong>Chrome</strong> ou <strong>Edge</strong> (Edge est déjà sur ton PC), puis clique de nouveau sur « Installer le jeu sur ce PC ».</p>`,
};

bouton.addEventListener("click", async () => {
  // Chrome et Edge proposent leur propre fenêtre d'installation quand ils le peuvent.
  if (demande) {
    demande.prompt();
    const { outcome } = await demande.userChoice;
    demande = null;
    if (outcome === "accepted") bouton.hidden = true;
    return;
  }
  document.getElementById("modal").innerHTML = `
    <h2>Installer Uchronie</h2>
    ${ETAPES[navigateur()]}
    <p class="petit">Une fois installé, le jeu s'ouvre dans sa propre fenêtre, avec son icône dans le menu Démarrer, et marche même sans Internet.</p>
    <div class="pied"><button class="principal" data-fermer>Compris</button></div>`;
  document.getElementById("fond-modal").hidden = false;
});
