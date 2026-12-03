// Warfare (brief §6.10): small numbers, decisive costly battles, terrain & season,
// shield-wall vs forest warfare vs mounted raiders, capture of smiths/iron/horses/people, sieges.
// A people may keep several hosts in the field (p.armies); together they may not exceed armyCap().
import { TERRAIN, isNorseDescended } from './content.js';
import { rand, chance, pick } from './rng.js';
import { total, clamp, log, polityName, isAtWar, enemiesOf, getRel, ownedProvinces, warsOf, seaCraft, isSeat, neighborsOfPolity } from './util.js';
import { shortestPaths, pathTo } from './world.js';
import { invalidatePopCache, polityPopCached, estateEdge } from './core.js';
import { TIES, lordOf, kinOf, tributariesOf } from './ties.js';

const OPEN = new Set(['plains', 'prairie', 'desert', 'scrub', 'tundra']);
export const MAX_ARMIES = 4;
export const MIN_HOST = 20;
let WHY = '';
export const whyNot = () => WHY; // why the last raise/split was refused (for the UI)

export function armiesOf(p) { return p ? p.armies || (p.armies = []) : []; }
export function fieldMen(p) { let n = 0; for (const a of armiesOf(p)) n += a.men; return n; }
export function mainArmy(p) { let b = null; for (const a of armiesOf(p)) if (!b || a.men > b.men) b = a; return b; }
export function armyById(p, aid) { return armiesOf(p).find((a) => a.id === aid) || null; }
export function armiesAt(state, i) {
  const out = [];
  for (const p of Object.values(state.pol)) if (p.alive) for (const a of armiesOf(p)) if (a.loc === i) out.push({ p, a });
  return out;
}

export function declareWar(world, state, a, b, name) {
  if (a === b || isAtWar(state, a, b)) return null;
  const A = state.pol[a], B = state.pol[b];
  if (!A || !B || !A.alive || !B.alive) return null;
  const r = getRel(state, a, b);
  r.op = Math.min(r.op, -50); r.trade = false; r.ally = false;
  if (B.type === 'confederacy' || A.type === 'confederacy') r.feud = true;
  const w = { id: state.nextId++, a: [a], d: [b], start: state.y, score: 0, name: name || `${polityName(state, A)}–${polityName(state, B)} war` };
  r.tribute = null;
  // bound colonies join their parent; allies, overlords, league members and the lord a people pays join the defence
  // (never against their own parent, overlord or lord, and never a people that pays the attacker)
  const lordA = TIES.enabled ? lordOf(state, a) : null, lordB = TIES.enabled ? lordOf(state, b) : null;
  for (const p of Object.values(state.pol)) {
    if (!p.alive || p.id === a || p.id === b) continue;
    if (p.parent === a && p.status === 'colony') w.a.push(p.id);
  }
  for (const p of Object.values(state.pol)) {
    if (!p.alive || p.id === a || p.id === b || w.a.includes(p.id)) continue;
    if (p.parent === a || p.overlord === a || (A.overlord && (p.id === A.overlord || p.overlord === A.overlord))) continue;
    if (p.id === lordA || (TIES.enabled && lordOf(state, p.id) === a)) continue;
    const rb = state.rel[[p.id, b].sort().join('|')];
    if ((rb && rb.ally) || (p.parent === b && p.status === 'colony') || (B.overlord && p.id === B.overlord) || (p.overlord && p.overlord === B.overlord && B.overlord) || p.overlord === b || p.id === lordB || (B.parent === p.id && B.status === 'colony' && B.ai === false)) { // (a mother defends a bound daughter a player leads: the Bond buys that)
      if (!isAtWar(state, p.id, a)) w.d.push(p.id);
    }
  }
  // the kin of the people attacked do not forget it (the web of marriages, ties.js)
  if (TIES.enabled) for (const k of kinOf(state, b)) {
    if (k === a || w.a.includes(k)) continue;
    const rk = getRel(state, a, k); rk.op = clamp(rk.op - TIES.kinAnger, -100, 100);
  }
  state.wars.push(w);
  log(state, `War: ${w.name}.`, 'war', a, null, b);
  for (const pid of [...w.a, ...w.d]) if (!armiesOf(state.pol[pid]).length) raiseArmy(world, state, pid);
  return w;
}

// How many men a people can keep under arms at once, all hosts together.
// Small numbers (brief §6.10): hundreds early, low thousands for the largest peoples.
export function armyCap(state, p) {
  return p.type === 'european' ? 2500 : (200 + 4 * Math.sqrt(polityPopCached(state, p.id))) * estateEdge(state, p, 'chiefs');
}

function hostName(world, state, p, at) {
  const used = new Set(armiesOf(p).map((a) => a.name));
  const base = `Host of ${world.P[at].name}`;
  if (!used.has(base)) return base;
  for (const n of ['Second', 'Third', 'Fourth', 'Fifth']) if (!used.has(`${n} host of ${world.P[at].name}`)) return `${n} host of ${world.P[at].name}`;
  return base;
}

