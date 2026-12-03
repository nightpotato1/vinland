// Game controller: boots the atlas, runs the clock, wires the UI to the simulation.
import { buildWorld, startGame, bindState, tick } from './sim/sim.js';
import { exec as simExec, reachMap, reachBudget, canFound } from './sim/commands.js';
import { renderEvent, isMajor, EVENTS } from './sim/events.js';
import { total, polityName, fmt, dateStr, ownedProvinces, isAtWar, enemiesOf, norseIn, provName } from './sim/util.js';
import { TIES } from './sim/ties.js';
import { MONTHS, TERRAIN } from './sim/content.js';
import { armiesOf, armyById, fieldMen, DEFEAT, peaceLand } from './sim/war.js';
import { MapView } from './ui/render.js';
import { makeColorer, makePatterner, computeLabels, MODES } from './ui/modes.js';
import { h, provinceSheet, realmSheet, peoplesSheet, politySheet, coloniesSheet, modesSheet, ledgerSheet, menuSheet, armySheet, HELP, peaceLandWords } from './ui/panels.js';
import { store } from './ui/store.js';
import { showLegacy } from './ui/legacy.js';
import { artNode, artKey, artUrl, SCENARIO_ART } from './ui/art.js';
import { startTutorial } from './ui/tutorial.js';
import { reckonSheet } from './ui/reckon.js';
import { K as LK } from './sim/explain.js';
import { armyCap, MIN_HOST } from './sim/war.js';
import { UPKEEP } from './sim/core.js';
import { notesFor } from './ui/glossary.js';

const $ = (id) => document.getElementById(id);
const SPEEDS = [0, 3000, 1500, 800, 350, 120]; // ms per month (brief §4: a 10–20 minute session ≈ 20–60 years at normal speed)
const SAVE_V = 3;
const BUILD_ID = 'v5';

const G = {
  world: null, state: null, view: null, mode: 'political', speed: 2, running: false, acc: 0,
  sheet: null, labelsKey: '', reach: null, reachKey: '', storePersistent: store.persistent, resumeAfter: false,
};
window.G = G; // handy for debugging

// ---------------- boot ----------------
async function boot() {
  try { await Promise.all([document.fonts.load('600 20px "Cormorant Garamond"'), document.fonts.load('italic 16px "Cormorant Garamond"'), document.fonts.load('16px "Cormorant Garamond"')]); } catch (e) { /* fonts optional */ }
  const map = await (await fetch('data/map.json')).json();
  G.world = buildWorld(map);
  G.view = new MapView($('map'), G.world);
  G.view.onTap = (i, x, y) => onTap(i, x, y);
  G.view.onLongPress = (i, x, y) => { if (i >= 0) toast(quickInfo(i)); };
  G.view.overlayScreen = drawOverlay;
  G.view.chromeBoxes = chromeBoxes;
  G.view.safeRect = () => ({ x0: 6, y0: 6, x1: G.view.W - 6, y1: G.view.H - 6 });
  G.view.nameOf = (i) => (G.state ? provName(G.world, G.state, i) : G.world.P[i].name);
  wireChrome();
  titleScreen();
  requestAnimationFrame(frame);
  try { await debugBoot(); } catch (e) { console.error(e); }
  try { offlineCopy(); } catch (e) { /* sandboxed frame */ }
}

function wireChrome() {
  $('playBtn').onclick = () => setRunning(!G.running);
  const showSpeed = () => { $('spd').textContent = G.speed; $('speedBtn').querySelector('small').textContent = `${Math.round(SPEEDS[G.speed] * 12 / 100) / 10}s a year`; };
  $('speedBtn').onclick = () => { G.speed = G.speed >= 5 ? 1 : G.speed + 1; showSpeed(); };
  showSpeed();
  for (const ev of ['pointerdown', 'pointerup', 'scroll', 'touchmove']) $('sheet').addEventListener(ev, () => { G.sheetTouch = performance.now(); }, { capture: true, passive: true });
  $('inboxBtn').onclick = () => openNextEvent(true);
  $('who').onclick = () => G.open('realm');
  $('who').querySelector('.chip').onclick = (e) => { e.stopPropagation(); const p = G.state && G.state.pol[G.state.player]; if (p && p.cap != null) { G.focus(p.cap, Math.max(G.view.cam.s, 0.55)); G.select(p.cap); toast('Your chief seat.', 1500); } };
  $('sheetClose').onclick = () => G.close();
  for (const b of document.querySelectorAll('.dbtn')) b.onclick = () => { const p = b.dataset.p; if (G.sheet && G.sheet.kind === p) G.close(); else G.open(p); };
  document.addEventListener('visibilitychange', () => { if (document.hidden && G.state) { autosave(); setRunning(false); } });
  window.addEventListener('pagehide', () => G.state && autosave());
}

// ---------------- debug / screenshot harness (URL parameters; see tools/hl.py) ----------------
// index.html?scenario=1350&seed=7&ff=1420&at=leifsbudir,0.6&cam=x,y,s&mode=culture&open=realm::iron&keepevent=1
//   scenario  1000|1200|1350|1490 — start it at once         seed  RNG seed (repeatable)
//   ff        then run on under AI to this year               at / cam  centre on a province id (+zoom) or world x,y,s
//   mode      map mode id                                     open  sheet kind[:arg[:tab]]  (prov:<id>, polity:<id>, realm::iron, colonies, menu…) or legacy
//   keepevent leave any event card open (default: answer waiting events with the first option)
//   scroll    scroll the open panel down by this many pixels (open=reckon::estates&scroll=600)
async function debugBoot() {
  const q = new URLSearchParams(location.search);
  if (q.has('tutorial')) { newTutorial(); return; } // index.html?tutorial=1 opens the guided saga at once
  if (!q.has('scenario')) return;
  document.body.classList.add('notrans'); // screenshots must not catch a panel mid-slide
  await newScenario(+q.get('scenario') || 1000, q.has('seed') ? +q.get('seed') : 7);
  const st = G.state;
  if (q.has('ff')) {
    const pl = st.player; st.headless = true; st.pol[pl].ai = true; st.inbox = [];
    while (st.y < +q.get('ff') && !st.ended) tick(G.world, st);
    st.headless = false; st.pol[st.player].ai = false; st.inbox = st.inbox.filter((e) => e.eid === 'legacy');
  }
  if (!q.has('keepevent')) { let n = 0; while (st.inbox.length && n++ < 50) simExec(G.world, st, { type: 'choose', uid: st.inbox[0].uid, opt: 0 }); $('modal').classList.add('hidden'); }
  else if (st.inbox.length) openNextEvent(true);
  if (q.has('mode')) G.setMode(q.get('mode'));
  if (q.has('at')) { const [id, z] = q.get('at').split(','); if (G.world.idx[id] !== undefined) G.view.centerOn(G.world.idx[id], +z || 0.55); }
  if (q.has('cam')) { const [x, y, z] = q.get('cam').split(',').map(Number); G.view.cam = { x, y, s: z || 0.3 }; }
  if (q.has('open')) {
    const [kind, arg, tab] = q.get('open').split(':');
    if (kind === 'legacy') { st.over = true; legacy(); }
    else { const a = kind === 'prov' ? G.world.idx[arg] : arg || null; if (kind === 'prov') G.select(a); G.open(kind, a, tab || undefined); }
  }
  $('toast').classList.remove('show');
  refresh(true);
  if (q.has('scroll')) $('sheetBody').scrollTop = +q.get('scroll') || 0; // screenshots of the lower part of a long panel
  G.view.dirty = true;
}

// ---------------- title & scenarios ----------------
function titleScreen() {
  $('title').classList.remove('hidden');
  const s = $('scen'); s.innerHTML = '';
  const autoRaw = store.get(KEY('auto'));
  const auto = autoRaw && readSave(autoRaw) ? G.slotMeta('auto') : null;
  if (auto) s.append(h('button', { class: 'wide', onclick: () => { G.load('auto'); } }, 'Continue', h('small', {}, auto)));
  const sc = [
    [1000, 'Landfall · 1000', 'The full campaign. A few hundred settlers from Greenland.'],
    [1200, 'After the Cutting · 1200', 'The Severance is complete. You are alone.'],
    [1350, 'The Age of Voyages · 1350', 'Land-hunger, colonies and drift.'],
    [1490, 'The Return · 1490', 'A short endgame. Europe is coming back.'],
  ];
  s.append(h('button', { class: 'wide', onclick: () => newTutorial() }, 'Learn the game', h('small', {}, 'A guided first saga, about ten minutes: every major part of the game, one step at a time.')));
  for (const [y, t, d] of sc) {
    const b = h('button', { class: 'pic', onclick: () => (auto ? G.confirm('Begin a new saga?', () => newScenario(y), 'Begin anew', 'Not now', false, `Your game in hand (${auto}) is kept only until the new one’s first winter.`) : newScenario(y)) }, h('span', {}, t), h('small', {}, d));
    const img = new Image(); img.alt = ''; img.onload = () => b.prepend(img); img.onerror = () => b.classList.remove('pic'); img.src = artUrl(SCENARIO_ART[y]);
    s.append(b);
  }
  s.append(h('button', { class: 'wide', onclick: () => G.help() }, 'How to play'));
  if (!window.__ARTIFACT__) s.append(h('button', { class: 'wide', onclick: () => G.importReport() }, 'Bring a game from another device', h('small', {}, 'Paste its report (Menu → Copy a bug report) and it is played again here.')));
  offlineShow();
}

