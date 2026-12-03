// Offline cache for the installed game. tools/prep_release.py rewrites VERSION (a hash of the files) and FILES.
// The site is shared with other apps and with other versions of this game (one origin, many folders), so this worker
// keeps to its own folder: its cache carries the folder's path in its name, it deletes only its own old caches, and it
// answers only requests for files under its folder.
const VERSION = 'vinland-6497b1b5f8';
const FILES = [
  './',
  "assets/art/althing.jpg",
  "assets/art/blot.jpg",
  "assets/art/cabot.jpg",
  "assets/art/canoes.jpg",
  "assets/art/cartier.jpg",
  "assets/art/chart.jpg",
  "assets/art/columbus.jpg",
  "assets/art/conjuror.jpg",
  "assets/art/covenant.jpg",
  "assets/art/entrada.jpg",
  "assets/art/feast.jpg",
  "assets/art/feud.jpg",
  "assets/art/fleets.jpg",
  "assets/art/greenland.jpg",
  "assets/art/harbour.jpg",
  "assets/art/hearth.jpg",
  "assets/art/hochelaga.jpg",
  "assets/art/horses.jpg",
  "assets/art/hrossreka.jpg",
  "assets/art/index.json",
  "assets/art/jarnhof.jpg",
  "assets/art/landfall.jpg",
  "assets/art/loading.jpg",
  "assets/art/meeting.jpg",
  "assets/art/mound.jpg",
  "assets/art/palisade.jpg",
  "assets/art/planting.jpg",
  "assets/art/riders.jpg",
  "assets/art/sailing.jpg",
  "assets/art/shipyard.jpg",
  "assets/art/sickness.jpg",
  "assets/art/smith.jpg",
  "assets/art/speaker.jpg",
  "assets/art/stave.jpg",
  "assets/art/storm.jpg",
  "assets/art/sunnureyjar.jpg",
  "assets/art/tlaxcala.jpg",
  "assets/art/trade.jpg",
  "assets/art/twopeoples.jpg",
  "assets/art/village.jpg",
  "assets/art/winter.jpg",
  "assets/art/wreck.jpg",
  "assets/fonts/CormorantGaramond-Bold.ttf",
  "assets/fonts/CormorantGaramond-Italic.ttf",
  "assets/fonts/CormorantGaramond-Medium.ttf",
  "assets/fonts/CormorantGaramond-Regular.ttf",
  "assets/fonts/CormorantGaramond-SemiBold.ttf",
  "assets/img/icon-192.png",
  "assets/img/icon-512.png",
  "assets/img/icon.svg",
  "assets/img/plate1.jpg",
  "css/style.css",
  "data/map.json",
  "index.html",
  "js/main.js",
  "js/sim/ai.js",
  "js/sim/colonies.js",
  "js/sim/commands.js",
  "js/sim/content.js",
  "js/sim/core.js",
  "js/sim/diplo.js",
  "js/sim/events.js",
  "js/sim/explain.js",
  "js/sim/faith.js",
  "js/sim/history.js",
  "js/sim/natives.js",
  "js/sim/outlook.js",
  "js/sim/rng.js",
  "js/sim/setup.js",
  "js/sim/sim.js",
  "js/sim/ties.js",
  "js/sim/tutorial.js",
  "js/sim/util.js",
  "js/sim/war.js",
  "js/sim/world.js",
  "js/ui/art.js",
  "js/ui/glossary.js",
  "js/ui/legacy.js",
  "js/ui/modes.js",
  "js/ui/panels.js",
  "js/ui/reckon.js",
  "js/ui/render.js",
  "js/ui/store.js",
  "js/ui/tutorial.js",
  "manifest.webmanifest",
];
const HOME = new URL(self.registration.scope).pathname; // e.g. /vinland/v5/
const PREFIX = `vinland:${HOME}:`;
const CACHE = PREFIX + VERSION;
const urlOf = (f) => new URL(f, self.registration.scope).href;

// Fetch every file not yet in this version's cache, four at a time, fresh from the network. Files already saved stay
// saved if a later one fails, so a broken connection costs only what was left.
async function fill() {
  const c = await caches.open(CACHE);
  const have = new Set((await c.keys()).map((r) => r.url));
  const todo = FILES.filter((f) => !have.has(urlOf(f)));
  let i = 0;
  const lane = async () => {
    while (i < todo.length) {
      const f = todo[i++];
      // three tries each, so that one dropped request on a weak signal does not fail the whole install
      let res = null, err = null;
      for (let n = 0; n < 3 && !(res && res.ok); n++) {
        if (n) await new Promise((r) => setTimeout(r, n * 1500));
        try { res = await fetch(new Request(urlOf(f), { cache: 'no-cache' })); err = null; } catch (e) { res = null; err = e; }
      }
      if (!res || !res.ok) throw err || new Error(`${f}: ${res.status}`);
      await c.put(urlOf(f), res);
    }
  };
  await Promise.all([lane(), lane(), lane(), lane()]);
}
self.addEventListener('install', (e) => { e.waitUntil(fill().then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin || !u.pathname.startsWith(HOME)) return;
  e.respondWith(caches.open(CACHE).then((c) => c.match(e.request, { ignoreSearch: true })).then((r) => r || fetch(e.request)));
});
// The page asks how much of the game is on the device (main.js offlineCopy).
self.addEventListener('message', (e) => {
  if (!e.data || e.data.type !== 'status' || !e.source) return;
  e.waitUntil(caches.open(CACHE).then((c) => c.keys()).then((ks) => e.source.postMessage({ type: 'status', version: VERSION, have: ks.length, total: FILES.length })));
});