// Muster men at one of our provinces (default: the chief seat). If a host of ours already stands there,
// the men join it. Returns the army, or null (with p._why set for the UI).
export function raiseArmy(world, state, pid, at, want) {
  const p = state.pol[pid];
  if (!p || !p.alive) return null;
  if (at == null) at = p.cap;
  if (at == null) { WHY = 'No seat to muster at.'; return null; }
  const pr = state.prov[at];
  if (pr.o !== pid && p.type !== 'european') { WHY = 'Men can only be mustered on your own land.'; return null; }
  if (pr.occ && pr.occ !== pid) { WHY = 'The enemy holds that land.'; return null; }
  const room = armyCap(state, p) - fieldMen(p);
  const men = Math.floor(Math.min(p.manpower, room, want || Infinity));
  if (men < MIN_HOST) { WHY = room < MIN_HOST ? 'Every man the land can spare is already under arms.' : 'Too few men answer: the levy is spent for now.'; return null; }
  const here = armiesOf(p).find((a) => a.loc === at);
  if (here) {
    here.morale = (here.morale * here.men + men) / (here.men + men);
    here.men += men; p.manpower -= men;
    return here;
  }
  if (armiesOf(p).length >= MAX_ARMIES) { WHY = `No more than ${MAX_ARMIES} hosts can be kept in the field.`; return null; }
  p.manpower -= men;
  const a = { id: state.nextId++, men, loc: at, path: [], prog: 0, morale: 1, target: null, name: hostName(world, state, p, at) };
  p.armies.push(a);
  return a;
}

// Send one host home (aid) or all of them.
export function disbandArmy(state, pid, aid) {
  const p = state.pol[pid];
  if (!p) return;
  const keep = [];
  for (const a of armiesOf(p)) {
    if (aid != null && a.id !== aid) { keep.push(a); continue; }
    p.manpower += a.men * 0.8;
  }
  p.armies = keep;
}

export function splitArmy(world, state, pid, aid) {
  const p = state.pol[pid];
  const a = armyById(p, aid);
  if (!a) return null;
  if (a.men < MIN_HOST * 2) { WHY = 'Too few men to divide.'; return null; }
  if (armiesOf(p).length >= MAX_ARMIES) { WHY = `No more than ${MAX_ARMIES} hosts can be kept in the field.`; return null; }
  const half = Math.floor(a.men / 2);
  a.men -= half;
  const b = { id: state.nextId++, men: half, loc: a.loc, path: [], prog: 0, morale: a.morale, target: null, name: '' };
  b.name = hostName(world, state, p, a.loc);
  p.armies.push(b);
  return b;
}

// Join every host of ours standing in the same province into this one.
export function mergeArmies(state, pid, aid) {
  const p = state.pol[pid];
  const a = armyById(p, aid);
  if (!a) return 0;
  let n = 0;
  p.armies = armiesOf(p).filter((b) => {
    if (b === a || b.loc !== a.loc) return true;
    a.morale = (a.morale * a.men + b.morale * b.men) / (a.men + b.men);
    a.men += b.men; n++;
    return false;
  });
  return n;
}

export function armySpeed(world, state, p, i) {
  // km per month
  let s = 140;
  if (p.mounted || p.type === 'european') s *= 1.8;
  const lat = world.P[i].lat;
  const winter = state.m <= 2 || state.m === 11;
  if (winter && lat > 41) s *= p.norse || p.mounted ? 0.4 : 0.6; // snowshoe peoples move better in winter
  return s * TERRAIN[world.P[i].terrain].move;
}

export function canPass(state, p, j, kind) {
  if (kind === 'sea') {
    if (seaCraft(p) < 20) return false;
  }
  return true;
}

export function planPath(world, state, pid, target, from) {
  const p = state.pol[pid];
  if (from == null) { const a = mainArmy(p); if (!a) return null; from = a.loc; }
  if (from === target) return [];
  const { dist, prev } = shortestPaths(world, [from], (i, j, kind, sd) => {
    if (!canPass(state, p, j, kind)) return Infinity;
    const base = kind === 'sea' ? sd * 0.6 + 60 : world.dist(i, j) / TERRAIN[world.P[j].terrain].move;
    const riverBonus = kind === 'land' && world.P[i].river > 30 && world.P[j].river > 30 && (p.ships.river > 30 || p.ships.canoe > 30) ? 0.6 : 1;
    return base * riverBonus;
  });
  if (dist[target] === Infinity) return null;
  return pathTo(prev, target).slice(1);
}

// Rough marching time in months along a path (ignores the season).
export function pathMonths(world, state, p, from, path) {
  let t = 0, at = from;
  for (const j of path) {
    let s = 140 * (p.mounted || p.type === 'european' ? 1.8 : 1) * TERRAIN[world.P[at].terrain].move;
    t += (world.dist(at, j) * 0.9) / Math.max(20, s);
    at = j;
  }
  return Math.max(1, Math.ceil(t));
}

export function orderMarch(world, state, pid, target, aid) {
  const p = state.pol[pid];
  const a = aid != null ? armyById(p, aid) : mainArmy(p);
  if (!p || !a) return false;
  if (a.loc === target) { a.path = []; a.target = null; a.prog = 0; return true; }
  const path = planPath(world, state, pid, target, a.loc);
  if (!path) return false;
  // keep the ground already covered if the first leg is unchanged
  if (!(a.path.length && a.path[0] === path[0])) a.prog = 0;
  a.path = path; a.target = target;
  return true;
}