// ---------------- the offline copy ----------------
// Outside Claude, on an https site, a service worker (sw.js) saves every file of the game on the device, and the game
// then opens with no connection at all. The title screen and the Menu say how far that has got. (A dev server on
// localhost stays uncached unless the address carries ?sw, so that edits show at once.)
const OFF = { state: 'none', have: 0, total: 0, why: '' };
const installed = () => { try { return matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches || navigator.standalone === true; } catch (e) { return false; } };
const iphone = () => { try { return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); } catch (e) { return false; } };
function offlineText() {
  if (OFF.state === 'saving') return `Saving the game on this device for offline play… ${OFF.have} of ${OFF.total || '?'} files. Keep this page open.`;
  if (OFF.state === 'ready') return `Ready to play offline (${BUILD_ID}): all ${OFF.total} files are on this device.${installed() ? '' : iphone() ? ' On an iPhone, add this page to your home screen (Share → Add to Home Screen), then open it from there once while still online: the home-screen copy keeps its own files and its own saves, apart from Safari’s.' : ' Add this page to your home screen to keep it: a browser may clear a site it has not seen opened for a week.'}`;
  if (OFF.state === 'failed') return `The offline copy is not complete (${OFF.why}). Open this page again while online to finish it.`;
  if (OFF.state === 'cannot') return 'This browser cannot keep the game for offline play. Open this page in Chrome (Android) or Safari (iPhone) itself, not inside another app and not in a private window.';
  return '';
}
G.offlineText = offlineText;
function offlineShow() {
  const el = $('offline'); if (!el) return;
  el.textContent = offlineText();
  el.classList.toggle('ok', OFF.state === 'ready'); el.classList.toggle('bad', OFF.state === 'failed' || OFF.state === 'cannot');
}
function offlineCopy() {
  if (window.__ARTIFACT__) return;
  if (location.protocol !== 'https:' && !new URLSearchParams(location.search).has('sw')) return;
  if (!('serviceWorker' in navigator)) { OFF.state = 'cannot'; offlineShow(); return; }
  OFF.state = 'saving'; offlineShow();
  const sw = navigator.serviceWorker;
  let timer = null, last = -1, still = 0, again = 0, restarting = false;
  const stop = () => { if (timer) { clearInterval(timer); timer = null; } };
  const fail = (why) => { OFF.state = 'failed'; OFF.why = why; stop(); offlineShow(); };
  const saved = () => `${OFF.have} of ${OFF.total || '?'} files saved`;
  sw.addEventListener('message', (e) => {
    const d = e.data;
    if (!d || d.type !== 'status') return;
    OFF.have = d.have; OFF.total = d.total;
    if (d.total > 0 && d.have >= d.total) { OFF.state = 'ready'; stop(); }
    offlineShow();
  });
  const start = () => {
    restarting = false;
    sw.register('sw.js').then((reg) => {
      const ask = () => {
        const w = reg.installing || reg.waiting || reg.active;
        if (w) w.postMessage({ type: 'status' });
        if (OFF.state !== 'saving') return;
        // No worker left: a file did not come and the install was dropped. What was saved is kept, so start the
        // install again (up to five times, a little later each time) and it takes up where it stopped.
        if (!w) { stop(); if (++again > 5) fail(saved()); else { restarting = true; setTimeout(start, 4000 * again); } return; }
        // A worker is at it: give up only when no new file has come for two minutes.
        if (OFF.have !== last) { last = OFF.have; still = 0; } else if (++still > 80) fail(saved());
      };
      stop(); ask();
      if (!timer && !restarting && OFF.state === 'saving') timer = setInterval(ask, 1500);
      // ask the browser not to clear the game and its saves when the device runs short of room
      try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch (e) { /* not offered */ }
    }).catch((e) => fail(String((e && e.message) || e).slice(0, 80)));
  };
  start();
}

// The guided first saga: a fixed, boosted 1000 start with a coach (ui/tutorial.js).
function newTutorial() {
  $('title').classList.add('hidden');
  const state = startGame(G.world, { seed: 11 });
  begin(state);
  G.coachOwed = false; $('playBtn').classList.remove('nudge');
  simExec(G.world, state, { type: 'tut', what: 'begin' });
  refresh(true);
  startTutorial(G);
}

async function newScenario(year, seed) {
  $('title').classList.add('hidden');
  const state = startGame(G.world, { seed: seed ?? ((Date.now() % 1e9) | 0) });
  if (year > 1000) {
    const busy = $('busy'); busy.classList.remove('hidden');
    const pl = state.player;
    state.inbox = []; state.headless = true; state.pol[pl].ai = true;
    await new Promise((res) => {
      const step = () => {
        const t0 = performance.now();
        while (state.y < year && performance.now() - t0 < 40) tick(G.world, state);
        busy.textContent = `The sagas are recited… ${state.y}`;
        if (state.y < year) setTimeout(step, 0); else res();
      };
      step();
    });
    state.headless = false; state.inbox = [];
    let p = state.pol[pl];
    if (!p.alive) p = Object.values(state.pol).find((q) => q.homeland && q.alive);
    state.player = p.id; p.ai = false; state.scenario = year; state.pause = false;
    busy.classList.add('hidden');
    G.scenIntro = { title: `${polityName(state, p)}, ${year}`, text: (year === 1200 ? 'No ship has come from Greenland in a generation. Iron must come from the bogs now, and memory from the keepers. Bring the horse-herd and the iron-store through the hungry years.' : year === 1350 ? 'Speech, faith and blood have all changed, and land-hunger drives the young west and south. Daughter colonies will be proposed at the thing; every one will drift. Choose which to hold, and which to follow.' : 'Strange ships are rumoured in the south. The fishing fleets and their sicknesses will come within a generation; a captain of Castile is already among the islands. You cannot stop it; you can only meet it.') + '\n\nSaga → Aims lists what a prudent law-speaker would try in this age. Tap ▶ to let time run.' };
  }
  begin(state);
  if (G.scenIntro) { const c = G.scenIntro; G.scenIntro = null; showCard({ art: '❧', img: SCENARIO_ART[G.state.scenario] || null, title: c.title, when: 'a later beginning', text: c.text, opts: [['To the map', '', () => {}]] }); }
}

function begin(state) {
  if (G.tutStop) G.tutStop();
  G.state = state;
  bindState(G.world, state);
  state.pause = false;
  G.labelsKey = ''; G.reach = null; G.reachKey = ''; G.resumeAfter = false; G.goneShown = false;
  G.lastInboxUid = state.nextId; G.lastLog = state.log[state.log.length - 1] || null;
  G.armySel = null; G.endMove(); G.armyHits = []; G.knownWars = new Set(state.wars.map((w) => w.id));
  for (const b of state.battles || []) b.seen = true;
  G.view.sel = -1; G.view.highlight = null;
  G.close();
  $('legacy').classList.add('hidden');
  $('title').classList.add('hidden');
  $('modal').classList.add('hidden');
  const p = state.pol[state.player];
  if (p && p.cap != null) G.view.centerOn(p.cap, 0.55);
  G.lastYear = state.y;
  refresh(true);
  setRunning(false);
  if (state.inbox.some(isMajor)) openNextEvent(true);
  G.coachOwed = !store.get('vinland.coached');
  if (!state.inbox.some(isMajor)) coachMaybe();
}

G.toTitle = () => { autosave(); setRunning(false); G.close(); $('modal').classList.add('hidden'); titleScreen(); };

// ---------------- clock ----------------
let lastT = performance.now();
function frame(t) {
  const dt = Math.min(250, t - lastT); lastT = t;
  try {
    if (G.running && G.state && $('modal').classList.contains('hidden')) {
      G.acc += dt;
      const iv = SPEEDS[G.speed];
      let n = 0;
      while (G.acc >= iv && n < 4) {
        G.acc -= iv; n++;
        tick(G.world, G.state);
        if (G.state.y !== G.lastYear) { G.lastYear = G.state.y; if (G.speed < 4 || G.state.y % 5 === 0) autosave(); }
        if (G.state.pause || G.state.ended || G.state.playerDead) break;
      }
      if (n) { refresh(false); afterTick(); }
    }
  } catch (e) {
    console.error(e); setRunning(false);
    toast('Something went wrong and the game is paused: ' + (e && e.message ? e.message : e), 7000);
  }
  requestAnimationFrame(frame);
}

