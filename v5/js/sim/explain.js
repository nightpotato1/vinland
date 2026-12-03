// Explain: pure, read-only mirrors of the simulation's formulas, broken into their parts for the Ledger (ui/reckon.js).
// A yearly figure is foretold for the coming winter, which the sim reckons in the year state.y + 1 (NEXT below).
// Nothing here changes state, rolls the RNG or creates a record: every function only reads. Each one names the code it
// mirrors; js/test/ledger.js holds the mirrors to what the sim actually computes (income, levy, quality, opinion).
// Where a number lives as a bare literal inside another sim file it is repeated in K below, with its source.
import { PTYPE, TERRAIN, CANON_COLONIES } from './content.js';
// (imports are kept in the one form tools/bundle.py reads: import { a, b as c } from '…'; on a single line)
import { total, norseIn, polityNorse, ownedProvinces, capacity, isSeat as simIsSeat } from './util.js';
import { UPKEEP, polityPopCached, dominantNativeCulture, SAGA as simSAGA, SEAT as simSEAT, estateEdge as simEstateEdge, VOYAGE, COLONY_TRIBUTE, sagaTargetParts, feudParts, storeYear, priceScale as simPriceScale, goodsPrice as simGoodsPrice } from './core.js';
import { armyCap, armsFactor } from './war.js';
import { devLevy, activeDevs, fusionFor } from './faith.js';
import { COVENANT } from './diplo.js';

// the sim's own rules and numbers, by name (each is used where it is present, so an older rule set still reads)
const CORE = { SAGA: simSAGA, SEAT: simSEAT, estateEdge: simEstateEdge, VOYAGE, COLONY_TRIBUTE, sagaTargetParts, feudParts, storeYear, priceScale: simPriceScale, goodsPrice: simGoodsPrice };
const UTIL = { isSeat: simIsSeat };