export function haltArmy(state, pid, aid) {
  const a = armyById(state.pol[pid], aid);
  if (!a) return false;
  a.path = []; a.target = null; a.prog = 0;
  return true;
}

// Fighting worth of one man of people p in province i. `notes` (optional array) collects the reasons, for the battle report.
// Weapons sold to a people (the trade card): ARMS.iron kg of blades for ARMS.goods goods (at the seat's price scale) and
// ARMS.opinion opinion now; for ARMS.years years their hosts fight ARMS.edge better for each sale still in force (two at most),
// and they weigh their own strength that much higher when they look for a war.
export const ARMS = { iron: 40, goods: 30, opinion: 30, edge: 0.2, years: 30, max: 2 };
export const armsFactor = (state, p) => (p && p.armsUntil > state.y ? 1 + ARMS.edge * Math.min(ARMS.max, p.arms || 1) : 1);
export function sellArms(state, B) {
  B.arms = B.armsUntil > state.y ? Math.min(ARMS.max, (B.arms || 1) + 1) : 1;
  B.armsUntil = state.y + ARMS.years;
  B.iron = (B.iron || 0) + ARMS.iron;
}

function quality(world, state, p, i, enemy, defending, men, morale, notes) {
  const W = world.P[i];
  const t = W.terrain;
  let q = 1;
  const say = (f, text) => { if (notes && Math.abs(f - 1) >= 0.08) notes.push([text, f]); };
  if (p.type === 'european') { q = 2.6; say(2.6, 'steel, guns and horses'); }
  // iron edges and points (canon §6.2): a wasting asset
  const fi = 1 + Math.min(0.3, (p.iron / Math.max(40, men * 1.5)) * 0.3);
  q *= fi; say(fi, 'iron edges');
  const fs = 1 + Math.min(0.15, p.swords.length * 0.04) + Math.min(0.1, (p.mail || 0) * 0.02);
  q *= fs; say(fs, 'heirloom swords and mail');
  if (p.norse && p.type !== 'raiders') {
    // the disciplined shield-wall
    const disc = p.estates ? 0.6 + 0.6 * p.estates.chiefs.loy / 100 : 0.8;
    const adapt = enemy ? enemy.adapt || 0 : 0;
    const f = 1 + 0.4 * disc * (1 - adapt) * (OPEN.has(t) || t === 'forest' || t === 'hills' ? 1 : 0.6);
    q *= f; say(f, adapt > 0.2 ? 'the shield-wall (which the enemy has learned to break)' : 'the shield-wall');
  } else if (!p.mounted && p.type !== 'european') {
    // forest warfare: ambush and mobility
    const cover = TERRAIN[t].cover;
    const f = defending ? cover : 1 + (cover - 1) * 0.5;
    q *= f; say(f, defending ? `ambush in the ${TERRAIN[t].name.toLowerCase()} they know` : 'cover and mobility');
    if (p.smiths > 0) { const g = 1 + Math.min(0.15, p.smiths * 0.04); q *= g; say(g, 'their own smiths'); }
    { const g = armsFactor(state, p); if (g > 1) { q *= g; say(g, 'Norse blades, sold to them'); } }
  }
  if (p.mounted) { const f = OPEN.has(t) ? 1.45 : 1.15; q *= f; say(f, OPEN.has(t) ? 'riders on open ground' : 'riders'); }
  if (p.type === 'raiders' || (p.ships && p.ships.raiding > 50)) { const f = W.coastal ? 1.25 : 1; q *= f; say(f, 'ship-raiders on a coast'); }
  q *= morale; say(morale, morale < 1 ? 'shaken men' : 'high spirits');
  return q;
}

function sideStrength(world, state, side, i, foe, notes) {
  let s = 0;
  for (const { p, a } of side) s += a.men * quality(world, state, p, i, foe, state.prov[i].o === p.id, a.men, a.morale, notes && p === side[0].p && a === side[0].a ? notes : null);
  return s;
}
const sideMen = (side) => side.reduce((n, e) => n + e.a.men, 0);
function lead(side) { let b = side[0]; for (const e of side) if (e.a.men > b.a.men) b = e; return b.p; }

// The likely outcome if these hosts met here: > 1 favours the first side. For the UI's odds line.
export function oddsAt(world, state, mine, theirs, i) {
  if (!mine.length || !theirs.length) return null;
  const a = sideStrength(world, state, mine, i, lead(theirs));
  const b = sideStrength(world, state, theirs, i, lead(mine));
  return a / Math.max(1, b);
}