// What the player should hear about after time has moved: cards, the end of their people, the end of the game, news.
function afterTick() {
  const st = G.state;
  const me = st.pol[st.player];
  if (st.playerDead && !st.observer && me && !me.alive && !G.goneShown) { G.goneShown = true; setRunning(false); peopleGone(); return; }
  if (warNews()) return;
  if (st.pause) {
    st.pause = false;
    if (st.inbox.some(isMajor)) { G.resumeAfter = true; setRunning(false); openNextEvent(false); return; }
  }
  if (st.ended) { setRunning(false); if (st.over) legacy(); else if (st.inbox.length) openNextEvent(false); return; }
  // a minor matter has come before the thing: say so, without stopping the clock
  const newest = st.inbox[st.inbox.length - 1];
  if (newest && newest.uid >= (G.lastInboxUid || 0)) {
    G.lastInboxUid = st.nextId;
    if (!isMajor(newest)) toast(`${EVENTS[newest.eid] ? EVENTS[newest.eid].title : 'A matter'} — tap Events to decide (it will be settled without you in time).`, 3500);
  }
  // the latest thing that happened to our own people
  const last = st.log[st.log.length - 1];
  if (last && last !== G.lastLog) {
    let k = st.log.length - 1, note = null;
    while (k >= 0 && st.log[k] !== G.lastLog && st.log.length - k < 30) { const l = st.log[k]; if (!note && (l.pid === st.player || l.vs === st.player || (l.pid && st.pol[l.pid] && st.pol[l.pid].parent === st.player)) && ['iron', 'bond', 'war', 'battle', 'colony', 'disease', 'diplo', 'major'].includes(l.kind)) note = l; k--; }
    G.lastLog = last;
    if (note && $('toast').className.indexOf('show') < 0) toast(note.text, 4200);
  }
}

// Battles we fought and wars begun against us are told on a card, with the clock stopped.
function warNews() {
  const st = G.state, me = st.pol[st.player];
  if (!me || !me.alive || st.observer) return false;
  const rep = (st.battles || []).find((b) => !b.seen);
  if (rep) { showCard(battleCard(rep)); return true; }
  const sf = st.seatFell;
  if (sf && !sf.seen) {
    const foe = st.pol[sf.by], w = foe && isAtWar(st, me.id, foe.id), seat = st.prov[sf.i];
    if (w && foe.alive && seat.o === me.id && seat.occ) {
      const mineA = w.a.includes(me.id), sc = Math.round(mineA ? w.score : -w.score);
      const lw = peaceLandWords(G.world, st, w, mineA ? 'defender' : 'attacker', false);
      const until = sf.y * 12 + sf.m + DEFEAT.months;
      showCard({
        art: '\u2694', img: 'feud', title: 'Our chief seat has fallen', when: `${MONTHS[sf.m]} ${sf.y} \u00b7 ${w.name}`,
        text: `${polityName(st, foe)} hold ${provName(G.world, st, sf.i)}. If they still hold it at the winter reckoning after ${MONTHS[until % 12]} ${Math.floor(until / 12)} (${DEFEAT.months} months from now), and the war stands in their favour (it stands at ${sc > 0 ? '+' : ''}${sc} for us), they will name the peace themselves.\n\nA peace made today on their terms: ${lw.text}\n\nTo prevent it: take the seat back, or bring the war score above 0 for us. To concede or to pay them off is the same peace.`,
        opts: [['Continue', '', () => {}], ['Show the seat', '', () => { G.focus(sf.i, Math.max(G.view.cam.s, 0.7)); G.select(sf.i); G.resumeAfter = false; }]],
        onClose: () => simExec(G.world, st, { type: 'seenSeat', id: sf.id }),
        ledger: ['war', null, true],
      });
      return true;
    }
    simExec(G.world, st, { type: 'seenSeat', id: sf.id });
  }
  const offer = (st.offers || [])[0];
  if (offer) {
    const w = st.wars.find((x) => x.id === offer.wid), foe = st.pol[offer.from];
    if (!w || !foe) { st.offers.shift(); return warNews(); }
    const sc = Math.round(w.a.includes(me.id) ? w.score : -w.score);
    const held = st.prov.filter((pr) => pr.occ === me.id && (w.a.includes(pr.o) || w.d.includes(pr.o))).length;
    if (offer.terms === 'pay') {
      showCard({
        art: '\u2694', title: 'They name their price', when: `${MONTHS[st.m]} ${st.y} \u00b7 ${w.name}`,
        text: `Speakers of ${polityName(st, foe)} came down to the shore under a green bough. The war goes their way, and they know it (it stands at ${sc} for us). They will go home, they say, if the people of the ships pay for the dead: cloth, meat and a little iron \u2014 and stay behind their fences.`,
        opts: [['Pay, and have peace', `A third of our goods now (about ${Math.round(Math.max(0, Math.min(me.goods, Math.max(10, me.goods / 3))))}) and up to 15 kg of iron, then 5 goods a year for ten years. ${peaceLandWords(G.world, st, w, w.a.includes(me.id) ? 'defender' : 'attacker', false).text} Renown \u221212; the chiefs\u2019 loyalty \u221210.`, () => G.exec({ type: 'peaceAnswer', id: offer.id, accept: true })], ['Fight on', 'They will not ask again for five years.', () => G.exec({ type: 'peaceAnswer', id: offer.id, accept: false })]],
        ledger: ['war', null, false],
      });
      return true;
    }
    showCard({
      art: '❦', img: 'covenant', title: `${polityName(st, foe)} sue for peace`, when: `${MONTHS[st.m]} ${st.y} · ${w.name}`,
      text: offer.terms === 'concede' ? `Their envoys come with green boughs. They will yield. ${peaceLandWords(G.world, st, w, w.a.includes(me.id) ? 'attacker' : 'defender', true).text} ${peaceLand(st, w, w.a.includes(me.id) ? 'attacker' : 'defender').ends.includes(foe.id) ? '' : 'They will hand over a third of their goods, and pay us 5 goods a year for ten years.'} (The war stands at ${sc > 0 ? '+' : ''}${sc} for us.)` : `Their envoys propose that each side go home with what it had. (The war stands at ${sc > 0 ? '+' : ''}${sc} for us.)`,
      opts: [['Make peace', 'A truce of ten years follows.', () => G.exec({ type: 'peaceAnswer', id: offer.id, accept: true })], ['Fight on', 'They will not ask again for three years.', () => G.exec({ type: 'peaceAnswer', id: offer.id, accept: false })]],
      ledger: ['war', null, false],
    });
    return true;
  }
  for (const w of st.wars) {
    if (G.knownWars.has(w.id)) continue;
    G.knownWars.add(w.id);
    const side = w.a.includes(me.id) ? 'a' : w.d.includes(me.id) ? 'd' : null;
    if (!side || (side === 'a' && w.a[0] === me.id)) continue; // wars we declared ourselves need no herald
    const foe = st.pol[(side === 'a' ? w.d : w.a)[0]];
    const mine = armiesOf(me)[0];
    showCard({
      art: '⚔', img: 'palisade', title: side === 'd' && w.d[0] === me.id ? `${polityName(st, foe)} make war on us` : `We are drawn into ${w.name}`, when: `${MONTHS[st.m]} ${st.y}`,
      text: `${side === 'd' && w.d[0] === me.id ? 'Their war-bands are gathering against us.' : drawnWhy(st, me, (side === 'a' ? w.a : w.d)[0])}\n${mine ? `${mine.men} men have answered the muster at ${G.world.P[mine.loc].name}.` : 'No host could be mustered: the levy is spent.'} Tap a host on the map to give it orders; more hosts can be raised from Realm → Hosts.`,
      opts: [['To the map', mine ? 'Show our host.' : '', () => { if (mine) { G.focus(mine.loc, Math.max(G.view.cam.s, 0.7)); G.selectArmy(mine.id); } }], ['Speak with them', 'Peace can be offered from their page.', () => G.open('polity', foe.id)]],
    });
    return true;
  }
  return false;
}

// why we are in a war another people leads, and what leaving it would cost (war.declareWar, diplo.doAction peace)
function drawnWhy(st, me, lead) {
  const L = st.pol[lead], name = polityName(st, L), r = st.rel[[me.id, lead].sort().join('|')] || {};
  if (r.tribute && r.tribute.to === me.id && r.tribute.from === lead) return `The ${name} pay us tribute, and a lord defends those who pay: we are called to their defence. To leave the war ends their tribute and costs ${TIES.dropRenown} renown.`;
  if (me.overlord && (me.overlord === lead || me.overlord === L.overlord)) return `We sit at one council fire with the ${name}: every member of a league joins the defence of every other.`;
  if (me.parent === lead) return `We are a bound colony of ${name}, and join their wars.`;
  if (r.ally) return `The ${name} are our sworn allies, and we join their defence. To leave the war breaks the oath: the alliance ends, their opinion −30, renown −8.`;
  return 'Our kin and allies are at war, and we with them.';
}

