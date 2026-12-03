// Simulation orchestrator. Pure: no DOM. The UI calls tick() and exec(); nothing else mutates state.
import { buildWorld } from './world.js';
import { newGame } from './setup.js';
import { storeYear, VOYAGE, popMonth, economyMonth, diseaseMonth, diseaseYear, lifelineYear, ironYear, horsesYear, shipsYear, cultureYear, estatesYear, settlersYear, bondYear, landYear, fixCapitals, setEventHook, invalidatePopCache, homeland } from './core.js';
import { warMonth } from './war.js';
import { diploYear } from './diplo.js';
import { aiYear, aiArmiesMonth } from './ai.js';
import { historyYear } from './history.js';
import { eventsYear, fire } from './events.js';
import { END_YEAR } from './content.js';
import { faithYear } from './faith.js';
import { tiesYear } from './natives.js';
import { total, norseIn, polityName } from './util.js';

export { buildWorld };

export function startGame(world, { seed = 1000 + Math.floor(Math.random() * 1e6), player = 'vin' } = {}) {
  setEventHook((state, eid, pid, data) => fire(world, state, eid, pid, data));
  const state = newGame(world, seed, player);
  fire(world, state, 'landfall', state.player);
  state.pause = false;
  return state;
}

export function bindState(world, state) {
  setEventHook((st, eid, pid, data) => fire(world, st, eid, pid, data));
  invalidatePopCache();
}

export function tick(world, state) {
  if (state.over || state.ended) return;
  invalidatePopCache();
  aiArmiesMonth(world, state);
  warMonth(world, state);
  popMonth(world, state);
  diseaseMonth(world, state);
  economyMonth(world, state);
  // regular voyages to colonies cost the parent
  for (const p of Object.values(state.pol)) {
    if (p.alive && p.policy) { if (p.policy.knarr && p.goods >= 0) p.knarrM = (p.knarrM || 0) + 1; /* unpaid yards build nothing */ if (p.policy.quarantine) p.quarM = (p.quarM || 0) + 1; }
    if (p.alive && p.parent && p.bondMods && p.bondMods.voyages) {
      p.bondMods.voyM = (p.bondMods.voyM || 0) + 1;
      const par = state.pol[p.parent];
      if (par) { par.goods -= VOYAGE.base + (p.cap != null && par.cap != null ? world.dist(p.cap, par.cap) * VOYAGE.perKm : 0.25); if (par.goods < -20) p.bondMods.voyages = false; }
    }
  }
  if (state.m === 8) ironYear(world, state);
  state.m++;
  if (state.m >= 12) {
    state.m = 0; state.y++;
    yearly(world, state);
  }
}

function yearly(world, state) {
  const y = state.y;
  lifelineYear(world, state);
  diseaseYear(world, state);
  horsesYear(world, state);
  shipsYear(world, state);
  cultureYear(world, state);
  estatesYear(world, state);
  settlersYear(world, state);
  bondYear(world, state);
  landYear(world, state);
  faithYear(world, state, (st, eid, pid, data) => fire(world, st, eid, pid, data));
  diploYear(world, state);
  aiYear(world, state);
  tiesYear(world, state, (st, eid, pid, data) => fire(world, st, eid, pid, data));
  historyYear(world, state);
  eventsYear(world, state);
  fixCapitals(world, state);
  for (const p of Object.values(state.pol)) if (p.alive) { p.prestige = Math.max(-50, Math.min(100, p.prestige * 0.98)); storeYear(state, p); p.saga = Math.max(0, Math.min(100, p.saga)); }
  if (y >= END_YEAR) {
    state.ended = true;
    if (!state.headless) {
      const pp = state.pol[state.player];
      if (pp && pp.alive) fire(world, state, 'legacy', state.player);
      else { state.inbox.push({ uid: state.nextId++, eid: 'legacy', pid: state.player, data: {}, y: state.y, m: state.m }); state.pause = true; }
    }
  }
  invalidatePopCache();
}

export function snapshot(world, state) {
  const pols = {};
  for (const p of Object.values(state.pol)) {
    if (!p.alive) continue;
    let t = 0, n = 0, h = 0, k = 0;
    for (const pr of state.prov) if (pr.o === p.id) { t += total(pr.pop); n += norseIn(pr.pop); h += pr.h; k++; }
    pols[p.id] = { t: Math.round(t), n: Math.round(n), h: Math.round(h), k, iron: Math.round(p.iron) };
  }
  state.snapshots.push({ y: state.y, pols });
  if (state.snapshots.length > 40) state.snapshots.shift();
}

// Run with every polity under AI until a target year (scenario starts, tests).
export function fastForward(world, state, year, onProgress) {
  const wasPlayer = state.player;
  const pp = state.pol[wasPlayer];
  state.headless = true;
  if (pp) pp.ai = true;
  state.inbox = [];
  while (state.y < year && !state.ended) {
    tick(world, state);
    if (onProgress && state.m === 0) onProgress(state.y);
  }
  state.headless = false;
  // the player takes the homeland (or whatever it has become)
  let target = state.pol[wasPlayer] && state.pol[wasPlayer].alive ? wasPlayer : (homeland(state) || {}).id;
  if (target) { state.player = target; state.pol[target].ai = false; }
  state.pause = true;
  return state;
}