function battle(world, state, S1, S2, i) {
  S1.sort((x, y) => y.a.men - x.a.men); S2.sort((x, y) => y.a.men - x.a.men);
  const L1 = lead(S1), L2 = lead(S2);
  const n1 = [], n2 = [];
  const s1 = sideStrength(world, state, S1, i, L2, n1) * (0.75 + rand(state) * 0.5);
  const s2 = sideStrength(world, state, S2, i, L1, n2) * (0.75 + rand(state) * 0.5);
  const [WS, LS, ws, ls, wn, ln] = s1 >= s2 ? [S1, S2, s1, s2, n1, n2] : [S2, S1, s2, s1, n2, n1];
  const W = lead(WS), L = lead(LS);
  const ratio = ls / ws;
  const lossL = 0.25 + 0.25 * (1 - ratio);
  const lossW = 0.08 + 0.18 * ratio;
  const menW = sideMen(WS), menL = sideMen(LS);
  let deadW = 0, deadL = 0;
  for (const e of WS) { const d = Math.round(e.a.men * lossW); e.a.men -= d; deadW += d; e.a.morale = clamp(e.a.morale + 0.05, 0.3, 1); }
  for (const e of LS) { const d = Math.round(e.a.men * lossL); e.a.men -= d; deadL += d; e.a.morale = clamp(e.a.morale - 0.3, 0.3, 1); }
  W.prestige += 3; L.prestige -= 3;
  // natives learn the shield-wall: adaptation erodes the Norse edge (canon §6.5)
  if (L.norse && !W.norse) W.adapt = clamp((W.adapt || 0) + 0.05, 0, 0.6);
  if (W.norse && !L.norse) L.adapt = clamp((L.adapt || 0) + 0.035, 0, 0.6);
  // capture: iron, smiths, horses, people
  const caps = [];
  if (L.norse && !W.norse) {
    const iron = Math.round(L.iron * 0.12); L.iron -= iron; W.iron += iron; if (iron) caps.push(`${iron} kg of iron`);
    if (chance(state, 0.35)) { W.smiths += 1; caps.push('a smith'); if (L.estates) L.estates.smiths.loy -= 5; }
  }
  const captives = Math.round(deadL * 0.15);
  if (captives > 0 && W.cap != null) { const pr = state.prov[W.cap]; const c = L.culture; pr.pop[c] = (pr.pop[c] || 0) + captives; caps.push(`${captives} captives adopted`); }
  const wIds = new Set(WS.map((e) => e.p.id)), lIds = new Set(LS.map((e) => e.p.id));
  for (const w of state.wars) {
    if (w.a.some((x) => wIds.has(x)) && w.d.some((x) => lIds.has(x))) w.score += 8;
    else if (w.d.some((x) => wIds.has(x)) && w.a.some((x) => lIds.has(x))) w.score -= 8;
  }
  const where = world.P[i].name;
  log(state, `Battle at ${where}: ${polityName(state, W)} (${menW}) beat ${polityName(state, L)} (${menL}). Dead: ${deadW} and ${deadL}.${caps.length ? ' Taken: ' + caps.join(', ') + '.' : ''}`, 'battle', W.id, i, L.id);
  // the losers fall back; a broken host scatters
  const routed = [];
  for (const e of LS) {
    if (e.a.men < 25) { e.p.manpower += e.a.men * 0.5; e.p.armies = armiesOf(e.p).filter((x) => x !== e.a); routed.push(e.p.id); }
    else { e.a.loc = retreatTo(world, state, e.p, i); e.a.path = []; e.a.target = null; e.a.prog = 0; }
  }
  for (const e of WS) if (e.a.men < 10) { e.p.manpower += e.a.men; e.p.armies = armiesOf(e.p).filter((x) => x !== e.a); }
  const pl = state.player;
  if (wIds.has(pl) || lIds.has(pl)) {
    state.battleFlash = { i, y: state.y, m: state.m, won: wIds.has(pl) };
    const rep = {
      id: state.nextId++, y: state.y, m: state.m, i, won: wIds.has(pl),
      w: { pid: W.id, men: menW, dead: deadW, notes: wn.slice(0, 4), allies: [...wIds].filter((x) => x !== W.id) },
      l: { pid: L.id, men: menL, dead: deadL, notes: ln.slice(0, 4), allies: [...lIds].filter((x) => x !== L.id), routed: routed.length > 0 },
      ratio: Math.round(ratio * 100) / 100, caps, terrain: world.P[i].terrain, seen: false,
    };
    (state.battles || (state.battles = [])).push(rep);
    if (state.battles.length > 12) state.battles.shift();
    if (!state.headless) state.pause = true;
  }
}

// Where a beaten host falls back to: our own land beside the field, else any land beside it that is not the
// enemy's, else it is driven back toward the chief seat.
function retreatTo(world, state, p, i) {
  const hostile = (j) => armiesAt(state, j).some((e) => e.p.id !== p.id && isAtWar(state, e.p.id, p.id));
  const nb = world.P[i].nb;
  const own = nb.filter((j) => state.prov[j].o === p.id && !hostile(j));
  if (own.length) return own[0];
  const free = nb.filter((j) => !hostile(j) && !(state.prov[j].o && isAtWar(state, state.prov[j].o, p.id)));
  if (free.length) return free[0];
  if (p.cap != null && p.cap !== i) return p.cap;
  return i;
}

// Is this province already taken by us or by someone fighting its owner alongside us?
export function heldByFriend(state, pr, pid) {
  if (!pr.occ) return false;
  if (pr.occ === pid) return true;
  return !!pr.o && !!isAtWar(state, pr.occ, pr.o) && !isAtWar(state, pr.occ, pid);
}

// How fast a siege runs, per month, for this many besiegers.
export function siegeRate(state, i, men) {
  const pr = state.prov[i];
  const garrison = Math.sqrt(total(pr.pop)) * (pr.pal ? 3 : 1) + 20;
  return (men / (garrison * 10)) * 0.12 + 0.02;
}