function battleCard(b) {
  const st = G.state, W = G.world.P[b.i];
  const us = b.won ? b.w : b.l, them = b.won ? b.l : b.w;
  const nm = (side) => polityName(st, st.pol[side.pid]) + (side.allies.length ? ' and allies' : '');
  const why = (side) => side.notes.filter(([, f]) => f > 1).map(([t]) => t).join(', ');
  const weak = (side) => side.notes.filter(([, f]) => f < 1).map(([t]) => t).join(', ');
  const col = (side, label) => h('div', {}, h('b', {}, label), h('i', { class: 'n' }, `${side.men} men`), h('i', {}, `${side.dead} dead · ${side.men - side.dead} left`), why(side) ? h('i', {}, 'For them: '.replace('them', label === 'Us' ? 'us' : 'them') + why(side)) : null, weak(side) ? h('i', {}, 'Against: ' + weak(side)) : null);
  const close = b.ratio > 0.8 ? 'It was a near thing.' : b.ratio < 0.45 ? 'It was a rout.' : '';
  const tail = b.won ? (b.l.routed ? 'Their host is scattered.' : 'They fall back.') : (b.l.routed ? 'Our host is scattered; the survivors make their way home.' : 'Our host falls back.');
  return {
    art: '⚔', img: 'feud', title: `${b.won ? 'Victory' : 'Defeat'} at ${provName(G.world, st, b.i)}`, when: `${MONTHS[b.m]} ${b.y} · ${TERRAIN[W.terrain].name.toLowerCase()}`,
    body: [h('div', { class: 'tally' }, col(us, 'Us'), col(them, nm(them))), h('div', { class: 'txt' }, `${close} ${tail}${b.caps.length ? `\n${b.won ? 'Taken' : 'Lost to them'}: ${b.caps.join(', ')}.` : ''}`.trim())],
    opts: [['Continue', '', () => {}], ['Show the field', '', () => { G.focus(b.i, Math.max(G.view.cam.s, 0.7)); G.select(b.i); G.resumeAfter = false; }]],
    onClose: () => simExec(G.world, st, { type: 'seenBattle', id: b.id }),
    ledger: ['war', null, true],
  };
}

// A plain card: {art, title, when, text | body, opts: [[label, tip, fn]], onClose}. The clock stops while it is up.
function showCard(c) {
  if (G.running) { G.resumeAfter = true; setRunning(false); G.resumeAfter = true; }
  const mo = $('modal'); mo.innerHTML = '';
  const shown = performance.now();
  const done = (fn) => () => {
    if (performance.now() - shown < 400) return;
    mo.classList.add('hidden');
    if (c.onClose) c.onClose();
    fn();
    refresh(true);
    if (warNews()) return;
    if (G.state.inbox.some(isMajor)) { setTimeout(() => openNextEvent(false), 120); return; }
    if (G.resumeAfter) { G.resumeAfter = false; setRunning(true); }
  };
  mo.append(h('div', { class: 'card' }, artNode(c.img || null, c.art || '❧'), h('h1', {}, c.title), h('div', { class: 'when' }, c.when || ''),
    c.body ? c.body : h('div', { class: 'txt' }, c.text),
    h('div', { class: 'opts' }, c.opts.map(([t, tip, fn]) => h('button', { class: 'opt', onclick: done(fn) }, t, tip ? h('small', {}, tip) : null)),
      // c.ledger = [tab, arg, settle]: a report (settle) is closed as read; a question is only set aside and is put again when time moves
      c.ledger ? h('button', { class: 'ask', onclick: () => { if (performance.now() - shown < 400) return; mo.classList.add('hidden'); G.resumeAfter = false; if (c.ledger[2] && c.onClose) c.onClose(); G.open('reckon', c.ledger[1] || null, c.ledger[0]); if (!c.ledger[2]) toast('The question waits: it is put to you again when time moves on.', 4500); } }, 'What do these numbers mean?') : null)));
  mo.classList.remove('hidden');
}

// how our people ended, from its own history (war.endWar, history.conquer, core.fixCapitals)
function goneWhy(st, me) {
  const e = [...(me.history || [])].reverse().find((x) => x.t === 'destroyed');
  const by = e && e.by && st.pol[e.by];
  if (by && e.by !== 'cas') return `${polityName(st, by)} held our chief seat and kept it with the peace, and we had no other land: a people with no land is no more.`;
  return 'The steadings are empty or under other hands.';
}

function peopleGone() {
  const st = G.state, me = st.pol[st.player];
  const heirs = Object.values(st.pol).filter((q) => q.alive && q.norse && q.type !== 'lifeline' && (q.parent === me.id || q.severedFrom === me.id || (q.history || []).some((h) => h.from === me.id)));
  const mo = $('modal'); mo.innerHTML = '';
  const close = () => mo.classList.add('hidden');
  mo.append(h('div', { class: 'card', style: 'display:block' }, h('div', { class: 'art' }, '✝'), h('h1', {}, `${polityName(st, me)} is no more`), h('div', { class: 'when' }, `${st.y}`),
    h('div', { class: 'txt' }, `${goneWhy(st, me)} But the story of the Vínlanders may not be over: daughters outlive their parents.`),
    h('div', { class: 'opts' },
      heirs.map((q) => h('button', { class: 'opt', onclick: () => { close(); G.exec({ type: 'follow', target: q.id }); } }, `Lead ${polityName(st, q)}`, h('small', {}, 'Play on as this daughter.'))),
      h('button', { class: 'opt', onclick: () => { close(); G.exec({ type: 'observe' }); setRunning(true); } }, 'Watch the world to 1550', h('small', {}, 'Time runs on; the Legacy comes at the end.')),
      h('button', { class: 'opt', onclick: () => { close(); G.exec({ type: 'endNow' }); legacy(); } }, 'Open the Legacy now'))));
  mo.classList.remove('hidden');
}

function coachMaybe() {
  if (!G.coachOwed || !G.state || G.state.inbox.some(isMajor)) return;
  G.coachOwed = false; store.set('vinland.coached', '1');
  $('playBtn').classList.add('nudge');
  toast('Time is stopped. Tap ▶ to let the years run · tap your land to build or muster · Saga → Aims lists what to try.', 9000);
}

function setRunning(on) {
  if (on && G.state && !G.state.ended && G.state.inbox.some(isMajor)) { openNextEvent(true); return; } // time may not run past an undecided great matter
  if (on && G.state && G.state.ended) { if (G.state.over) legacy(); else openNextEvent(true); return; }
  if (!on) G.resumeAfter = false;
  G.running = !!on && !!G.state && !G.state.ended;
  $('playBtn').classList.toggle('running', G.running);
  if (on) $('playBtn').classList.remove('nudge');
  $('date').classList.toggle('paused', !G.running && !!G.state);
  $('playIcon').innerHTML = G.running ? '<path d="M6 4h4v16H6zM14 4h4v16h-4z"/>' : '<path d="M7 4l13 8-13 8z"/>';
}

// ---------------- refresh ----------------
let lastSheetRender = 0;
function refresh(force) {
  const { state, world, view } = G;
  if (!state) return;
  view.colorOf = makeColorer(world, state, G.mode);
  view.patternOf = makePatterner(world, state, G.mode);
  if (force || state.m === 0 || !view.labels.length) {
    let key = '';
    for (const pr of state.prov) key += (pr.o || '-') + ',';
    key += state.y >= 1400 ? 'a' : 'b';
    if (force || key !== G.labelsKey) {
      G.labelsKey = key; view.labels = computeLabels(world, state);
      view.capitals = new Set(Object.values(state.pol).filter((p) => p.alive && p.norse && p.cap != null && p.type !== 'lifeline').map((p) => p.cap));
    }
  }
  view.dirty = true;
  hud();
  const now = performance.now();
  // do not rebuild a panel under the player's finger, and leave static panels alone
  const busy = now - (G.sheetTouch || 0) < 1500;
  if (G.sheet && (force || (!busy && now - lastSheetRender > 1200 && !['menu', 'modes'].includes(G.sheet.kind)))) { lastSheetRender = now; renderSheet(); }
}

// Screen rectangles the map must keep clear of names: top bar, dock, clock, open panel, mode tag.
function chromeBoxes() {
  const out = [];
  for (const id of ['top', 'dock', 'time', 'sheet', 'modeTag', 'orders', 'tut']) {
    const el = $(id);
    if (!el || el.classList.contains('hidden')) continue;
    const r = el.getBoundingClientRect();
    if (r.width && r.height) out.push([r.left - 4, r.top - 4, r.width + 8, r.height + 8]);
  }
  // army markers and capital diamonds are drawn over the map: names keep clear of them too
  const st = G.state, v = G.view;
  if (st && v) {
    const foes = enemiesOf(st, st.player);
    for (const p of Object.values(st.pol)) {
      if (!p.alive) continue;
      if (p.norse && p.cap != null && p.type !== 'lifeline') { const [x, y] = v.toScreen(G.world.P[p.cap].cx, G.world.P[p.cap].cy); out.push([x - 8, y - 8, 16, 16]); }
      if (p.id === st.player || foes.has(p.id) || v.cam.s > 0.6) for (const a of armiesOf(p)) { const [x, y] = v.toScreen(G.world.P[a.loc].cx, G.world.P[a.loc].cy); out.push([x - 26, y - 34, 52, 36]); }
    }
  }
  return out;
}