// Numbers the sim keeps as literals (not exported). File and function are given so they can be kept in step.
export const K = {
  estateDrift: 0.04,          // core.estatesYear: loyalty closes 4% of the gap to 50 each year
  chiefsInfYear: 0.25,        // core.estatesYear: the chiefs gain influence every year, then all four are scaled to sum 100
  horseLoy: 0.3, horseLoyAt: 30, horseRenown: 0.004, horseRenownCap: 150, // core.estatesYear
  seatLoy: 0.4,               // core.bondDelta (commit): each colony seated at the thing costs the chiefs this a year
  feudBase: 0.05, feudLoy: 600, feudSkill: 0.007, feudOverlord: 0.03, feudMin: 0.01, feudMax: 2, // core.feudParts, core.estatesYear
  feudGrow: 0.25, feudStrife: 4, strifePop: 0.015, strifeRenown: 10, strifeChiefs: 12, strifeFarmers: 8,
  strongLoy: 30, strongInf: 40, strongAfter: 1050, strongEvery: 40, // core.estatesYear
  oligInf: 55, oligFrom: 1440, oligSure: 1500,                       // core.estatesYear
  mediateBase: 0.35, mediateSkill: 0.12,   // events.FEUD_OPTIONS: mediation at the thing
  thingFeudBase: 50, thingFeudSkill: 10, thingFeudMax: 95, // events.thingAgenda: a feud brought before the great thing (%)
  lawTerm: 15,                // events.lawspeaker: years in office
  renownFade: 0.02, spoilAbove: 100, spoil: 0.15, goodsMax: 5000, goodsMin: -50, // sim.yearly, core.storeYear (a people that is not the seat), core.economyMonth
  ironYears: 10, toolWear: 0.1, // core.ironYear, for a people that is not the seat (the seat's are in SEAT)
  unpaidMen: 0.04, unpaidMorale: 0.03, // core.economyMonth: goods below nothing with men under arms
  recoverMonths: 120,         // core.economyMonth: the levy refills a 120th of its cap each month
  ironWear: 0.004,            // core.economyMonth: kg of iron worn away per man under arms per month
  wearyWar: 0.25, wearyPeace: 0.5, wearyPeaceAi: 6, // war.warMonth; core.economyMonth (a human seat); ai.aiYear
  bondTribute: CORE.COLONY_TRIBUTE ?? 0.06, // core.COLONY_TRIBUTE, core.bondYear: a bound colony sends this share of its goods each year
  bond: { bound: 60, autonomous: 35, severed: 12 }, // core.bondYear
  voyBase: CORE.VOYAGE ? CORE.VOYAGE.base : 0.25, voyPerKm: CORE.VOYAGE ? CORE.VOYAGE.perKm : 1 / 4000, voyFar: CORE.VOYAGE ? 0.25 : 0.5, voyStop: -20, // core.VOYAGE, sim.tick: a summer voyage costs the parent this a month (voyFar: where a seat is unknown)
  shipChance: 0.9, shipGoods: 4, shipIronPer: 25, shipIronBase: 5, // core.lifelineYear
  fleetGoods: 6, fleetFrom: 1504, // history: the fishing fleets, if we trade with them
  knarr: 0.35, quarantine: 0.85, // core.economyMonth
  marriageK: [0.008, 0.05, 0.1], // core.MARRIAGE_K: marriages a year per mixed couple-pair, by policy
  ironNeedHead: 0.02,         // core.ironYear: kg of iron a Norse-descended head wears away a year
  faith: { folk: 30, old: 95, fusion: 70 }, // core.cultureYear
  immFrom: 1120, immTo: 1250, // core.diseaseYear
  settlersBase: 60, settlersShare: 0.12, settlersMax: 1500, // core.settlersYear
  sagaPull: 0.03,             // core.cultureYear: saga-memory closes 3% of the gap to its resting level each year
  kinWarRenown: 10, kinWarChiefs: 8, // diplo.doAction 'war': war declared on an ally or on kin by marriage
  emptyPeaceRenown: 5, emptyPeaceChiefs: 5, emptyPeaceMonths: 12, // diplo.doAction 'peace_white': a war the seat began, ended for nothing
  oathOpinion: 30, oathRenown: 8, // diplo.doAction peace: leaving a war a sworn ally leads
  tributeLapse: 20,           // diplo.diploYear: opinion lost when a tribute cannot be paid
  battleLoss: [0.25, 0.5], battleWin: [0.08, 0.26], // war.battle: the share of his men the loser and the winner lose
};
// The seat: the people a human leads. A few rules of scarcity are the seat's alone (core.SEAT, util.isSeat).
export const SEAT = CORE.SEAT || null;
export const isSeat = (state, p) => !!(SEAT && UTIL.isSeat && UTIL.isSeat(state, p));
// what an estate's loyalty adds beyond its smooth effect (core.estateEdge): a multiplier, or for the keepers points of saga-memory a year
export const estateEdge = (state, p, k) => (CORE.estateEdge ? CORE.estateEdge(state, p, k) : k === 'keepers' ? 0 : 1);
// the store (core.storeYear): what is kept above `keep` spoils by `spoil` a year
export const storeRule = (state, p) => (isSeat(state, p) ? { seat: true, keep: SEAT.keep, spoil: SEAT.spoil } : { seat: false, keep: K.spoilAbove, spoil: K.spoil });
// the price of anything bought with goods (core.priceScale): for the seat it grows with the realm
export const priceScale = (state, p) => (CORE.priceScale ? CORE.priceScale(state, p) : 1);
export const goodsPrice = (state, p, base) => (CORE.goodsPrice ? CORE.goodsPrice(state, p, base) : base);
// The store at the turn of the year, asked of the sim itself (core.storeYear, run on a copy of the people so nothing is
// changed): what will spoil, and the seat's prices now and as they would be set next January. gross: income before hosts and yards.
export function storePeek(state, p, gross) {
  const rule = storeRule(state, p);
  if (CORE.storeYear) {
    const q = { ...p, gross };
    CORE.storeYear(state, q);
    return { ...rule, lost: p.goods - q.goods, priceNow: priceScale(state, p), priceNext: isSeat(state, p) ? q.priceK ?? 1 : 1 };
  }
  return { ...rule, lost: p.goods > rule.keep ? (p.goods - rule.keep) * rule.spoil : 0, priceNow: 1, priceNext: 1 };
}
// Saga-memory's own numbers (core.SAGA). An older core has only the drift of speech.
export const SAGA = CORE.SAGA || { speech: 0.0009, mid: 60, feud: 0, bondMid: 65, bond: 0, bondMax: 0, keep: 0, keptMin: 0, keptMax: 0 };

