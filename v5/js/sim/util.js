// Shared helpers over sim state. No DOM.
import { CULTURES, HYBRID_NAMES, isNorseDescended, PTYPE, MONTHS, FUSION_BY_FAITH } from './content.js';

export const total = (pop) => { let t = 0; for (const k in pop) t += pop[k]; return t; };
export const norseIn = (pop) => { let t = 0; for (const k in pop) if (isNorseDescended(k)) t += pop[k]; return t; };
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const relKey = (a, b) => (a < b ? a + '|' + b : b + '|' + a);
export const dateStr = (s) => `${MONTHS[s.m]} ${s.y}`;

export function cultureInfo(state, c) {
  if (CULTURES[c]) return CULTURES[c];
  if (c.startsWith('h_')) {
    const base = c.slice(2);
    const b = CULTURES[base] || { name: base, color: '#bbb', group: 'other' };
    return { name: HYBRID_NAMES[base] || `Norse–${b.name}`, group: 'hybrid', partner: base, partnerGroup: b.group, rel: FUSION_BY_FAITH[b.rel] || 'fusion_other', color: mix(b.color, '#bf9181', 0.5), econ: 'farm', boat: b.boat };
  }
  return { name: c, color: '#bbb', group: 'other', rel: 'northern' };
}

export function mix(a, b, t) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const r = Math.round(((pa >> 16) & 255) * (1 - t) + ((pb >> 16) & 255) * t);
  const g = Math.round(((pa >> 8) & 255) * (1 - t) + ((pb >> 8) & 255) * t);
  const bl = Math.round((pa & 255) * (1 - t) + (pb & 255) * t);
  return '#' + ((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1);
}

// The seat: the people a human leads. A few rules of scarcity apply to the seat alone (stores that spoil sooner,
// loyalty that bites, prices that grow with the realm), because the AI peoples do not plan around them and the history
// of the continent is tuned without them. state.seatRules forces them for an AI-led player seat (tests).
export const isSeat = (state, p) => !!p && p.id === state.player && (p.ai === false || !!state.seatRules);

export function majorityCulture(pop) {
  let best = null, bv = -1;
  for (const k in pop) if (pop[k] > bv) { bv = pop[k]; best = k; }
  return best;
}

export function isNorsePolity(p) { return p && (p.type === 'norse' || p.type === 'raiders' || p.norse === true); }

export function polityName(state, p) {
  if (!p) return 'Unclaimed';
  if (p.nameOverride) return p.nameOverride;
  if (!p.names) return p.id;
  if (p.mounted) { const m = p.names.find((n) => n[0] === 1); if (m) return m[1]; }
  let nm = p.names[0][1];
  for (const [y, n] of p.names) if (y >= 1000 && y <= state.y) nm = n;
  return nm;
}

export function ownedProvinces(state, pid) {
  const out = [];
  for (let i = 0; i < state.prov.length; i++) if (state.prov[i].o === pid) out.push(i);
  return out;
}

export function polityPop(state, pid) {
  let t = 0;
  for (const pr of state.prov) if (pr.o === pid) t += total(pr.pop);
  return t;
}

export function polityNorse(state, pid) {
  let n = 0, t = 0;
  for (const pr of state.prov) if (pr.o === pid) { n += norseIn(pr.pop); t += total(pr.pop); }
  return { n, t, share: t > 0 ? n / t : 0 };
}

export function capacity(world, state, i) {
  const pr = state.prov[i], W = world.P[i];
  const t = total(pr.pop) || 1;
  const ns = norseIn(pr.pop) / t;
  // Norse pastoralism fused with maize & fisheries adds capacity where Norse live (canon §4.1)
  let k = W.baseCap * (1 + 3.2 * ns * (W.coastal ? 1.3 : 1));
  if (pr.dev) k *= 1 + pr.dev * 0.08;
  return k;
}

export function log(state, text, kind = 'info', pid = null, prov = null, vs = null) {
  state.log.push({ y: state.y, m: state.m, text, kind, pid, prov });
  if (state.log.length > 400) state.log.splice(0, state.log.length - 400);
  if (vs != null) state.log[state.log.length - 1].vs = vs;
}

export function levyRate(p) { return (PTYPE[p.type] || PTYPE.chiefdom).levy; }

export function isAtWar(state, a, b) {
  for (const w of state.wars) {
    if ((w.a.includes(a) && w.d.includes(b)) || (w.a.includes(b) && w.d.includes(a))) return w;
  }
  return null;
}

export function warsOf(state, a) { return state.wars.filter((w) => w.a.includes(a) || w.d.includes(a)); }

export function enemiesOf(state, a) {
  const out = new Set();
  for (const w of state.wars) {
    if (w.a.includes(a)) w.d.forEach((x) => out.add(x));
    if (w.d.includes(a)) w.a.forEach((x) => out.add(x));
  }
  return out;
}

export function getRel(state, a, b) {
  const k = relKey(a, b);
  let r = state.rel[k];
  if (!r) r = state.rel[k] = { op: 0, mar: 0, trade: false, ally: false, truce: 0, feud: false, contact: false };
  return r;
}

// Read-only look at a relation: never creates a record (the UI and filters must not change the simulation).
const NO_REL = Object.freeze({ op: 0, mar: 0, trade: false, ally: false, truce: 0, feud: false, contact: false });
export function peekRel(state, a, b) { return state.rel[relKey(a, b)] || NO_REL; }

export function neighborsOfPolity(world, state, pid) {
  const out = new Set();
  for (let i = 0; i < state.prov.length; i++) {
    if (state.prov[i].o !== pid) continue;
    for (const j of world.P[i].nb) { const o = state.prov[j].o; if (o && o !== pid) out.add(o); }
    for (const [j] of world.P[i].sea) { const o = state.prov[j].o; if (o && o !== pid) out.add(o); }
  }
  return out;
}

export function fmt(n) {
  n = Math.round(n);
  if (Math.abs(n) >= 999500) return (n / 1e6).toFixed(1) + 'M';
  if (Math.abs(n) >= 9950) return Math.round(n / 1e3) + 'k';
  if (Math.abs(n) >= 1e3) return (n / 1e3).toFixed(1) + 'k';
  return String(n);
}

// Polities owning land within `hops` steps (land or sea) of a polity's provinces: who you know.
export function nearPolities(world, state, pid, hops = 2) {
  let front = new Set();
  for (let i = 0; i < state.prov.length; i++) if (state.prov[i].o === pid) front.add(i);
  const seen = new Set(front);
  for (let k = 0; k < hops; k++) {
    const nxt = new Set();
    for (const i of front) for (const j of world.P[i].nb.concat(world.P[i].sea.map((s) => s[0]))) if (!seen.has(j)) { seen.add(j); nxt.add(j); }
    front = nxt;
  }
  const out = new Set();
  for (const i of seen) { const o = state.prov[i].o; if (o && o !== pid) out.add(o); }
  return out;
}
// Best craft for crossing open water (0–100). One rule for armies, AI planning and reach.
export function seaCraft(p) {
  const s = p.ships || {};
  return Math.max(s.coastal || 0, s.dugout || 0, s.kayak || 0, s.raiding || 0, (s.canoe || 0) * 0.6, p.type === 'european' ? 100 : 0);
}

// What the player should see as a province's name: canon colony names replace the map name at a colony's seat.
export function provName(world, state, i) {
  const o = state.prov[i].o, p = o && state.pol[o];
  if (p && p.colonyKey && p.cap === i && p.names) return p.names[0][1];
  return world.P[i].name;
}