function hud() {
  const { state } = G;
  const p = state.pol[state.player];
  $('who').querySelector('.chip').style.background = p.color;
  $('who').querySelector('.nm').textContent = polityName(state, p) + (p.alive ? '' : ' (gone)');
  $('date').textContent = dateStr(state);
  let pop = 0, horses = 0;
  for (const pr of state.prov) if (pr.o === p.id) { pop += total(pr.pop); horses += pr.h; }
  const stats = [['People', fmt(pop), 'reckon:people'], ['Iron', fmt(p.iron), 'reckon:realm'], ['Goods', fmt(p.goods), 'reckon:goods'], ['Renown', Math.round(p.prestige), 'reckon:realm'], ['Horses', fmt(horses), 'reckon:people'], ['Settlers', fmt(p.settlers), 'reckon:realm']]; // each figure opens the page of the Ledger that breaks it down
  if (p.norse) stats.push(['Saga', Math.round(p.saga), 'reckon:people']);
  if (armiesOf(p).length || enemiesOf(state, p.id).size) stats.unshift([armiesOf(p).length > 1 ? 'Hosts' : 'Host', fmt(fieldMen(p)), 'reckon:war']);
  const box = $('stats');
  if (box.children.length !== stats.length) { box.innerHTML = ''; for (const s of stats) { const b = h('button', { class: 'stat' }, h('b'), h('i')); b.onclick = () => { const [k, t] = s[2].split(':'); G.open(k, null, t); }; box.append(b); } }
  stats.forEach((s, k) => { const b = box.children[k]; b.firstChild.textContent = s[1]; b.lastChild.textContent = s[0]; b.onclick = () => { const [kk, t] = s[2].split(':'); G.open(kk, null, t); }; b.classList.toggle('war', s[2] === 'reckon:war'); b.classList.toggle('bad', s[0] === 'Iron' && p.norse && p.iron < 30); });
  const n = state.inbox.length;
  const ib = $('inboxBtn');
  ib.innerHTML = n ? `Events<span class="badge">${n}</span>` : 'Events';
  ib.classList.toggle('has', n > 0);
}

// ---------------- map overlay: armies, capitals, paths ----------------
function drawOverlay(ctx, view) {
  const { state, world } = G;
  if (!state) return;
  const me = state.pol[state.player];
  const enemies = enemiesOf(state, state.player);
  // Norse capitals as diamonds (Plate I style)
  for (const p of Object.values(state.pol)) {
    if (!p.alive || !p.norse || p.cap == null || p.type === 'lifeline') continue;
    const [x, y] = view.toScreen(world.P[p.cap].cx, world.P[p.cap].cy);
    if (x < -10 || y < -10 || x > view.W + 10 || y > view.H + 10) continue;
    const r = p.id === state.player ? 6 : 4.5;
    ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y); ctx.closePath();
    ctx.fillStyle = '#8b2e2a'; ctx.fill(); ctx.strokeStyle = '#f2ead7'; ctx.lineWidth = 1.2; ctx.stroke();
  }
  // sieges: a ring that fills as the land is worn down
  for (let i = 0; i < state.prov.length; i++) {
    const pr = state.prov[i];
    if (!(pr.siege > 0) || pr.occ) continue;
    if (!(pr.o === state.player || pr.sieger === state.player || view.cam.s > 0.6)) continue;
    const [x, y] = view.toScreen(world.P[i].cx, world.P[i].cy);
    if (x < -20 || y < -20 || x > view.W + 20 || y > view.H + 20) continue;
    ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(242,234,215,0.9)'; ctx.beginPath(); ctx.arc(x, y, 11, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#8b2e2a'; ctx.beginPath(); ctx.arc(x, y, 11, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, pr.siege)); ctx.stroke();
  }
  // our hosts' marching orders
  for (const a of armiesOf(me)) {
    if (!a.path.length) continue;
    const sel = a.id === G.armySel;
    ctx.strokeStyle = sel ? 'rgba(139,46,42,0.95)' : 'rgba(139,46,42,0.6)'; ctx.lineWidth = sel ? 3 : 2; ctx.setLineDash([6, 4]);
    ctx.beginPath();
    const pts = [a.loc, ...a.path].map((i) => view.toScreen(world.P[i].cx, world.P[i].cy));
    pts.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke(); ctx.setLineDash([]);
    const [ex, ey] = pts[pts.length - 1];
    ctx.fillStyle = '#8b2e2a'; ctx.beginPath(); ctx.arc(ex, ey, sel ? 5 : 3.5, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#f2ead7'; ctx.lineWidth = 1.2; ctx.stroke();
  }
  // hosts: one banner per host, stacked where several stand together
  const hits = [];
  const here = {};
  for (const p of Object.values(state.pol)) {
    if (!p.alive) continue;
    const mine = p.id === state.player;
    if (!(mine || enemies.has(p.id) || view.cam.s > 0.6)) continue;
    for (const a of armiesOf(p)) (here[a.loc] = here[a.loc] || []).push({ p, a, mine });
  }
  ctx.font = '700 14.5px "Cormorant Garamond", Georgia, serif';
  for (const loc in here) {
    const [x, y] = view.toScreen(world.P[loc].cx, world.P[loc].cy);
    if (x < -40 || y < -40 || x > view.W + 40 || y > view.H + 90) continue;
    const list = here[loc].sort((u, v) => (v.mine - u.mine) || (v.a.men - u.a.men));
    list.forEach(({ p, a, mine }, k) => {
      const foe = enemies.has(p.id);
      const label = fmt(a.men) + (a.path.length ? ' ▸' : '');
      const w = Math.max(34, ctx.measureText(label).width + 16);
      const yy = y - 21 - k * 24;
      const sel = mine && a.id === G.armySel;
      ctx.fillStyle = mine ? '#8b2e2a' : foe ? '#3a3226' : 'rgba(58,50,38,0.6)';
      ctx.strokeStyle = sel ? '#e3b23c' : '#f2ead7'; ctx.lineWidth = sel ? 3 : 1.5;
      ctx.beginPath(); ctx.rect(x - w / 2, yy - 10.5, w, 21); ctx.fill(); ctx.stroke();
      ctx.fillStyle = p.color; ctx.fillRect(x - w / 2 + 2, yy - 8.5, 5, 17);
      ctx.fillStyle = '#f2ead7'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label, x + 2, yy + 1);
      if (k === 0) { ctx.beginPath(); ctx.moveTo(x, yy + 10.5); ctx.lineTo(x, y - 2); ctx.strokeStyle = mine ? '#8b2e2a' : '#3a3226'; ctx.lineWidth = 1.5; ctx.stroke(); }
      hits.push({ x0: x - Math.max(24, w / 2 + 4), x1: x + Math.max(24, w / 2 + 4), y0: yy - (k === list.length - 1 ? 18 : 12), y1: yy + (k === 0 ? 22 : 12), pid: p.id, aid: a.id, loc: +loc, mine });
    });
  }
  G.armyHits = hits;
  // battle flash
  const bf = state.battleFlash;
  if (bf && bf.y * 12 + bf.m >= state.y * 12 + state.m - 2) {
    const [x, y] = view.toScreen(world.P[bf.i].cx, world.P[bf.i].cy);
    ctx.strokeStyle = bf.won ? '#4d6b3a' : '#8b2e2a'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(x - 8, y - 8); ctx.lineTo(x + 8, y + 8); ctx.moveTo(x + 8, y - 8); ctx.lineTo(x - 8, y + 8); ctx.stroke();
  }
}

// ---------------- interactions ----------------
function onTap(i, x, y) {
  const st = G.state;
  if (!st) return;
  if (G.view.highlight) { G.view.highlight = null; G.view.dirty = true; }
  const hit = x == null ? null : (G.armyHits || []).filter((a) => x >= a.x0 && x <= a.x1 && y >= a.y0 && y <= a.y1).sort((a, b) => b.mine - a.mine)[0];
  // a host is waiting for orders: this tap is its destination
  if (G.moveArmy != null) {
    const me = st.pol[st.player];
    const a = armyById(me, G.moveArmy);
    if (!a) { G.endMove(); return; }
    if (hit && hit.mine && hit.aid !== a.id) { G.selectArmy(hit.aid); return; } // tapped another host of ours: take that one in hand instead
    const to = hit ? hit.loc : i;
    if (to < 0) { toast('Tap a province on land (or Cancel).'); return; }
    if (to === a.loc && !a.path.length) { G.endMove(); G.open('army', a.id); return; }
    const res = G.exec({ type: 'march', i: to, aid: a.id });
    if (res && res.ok) G.endMove(true);
    return;
  }
  if (hit) {
    if (hit.mine) G.selectArmy(hit.aid);
    else { G.select(hit.loc); G.open('prov', hit.loc); }
    return;
  }
  if (i < 0) { G.select(-1); G.armySel = null; if (G.sheet && (G.sheet.kind === 'prov' || G.sheet.kind === 'army')) G.close(); return; }
  G.select(i);
  G.open('prov', i);
  // if the panel now covers the tapped province, slide the map so it shows beside the panel
  const [sx, sy] = G.view.toScreen(G.world.P[i].cx, G.world.P[i].cy);
  const r = $('sheet').getBoundingClientRect();
  if (sx > r.left - 10 && sx < r.right + 10 && sy > r.top - 10 && sy < r.bottom + 10) G.focus(i);
}
// Take a host in hand: it is highlighted and the next tap on the map sends it there.
G.selectArmy = (aid) => {
  const st = G.state, me = st.pol[st.player];
  const a = armyById(me, aid);
  if (!a) return;
  G.armySel = aid; G.moveArmy = aid;
  if (G.sheet) G.close();
  const o = $('orders'); o.innerHTML = '';
  const where = G.world.P[a.loc].name;
  o.append(h('span', {}, `${a.name} · ${a.men} men`, h('small', {}, a.path.length ? `marching to ${G.world.P[a.path[a.path.length - 1]].name} — tap the map to change its orders` : `at ${where} — tap where it should go`)),
    h('button', { onclick: () => { G.endMove(true); G.open('army', aid); } }, 'Details'),
    h('button', { onclick: () => G.endMove() }, 'Cancel'));
  o.classList.remove('hidden');
  const [sx, sy] = G.view.toScreen(G.world.P[a.loc].cx, G.world.P[a.loc].cy);
  if (sx < 30 || sy < 60 || sx > G.view.W - 30 || sy > G.view.H - 30) G.focus(a.loc);
  G.view.dirty = true;
};
G.endMove = (keepSel) => { G.moveArmy = null; if (!keepSel) G.armySel = null; const o = $('orders'); if (o) o.classList.add('hidden'); if (G.view) G.view.dirty = true; };
// Centre a province in the part of the map not covered by the open panel.
G.focus = (i, s) => {
  let ox = 0, oy = 0;
  if (G.sheet) { const r = $('sheet').getBoundingClientRect(); if (r.width < G.view.W * 0.8) ox = r.right / 2; else oy = -(G.view.H - r.top) / 2; }
  G.view.centerOn(i, s, ox, oy);
};
G.select = (i) => { G.view.sel = i; G.view.dirty = true; };

