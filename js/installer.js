// Installation du jeu comme une application (Chrome, Edge…) et mode hors ligne.
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}

const bouton = document.getElementById("b-installer");
let demande = null;

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  demande = e;
  bouton.hidden = false;
});

bouton.addEventListener("click", async () => {
  if (!demande) return;
  demande.prompt();
  await demande.userChoice;
  demande = null;
  bouton.hidden = true;
});

window.addEventListener("appinstalled", () => { bouton.hidden = true; });