// ---------- developments (faith.devYears, without writing state.dev) ----------
function seedRoll(state, salt) {
  let t = ((state.seed | 0) ^ Math.imul(salt, 0x9e3779b1)) + 0x6d2b79f5 | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const between = (state, salt, a, b) => a + Math.floor(seedRoll(state, salt) * (b - a + 1));
export function devYearsPeek(state) {
  if (state.dev) return state.dev;
  return { chacoEnd: between(state, 11, 1130, 1150), katsinaFrom: between(state, 12, 1300, 1325), mideFrom: between(state, 13, 1450, 1550), told: {} };
}
// faith.js fills state.dev the first time it is asked; a reader hands it a shallow copy that already has it
const ro = (state) => (state.dev ? state : { ...state, dev: devYearsPeek(state) });
export const activeDevsPeek = (state, p) => activeDevs(ro(state), p);

const NEXT = (state) => state.y + 1; // the year the coming winter's reckoning is made in
const fieldMenOf = (p) => (p.armies || []).reduce((n, x) => n + x.men, 0);
const sumCulture = (state, pid, c) => { let t = 0; for (const pr of state.prov) if (pr.o === pid) t += pr.pop[c] || 0; return t; };

// ---------- goods a month (core.economyMonth) ----------
// skip: leave one step out (to see what it is worth). Returns the same number the sim stores in p.income.
function incomeCalc(world, state, p, skip, rec) {
  let g = 0, held = 0;
  for (let i = 0; i < state.prov.length; i++) {
    const pr = state.prov[i];
    if (pr.o !== p.id) continue;
    held++;
    const T = total(pr.pop), W = world.P[i];
    if (pr.occ) { if (rec) rec.provs.push({ i, pop: T, v: 0, occ: pr.occ }); continue; }
    const v = 0.02 * Math.sqrt(T) * (1 + 0.3 * W.tradeValue) * (1 + pr.dev * 0.1);
    g = g + v;
    if (rec) rec.provs.push({ i, pop: T, trade: W.tradeValue, dev: pr.dev, v });
  }
  const say = (key, kind, on, f, more) => { if (rec) rec.steps.push({ key, kind, on: !!on, f, g, ...more }); };
  say('land', 'sum', true, g);
  { const on = !!p.tools && skip !== 'tools'; if (on) g *= 1 + Math.min(0.3, p.tools * 0.03); say('tools', 'x', on, 1 + Math.min(0.3, (p.tools || 0) * 0.03)); }
  { // the farmers' loyalty: the smooth factor, times the seat's edge below SEAT.low or above SEAT.high
    const on = !!(p.norse && p.estates) && skip !== 'farmers';
    const edge = p.estates && skip !== 'farmersEdge' ? estateEdge(state, p, 'farmers') : 1;
    if (on) g *= (0.8 + 0.4 * p.estates.farmers.loy / 100) * edge;
    say('farmers', 'x', on, p.estates ? (0.8 + 0.4 * p.estates.farmers.loy / 100) * edge : 1, { smooth: p.estates ? 0.8 + 0.4 * p.estates.farmers.loy / 100 : 1, edge });
  }
  { const on = !!(p.homeland && state.lifeline.str > 0) && skip !== 'lifeline'; if (on) g += 0.3 * state.lifeline.str; say('lifeline', '+', on, 0.3 * state.lifeline.str); }
  { const on = !!p.policy.quarantine && skip !== 'quarantine'; if (on) g *= 0.85; say('quarantine', 'x', on, 0.85); }
  { const on = !!p.norse && skip !== 'iron'; if (on) g *= 0.8 + 0.2 * (p.ironCover ?? 1); say('iron', 'x', on, 0.8 + 0.2 * (p.ironCover ?? 1)); }
  { const before = g; g = 0.8 * Math.pow(Math.max(0, g), 0.6); say('curve', 'curve', true, before); }
  { // the seat alone: a wide realm must be held together (each province beyond SEAT.wide costs SEAT.widePrice goods a year)
    const seat = isSeat(state, p), over = seat ? Math.max(0, held - SEAT.wide) : 0, cost = seat ? over * SEAT.widePrice / 12 : 0;
    const on = seat && skip !== 'wide';
    if (on) g -= cost;
    say('wide', '-', on && over > 0, cost, { held, over, seat });
  }
  if (rec) rec.gross = g; // what the sim keeps as p.gross: before men under arms and the knarr-yards (the seat's prices follow it)
  const inField = fieldMenOf(p);
  { const on = !!inField && skip !== 'upkeep'; if (on) g -= inField * UPKEEP; say('upkeep', '-', on, inField * UPKEEP); }
  { const on = !!p.policy.knarr && skip !== 'knarr'; if (on) g -= 0.35; say('knarr', '-', on, 0.35); }
  return g;
}
// {provs:[{i,pop,trade,dev,v,occ}], steps:[{key,kind,on,f,g}], total, worth:{key: goods a month this step adds or costs}}
export function incomeExplain(world, state, p) {
  const rec = { provs: [], steps: [] };
  const tot = incomeCalc(world, state, p, null, rec);
  const worth = {};
  for (const s of rec.steps) if (s.on && s.kind !== 'sum' && s.kind !== 'curve') worth[s.key] = tot - incomeCalc(world, state, p, s.key, null);
  const fs = rec.steps.find((s) => s.key === 'farmers');
  if (fs && fs.on && fs.edge !== 1) worth.farmersEdge = tot - incomeCalc(world, state, p, 'farmersEdge', null);
  return { provs: rec.provs, steps: rec.steps, total: tot, gross: rec.gross, worth, inField: fieldMenOf(p), stored: p.income };
}

// ---------- goods by the year (diplo.diploYear, sim.tick voyages, core.bondYear, core.lifelineYear, sim.yearly) ----------
export function goodsYearExplain(world, state, p) {
  const rec = { provs: [], steps: [] };
  incomeCalc(world, state, p, null, rec);
  const out = { trade: [], tribute: [], voyages: [], colonies: [], toParent: null, spoil: 0, ship: null, fleet: 0, gross: rec.gross, store: storePeek(state, p, rec.gross) };
  for (const k in state.rel) {
    const r = state.rel[k];
    const [a, b] = k.split('|');
    if (a !== p.id && b !== p.id) continue;
    const A = state.pol[a], B = state.pol[b];
    if (!A || !B || !A.alive || !B.alive) continue;
    const o = a === p.id ? b : a;
    if (r.trade) out.trade.push({ pid: o, g: 2 + Math.min(4, Math.sqrt((polityPopCached(state, a) + polityPopCached(state, b)) / 5000)) });
    if (r.tribute) {
      const F = state.pol[r.tribute.from];
      // done: the years named in the peace are paid out (the last payment was made this winter); canPay: the payer has more than the sum
      out.tribute.push({ pid: o, amt: r.tribute.amt, pay: r.tribute.from === p.id, until: r.tribute.until || null, done: !!(r.tribute.until && NEXT(state) > r.tribute.until), canPay: !!F && F.goods > r.tribute.amt });
    }
  }
  for (const c of Object.values(state.pol)) {
    if (!c.alive || c.parent !== p.id) continue;
    if (c.bondMods && c.bondMods.voyages) out.voyages.push({ pid: c.id, month: K.voyBase + (c.cap != null && p.cap != null ? world.dist(c.cap, p.cap) * K.voyPerKm : K.voyFar) });
    if (c.status === 'colony') out.colonies.push({ pid: c.id, g: Math.max(0, c.goods * K.bondTribute) });
  }
  // a member nation feeds the council fire (diplo.diploYear): a share of a year's income, never more than it has
  const due = (m) => Math.min(Math.max(0, m.goods), COVENANT.dues * 12 * Math.max(0, m.income || 0));
  out.dues = p.overlord && state.pol[p.overlord] && state.pol[p.overlord].alive ? { pid: p.overlord, g: due(p) } : null;
  out.duesIn = Object.values(state.pol).filter((m) => m.alive && m.type !== 'lifeline' && m.overlord === p.id).map((m) => ({ pid: m.id, g: due(m) }));
  if (p.parent && p.status === 'colony' && state.pol[p.parent]) out.toParent = { pid: p.parent, g: Math.max(0, p.goods * K.bondTribute) };
  out.spoil = out.store.lost; // goods a year lost from the store as it stands now
  if (p.homeland && state.lifeline.str > 0) out.ship = { chance: state.lifeline.str * K.shipChance, goods: K.shipGoods, iron: Math.round(K.shipIronPer * state.lifeline.str + K.shipIronBase) };
  if (p.homeland && state.y >= K.fleetFrom && state.flags && state.flags.fleetTrade) out.fleet = K.fleetGoods;
  return out;
}

// ---------- settlers (core.settlersYear) ----------
export function settlersExplain(world, state, p) {
  const n = polityNorse(state, p.id).n;
  const cap = Math.min(K.settlersMax, K.settlersBase + K.settlersShare * n);
  const room = cap - p.settlers;
  let want = 0, from = 0;
  for (const i of ownedProvinces(state, p.id)) {
    const pr = state.prov[i];
    const T = total(pr.pop), Kc = capacity(world, state, i);
    const nn = norseIn(pr.pop);
    if (nn < T * 0.5 || nn < 1) continue;
    const crowd = T / Kc;
    const f = crowd > 0.6 ? 0.03 : crowd > 0.1 ? 0.01 : 0.004;
    want += nn * f; from++;
  }
  const k = room <= 0 ? 0 : want > room ? room / want : 1;
  return { norse: n, cap, room, want, next: want * k, from, pool: p.settlers };
}

// ---------- the levy (core.economyMonth) and the cap on men under arms (war.armyCap) ----------
// pop: the head-count to use (the sim counts once a month, sometimes before that month's births and deaths; the test
// passes the count it took itself). Left out, the people as they stand now.
export function levyExplain(state, p, popCount) {
  const pop = popCount != null ? popCount : polityPopCached(state, p.id);
  const rate = (PTYPE[p.type] || PTYPE.chiefdom).levy;
  const byChiefs = !!(p.norse && p.estates);
  let cap = pop * rate;
  let f;
  if (byChiefs) { f = 0.7 + 0.6 * p.estates.chiefs.loy / 100; cap *= f; }
  else { f = devLevy(ro(state), p); cap *= f; }
  const field = fieldMenOf(p), under = armyCap(state, p);
  const european = p.type === 'european', armyEdge = european ? 1 : estateEdge(state, p, 'chiefs'); // war.armyCap: (200 + 4 × √people) × the chiefs' edge for the seat
  return { pop, rate, f, byChiefs, cap, stored: p.maxMp, pool: p.manpower, recover: cap / K.recoverMonths, field, armyCap: under, armyBase: 200, armyPer: 4, armyRaw: european ? 2500 : 200 + 4 * Math.sqrt(polityPopCached(state, p.id)), armyEdge, european, canRaise: Math.max(0, Math.floor(Math.min(p.manpower, under - field))) };
}

// ---------- fighting worth of one man (war.quality) ----------
// Every factor the rule applies, in its order: [{text, f}] and their product q. (The battle report keeps only those of 8% or more.)
const OPEN = new Set(['plains', 'prairie', 'desert', 'scrub', 'tundra']);
export function qualityExplain(world, state, p, i, enemy, defending, men, morale) {
  const W = world.P[i];
  const t = W.terrain;
  let q = 1;
  const notes = [];
  const say = (f, text) => { notes.push({ f, text }); };
  if (p.type === 'european') { q = 2.6; say(2.6, 'steel, guns and horses'); }
  const fi = 1 + Math.min(0.3, (p.iron / Math.max(40, men * 1.5)) * 0.3);
  q *= fi; say(fi, 'iron edges');
  const fs = 1 + Math.min(0.15, p.swords.length * 0.04) + Math.min(0.1, (p.mail || 0) * 0.02);
  q *= fs; say(fs, 'heirloom swords and mail');
  if (p.norse && p.type !== 'raiders') {
    const disc = p.estates ? 0.6 + 0.6 * p.estates.chiefs.loy / 100 : 0.8;
    const adapt = enemy ? enemy.adapt || 0 : 0;
    const f = 1 + 0.4 * disc * (1 - adapt) * (OPEN.has(t) || t === 'forest' || t === 'hills' ? 1 : 0.6);
    q *= f; say(f, adapt > 0.2 ? 'the shield-wall (which the enemy has learned to break)' : 'the shield-wall');
  } else if (!p.mounted && p.type !== 'european') {
    const cover = TERRAIN[t].cover;
    const f = defending ? cover : 1 + (cover - 1) * 0.5;
    q *= f; say(f, defending ? `ambush in the ${TERRAIN[t].name.toLowerCase()} they know` : 'cover and mobility');
    if (p.smiths > 0) { const g = 1 + Math.min(0.15, p.smiths * 0.04); q *= g; say(g, 'their own smiths'); }
    { const g = armsFactor(state, p); if (g > 1) { q *= g; say(g, 'Norse blades, sold to them'); } }
  }
  if (p.mounted) { const f = OPEN.has(t) ? 1.45 : 1.15; q *= f; say(f, OPEN.has(t) ? 'riders on open ground' : 'riders'); }
  if (p.type === 'raiders' || (p.ships && p.ships.raiding > 50)) { const f = W.coastal ? 1.25 : 1; q *= f; say(f, 'ship-raiders on a coast'); }
  q *= morale; say(morale, morale < 1 ? 'shaken men' : 'high spirits');
  return { q, notes, terrain: t, open: OPEN.has(t) || t === 'forest' || t === 'hills' };
}

// ---------- the estates (core.estatesYear, core.bondDelta, events) ----------
export function estatesExplain(world, state, p) {
  if (!p.estates) return null;
  let horses = 0; for (const pr of state.prov) if (pr.o === p.id) horses += pr.h;
  let seats = 0; for (const c of Object.values(state.pol)) if (c.alive && c.parent === p.id && c.status !== 'severed' && c.status !== 'member' && c.bondMods && c.bondMods.seat) seats++;
  const out = { horses, seats, est: {}, seat: isSeat(state, p), edge: {} };
  for (const k in p.estates) out.edge[k] = estateEdge(state, p, k);
  // influence: the chiefs gain a quarter-point, then the four are scaled so that they sum to 100
  let s = 0; for (const k in p.estates) s += Math.max(0, Math.min(100, p.estates[k].inf)) + (k === 'chiefs' ? K.chiefsInfYear : 0);
  for (const k in p.estates) {
    const e = p.estates[k];
    const drift = (50 - e.loy) * K.estateDrift;
    const infNext = s > 0 ? (Math.max(0, Math.min(100, e.inf)) + (k === 'chiefs' ? K.chiefsInfYear : 0)) * 100 / s : e.inf;
    // in the sim's order: drift and clamp, then the horses (estatesYear), then the seats (bondYear)
    // atThing: as the winter's own checks (the strongman, open strife) find it; next: once the seats have been resented too
    let next = Math.max(0, Math.min(100, e.loy + drift)), atThing = next;
    if (k === 'chiefs') { if (horses >= K.horseLoyAt) next = Math.min(100, next + K.horseLoy); atThing = next; next = Math.max(0, next - seats * K.seatLoy); }
    out.est[k] = { loy: e.loy, inf: e.inf, drift, next, atThing, infNext };
  }
  const ls = p.lawspeaker ? p.lawspeaker.skill : 2;
  // the sim's own parts (core.feudParts: base, chiefs, lawspeaker, peace, saga, total), or the same sums for a core without them
  let fp;
  if (CORE.feudParts) fp = CORE.feudParts.length >= 2 ? CORE.feudParts(state, p) : CORE.feudParts(p);
  else { fp = { base: K.feudBase, chiefs: (50 - p.estates.chiefs.loy) / K.feudLoy, lawspeaker: -ls * K.feudSkill, peace: p.overlord ? -K.feudOverlord : 0 }; fp.total = fp.base + fp.chiefs + fp.lawspeaker + fp.peace; }
  const fparts = Object.keys(fp).filter((k) => k !== 'total').map((k) => [fp[k], k]);
  out.feud = { can: !!(p.houses && p.houses.length >= 2), full: (p.feuds || []).length >= K.feudMax, chance: Math.max(K.feudMin, fp.total), raw: fp.total, parts: fparts, ls };
  out.strongman = { loy: out.est.chiefs.atThing < K.strongLoy, inf: out.est.chiefs.infNext > K.strongInf, cd: (p.flags && p.flags.strongmanCd) || 0, after: NEXT(state) > K.strongAfter };
  out.oligarchy = { applies: !!p.homeland && p.gov === 'thing', inf: out.est.chiefs.infNext >= K.oligInf, from: NEXT(state) >= K.oligFrom, sure: NEXT(state) >= K.oligSure };
  out.farmersF = 0.8 + 0.4 * p.estates.farmers.loy / 100;
  out.chiefsF = 0.7 + 0.6 * p.estates.chiefs.loy / 100;
  out.disc = 0.6 + 0.6 * p.estates.chiefs.loy / 100;
  out.smithsF = 0.6 + 0.8 * p.estates.smiths.loy / 100;
  return out;
}

// ---------- faith, speech, saga (core.cultureYear) ----------
export function cultureExplain(world, state, p) {
  const ns = polityNorse(state, p.id);
  const vin = ns.t > 0 ? sumCulture(state, p.id, 'vinlandic') / ns.t : 0;
  const hybrid = ns.t > 0 ? (ns.n - vin * ns.t) / ns.t : 0;
  const native = 1 - ns.share;
  const keepers = p.estates ? p.estates.keepers : { loy: 40, inf: 10 };
  const m = p.policy.marriage;
  const cut = state.lifeline.str < 0.2;
  const out = { ns, vin, hybrid, native, m, cut, home: !!p.homeland, keepers: { loy: keepers.loy, inf: keepers.inf } };
  if (p.homeland) {
    out.faith = { on: cut, parts: [[1, 'base'], [-0.3 * keepers.inf / 100, 'keepers'], [0.15 * m, 'marriage']], rate: cut ? 1 - 0.3 * keepers.inf / 100 + 0.15 * m : 0 };
    out.lang = { parts: [[0.09, 'base'], [-p.saga * SAGA.speech, 'saga'], [0.07 * native, 'native'], [0.02 * m, 'marriage']], rate: 0.09 - p.saga * SAGA.speech + 0.07 * native + 0.02 * m };
    // the level saga-memory rests at: the sim's own parts (core.sagaTargetParts: base, loyalty, influence, marriage, natives, kept, total)
    let sp;
    if (CORE.sagaTargetParts) sp = CORE.sagaTargetParts(p, native);
    else { sp = { base: 25, loyalty: keepers.loy * 0.4, influence: keepers.inf * 0.6, marriage: -4 * m, natives: -15 * native }; sp.total = 25 + keepers.loy * 0.4 + keepers.inf * 0.6 - 4 * m - 15 * native; }
    out.saga = { target: sp.total, parts: Object.keys(sp).filter((k) => k !== 'total').map((k) => [sp[k], k]), edge: estateEdge(state, p, 'keepers'), rate: (sp.total - p.saga) * K.sagaPull + estateEdge(state, p, 'keepers') };
  } else {
    const partnerShare = hybrid + native;
    const mixed = ns.n > 0 ? 1 - Math.min(1, (vin * ns.t) / ns.n) : 1;
    const kept = !!(p.bondMods && p.bondMods.keepers > NEXT(state)); // still with us when the coming winter is reckoned
    out.kept = kept; out.mixed = mixed; out.partnerShare = partnerShare;
    out.faith = { on: cut && p.faith < 2, parts: [[1, 'base']], rate: cut && p.faith < 2 ? 1 : 0 };
    out.fusion = { parts: [[partnerShare * 1.3, 'partners'], [mixed * 1.4, 'mixed'], [p.faith >= 2 ? 0.3 : 0, 'oldgods'], [kept ? -0.7 : 0, 'keepersSent']], rate: partnerShare * 1.3 + mixed * 1.4 + (p.faith >= 2 ? 0.3 : 0) - (kept ? 0.7 : 0) };
    const cc = p.colonyKey ? CANON_COLONIES.find((c) => c.key === p.colonyKey) : null;
    const partner = (cc && cc.partner) || dominantNativeCulture(state, p.id);
    out.fusion.partner = partner;
    out.fusion.into = p.overlord === 'hau' ? 'fusion_haud' : fusionFor(state, partner);
    const keeperBonus = kept ? 0.12 : 0;
    out.lang = { parts: [[0.12, 'base'], [0.55 * hybrid, 'hybrid'], [0.3 * native, 'native'], [-keeperBonus, 'keepersSent']], rate: 0.12 + 0.55 * hybrid + 0.3 * native - keeperBonus };
    out.saga = { target: null, parts: [[-0.25, 'base'], [kept ? 0.4 : 0, 'keepersSent']], rate: -0.25 + (kept ? 0.4 : 0) };
  }
  return out;
}

// ---------- iron (core.ironYear): next autumn's smelt, hall by hall, and what the year will wear away ----------
export function ironExplain(world, state, p) {
  const I = [0, 0.6, 1.0, 1.7][p.policy.bog + 1] ?? 0.6;
  const rows = [];
  let made = 0, nativeDone = false;
  for (const i of ownedProvinces(state, p.id)) {
    const W = world.P[i], pr = state.prov[i];
    const lvl = W.bog + (pr.bogx || 0);
    if (!lvl) continue;
    let base = 0, inten = I;
    if (p.norse && pr.jarn) base = 100;
    else if (!p.norse && p.smiths > 0 && !nativeDone) { base = 20 * Math.min(3, p.smiths); inten = 0.6; nativeDone = true; }
    if (!base || inten === 0) { rows.push({ i, lvl, bog: pr.bog, jarn: !!pr.jarn, rest: true, v: 0 }); continue; }
    const smithF = p.estates ? (0.6 + 0.8 * p.estates.smiths.loy / 100) * estateEdge(state, p, 'smiths') : 0.8;
    const labour = p.norse ? Math.min(1, 0.1 + norseIn(pr.pop) / 4000) : 1;
    const v = base * lvl * pr.bog * inten * smithF * (pr.cop ? 1.3 : 1) * labour;
    made += v;
    rows.push({ i, lvl, bog: pr.bog, jarn: !!pr.jarn, base, inten, smithF, cop: pr.cop ? 1.3 : 1, labour, v, bogNext: pr.bog + 0.02 * (1 - pr.bog) * (pr.bog > 0.05 ? 1 : 0.1) - 0.009 * inten * inten });
  }
  const seat = isSeat(state, p);
  // years: the store settles near this many years' wear; toolWear: tool points worn away a year (both harder for the seat)
  const out = { intensity: I, rows, made, norse: !!(p.norse && p.type !== 'lifeline'), seat, years: seat ? SEAT.ironYears : K.ironYears, toolWear: seat ? SEAT.toolWear : K.toolWear };
  if (out.norse) {
    const need = K.ironNeedHead * polityNorse(state, p.id).n;
    const iron = p.iron + made;
    const used = Math.min(iron * 0.6, need * Math.max(1, Math.min(4, iron / (need * out.years + 1))));
    out.need = need; out.used = used; out.coverNext = need > 0.5 ? Math.min(1, used / need) : 1;
  }
  return out;
}

// ---------- the Bond: what goes into core.bondDelta ----------
export function bondInputs(world, state, p, parent) {
  const cap = p.cap ?? ownedProvinces(state, p.id)[0];
  const pcap = parent.cap ?? ownedProvinces(state, parent.id)[0];
  const dist = cap != null && pcap != null ? world.dist(cap, pcap) : 3000;
  const s = parent.ships || {};
  const best = Math.max(s.ocean || 0, s.coastal || 0, s.river || 0, s.canoe || 0, s.dugout || 0, s.kayak || 0, s.raiding || 0);
  const craft = 1.6 - best / 100;
  const ns = polityNorse(state, p.id);
  const ppop = polityPopCached(state, parent.id) || 1;
  const vinShare = ns.n > 0 ? Math.min(1, sumCulture(state, p.id, 'vinlandic') / ns.n) : 0;
  return { dist, best, craft, months: (dist / 420) * craft, ns, ppop, vinShare, lang: p.lang, faith: p.faith, parentFaith: parent.faith, parentSaga: parent.saga || 0, mods: p.bondMods || {}, voyMonth: K.voyBase + (p.cap != null && parent.cap != null ? world.dist(p.cap, parent.cap) * K.voyPerKm : K.voyFar) };
}