function quickInfo(i) {
  const { state, world } = G;
  const pr = state.prov[i], W = world.P[i];
  const o = pr.o ? polityName(state, state.pol[pr.o]) : 'unclaimed';
  return `${provName(world, state, i)} — ${pr.o ? o : 'no single authority'}, ${fmt(total(pr.pop))} people`;
}

G.reachCache = () => {
  const key = `${G.state.y}-${G.state.m}-${G.state.player}`;
  if (G.reachKey !== key) { G.reach = reachMap(G.world, G.state, G.state.player); G.reachKey = key; }
  return G.reach;
};
G.showReach = () => {
  const r = G.reachCache(); const p = G.state.pol[G.state.player]; const b = reachBudget(p);
  const set = [];
  for (let i = 0; i < r.length; i++) { if (!(r[i] <= b)) continue; const c = canFound(G.world, G.state, p.id, i, r); if (c.ok || /^Needs |^The thing/.test(c.why || '')) set.push(i); }
  if (!set.length) return toast(`Nothing can be colonised within your reach of ${Math.round(b)} km. Better ships lengthen it.`, 4500);
  G.view.highlight = set; G.view.dirty = true;
  const near = set.reduce((a, i) => (r[i] < r[a] ? i : a), set[0]);
  G.view.centerOn(near, Math.min(G.view.cam.s, 0.22));
  toast(`${set.length} places a colony could be planted (shaded). Tap one.`, 5000);
};

G.exec = (cmd) => {
  const before = G.state.player;
  const res = simExec(G.world, G.state, cmd);
  if (G.state.player !== before) { const np = G.state.pol[G.state.player]; G.goneShown = false; G.close(); if (np && np.cap != null) G.view.centerOn(np.cap, 0.6); }
  if (res && res.msg) toast(res.msg);
  G.reachKey = '';
  refresh(true);
  return res;
};

G.setMode = (m) => {
  G.mode = m; refresh(true);
  const tag = $('modeTag');
  if (m === 'political') tag.classList.add('hidden'); else { tag.classList.remove('hidden'); tag.textContent = MODES.find((x) => x.id === m).name; }
};

// ---------------- sheet ----------------
G.open = (kind, arg, tab) => { if (G.moveArmy != null) G.endMove(true); if (kind === 'army') G.armySel = arg; const prev = G.sheet;
  // Back: a people's or a host's page remembers the panel it was opened from; so does the ledger, and a page opened from
  // the ledger. G.backTo is set only while the Back button itself opens a panel: that panel takes up its own way back again.
  const from = prev && prev.kind !== kind && ((['polity', 'army'].includes(kind) && ['diplo', 'prov', 'realm', 'colonies', 'polity', 'reckon'].includes(prev.kind)) || (kind === 'reckon' && ['diplo', 'prov', 'realm', 'colonies', 'polity', 'army', 'ledger', 'menu'].includes(prev.kind)));
  const back = G.backTo !== undefined ? G.backTo : from ? { kind: prev.kind, arg: prev.arg, tab: prev.tab, back: kind === 'reckon' || prev.kind === 'reckon' ? prev.back || null : null } : (prev && prev.kind === kind && prev.back) || null;
  G.sheet = { kind, arg, tab, back }; document.body.classList.add('sheet-open'); document.body.dataset.sheet = kind; for (const b of document.querySelectorAll('.dbtn')) b.classList.toggle('on', b.dataset.p === kind); renderSheet(); $('sheet').classList.remove('hidden');
  if (kind === 'army') { const a = armyById(G.state.pol[G.state.player], arg); if (a) { const [sx, sy] = G.view.toScreen(G.world.P[a.loc].cx, G.world.P[a.loc].cy); const r = $('sheet').getBoundingClientRect(); if (sx > r.left - 30 && sx < r.right + 30 && sy > r.top - 30 && sy < r.bottom + 30) G.focus(a.loc); } } };
G.close = () => { G.sheet = null; document.body.classList.remove('sheet-open'); delete document.body.dataset.sheet; $('sheet').classList.add('hidden'); if (G.view) G.view.dirty = true; for (const b of document.querySelectorAll('.dbtn')) b.classList.remove('on'); };

function renderSheet() {
  const s = G.sheet; if (!s || !G.state) return;
  const map = { prov: () => provinceSheet(G, s.arg), realm: () => realmSheet(G, s.tab), diplo: () => peoplesSheet(G), polity: () => politySheet(G, s.arg), colonies: () => coloniesSheet(G, s.arg), modes: () => modesSheet(G), ledger: () => ledgerSheet(G, s.tab), menu: () => menuSheet(G), army: () => armySheet(G, s.arg), reckon: () => reckonSheet(G, s.tab, s.arg) };
  if (!map[s.kind]) return;
  let res;
  try { res = map[s.kind](); } catch (e) { console.error(e); res = { title: 'Error', body: [String(e)] }; }
  const body = $('sheetBody');
  const scroll = body.scrollTop;
  const t = $('sheetTitle'); t.innerHTML = ''; t.append(res.title);
  const hd = $('sheet').querySelector('header'); const ob = hd.querySelector('.back'); if (ob) ob.remove();
  if (s.back) hd.prepend(h('button', { class: 'x back', 'aria-label': 'Back', onclick: () => { G.backTo = s.back.back || null; try { G.open(s.back.kind, s.back.arg, s.back.tab); } finally { G.backTo = undefined; } } }, '‹'));
  const tabs = $('sheetTabs'); tabs.innerHTML = '';
  if (res.tabs) { tabs.style.display = ''; for (const [k, l] of res.tabs) tabs.append(h('button', { class: k === res.tab ? 'on' : '', onclick: () => { G.sheet.tab = k; $('sheetBody').scrollTop = 0; renderSheet(); } }, l)); }
  else tabs.style.display = 'none';
  { const on = tabs.querySelector('.on'); if (on && tabs.scrollWidth > tabs.clientWidth + 2) tabs.scrollLeft = Math.max(0, on.offsetLeft - (tabs.clientWidth - on.offsetWidth) / 2); } // a long row of tabs keeps the open one in view
  body.innerHTML = ''; body.append(...res.body);
  body.scrollTop = scroll;
}

// ---------------- events ----------------
function openNextEvent(manual) {
  const st = G.state; if (!st) return;
  if (!st.inbox.length) { if (manual) toast('No events waiting.'); return; }
  const ev = st.inbox.find(isMajor) || st.inbox[0];
  let r;
  try { r = renderEvent(G.world, st, ev); } catch (e) { console.error(e); st.inbox.splice(st.inbox.indexOf(ev), 1); return; }
  const mo = $('modal'); mo.innerHTML = '';
  const shown = performance.now();
  G.inboxManual = !!manual; // opened by hand: after a choice, step on to the next waiting matter
  // a minor matter can be put aside (it is settled without us in time); a card about a place can show that place first
  const later = isMajor(ev) ? null : h('button', { class: 'x later', 'aria-label': 'Decide later', onclick: () => { G.inboxManual = false; mo.classList.add('hidden'); } }, '×');
  const d = ev.data || {};
  const at = d.i != null && G.world.P[d.i] ? d.i : d.pid && st.pol[d.pid] && st.pol[d.pid].cap != null ? st.pol[d.pid].cap : null;
  const look = at == null ? null : h('button', { class: 'opt look', onclick: () => { G.inboxManual = false; mo.classList.add('hidden'); G.close(); G.view.centerOn(at, Math.max(G.view.cam.s, 0.6)); G.select(at); toast('Tap Events when you have looked.', 4000); } }, 'Look at the map first', h('small', {}, `It concerns ${G.world.P[at].name}.`));
  // the ledger explains every figure a card names: the matter is set aside, not settled, and waits under Events
  const ask = h('button', { class: 'ask', onclick: () => { G.inboxManual = false; mo.classList.add('hidden'); const [t, a] = ledgerTabFor(ev, r); G.open('reckon', a, t); toast('The matter waits. Tap Events, or the button at the head of the ledger, to come back to it.', 5000); } }, 'What do these numbers mean?');
  // every value the card's options name, explained on the card itself: what it is now and what it drives
  let terms = [];
  try { terms = notesFor(st, st.player, r.opts.map((o) => `${o.t} ${o.tip} ${o.why}`).join(' ')); } catch (e) { terms = []; }
  const gloss = terms.length ? h('details', { class: 'gloss' }, h('summary', {}, `What these mean (${terms.length})`), terms.map((t) => h('p', {}, t.text))) : null;
  const card = h('div', { class: 'card' }, later,
    artNode(artKey(ev.eid), r.art), h('h1', {}, r.title), h('div', { class: 'when' }, `${MONTHS[ev.m]} ${ev.y}${st.inbox.length > 1 ? ` · ${st.inbox.length - 1} more waiting` : ''}`),
    h('div', { class: 'txt' }, r.text),
    // a card can appear under a finger that was aiming at the map: ignore taps in its first moments
    // an option whose price cannot be paid is shown greyed out, with the reason, and cannot be chosen
    h('div', { class: 'opts' }, r.opts.map((o, k) => h('button', { class: 'opt' + (o.disabled ? ' off' : ''), disabled: !!o.disabled, onclick: () => { if (!o.disabled && performance.now() - shown > (manual ? 0 : 450)) choose(ev.uid, k); } }, o.t, o.tip ? h('small', {}, o.tip) : null, o.disabled && o.why ? h('small', {}, o.why) : null)), look), gloss, ask);
  mo.append(card); mo.classList.remove('hidden');
  G.lastInboxUid = st.nextId;
}