export function warMonth(world, state) {
  const pols = Object.values(state.pol).filter((p) => p.alive && armiesOf(p).length);
  // movement
  const steps = []; // every step taken this month: { p, a, from, to }
  for (const p of pols) for (const a of p.armies) {
    if (!a.path.length) { a.morale = clamp(a.morale + 0.02, 0.3, 1); continue; }
    const next = a.path[0];
    a.prog += armySpeed(world, state, p, a.loc);
    const need = world.dist(a.loc, next) * 0.9;
    if (a.prog >= need) { steps.push({ p, a, from: a.loc, to: next }); a.loc = next; a.path.shift(); a.prog = 0; if (!a.path.length) a.target = null; }
    a.morale = clamp(a.morale + 0.04, 0.3, 1);
  }
  // Two hosts at war that cross on the road in the same month must meet, not change places. The one that set out from
  // its own people's land is caught there (it turns back and stands); otherwise the meeting is in the lower-numbered land.
  for (let x = 0; x < steps.length; x++) for (let y = x + 1; y < steps.length; y++) {
    const A = steps[x], B = steps[y];
    if (A.to !== B.from || A.from !== B.to || A.p.id === B.p.id || !isAtWar(state, A.p.id, B.p.id)) continue;
    if (A.a.loc !== A.to || B.a.loc !== B.to) continue; // one of them has already been turned back
    const homeA = state.prov[A.from].o === A.p.id, homeB = state.prov[B.from].o === B.p.id;
    const back = homeA && !homeB ? A : homeB && !homeA ? B : A.from < B.from ? A : B;
    back.a.loc = back.from; back.a.path.unshift(back.to); back.a.prog = 0; back.a.target = back.a.path[back.a.path.length - 1];
  }
  // battles: where hosts at war with each other stand in the same province, each side fights as one
  const byLoc = {};
  for (const p of pols) for (const a of p.armies) (byLoc[a.loc] = byLoc[a.loc] || []).push({ p, a });
  for (const loc in byLoc) {
    let guard = 0;
    while (guard++ < 3) {
      const here = byLoc[loc].filter((e) => e.a.loc === +loc && e.a.men > 0 && e.p.armies.includes(e.a));
      let X = null, Y = null;
      for (let x = 0; x < here.length && !X; x++) for (let y = x + 1; y < here.length; y++) if (here[x].p.id !== here[y].p.id && isAtWar(state, here[x].p.id, here[y].p.id)) { X = here[x]; Y = here[y]; break; }
      if (!X) break;
      const S1 = here.filter((e) => e.p.id === X.p.id || (e.p.id !== Y.p.id && isAtWar(state, e.p.id, Y.p.id) && !isAtWar(state, e.p.id, X.p.id)));
      const S2 = here.filter((e) => !S1.includes(e) && (e.p.id === Y.p.id || (isAtWar(state, e.p.id, X.p.id) && !isAtWar(state, e.p.id, Y.p.id))));
      battle(world, state, S1, S2, +loc);
    }
  }
  // sieges & raids: hosts standing still in an enemy's land wear it down together
  const sieges = {};
  for (const p of Object.values(state.pol)) {
    if (!p.alive) continue;
    for (const a of armiesOf(p)) {
      if (a.path.length) continue;
      const i = a.loc, pr = state.prov[i];
      const owner = pr.o ? state.pol[pr.o] : null;
      const enemyHere = owner && isAtWar(state, p.id, owner.id);
      if (!enemyHere) { if (pr.occ && isAtWar(state, p.id, pr.occ) && pr.o === p.id) { pr.occ = null; pr.siege = 0; pr.sieger = null; } continue; }
      if (pr.occ && heldByFriend(state, pr, p.id)) continue;
      const s = sieges[i] || (sieges[i] = { men: 0, by: {} });
      s.men += a.men; s.by[p.id] = (s.by[p.id] || 0) + a.men;
    }
  }
  for (const pr of state.prov) if (pr.siege > 0 && !pr.occ) pr._s = 1;
  for (const k in sieges) {
    const i = +k, pr = state.prov[i], s = sieges[i];
    const owner = state.pol[pr.o];
    let pid = null; for (const q in s.by) if (pid == null || s.by[q] > s.by[pid]) pid = q;
    const p = state.pol[pid];
    pr._s = 0;
    pr.siege += siegeRate(state, i, s.men);
    pr.sieger = pid;
    if (pr.siege >= 1) {
      pr.siege = 0; pr.occ = p.id; pr.occM = state.y * 12 + state.m; pr.sieger = null;
      const caps = [];
      // capture on the sack
      const loot = Math.min(owner.goods * 0.15, 40); owner.goods -= loot; p.goods += loot;
      if (pr.h > 2) { const h = Math.floor(pr.h * 0.5); pr.h -= h; caps.push(`${h} horses`); if (p.cap != null) state.prov[p.cap].h += h; }
      if (pr.jarn && !p.norse) { p.smiths += 1; caps.push('the smiths of the járnhof'); }
      const T = total(pr.pop);
      const taken = Math.round(T * 0.03);
      for (const c in pr.pop) pr.pop[c] *= 0.95;
      if (taken > 0 && p.cap != null) { let c = owner.culture, bv = -1; for (const k in pr.pop) if (pr.pop[k] > bv) { bv = pr.pop[k]; c = k; } const cp = state.prov[p.cap].pop; cp[c] = (cp[c] || 0) + taken * 0.5; }
      for (const w of state.wars) {
        if (w.a.includes(p.id) && w.d.includes(owner.id)) w.score += 6 + (i === owner.cap ? 10 : 0);
        if (w.d.includes(p.id) && w.a.includes(owner.id)) w.score -= 6 + (i === owner.cap ? 10 : 0);
      }
      invalidatePopCache();
      log(state, `${polityName(state, p)} took ${world.P[i].name}${caps.length ? ', carrying off ' + caps.join(' and ') : ''}.`, 'war', p.id, i, owner.id);
      // a player's chief seat in enemy hands is told at once: a seat held a full year decides the war (DEFEAT)
      if (owner.ai === false && i === owner.cap) { state.seatFell = { id: state.nextId++, i, by: p.id, y: state.y, m: state.m, seen: false }; if (!state.headless) state.pause = true; }
    }
  }
  // a siege that is lifted is slowly made good
  for (const pr of state.prov) if (pr._s) { pr.siege = Math.max(0, pr.siege - 0.05); if (!pr.siege) pr.sieger = null; delete pr._s; } else if (pr._s === 0) delete pr._s;
  // war bookkeeping
  for (const w of state.wars) {
    w.months = (w.months || 0) + 1;
    for (const pid of [...w.a, ...w.d]) {
      const q = state.pol[pid]; if (!q) continue;
      q.exhaustion = clamp((q.exhaustion || 0) + 0.25, 0, 100);
      if (q.estates && isSeat(state, q)) {
        if (q.exhaustion >= WEARY.farmers) q.estates.farmers.loy = Math.max(0, q.estates.farmers.loy - WEARY.loss);
        if (q.exhaustion >= WEARY.chiefs) q.estates.chiefs.loy = Math.max(0, q.estates.chiefs.loy - WEARY.loss);
      }
    }
  }
  // occupation score drift
  for (const w of state.wars) {
    let occA = 0, occD = 0;
    for (const pr of state.prov) {
      if (!pr.occ) continue;
      if (w.a.includes(pr.occ) && w.d.includes(pr.o)) occA++;
      if (w.d.includes(pr.occ) && w.a.includes(pr.o)) occD++;
    }
    w.occA = occA; w.occD = occD;
    w.score = clamp(w.score * 0.995 + (occA - occD) * 0.15, -100, 100);
  }
  // remove dead polities from wars
  for (const w of state.wars) { w.a = w.a.filter((x) => state.pol[x] && state.pol[x].alive); w.d = w.d.filter((x) => state.pol[x] && state.pol[x].alive); }
  for (const w of [...state.wars]) if (!w.a.length || !w.d.length) endWar(world, state, w, 'white');
  for (const pr of state.prov) {
    if (!pr.occ) continue;
    const O = state.pol[pr.occ];
    if (!O || !O.alive || !pr.o || pr.occ === pr.o || !isAtWar(state, pr.occ, pr.o)) { pr.occ = null; pr.siege = 0; pr.sieger = null; pr.occM = null; }
  }
}