// The page of the ledger that explains what a card's options touch: [tab, arg]. The estates unless the card says otherwise.
function ledgerTabFor(ev, r) {
  const d = ev.data || {};
  const txt = r.opts.map((o) => `${o.t} ${o.tip}`).join(' ');
  if (/loyalty|influence|chiefs|farmers|smiths|keepers/i.test(txt)) return ['estates', null];
  if (['colony_proposal', 'colony_loosens', 'severed', 'interpreters', 'faith_fusion'].includes(ev.eid) || /\bBond\b/.test(txt)) return ['bond', null];
  if (/opinion|think better|remember/i.test(txt) && d.pid && G.state.pol[d.pid] && G.state.pol[d.pid].alive) return ['peoples', d.pid];
  if (['faith_folk', 'faith_oldgods', 'recognition'].includes(ev.eid) || /saga|speech|faith|intermarriage/i.test(txt)) return ['people', null];
  if (/goods|iron|renown|horses|settlers/i.test(txt)) return ['realm', null];
  return ['estates', null];
}
G.openEvents = () => openNextEvent(true);

function choose(uid, k) {
  const before = G.state.player;
  const evNow = G.state.inbox.find((e) => e.uid === uid), placeNow = evNow && evNow.data && evNow.data.i != null && G.world.P[evNow.data.i] ? evNow.data.i : null;
  const res = simExec(G.world, G.state, { type: 'choose', uid, opt: k });
  $('modal').classList.add('hidden');
  if (G.state.player !== before) { // followed the drift
    const np = G.state.pol[G.state.player];
    G.goneShown = false; G.close();
    if (np && np.cap != null) G.view.centerOn(np.cap, 0.6);
    toast(`You now lead ${polityName(G.state, np)}.`, 4000);
  } else if (res && res.msg) toast(res.msg, 3500);
  if (placeNow != null && evNow.eid === 'ore_walkers') { G.setMode('iron'); G.close(); G.view.centerOn(placeNow, Math.max(G.view.cam.s, 0.6)); G.select(placeNow); toast(`Bog iron at ${G.world.P[placeNow].name}: shown on the Iron map.`, 5000); }
  refresh(true);
  if (G.state.inbox.some(isMajor)) setTimeout(() => openNextEvent(false), 120);
  else if (G.state.over) legacy();
  else if (G.inboxManual && G.state.inbox.length) setTimeout(() => openNextEvent(true), 120); // going through the waiting matters by hand: show the next
  else if (G.resumeAfter) { G.resumeAfter = false; setRunning(true); }
  else coachMaybe();
}

G.confirm = (q, yes, yesLabel = 'Yes', noLabel = 'No', danger = false, note = '') => {
  const m = $('modal'); m.innerHTML = '';
  m.append(h('div', { class: 'card', style: 'display:block' }, h('h1', {}, q), note ? h('div', { class: 'txt', style: 'margin-top:8px' }, note) : null, h('div', { class: 'opts', style: 'margin-top:10px' },
    h('button', { class: 'opt' + (danger ? ' danger' : ''), onclick: () => { m.classList.add('hidden'); yes(); } }, yesLabel),
    h('button', { class: 'opt', onclick: () => m.classList.add('hidden') }, noLabel))));
  m.classList.remove('hidden');
};

G.confirmWar = (pid) => {
  const st = G.state, me = st.pol[st.player], q = st.pol[pid];
  const r = st.rel[[me.id, pid].sort().join('|')] || {};
  const kin = r.ally || (r.mar || 0) >= 1;
  // every cost with its number (war.declareWar musters a host for a people that has none; core.economyMonth takes the upkeep)
  const field = fieldMen(me), muster = Math.floor(Math.min(me.manpower || 0, armyCap(st, me)));
  const men = field || (muster >= MIN_HOST ? muster : 0);
  const inc = me.income == null ? '' : `; income is now ${me.income < 0 ? '−' : '+'}${Math.abs(me.income).toFixed(2)} a month`;
  const host = field ? `Your ${field} men already under arms cost ${(men * UPKEEP).toFixed(2)} goods a month (${UPKEEP} a man${inc}).`
    : men ? `A host of ${men} men musters at your chief seat and costs ${(men * UPKEEP).toFixed(2)} goods a month (${UPKEEP} a man${inc}).`
      : `Too few men answer to muster a host now: the levy stands at ${Math.floor(me.manpower || 0)} and a host needs ${MIN_HOST}. A host costs ${UPKEEP} goods a man each month.`;
  const pcs = (a) => `${Math.round(a[0] * 100)} to ${Math.round(a[1] * 100)}%`;
  G.confirm(`Declare war on ${polityName(st, q)}?`, () => G.exec({ type: 'diplo', target: pid, act: 'war' }), 'Declare war', 'Not now', true,
    `${kin ? `They are your sworn friends or kin by marriage: it costs ${LK.kinWarRenown} renown and ${LK.kinWarChiefs} of the chiefs’ loyalty, and the ties are broken. ` : ''}${host} The loser of a battle loses ${pcs(LK.battleLoss)} of his men, the winner ${pcs(LK.battleWin)}. Peace is made from their page; a truce of 10 years follows it.`);
};
G.legacy = () => legacy();
G.showCard = (c) => showCard(c);
G.setRunning = (on) => setRunning(on);
G.pokeNews = () => warNews();

G.help = () => {
  const m = $('modal'); m.innerHTML = '';
  m.append(h('div', { class: 'card', style: 'display:block' }, h('button', { class: 'x later', 'aria-label': 'Close', onclick: () => m.classList.add('hidden') }, '×'), h('div', { class: 'art' }, '❧'), h('h1', {}, 'How to play'),
    HELP.map(([a, b]) => h('div', { class: 'txt' }, h('b', {}, a + '. '), b)),
    h('div', { class: 'opts' }, h('button', { class: 'opt', onclick: () => m.classList.add('hidden') }, 'To the map'))));
  m.classList.remove('hidden');
};