// terms: 'white' | 'attacker' | 'defender'  (winner keeps occupied provinces it holds)
export function endWar(world, state, w, terms) {
  const idx = state.wars.indexOf(w);
  if (idx < 0) return;
  state.wars.splice(idx, 1);
  // the lands that change hands, the daughters bound again and the peoples ended: one list, also shown before the peace is made
  const land = peaceLand(state, w, terms);
  const { winners, losers, rebind } = land;
  const takes = new Set(land.take.map((t) => t.i));
  const borders = {};
  for (const id of land.ends) borders[id] = [...neighborsOfPolity(world, state, id)];
  let ceded = 0;
  for (let i = 0; i < state.prov.length; i++) {
    const pr = state.prov[i];
    if (pr.siege && pr.sieger && (w.a.includes(pr.sieger) || w.d.includes(pr.sieger)) && (w.a.includes(pr.o) || w.d.includes(pr.o))) { pr.siege = 0; pr.sieger = null; }
    if (!pr.occ) continue;
    const inWar = (w.a.includes(pr.occ) && w.d.includes(pr.o)) || (w.d.includes(pr.occ) && w.a.includes(pr.o));
    if (!inWar) continue;
    if (takes.has(i)) { pr.o = pr.occ; ceded++; }
    pr.occ = null; pr.siege = 0; pr.sieger = null;
  }
  // a chief seat lost with the peace: the people gathers at its largest land, or, with none left, is no more
  const ended = [];
  for (const t of land.take) {
    if (!t.seat) continue;
    const L = state.pol[t.from], V = state.pol[t.to];
    if (land.ends.includes(L.id)) {
      const goods = Math.max(0, L.goods || 0); L.goods = 0; V.goods += goods;
      let dread = 0;
      for (const n of borders[L.id] || []) {
        const Q = state.pol[n];
        if (!Q || !Q.alive || n === L.id || winners.includes(n)) continue;
        const r = getRel(state, n, V.id); r.op = clamp(r.op - DEFEAT.dread, -100, 100); dread++;
      }
      L.alive = false; L.armies = []; L.history.push({ y: state.y, t: 'destroyed', by: V.id });
      log(state, `${polityName(state, L)} is no more: ${polityName(state, V)} keep its chief seat with the peace, and it holds no other land.`, 'major', L.id, t.i, V.id);
      if (L.id === state.player) { state.playerDead = state.y; state.inbox = state.inbox.filter((e) => e.pid !== L.id); }
      ended.push({ id: L.id, by: V.id, goods: Math.round(goods), dread });
    } else {
      const own = ownedProvinces(state, L.id).sort((a, b) => total(state.prov[b].pop) - total(state.prov[a].pop));
      if (own.length) { L.cap = own[0]; log(state, `${polityName(state, L)} lose their chief seat to ${polityName(state, V)} and gather at ${world.P[own[0]].name}.`, 'war', L.id, own[0], V.id); }
    }
  }
  for (const L of rebind) {
    L.parent = L.severedFrom; L.severedFrom = null; L.status = 'autonomous'; L.bond = REBIND.bond;
    L.reboundUntil = state.y + REBIND.years; // she does not sever again before then (core.bondYear)
    L.history.push({ y: state.y, t: 'rebound', by: L.parent });
    log(state, `${polityName(state, L)} is forced back under the thing of ${polityName(state, state.pol[L.parent])}, at Bond ${REBIND.bond}. It will not leave again before ${state.y + REBIND.years}; after that it stays only if it is tended.`, 'major', L.id, L.cap);
  }
  // a beaten lord's tributaries go free, and think the better of whoever beat it
  const freed = [];
  if (TIES.enabled && losers.length && winners.length) {
    for (const t of tributariesOf(state, losers[0])) {
      if (t.until || winners.includes(t.id)) continue;
      const rt = getRel(state, t.id, losers[0]); rt.tribute = null;
      const rv = getRel(state, t.id, winners[0]); rv.op = clamp(rv.op + TIES.freedOp, -100, 100);
      freed.push(t.id);
    }
    if (freed.length) log(state, `${polityName(state, state.pol[losers[0]])} is beaten: ${freed.map((x) => polityName(state, state.pol[x])).join(', ')} pay${freed.length === 1 ? 's' : ''} it tribute no longer.`, 'diplo', losers[0], null, winners[0]);
  }
  let pay = null;
  if (losers.length && winners.length) {
    for (const l of losers) { const L = state.pol[l]; if (L) L.prestige -= 8; }
    for (const v of winners) { const V = state.pol[v]; if (V) V.prestige += 8; }
    // A war a player is in ends with the beaten side made to pay: yielding must cost something even when no land has fallen.
    // Wars among the other peoples keep the old terms (land only), so the tuned history of the continent is untouched.
    const L = state.pol[losers[0]], V = state.pol[winners[0]];
    if (L && V && L.alive && land.human && !rebind.includes(L)) pay = surrenderTerms(state, L, V);
  }
  // allies who answered a call to arms came for a share: a third of the goods the peace brought, or a grudge if it brought none
  for (const ally in (w.calledIn || {})) {
    const caller = w.calledIn[ally], C = state.pol[caller], Y = state.pol[ally];
    if (!C || !Y || !Y.alive) continue;
    const n = Object.values(w.calledIn).filter((x) => x === caller).length;
    if (pay && pay.to === caller && pay.goods > 0) { const share = Math.min(Math.max(0, C.goods), pay.goods * CALL_SHARE / n); C.goods -= share; Y.goods += share; pay.shared = (pay.shared || 0) + share; }
    else if (!winners.includes(caller)) { const r = getRel(state, caller, ally); r.op = clamp(r.op - CALL_GRUDGE, -100, 100); }
  }
  for (const x of w.a) for (const y of w.d) { const r = getRel(state, x, y); r.truce = state.y + 10; r.op = Math.min(r.op + 20, 0); }
  // with no war left the hosts go home
  for (const pid of [...w.a, ...w.d]) if (!warsOf(state, pid).length) disbandArmy(state, pid);
  invalidatePopCache();
  const verdict = terms === 'white' ? 'a white peace' : `peace in favour of ${winners.map((x) => polityName(state, state.pol[x])).join(', ')}${ceded ? ` (${ceded} province${ceded > 1 ? 's' : ''} ceded)` : ''}`;
  log(state, `Peace: ${w.name} ends in ${verdict}.`, 'war', w.a[0], null, w.d[0]);
  w.ended = state.y;
  state.lastPeace = { w, terms, ceded, pay, rebound: rebind.map((L) => L.id), freed, took: land.take, ended };
}

// Defeat (v5). In a war a player is in, a chief seat the victor holds is among the lands the peace may hand over, and a
// people left with no land is no more: its goods go to whoever took the seat, and every people that bordered it thinks
// `dread` worse of them. A seat held `months` months, with the war in the holder's favour, lets the holder name the peace.
// Wars among the other peoples keep the old terms (the seat is never taken), so the tuned history of the continent stands.
export const DEFEAT = { on: true, months: 12, dread: 15 }; // `on` is switched off only by tests that need a player who never fights to live for centuries
const seatProof = (L) => !L || L.type === 'european' || L.type === 'lifeline';
// What a peace on these terms would move if it were made today: the lands (three at most, in the map's own order),
// the strayed daughters bound again, and the peoples it would end. endWar acts on this very list.
export function peaceLand(state, w, terms) {
  const winners = terms === 'attacker' ? w.a : terms === 'defender' ? w.d : [];
  const losers = terms === 'attacker' ? w.d : terms === 'defender' ? w.a : [];
  // a parent that beats a strayed daughter binds her again — for a while (brief §6.7)
  const rebind = losers.map((l) => state.pol[l]).filter((L) => L && L.severedFrom && winners.includes(L.severedFrom) && !L.overlord); // any war won against a strayed daughter brings her back (it used to need her seat in our hands, and otherwise the victory gave nothing)
  const human = [...w.a, ...w.d].some((x) => state.pol[x] && state.pol[x].ai === false);
  const take = [], ends = [];
  if (winners.length) for (let i = 0; i < state.prov.length && take.length < 3; i++) {
    const pr = state.prov[i];
    if (!pr.occ || !winners.includes(pr.occ) || !losers.includes(pr.o)) continue;
    const L = state.pol[pr.o];
    if (rebind.includes(L)) continue;
    const seat = !!L && i === L.cap;
    if (seat && (!human || !DEFEAT.on || seatProof(L))) continue;
    take.push({ i, from: pr.o, to: pr.occ, seat });
  }
  if (human) for (const l of new Set(take.map((t) => t.from))) {
    if (seatProof(state.pol[l]) || !take.some((t) => t.from === l && t.seat)) continue;
    let own = 0;
    for (const pr of state.prov) if (pr.o === l) own++;
    if (own === take.filter((t) => t.from === l).length) ends.push(l);
  }
  return { winners, losers, rebind, take, ends, human };
}
// Has `holders` side held the chief seat of L for the months that decide a war?
export function seatHeldYear(state, L, holders) {
  if (!DEFEAT.on || !L || L.cap == null) return false;
  const pr = state.prov[L.cap];
  return pr.o === L.id && holders.includes(pr.occ) && pr.occM != null && state.y * 12 + state.m - pr.occM >= DEFEAT.months;
}