let toastT = null;
function toast(msg, ms = 2600) {
  const t = $('toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), ms);
}
G.toast = toast;

// ---------------- saving ----------------
// Outside Claude every version of the game lives on one site, so each keeps its own saves; a later version cannot
// overwrite a game in hand. Inside Claude each version is its own page with its own storage, and the old names stay.
const NS = window.__ARTIFACT__ ? 'vinland' : `vinland.${BUILD_ID}`;
const KEY = (k) => `${NS}.save.${k}`;
const META = (k) => `${NS}.meta.${k}`;
function serialize() { return JSON.stringify({ v: SAVE_V, saved: Date.now(), state: G.state }); }
function writeSave(k) {
  const s = G.state;
  const ok = store.set(KEY(k), serialize());
  if (ok) store.set(META(k), `${polityName(s, s.pol[s.player])}, ${MONTHS[s.m]} ${s.y}`);
  return ok;
}
// The site's storage is shared by every version kept on the device (and anything else on the same address). When the
// autosave cannot be written the player is told once, and offered the room taken by other versions' saves.
let saveWarned = false;
function otherSaves() {
  const out = [];
  try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); const m = /^vinland\.(v[0-9a-z.]+)\.(save|meta)\./.exec(k || ''); if (m && `vinland.${m[1]}` !== NS) out.push([k, m[1]]); } } catch (e) { /* no storage */ }
  return out;
}
function autosave() {
  if (!G.state || G.state.over) return;
  if (writeSave('auto') || saveWarned) return;
  saveWarned = true;
  const old = otherSaves(), vers = [...new Set(old.map((x) => x[1]))];
  if (!store.persistent || !old.length) { toast('The game could not be saved: this browser’s storage is full or blocked. Menu → Export save as a file keeps a copy.', 8000); return; }
  setRunning(false);
  G.confirm('The game could not be saved', () => { for (const [k] of old) store.del(k); saveWarned = false; toast(writeSave('auto') ? 'Cleared, and the game is saved.' : 'Still no room: Menu → Export save as a file keeps a copy.', 5000); }, `Delete the saves of ${vers.join(', ')}`, 'Keep them', true,
    `The storage this site may use on the device is full. Saved games of ${vers.length === 1 ? 'another version' : 'other versions'} (${vers.join(', ')}: ${old.filter((x) => /\.save\./.test(x[0])).length} in all) take up room. Deleting them cannot be undone; this version’s own saves are not touched. Menu → Export save as a file keeps a copy either way.`);
}
// A save is only used if it is from this version and fits this map.
function readSave(raw) {
  try {
    const d = JSON.parse(raw);
    const s = d && d.state;
    if (!s || d.v !== SAVE_V || !Array.isArray(s.prov) || s.prov.length !== G.world.P.length || !s.pol || !Array.isArray(s.wars) || !Array.isArray(s.inbox) || !s.pol[s.player]) return null;
    return s;
  } catch (e) { return null; }
}
G.save = (k) => { const go = () => { toast(writeSave(k) ? `Saved to slot ${k}.` : 'Could not save: this browser\u2019s storage is full or blocked.', 3500); renderSheet(); }; const m = G.slotMeta(k); if (m) G.confirm(`Overwrite slot ${k}?`, go, 'Overwrite', 'Keep it', false, `It holds: ${m}.`); else go(); };
G.slotMeta = (k) => (store.get(KEY(k)) ? store.get(META(k)) || 'a saved game' : null);
G.load = (k) => {
  const raw = store.get(KEY(k)); if (!raw) return toast('Nothing saved there.');
  const s = readSave(raw);
  if (!s) return toast('That save is from an older version of the game and cannot be opened.', 4500);
  const go = () => { begin(s); toast('Loaded.'); };
  if (G.state && $('title').classList.contains('hidden') && !G.state.over) G.confirm('Load that game?', go, 'Load', 'Stay here', false, 'The game in hand is kept only as its last autosave.'); else go();
};
// A bug report: the seed, the scenario and every command given, as text to copy. Small enough to paste into a message.
G.bugReport = () => {
  const st = G.state;
  const text = JSON.stringify({ vinland: BUILD_ID, seed: st.seed, scenario: st.scenario || 1000, player: st.player, y: st.y, m: st.m, rng: st.rng, cmds: st.cmds || [] });
  const ta = h('textarea', { readonly: true, style: 'width:100%;height:120px;font:12px monospace' }); ta.value = text;
  const say = h('div', { class: 'when' }, `${Math.round(text.length / 1024)} KB · ${(st.cmds || []).length} commands since the start`);
  const copy = h('button', { class: 'opt', onclick: async () => { ta.select(); let ok = false; try { await navigator.clipboard.writeText(text); ok = true; } catch (e) { try { ok = document.execCommand('copy'); } catch (e2) { ok = false; } } say.textContent = ok ? 'Copied. Paste it into your message.' : 'Could not copy by itself: press and hold in the box, choose Select all, then Copy.'; } }, 'Copy', h('small', {}, 'Then paste it into your message. It holds the seed and every command you have given, nothing else.'));
  const mo = $('modal'); mo.innerHTML = '';
  mo.append(h('div', { class: 'card' }, h('h1', {}, 'A bug report'), say, h('div', { class: 'txt' }, 'This game can be replayed exactly from its seed and your commands. The text below is all that is needed to see what you saw.'), ta, h('div', { class: 'opts' }, copy, h('button', { class: 'opt', onclick: () => mo.classList.add('hidden') }, 'Close'))));
  mo.classList.remove('hidden');
};
G.exportSave = () => {
  const blob = new Blob([serialize()], { type: 'application/json' });
  const a = h('a', { href: URL.createObjectURL(blob), download: `vinland-${G.state.y}.json` }); document.body.append(a); a.click(); a.remove();
};
G.importSave = () => {
  const inp = h('input', { type: 'file', accept: '.json,application/json' });
  inp.onchange = async () => { const s = readSave(await inp.files[0].text()); if (s) { begin(s); toast('Loaded.'); } else toast('That file is not a save from this version.', 4000); };
  inp.click();
};

// A game brought from another device (or from the version inside Claude): the text of Menu → Copy a bug report holds
// the seed and every command, and the game is played again from them. The dice (rng) at the end tell whether this
// build played it exactly as the other did.
async function replayReport(rep) {
  const world = G.world, busy = $('busy');
  const state = startGame(world, { seed: rep.seed });
  const run = (until, label) => new Promise((res, rej) => {
    const step = () => {
      const t0 = performance.now();
      try {
        while (until() && !state.ended && performance.now() - t0 < 40) tick(world, state);
      } catch (e) { rej(e); return; }
      busy.textContent = `${label}… ${state.y}`;
      if (until() && !state.ended) setTimeout(step, 0); else res();
    };
    step();
  });
  busy.classList.remove('hidden');
  try {
    if ((rep.scenario || 1000) > 1000) { // as newScenario does it
      const pl = state.player;
      state.inbox = []; state.headless = true; state.pol[pl].ai = true;
      await run(() => state.y < rep.scenario, 'The sagas are recited');
      state.headless = false; state.inbox = [];
      let p = state.pol[pl];
      if (!p.alive) p = Object.values(state.pol).find((q) => q.homeland && q.alive);
      state.player = p.id; p.ai = false; state.scenario = rep.scenario; state.pause = false;
    }
    const end = rep.y * 12 + rep.m;
    for (const [t, cmd] of rep.cmds) {
      if (t > end) break;
      await run(() => state.y * 12 + state.m < t, 'The game is played again');
      simExec(world, state, cmd);
    }
    await run(() => state.y * 12 + state.m < end, 'The game is played again');
  } finally { busy.classList.add('hidden'); }
  return state;
}
const CMDS_KEPT = 30000; // commands.js keeps this many; a longer game has lost its first ones and cannot be replayed
G.importReport = () => {
  if (G.state) setRunning(false); // the game in hand must not run on behind the replay
  const inHand = G.state && !G.state.over ? `${polityName(G.state, G.state.pol[G.state.player])}, ${MONTHS[G.state.m]} ${G.state.y}` : store.get(META('auto'));
  const ta = h('textarea', { placeholder: 'Paste the report here', style: 'width:100%;height:120px;font:12px monospace' });
  const say = h('div', { class: 'when' }, '');
  const mo = $('modal'); mo.innerHTML = '';
  const close = () => mo.classList.add('hidden');
  const go = async () => {
    let rep = null;
    try { rep = JSON.parse(ta.value.trim()); } catch (e) { rep = null; }
    if (!rep || typeof rep.seed !== 'number' || !Array.isArray(rep.cmds) || typeof rep.y !== 'number' || typeof rep.m !== 'number') { say.textContent = 'That is not a whole report: on the other device use Menu → Copy a bug report, and paste all of it.'; return; }
    if (rep.cmds.length >= CMDS_KEPT) { say.textContent = `That game is too long to bring over this way: only its last ${CMDS_KEPT} commands are kept, and it cannot be played again without the first. Use Menu → Export save as a file there, and Import here, between copies of the same version.`; return; }
    close();
    let state = null;
    try { state = await replayReport(rep); } catch (e) { toast('The report could not be played again: ' + String((e && e.message) || e).slice(0, 80), 6000); return; }
    const exact = rep.vinland === BUILD_ID && state.rng === rep.rng && state.y === rep.y && state.m === rep.m;
    const take = () => { begin(state); autosave(); toast(exact ? 'The game is brought over exactly as it stood.' : 'Brought over, replayed under this version’s rules.', 4000); };
    if (exact) take();
    else G.confirm('This game was played on another version', take, 'Take it as replayed', 'Leave it', false, `The report is from build ${rep.vinland || 'unknown'}; this is ${BUILD_ID}. The same commands under this version’s rules gave a different game: it stands at ${MONTHS[state.m]} ${state.y} with ${ownedProvinces(state, state.player).length} province${ownedProvinces(state, state.player).length === 1 ? '' : 's'}${state.pol[state.player].alive ? '' : ', and our people did not survive'}. Only a report from the same version comes over exactly.${inHand ? ` Taking it replaces the game in hand here (${inHand}).` : ''}`);
  };
  mo.append(h('div', { class: 'card' }, h('h1', {}, 'Bring a game here'), say,
    h('div', { class: 'txt' }, `On the other device (or in the version inside Claude) open Menu → Copy a bug report, and paste the text below. The game is played again here from its seed and commands: exactly, if both are version ${BUILD_ID}.${inHand ? ` It takes the place of the game in hand here (${inHand}): save that to a slot first if you want it kept.` : ''}`),
    ta, h('div', { class: 'opts' }, h('button', { class: 'opt', onclick: go }, 'Play it again here'), h('button', { class: 'opt', onclick: close }, 'Close'))));
  mo.classList.remove('hidden');
};

// ---------------- legacy ----------------
function legacy() { setRunning(false); G.close(); showLegacy(G); }

boot().catch((e) => { console.error(e); document.getElementById('scen').textContent = 'Could not load the atlas: ' + e.message; });