export const REBIND = { bond: 40, years: 20 }; // a strayed daughter beaten in war with her seat in our hands: the Bond she is set at, and how long she cannot leave
export const CALL_SHARE = 1 / 3, CALL_GRUDGE = 15; // what allies called to arms take of the peace's goods, and the opinion lost if it brings none
// A long war wears on the seat: past these levels of war-weariness the farmers, then the chiefs, lose loyalty each month.
export const WEARY = { farmers: 9, chiefs: 18, loss: 0.5 };

// What the beaten leader hands over beyond land: goods now, tribute for the years of the truce, and the shame of it.
export const SURRENDER = { share: 1 / 3, min: 10, tribute: 5, years: 10, renown: 4, chiefs: 10 };
export function surrenderTerms(state, L, V) {
  const pay = Math.max(0, Math.min(L.goods, Math.max(SURRENDER.min, L.goods * SURRENDER.share)));
  L.goods -= pay; V.goods += pay;
  const r = getRel(state, L.id, V.id);
  r.tribute = { from: L.id, to: V.id, amt: SURRENDER.tribute, until: state.y + SURRENDER.years };
  L.prestige -= SURRENDER.renown;
  if (L.estates) L.estates.chiefs.loy = Math.max(0, L.estates.chiefs.loy - SURRENDER.chiefs);
  return { goods: Math.round(pay), tribute: SURRENDER.tribute, years: SURRENDER.years, from: L.id, to: V.id };
}

// Will the other side accept these terms? (AI evaluation; `proposer` is the one asking.)
export function peaceAcceptable(state, w, proposer, terms) {
  const side = w.a.includes(proposer) ? 'a' : 'd';
  const score = side === 'a' ? w.score : -w.score; // proposer's perspective
  const other = side === 'a' ? w.d[0] : w.a[0];
  const O = state.pol[other];
  const exh = O ? O.exhaustion || 0 : 0;
  const months = w.months || 0;
  const proposerWins = (terms === 'attacker' && side === 'a') || (terms === 'defender' && side === 'd');
  if (terms !== 'white' && !proposerWins) return true; // the proposer concedes
  if (w.name === 'The Straumshólmr Wars' && state.y < 1545) return false; // neither side can end it (canon §6.5)
  if (terms === 'white') {
    if (O && O.type === 'european') return score > 20; // the Castilians do not negotiate on our terms
    if (side === 'd' && months < 12 && exh < 30) return false; // they came to fight and have only just come
    return months >= 6 && (score > -15 || exh > 30 || months > 60);
  }
  // the proposer's terms: a clear lead, or their chief seat in the proposer's hands
  const mine = side === 'a' ? w.a : w.d;
  const seatHeld = O && O.cap != null && mine.includes(state.prov[O.cap].occ);
  // a player who has held their chief seat a full year, with the war in the player's favour, names the peace (DEFEAT)
  const P = state.pol[proposer];
  if (P && P.ai === false && score > 0 && seatHeldYear(state, O, mine)) return true;
  return score > 35 || (score > 15 && exh > 40) || (seatHeld && score > 10);
}
