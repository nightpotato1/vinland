// Core rules: population & intermarriage, economy, lifeline/Severance, disease phases,
// iron, horses, ships, faith/language/saga, estates and the colonial Bond.
import { CANON_COLONIES, CULTURES, TERRAIN, isNorseDescended, PTYPE } from './content.js';
import { faithReligion, fusionFor, devLevy, devDisease } from './faith.js';
import { rand, chance, pick, randInt } from './rng.js';
import { total, norseIn, clamp, capacity, log, cultureInfo, polityPop, polityNorse, ownedProvinces, isNorsePolity, polityName, getRel, isSeat } from './util.js';

// ---------- population ----------
export function popMonth(world, state) {
  const y = state.y;
  for (let i = 0; i < state.prov.length; i++) {
    const pr = state.prov[i];
    const T = total(pr.pop);
    if (T <= 0) continue;
    const K = capacity(world, state, i);
    const owner = pr.o ? state.pol[pr.o] : null;
    const press = 1 - T / K;
    for (const c in pr.pop) {
      const n = pr.pop[c];
      let r = isNorseDescended(c) ? 0.019 : 0.0045;
      if (c === 'castilian') r = 0.01;
      if (owner && owner.type === 'lifeline') r = 0.001;
      if (isNorseDescended(c) && owner && owner.homeland && y >= 1140 && y < 1200) r *= owner.prep ?? 0.45; // the hungry generations of the Severance: lean or deadly, as it was prepared for
      if (owner && owner.mounted && CULTURES[c] && CULTURES[c].group === 'plains') r += 0.004;
      let d = n * r * press / 12;
      if (press < 0) d = n * 0.02 * press / 12; // overcrowding sheds people slowly
      pr.pop[c] = n + d;
    }
    mixProvince(world, state, i, pr, owner);
    for (const c in pr.pop) if (pr.pop[c] < 0.05) delete pr.pop[c];
  }
}

// Intermarriage: the survival engine (brief §6.1). Rates are per year; applied monthly.
const MARRIAGE_K = [0.008, 0.05, 0.1];
function mixProvince(world, state, i, pr, owner) {
  let N = 0; const natives = [];
  for (const c in pr.pop) { if (isNorseDescended(c)) N += pr.pop[c]; else if (c !== 'castilian') natives.push(c); }
  if (N < 1 || natives.length === 0) return;
  const norseOwner = owner && isNorsePolity(owner);
  const k = norseOwner ? MARRIAGE_K[owner.policy.marriage] : 0.03;
  const isHome = norseOwner && !owner.parent && owner.homeland;
  for (const c of natives) {
    const M = pr.pop[c];
    const H = (N * M) / (N + M);
    const info = CULTURES[c] || {};
    let flow = (k * H) / 12;
    if (flow > M * 0.5) flow = M * 0.5;
    if (norseOwner) {
      // natives marrying in: homeland partners become Vínlandic; elsewhere a hybrid people forms
      const target = isHome && info.homePartner ? 'vinlandic' : 'h_' + c;
      pr.pop[c] = M - flow;
      pr.pop[target] = (pr.pop[target] || 0) + flow * 1.05; // mixed households thrive
      if (!isHome) {
        // in the colonies, Norse lineages themselves turn hybrid, and hybrids indigenise
        const v = pr.pop.vinlandic || 0;
        if (v > 1) { const f2 = Math.min(v * 0.5, (k * 0.6 * (v * M) / (v + M)) / 12); pr.pop.vinlandic = v - f2; pr.pop['h_' + c] = (pr.pop['h_' + c] || 0) + f2; }
        const h = pr.pop['h_' + c] || 0;
        if (h > 1 && M > h * 2) { const f3 = (0.004 * (h * M) / (h + M)) / 12; pr.pop['h_' + c] = h - f3; pr.pop[c] += f3; }
      }
    } else {
      // Norse minority under native rule is absorbed
      for (const nc in pr.pop) {
        if (!isNorseDescended(nc)) continue;
        const f = Math.min(pr.pop[nc] * 0.5, (0.04 * (pr.pop[nc] * M) / (pr.pop[nc] + M)) / 12);
        pr.pop[nc] -= f; pr.pop[c] += f;
      }
    }
  }
}

// ---------- economy ----------
// Numbers of the seat's economy (docs/review4/decisions.md). Everything here is shown in the Ledger.
export const SEAT = {
  keep: 60, spoil: 0.4,          // goods above `keep` spoil by this share a year (other peoples: 100 and 0.15)
  ironYears: 3,                  // the iron-store settles near this many years' wear (other peoples: 10)
  toolWear: 0.3,                 // tool points worn away a year (other peoples: 0.1)
  wide: 4, widePrice: 1,         // each province beyond `wide` costs this many goods a year (the thing's messengers)
  low: 35, high: 70,             // an estate under `low` loyalty, or over `high`, changes what it gives:
  farmers: [0.8, 1.1],           //   production of goods  ×low, ×high
  smiths: [0.7, 1.15],           //   every smelt
  chiefs: [0.5, 1.15],           //   the most men under arms at once
  keepers: [-1, 0.5],            //   saga-memory, points a year
};
// What an estate's loyalty adds beyond its smooth effect, for the seat: a multiplier (or, for the keepers, points a year).
export function estateEdge(state, p, k) {
  const none = k === 'keepers' ? 0 : 1;
  if (!p.estates || !isSeat(state, p)) return none;
  const loy = p.estates[k].loy;
  return loy < SEAT.low ? SEAT[k][0] : loy > SEAT.high ? SEAT[k][1] : none;
}
// The price of anything bought with goods. For the seat it grows with the realm, as the square root of monthly income
// (a people earning 4 goods a month pays double the listed price, one earning 9 pays triple), fixed each January so it
// does not flicker. With the store spoiling above 60, a purchase stays a decision all game long: a gift is about half
// a year's income in 1200 as it is a year and a half's in 1000. Everyone else pays the listed price.
export function priceScale(state, p) { return isSeat(state, p) ? Math.max(1, p.priceK || 1) : 1; }
export function goodsPrice(state, p, base) { return Math.round(base * priceScale(state, p)); }
// Yearly: the store spoils, and the seat's prices are set for the year.
export function storeYear(state, p) {
  const seat = isSeat(state, p);
  const keep = seat ? SEAT.keep : 100, spoil = seat ? SEAT.spoil : 0.15;
  if (p.goods > keep) p.goods = keep + (p.goods - keep) * (1 - spoil);
  if (seat) p.priceK = Math.max(1, Math.round(Math.sqrt(Math.max(0, p.gross || 0)) * 10) / 10);
}
export function economyMonth(world, state) {
  const inc = {}, held = {};
  for (let i = 0; i < state.prov.length; i++) {
    const pr = state.prov[i];
    if (pr.o) held[pr.o] = (held[pr.o] || 0) + 1;
    if (!pr.o || pr.occ) continue;
    const T = total(pr.pop);
    const W = world.P[i];
    inc[pr.o] = (inc[pr.o] || 0) + 0.02 * Math.sqrt(T) * (1 + 0.3 * W.tradeValue) * (1 + pr.dev * 0.1);
  }
  for (const p of Object.values(state.pol)) {
    if (!p.alive) continue;
    let g = inc[p.id] || 0;
    if (p.tools) g *= 1 + Math.min(0.3, p.tools * 0.03);
    if (p.norse && p.estates) g *= (0.8 + 0.4 * p.estates.farmers.loy / 100) * estateEdge(state, p, 'farmers');
    if (p.homeland && state.lifeline.str > 0) g += 0.3 * state.lifeline.str; // timber for Greenland
    // trade agreements
    p._trade = 0;
    // upkeep
    if (p.policy.quarantine) g *= 0.85;
    if (p.norse) g *= 0.8 + 0.2 * (p.ironCover ?? 1); // short of iron, short of everything (canon §6.2)
    g = 0.8 * Math.pow(Math.max(0, g), 0.6); // a wide realm is not proportionally richer at its centre
    if (isSeat(state, p)) g -= Math.max(0, (held[p.id] || 0) - SEAT.wide) * SEAT.widePrice / 12; // and a wide realm must be held together
    p.gross = g; // before men under arms and the knarr-yards: what the seat's prices follow
    const inField = (p.armies || []).reduce((n, x) => n + x.men, 0);
    if (inField) g -= inField * UPKEEP;
    if (p.policy.knarr) g -= 0.35;
    p.income = g; // goods a month, for the UI
    p.goods = Math.min(p.goods + g, 5000);
    if (p.goods < -50) p.goods = -50;
    // unpaid, unfed men go home (brief §6.10: war is costly)
    if (p.goods < 0 && inField) for (const a of p.armies) { a.men = Math.max(0, Math.floor(a.men * 0.96)); a.morale = Math.max(0.3, a.morale - 0.03); }
    if (p.goods < 0 && inField) p.armies = p.armies.filter((a) => a.men >= 10);
    if (p.exhaustion > 0 && !p.ai && !state.wars.some((w) => w.a.includes(p.id) || w.d.includes(p.id))) p.exhaustion = Math.max(0, p.exhaustion - 0.5);
    // manpower
    const pop = polityPopCached(state, p.id);
    let maxMp = pop * (PTYPE[p.type] || PTYPE.chiefdom).levy;
    if (p.norse && p.estates) maxMp *= 0.7 + 0.6 * p.estates.chiefs.loy / 100;
    else maxMp *= devLevy(state, p); // a faith's developments (the Complex, the Sun Dance)
    if (p.maxMp == null) p.manpower = Math.max(p.manpower, maxMp * 0.6); // a people begins with most of its fighting men at home, not none
    p.maxMp = maxMp;
    p.manpower = Math.min(maxMp, p.manpower + maxMp / 120);
    if (inField) p.iron = Math.max(0, p.iron - inField * 0.004);
  }
}

export const UPKEEP = 0.004; // goods per man under arms per month
let _popCache = null, _popCacheKey = -1, _popCacheState = null;
export function polityPopCached(state, pid) {
  const key = state.y * 12 + state.m;
  if (_popCacheKey !== key || !_popCache || _popCacheState !== state) {
    _popCacheState = state;
    _popCache = {};
    for (const pr of state.prov) if (pr.o) _popCache[pr.o] = (_popCache[pr.o] || 0) + total(pr.pop);
    _popCacheKey = key;
  }
  return _popCache[pid] || 0;
}
export function invalidatePopCache() { _popCacheKey = -1; }

// ---------- lifeline & the Severance (canon §2, §12.7) ----------
// The chance that a ship from Greenland brings fever ashore (only before 1200: after that no crowd sickness travels).
export const shipFever = (y) => (y >= 1200 ? 0 : y < 1120 ? 0.32 : 0.12);
export function lifelineYear(world, state) {
  const L = state.lifeline, y = state.y;
  const home = homeland(state);
  let base;
  if (y < 1090) base = 0.95;
  else if (y < 1120) base = 0.95 - (y - 1090) * 0.008;
  else if (y < 1200) base = Math.max(0, 0.7 * (1200 - y) / 80);
  else base = 0;
  // bad ice years and the collapse of the ivory trade make it erratic, never restorable
  L.str = clamp(base * (0.75 + rand(state) * 0.5), 0, 1);
  if (y >= 1195) L.str = 0;
  // Greenland, the parent that died
  const grl = state.pol.grl;
  if (grl && grl.alive && y > 1350) {
    for (const i of ownedProvinces(state, 'grl')) {
      const pr = state.prov[i];
      for (const c in pr.pop) if (c === 'norse') pr.pop[c] *= 0.96;
      if ((pr.pop.norse || 0) < 30) { delete pr.pop.norse; pr.o = null; }
    }
    if (ownedProvinces(state, 'grl').length === 0) { grl.alive = false; log(state, 'Greenland is silent. The parent has died; Vínland outlived it.', 'major'); }
  }
  if (!home) return;
  if (y >= 1139 && y < 1200) {
    // how hard the hungry generations bite depends on what was made ready: bog iron, and kin among the peoples of the land
    let kin = 0;
    for (const k in state.rel) { const r = state.rel[k]; if (!r.mar) continue; const [a, b] = k.split('|'); const o = a === home.id ? b : b === home.id ? a : null; if (o && state.pol[o] && state.pol[o].alive && !state.pol[o].norse) kin++; }
    let jarn = 0; for (const pr of state.prov) if (pr.o === home.id && pr.jarn) jarn++;
    home.prep = 0.35 + 0.15 * Math.min(2, jarn) / 2 + 0.1 * ((home.ironCover ?? 1) >= 0.99 ? 1 : 0) + 0.2 * Math.min(3, kin) / 3;
  }
  if (L.str > 0 && chance(state, L.str * 0.9)) {
    L.lastShip = y;
    home.iron += Math.round(25 * L.str + 5);
    home.goods += 4;
    if (chance(state, 0.15)) { const cap = home.cap; if (cap != null) state.prov[cap].h += 2; }
    if (chance(state, 0.25)) log(state, 'A knarr from Greenland put in, taking timber and leaving iron.', 'ship', home.id);
    // Phase A: ships keep reintroducing crowd diseases (canon §6.1.1)
    if (y < 1200 && chance(state, shipFever(y))) shipborneEpidemic(world, state, home);
  }
  if (!L.noticed && y >= 1140 && y - L.lastShip >= 25) {
    L.noticed = true;
    home.severanceShock = y + 25;
    state.flags.severed = y;
    fireEventHook(state, 'severance_hindsight', home.id);
  }
}

let fireEventHook = () => {};
export function setEventHook(fn) { fireEventHook = fn; }
export function fireEvent(state, eid, pid, data) { return fireEventHook(state, eid, pid, data); }

export function homeland(state) {
  for (const p of Object.values(state.pol)) if (p.homeland && p.alive) return p;
  return null;
}
// For the things history does to "the Norse of the north" (fleets, recognition): the homeland, or its largest heir.
export function northNorse(state) {
  const h = homeland(state);
  if (h) return h;
  let best = null, bv = 0;
  for (const p of Object.values(state.pol)) {
    if (!p.alive || !p.norse || p.type === 'lifeline' || p.type === 'raiders' || p.cap == null) continue;
    const v = polityPopCached(state, p.id);
    if (v > bv) { bv = v; best = p; }
  }
  return best;
}

// ---------- disease (HARD RULE, canon §6.1 / brief §6.2) ----------
export function crowdAllowed(y) { return y < 1200 || y >= 1492; }

export function infect(world, state, i, opts) {
  // opts: {sev, months, gen, origin, local}
  if (!crowdAllowed(state.y)) return false; // never a crowd epidemic between 1200 and 1492
  const pr = state.prov[i];
  if (pr.inf > 0 || pr.imm > 0.6 || total(pr.pop) < 20) return false;
  pr.inf = opts.months || 8; pr.sev = opts.sev; pr.gen = opts.gen || 0; pr.local = !!opts.local; pr.origin = opts.origin;
  state.epid.push({ y: state.y, m: state.m, prov: world.P[i].id, kind: 'crowd', gen: pr.gen, local: pr.local });
  if (state.epid.length > 3000) state.epid.splice(0, 1000);
  return true;
}

export function shipborneEpidemic(world, state, home) {
  // local only: Norse-held coasts and their neighbours within two steps
  const own = ownedProvinces(state, home.id).filter((i) => world.P[i].coastal);
  if (!own.length) return;
  const src = pick(state, own);
  if (infect(world, state, src, { sev: 0.18, months: 6, gen: 0, local: true, origin: 'ship' })) {
    log(state, `Fever came ashore at ${world.P[src].name} with the Greenland ship. Our people sicken lightly; the neighbours die.`, 'disease', home.id, src);
  }
}

export function diseaseMonth(world, state) {
  const y = state.y;
  for (let i = 0; i < state.prov.length; i++) {
    const pr = state.prov[i];
    if (pr.inf > 0) {
      const dur = Math.max(1, pr.inf);
      for (const c in pr.pop) {
        let susc = 1;
        if (isNorseDescended(c)) susc = 1 - state.vinImmunity * 0.9;
        if (c === 'castilian') susc = 0.08;
        susc *= 1 - pr.imm;
        if (c === 'anishinaabe') susc *= devDisease(state, c); // the medicine lodge
        pr.pop[c] -= pr.pop[c] * (pr.sev * susc) / 6;
      }
      pr.inf -= 1;
      // spread
      const W = world.P[i];
      const maxGen = pr.local ? 2 : 99;
      if (pr.gen < maxGen && crowdAllowed(y)) {
        const T = total(pr.pop);
        const pBase = pr.local ? 0.08 : 0.07 * Math.min(1.5, 0.4 + Math.log10(T + 10) / 4);
        // crowd diseases need hosts: thinly peopled country carries a wave poorly, and waves weaken as they travel
        const dens = (j) => (pr.local ? 1 : 0.25 + 0.75 * Math.min(1, T / 2500) * Math.min(1, total(state.prov[j].pop) / 2500));
        const sevNext = pr.sev * (pr.local ? 0.97 : 0.93);
        if (sevNext > 0.04) {
          for (const j of W.nb) if (chance(state, pBase * dens(j))) infect(world, state, j, { sev: sevNext, months: 7, gen: pr.gen + 1, local: pr.local, origin: pr.origin });
          for (const [j] of W.sea) if (chance(state, pBase * 0.35 * dens(j))) infect(world, state, j, { sev: sevNext, months: 7, gen: pr.gen + 1, local: pr.local, origin: pr.origin });
        }
      }
      if (pr.inf <= 0) { pr.inf = 0; pr.imm = 0.85; }
    }
  }
}

export function diseaseYear(world, state) {
  const y = state.y;
  // Phase B: immunity burns out of the isolated Vínlandic world, naive by 1250
  if (y < 1120) state.vinImmunity = 1;
  else if (y < 1250) state.vinImmunity = Math.max(0, (1250 - y) / 130);
  else state.vinImmunity = 0;
  for (const pr of state.prov) if (pr.imm > 0) pr.imm = Math.max(0, pr.imm - 0.02);
  // Phase C: chronic and livestock disease travel with contact (no crowd pandemics)
  if (y >= 1150 && chance(state, 0.06)) {
    const home = homeland(state);
    const norseProv = state.prov.map((pr, i) => i).filter((i) => norseIn(state.prov[i].pop) > 50);
    if (norseProv.length) {
      const i = pick(state, norseProv);
      const pr = state.prov[i];
      if (chance(state, 0.5)) {
        pr.h = Math.floor(pr.h * 0.7);
        for (const c in pr.pop) pr.pop[c] *= 0.99;
        log(state, `A murrain among the cattle and horses of ${world.P[i].name}.`, 'disease', pr.o, i);
      } else {
        for (const c in pr.pop) pr.pop[c] *= 0.985;
        for (const j of world.P[i].nb) for (const c in state.prov[j].pop) state.prov[j].pop[c] *= 0.995;
        log(state, `The wasting cough (consumption) lingers in ${world.P[i].name} and its neighbours.`, 'disease', pr.o, i);
      }
      state.epid.push({ y, m: state.m, prov: world.P[i].id, kind: 'chronic' });
    }
  }
}

// ---------- iron (brief §6.3, canon §6.2) ----------
export function ironYear(world, state) {
  for (const p of Object.values(state.pol)) {
    if (!p.alive) continue;
    const owned = ownedProvinces(state, p.id);
    let made = 0;
    const I = [0, 0.6, 1.0, 1.7][p.policy.bog + 1] ?? 0.6; // policy.bog: -1 rest, 0 light, 1 rotation, 2 hard
    let nativeDone = false;
    for (const i of owned) {
      const W = world.P[i], pr = state.prov[i];
      const lvl = W.bog + (pr.bogx || 0); // ore-walker finds count
      if (!lvl) continue;
      let base = 0, inten = I;
      if (p.norse && pr.jarn) base = 100;
      // captured or married-in smiths give a native polity one small bloomery, worked lightly (canon: a prestige metal)
      else if (!p.norse && p.smiths > 0 && !nativeDone) { base = 20 * Math.min(3, p.smiths); inten = 0.6; nativeDone = true; }
      if (!base || inten === 0) { pr.bog = Math.min(1, pr.bog + 0.02 * (1 - pr.bog) * (pr.bog > 0.05 ? 1 : 0.15)); if (pr.bog > 0.3) { pr.bogDead = false; pr.bogWarn = false; } continue; }
      const smithF = p.estates ? (0.6 + 0.8 * p.estates.smiths.loy / 100) * estateEdge(state, p, 'smiths') : 0.8;
      const labour = p.norse ? Math.min(1, 0.1 + norseIn(pr.pop) / 4000) : 1; // a bloomery needs hands, charcoal-burners and ore-carriers
      made += base * lvl * pr.bog * inten * smithF * (pr.cop ? 1.3 : 1) * labour;
      // regrowth 2% of what is missing; harvest 1.2% x intensity²: light settles ~0.78, rotation ~0.40, hard kills
      pr.bog += 0.02 * (1 - pr.bog) * (pr.bog > 0.05 ? 1 : 0.1) - 0.009 * inten * inten;
      if (pr.bog < 0.3 && !pr.bogWarn && p.norse) { pr.bogWarn = true; log(state, `The ore-walkers warn that the bog at ${W.name} is thinning. Rest it, or it will be spent.`, 'iron', p.id, i); }
      if (pr.bog < 0.02) {
        if (!pr.bogDead) log(state, `The bog at ${W.name} is spent. The ore-walkers say it will not grow iron again in our grandchildren's time.`, 'iron', p.id, i);
        pr.bog = 0.02; pr.bogDead = true;
      } else if (pr.bog > 0.3) { pr.bogDead = false; pr.bogWarn = false; }
    }
    p.iron += made; p.lastSmelt = Math.round(made);
    if (p.norse && p.type !== 'lifeline') {
      // edges are reground until nothing remains: every household wears iron away (derived: 20 g a head a year)
      const need = 0.02 * polityNorse(state, p.id).n;
      // plenty is spent freely (whole-iron tools are chiefly wealth); scarcity is hoarded down to edges and points
      const used = Math.min(p.iron * 0.6, need * Math.max(1, Math.min(4, p.iron / (need * (isSeat(state, p) ? SEAT.ironYears : 10) + 1)))); // never the whole store: some is kept back for edges, oaths and dowries
      p.iron -= used; p.ironNeed = Math.round(need * 10) / 10;
      p.ironCover = need > 0.5 ? Math.min(1, used / need) : 1;
    } else p.iron *= 0.97;
    p.tools = Math.max(0, p.tools - (isSeat(state, p) ? SEAT.toolWear : 0.1));
  }
}

// ---------- horses (brief §6.4, canon §6.3) ----------
export function horsesYear(world, state) {
  const y = state.y;
  const home = homeland(state);
  for (let i = 0; i < state.prov.length; i++) {
    const pr = state.prov[i], W = world.P[i];
    if (pr.h > 0) {
      const hcap = 25 + (W.res.has('pasture') ? 90 : 0) + W.grass * 150;
      pr.h += pr.h * 0.07 * (1 - pr.h / hcap);
      // the hungry generations of the Severance (canon): the homeland herd comes close to failing
      if (home && pr.o === home.id && y >= 1140 && y <= 1195) pr.h *= home.flags && home.flags.herdUntil > y ? 0.945 : 0.88;
      if (home && i === home.cap && y >= 1140 && y <= 1260 && pr.h < 6) pr.h = 6; // a last few, ridden at the assembly
      else if (pr.h < 1.5) pr.h = 0;
      // surplus stock drifts to neighbouring steadings of the same people
      if (pr.o && pr.h > 0.45 * hcap && !(home && pr.o === home.id && y >= 1130 && y <= 1200)) for (const j of W.nb) if (state.prov[j].o === pr.o && state.prov[j].h < pr.h * 0.4 && TERRAIN[world.P[j].terrain].move > 0.5) { const mv = pr.h * 0.03; pr.h -= mv; state.prov[j].h += mv; }
      if (pr.h > 60 && W.grass > 0.5) pr.f = Math.min(1, pr.f + 0.01);
    }
    if (pr.f > 0) {
      pr.f = Math.min(1, pr.f + 0.08 * pr.f * (1 - pr.f) * W.grass);
      if (pr.f > 0.25) {
        for (const j of W.nb) {
          const Wj = world.P[j];
          if (Wj.grass < 0.3) continue;
          if (chance(state, 0.11 * Wj.grass)) state.prov[j].f = Math.min(1, state.prov[j].f + 0.03 * pr.f * Wj.grass + 0.008);
        }
      }
    }
  }
  // Mounted cultures emerge among the grassland hunters and villagers (canon §6.3: "mounted Plains cultures ... by the
  // 15th century"). Other peoples may keep horses, but do not become horse nations in this window.
  for (const p of Object.values(state.pol)) {
    if (!p.alive || p.norse || p.type === 'european' || p.mounted || !HORSE_PEOPLES.has(p.culture)) continue;
    const owned = ownedProvinces(state, p.id);
    if (!owned.length) continue;
    let f = 0; for (const i of owned) f += state.prov[i].f;
    f /= owned.length;
    if (f > 0.3) p.horseYears += 1;
    if (p.horseYears >= 110 && y >= 1320 && (chance(state, 0.05) || y >= 1400)) {
      p.mounted = true;
      if (p.type === 'bands') p.type = 'mounted';
      log(state, `${polityName(state, p)} ride: a mounted people now holds the grass.${y >= 1492 ? ' No Spaniard gave them the horse.' : ''}`, 'major', p.id, p.cap);
      if (!state.flags.firstRiders) { state.flags.firstRiders = y; fireEventHook(state, 'mounted_nation', state.player, { pid: p.id }); } // the first horse nation is a card; later ones are the log line above
    }
  }
}

const HORSE_PEOPLES = new Set(['plains', 'pawnee', 'mandan', 'dakota']);

// ---------- ships (brief §6.5) ----------
export function shipsYear(world, state) {
  for (const p of Object.values(state.pol)) {
    if (!p.alive || !p.norse || p.type === 'lifeline') continue;
    const s = p.ships;
    if (p.homeland && state.lifeline.str > 0.3) s.ocean = Math.max(s.ocean, 75);
    else if (s.ocean > 0) {
      const before = s.ocean;
      const kn = Math.min(1, (p.knarrM || 0) / 12); p.knarrM = 0;
      s.ocean = Math.max(0, s.ocean - (0.45 - 0.33 * kn));
      if (before >= 20 && s.ocean < 20) fireEventHook(state, 'last_shipwright', p.id);
    }
    const owned = ownedProvinces(state, p.id);
    let coast = 0, river = 0; const cults = {};
    let tot = 0;
    for (const i of owned) {
      if (world.P[i].coastal) coast++;
      if (world.P[i].river > 30) river++;
      for (const c in state.prov[i].pop) { cults[c] = (cults[c] || 0) + state.prov[i].pop[c]; tot += state.prov[i].pop[c]; }
    }
    s.coastal = clamp(s.coastal + (coast ? 0.15 : -0.5), 0, 85);
    s.river = clamp(s.river + (river ? 0.3 * Math.min(3, river) : -0.2), 0, 80);
    const adopt = { canoe: 0, kayak: 0, dugout: 0 };
    for (const c in cults) {
      const info = cultureInfo(state, c);
      const b = info.boat;
      if (b && adopt[b] !== undefined) adopt[b] += cults[c] / (tot || 1);
    }
    for (const b in adopt) s[b] = clamp(s[b] + (adopt[b] > 0.03 ? 4 * Math.min(1, adopt[b] * 3) : -0.3), 0, 85);
    if (p.colonyKey === 'sunnureyjar' || (s.dugout > 40 && s.coastal > 30 && owned.some((i) => world.P[i].lat < 24))) s.raiding = clamp(s.raiding + 2.5, 0, 90);
  }
}

// ---------- faith, language, saga (brief §6.9, canon §5) ----------
// Saga-memory (0–100): what a people still knows of its law, its lineages and the old country. It drives three things:
//  - speech: each point slows the homeland's drift of speech by SAGA.speech a year;
//  - feuds: for the seat, each point above SAGA.mid lowers the yearly chance of a new feud by SAGA.feud, each point below raises it (±SAGA.feudMax);
//  - daughters: each point of the parent's saga-memory above SAGA.bondMid adds SAGA.bond to every daughter's Bond a year (±SAGA.bondMax).
// It is pulled 3% a year toward what the saga-keepers can hold; half of every gain or loss from a decision is written
// into that level for good (p.sagaKept), so what is paid for is not simply forgotten.
export const SAGA = { speech: 0.0009, mid: 60, feud: 0.002, feudMax: 0.03, bondMid: 65, bond: 0.05, bondMax: 1.0, keep: 0.5, keptMin: -20, keptMax: 30 };
export function sagaGain(p, d) {
  p.saga = clamp((p.saga || 0) + d, 0, 100);
  // only a people a human leads keeps part of it for good: the AI peoples take these choices by rote, and letting them
  // bank the gains lifted the homeland's saga-memory by 18 and held every daughter 8-14 years longer than the tuned history
  if (p.ai === false) p.sagaKept = clamp((p.sagaKept || 0) + d * SAGA.keep, SAGA.keptMin, SAGA.keptMax);
}
// The level a homeland's saga-memory settles toward, part by part (the yearly tick and the ledger both read it).
export function sagaTargetParts(p, native) {
  const keepers = p.estates ? p.estates.keepers : { loy: 40, inf: 10 };
  const parts = { base: 25, loyalty: keepers.loy * 0.4, influence: keepers.inf * 0.6, marriage: -4 * p.policy.marriage, natives: -15 * native, kept: p.sagaKept || 0 };
  parts.total = 25 + keepers.loy * 0.4 + keepers.inf * 0.6 - 4 * p.policy.marriage - 15 * native + (p.sagaKept || 0);
  return parts;
}
export const FAITH_NAMES = ['Norse Christianity', 'Folk Christianity', 'The old gods, with Hvítakristr', 'Fusion'];
export { faithReligion };

export function cultureYear(world, state) {
  const y = state.y;
  for (const p of Object.values(state.pol)) {
    if (!p.alive || !p.norse || p.type === 'lifeline') continue;
    const ns = polityNorse(state, p.id);
    const vin = ns.t > 0 ? sumCulture(state, p.id, 'vinlandic') / ns.t : 0;
    const hybrid = ns.t > 0 ? (ns.n - vin * ns.t) / ns.t : 0;
    const native = 1 - ns.share;
    const keepers = p.estates ? p.estates.keepers : { loy: 40, inf: 10 };
    const m = p.policy.marriage;
    if (p.homeland) {
      // intermarriage is the survival engine, and it quickens drift (brief §6.1): policy and the unmarried-in share both count
      if (state.lifeline.str < 0.2) p.faithP += 1 - 0.3 * keepers.inf / 100 + 0.15 * m;
      if (p.faith === 0 && p.faithP >= 30) { p.faith = 1; fireEventHook(state, 'faith_folk', p.id); }
      if (p.faith === 1 && p.faithP >= 95) { p.faith = 2; fireEventHook(state, 'faith_oldgods', p.id); }
      p.langRate = 0.09 - p.saga * SAGA.speech + 0.07 * native + 0.02 * m;
      p.lang = clamp(p.lang - p.langRate, 0, 100);
      const sagaTarget = sagaTargetParts(p, native).total; // the keepers hold memory where they are honoured
      p.saga = clamp(p.saga + (sagaTarget - p.saga) * 0.03 + estateEdge(state, p, 'keepers'), 0, 100);
    } else {
      const partnerShare = hybrid + native;
      if (state.lifeline.str < 0.2 && p.faith < 2) p.faithP += 1;
      if (p.faith === 0 && p.faithP >= 30) p.faith = 1;
      if (p.faith === 1 && p.faithP >= 95) p.faith = 2;
      const mixed = ns.n > 0 ? 1 - Math.min(1, (vin * ns.t) / ns.n) : 1; // share of the colonists who are of mixed lineage
      p.fusionP = (p.fusionP || 0) + partnerShare * 1.3 + mixed * 1.4 + (p.faith >= 2 ? 0.3 : 0) - (p.bondMods && p.bondMods.keepers > y ? 0.7 : 0);
      if (p.faith < 3 && p.fusionP >= 70) {
        const cc = p.colonyKey ? CANON_COLONIES.find((c) => c.key === p.colonyKey) : null;
        const partner = (cc && cc.partner) || dominantNativeCulture(state, p.id);
        // the fusion takes its name and its second family from the faith of the people married into (docs/FAITH_SCHEMA.md §3)
        p.fusion = p.overlord === 'hau' ? 'fusion_haud' : fusionFor(state, partner);
        p.faith = 3;
        // government drifts toward the partner culture's forms (brief §6.6, canon §4)
        p.gov = GOV_BY_FUSION[p.fusion] || p.gov;
        { const to = p.parent || p.severedFrom || state.player; if (to !== p.id) fireEventHook(state, 'faith_fusion', to, { pid: p.id }); } // news for the mother-land, never for the colony itself
      }
      // a member nation of the Great Peace marries into the longhouse peoples
      if (p.overlord === 'hau') {
        for (const pr of state.prov) {
          if (pr.o !== p.id) continue;
          for (const c in pr.pop) if (c.startsWith('h_') && c !== 'h_haudenosaunee') { const f = pr.pop[c] * 0.04; pr.pop[c] -= f; pr.pop.h_haudenosaunee = (pr.pop.h_haudenosaunee || 0) + f; }
        }
      }
      const keeperBonus = p.bondMods && p.bondMods.keepers > y ? 0.12 : 0;
      p.langRate = 0.12 + 0.55 * hybrid + 0.3 * native - keeperBonus;
      p.lang = clamp(p.lang - p.langRate, 0, 100);
      p.saga = clamp(p.saga - 0.25 + (keeperBonus ? 0.4 : 0), 0, 100);
      if (p.lang < 50 && !p.flags?.interpreters) { p.flags = p.flags || {}; p.flags.interpreters = true; const to = p.parent || p.severedFrom || state.player; if (to !== p.id) fireEventHook(state, 'interpreters', to, { pid: p.id }); }
    }
  }
}

export const GOV_BY_FUSION = { fusion_inuit: 'headmen', fusion_woodland: 'towns', fusion_zemi: 'captains', fusion_haud: 'council' };

function sumCulture(state, pid, c) {
  let t = 0; for (const pr of state.prov) if (pr.o === pid) t += pr.pop[c] || 0; return t;
}
export function dominantNativeCulture(state, pid) {
  const acc = {};
  for (const pr of state.prov) if (pr.o === pid) for (const c in pr.pop) {
    const base = c.startsWith('h_') ? c.slice(2) : c;
    if (isNorseDescended(base)) continue;
    acc[base] = (acc[base] || 0) + pr.pop[c];
  }
  let best = null, bv = 0; for (const c in acc) if (acc[c] > bv) { bv = acc[c]; best = c; }
  return best;
}

// ---------- estates & the thing (brief §6.6) ----------
// The yearly chance that a new feud breaks out between two houses (never below 1%), part by part.
export function feudParts(state, p) {
  const ls = p.lawspeaker ? p.lawspeaker.skill : 2;
  const parts = { base: 0.05, chiefs: (50 - p.estates.chiefs.loy) / 600, lawspeaker: -ls * 0.007, peace: p.overlord ? -0.03 : 0, saga: isSeat(state, p) ? clamp(-((p.saga || 0) - SAGA.mid) * SAGA.feud, -SAGA.feudMax, SAGA.feudMax) : 0 };
  parts.total = parts.base + parts.chiefs + parts.lawspeaker + parts.peace + parts.saga;
  return parts;
}
export const feudChance = (state, p) => Math.max(0.01, feudParts(state, p).total);
export function estatesYear(world, state) {
  for (const p of Object.values(state.pol)) {
    if (!p.alive || !p.estates) continue;
    for (const k in p.estates) {
      const e = p.estates[k];
      e.loy += (50 - e.loy) * 0.04;
      e.loy = clamp(e.loy, 0, 100); e.inf = clamp(e.inf, 0, 100);
    }
    p.estates.chiefs.inf += 0.25;
    { let s = 0; for (const k in p.estates) s += p.estates[k].inf; if (s > 0) for (const k in p.estates) p.estates[k].inf *= 100 / s; } // influence is a share of the whole
    { let hs = 0; for (const pr of state.prov) if (pr.o === p.id) hs += pr.h; p.prestige += 0.004 * Math.min(150, hs); if (hs >= 30) p.estates.chiefs.loy = Math.min(100, p.estates.chiefs.loy + 0.3); } // horses are chiefly prestige stock
    // the leading houses gather power over the centuries (canon §4.1)
    if (p.homeland && p.gov === 'thing' && ((state.y >= 1440 && p.estates.chiefs.inf >= 55) || state.y >= 1500)) {
      p.gov = 'oligarchy';
      fireEventHook(state, 'oligarchy', p.id);
    }
    // feuds (the default order)
    if (p.houses && p.houses.length >= 2) {
      if (p.feuds.length < 2 && chance(state, feudChance(state, p))) {
        const a = randInt(state, 0, p.houses.length - 1);
        let b = randInt(state, 0, p.houses.length - 2); if (b >= a) b++;
        const fid = state.nextId++; // a feud is known by a stable id: its card must not point at a place in the list
        p.feuds.push({ id: fid, a: p.houses[a].name, b: p.houses[b].name, int: 1, since: state.y });
        fireEventHook(state, 'feud', p.id, { feud: fid });
      }
      for (const f of p.feuds) f.int += 0.25;
      const bad = p.feuds.findIndex((f) => f.int >= 4);
      if (bad >= 0) {
        const f = p.feuds[bad];
        p.feuds.splice(bad, 1);
        for (const i of ownedProvinces(state, p.id)) for (const c in state.prov[i].pop) state.prov[i].pop[c] *= 0.985;
        p.prestige -= 10; p.estates.chiefs.loy -= 12; p.estates.farmers.loy -= 8;
        log(state, `The feud between ${f.a} and ${f.b} has become open strife. Steadings burn.`, 'major', p.id);
      }
      if (p.lawspeaker && state.y >= p.lawspeaker.until && (p.gov === 'thing' || p.gov === 'oligarchy') && !state.inbox.some((e) => e.eid === 'lawspeaker' && e.pid === p.id)) fireEventHook(state, 'lawspeaker', p.id); // one election at a time
    }
    if (p.estates.chiefs.loy < 30 && p.estates.chiefs.inf > 40 && !p.flags?.strongmanCd && state.y > 1050) {
      p.flags = p.flags || {}; p.flags.strongmanCd = state.y + 40;
      fireEventHook(state, 'strongman', p.id);
    }
    if (p.flags?.strongmanCd && state.y > p.flags.strongmanCd) p.flags.strongmanCd = 0;
  }
}

// ---------- settlers & migration (land pressure drives the Age of Voyages) ----------
export function settlersYear(world, state) {
  for (const p of Object.values(state.pol)) {
    if (!p.alive || !p.norse || p.type === 'lifeline') continue;
    const room = Math.min(1500, 60 + 0.12 * polityNorse(state, p.id).n) - p.settlers; // households wait only so long for land; beyond that they stay home
    if (room <= 0) continue;
    const moves = []; let want = 0;
    for (const i of ownedProvinces(state, p.id)) {
      const pr = state.prov[i];
      const T = total(pr.pop), K = capacity(world, state, i);
      const n = norseIn(pr.pop);
      if (n < T * 0.5 || n < 1) continue; // mixed communities do not send their Norse kin away
      const crowd = T / K;
      const f = crowd > 0.6 ? 0.03 : crowd > 0.1 ? 0.01 : 0.004;
      moves.push([pr, n, n * f]); want += n * f;
    }
    const k = want > room ? room / want : 1;
    for (const [pr, n, mv] of moves) for (const c in pr.pop) if (isNorseDescended(c)) pr.pop[c] -= (pr.pop[c] / n) * mv * k;
    p.settlers += want * k;
  }
}

// ---------- the Bond (brief §6.7) ----------
export const COLONY_TRIBUTE = 0.15; // the share of its store a bound colony sends its parent each year
export const VOYAGE = { base: 0.125, perKm: 1 / 8000 }; // goods a month a summer-voyage route costs the parent
export function bondYear(world, state) {
  for (const p of Object.values(state.pol)) {
    if (!p.alive || !p.parent || p.status === 'severed' || p.status === 'member') continue;
    const parent = state.pol[p.parent];
    if (!parent || !parent.alive) { severColony(world, state, p, 'orphaned'); continue; }
    const d = bondDelta(world, state, p, parent, true);
    p.bondLast = d.total;
    p.bond = clamp(p.bond + d.total, 0, 100);
    const old = p.status;
    p.status = p.bond >= 60 ? 'colony' : p.bond >= 35 ? 'autonomous' : 'estranged';
    if (old !== p.status) {
      log(state, `${polityName(state, p)} is now ${p.status === 'colony' ? 'a bound colony' : p.status}.`, 'bond', p.id);
      // a Bond that hovers at the line crosses it again and again: the news is brought once in twenty years
      if (p.status !== 'colony' && old === 'colony' && !(p.loosenTold && state.y - p.loosenTold < 20)) { p.loosenTold = state.y; fireEventHook(state, 'colony_loosens', parent.id, { pid: p.id, status: p.status }); }
    }
    if (p.reboundUntil > state.y) p.bond = Math.max(p.bond, 12); // held by force: she cannot leave yet
    else if (p.bond < 12) severColony(world, state, p, 'drift');
    // tribute flows while bound
    if (p.status === 'colony') { const t = Math.max(0, p.goods * COLONY_TRIBUTE); p.goods -= t; parent.goods += t; p.lastTribute = t; }
  }
}

// Pure unless commit is true (the yearly tick): the UI may call this freely to explain the Bond.
export function bondDelta(world, state, p, parent, commit = false) {
  const cap = p.cap ?? ownedProvinces(state, p.id)[0];
  const pcap = parent.cap ?? ownedProvinces(state, parent.id)[0];
  const dist = cap != null && pcap != null ? world.dist(cap, pcap) : 3000;
  // reach feeds drift (brief §6.5): good ships and river craft shorten the road, lost traditions lengthen it
  const s = parent.ships || {};
  const best = Math.max(s.ocean || 0, s.coastal || 0, s.river || 0, s.canoe || 0, s.dugout || 0, s.kayak || 0, s.raiding || 0);
  const craft = 1.6 - best / 100;
  const months = (dist / 420) * craft;
  const ns = polityNorse(state, p.id);
  const ppop = polityPopCached(state, parent.id) || 1;
  const parts = {};
  parts.distance = -0.15 * months;
  const vinShare = ns.n > 0 ? Math.min(1, sumCulture(state, p.id, 'vinlandic') / ns.n) : 0; // unmixed lineages among the colonists
  parts.culture = -0.3 - 1.1 * (1 - vinShare);
  parts.faith = p.faith >= 3 ? -1.5 : p.faith > parent.faith ? -0.4 : 0;
  parts.language = -1.6 * (100 - p.lang) / 100;
  parts.strength = -1.5 * Math.min(1, ns.t / ppop);
  // gravitational pull of a strong native neighbour
  let pull = 0;
  for (const q of Object.values(state.pol)) {
    if (!q.alive || q.norse || q.id === p.id) continue;
    if (q.type !== 'confederacy' && q.type !== 'paramount' && q.type !== 'empire' && q.type !== 'mounted') continue;
    const r = state.rel[[p.id, q.id].sort().join('|')];
    if (r && r.op > 25 && bordering(world, state, p.id, q.id)) pull = Math.max(pull, 0.8 + r.op / 60);
  }
  parts.pull = -pull;
  parts.demands = -(p.bondMods.demands || 0);
  const voyW = commit ? Math.min(1, (p.bondMods.voyM || 0) / 12) : (p.bondMods.voyages ? 1 : 0); // a voyage every summer, not one in December
  parts.voyages = voyW * Math.max(0.3, 1.2 * (1.75 - craft));
  parts.kin = Math.min(1.2, (p.bondMods.kin || 0) * 0.6);
  parts.keepers = p.bondMods.keepers > state.y ? 1.0 : 0;
  parts.seat = p.bondMods.seat ? 0.8 : 0;
  parts.memory = clamp(((parent.saga || 0) - SAGA.bondMid) * SAGA.bond, -SAGA.bondMax, SAGA.bondMax); // a parent that remembers is a parent worth sending to
  parts.gifts = Math.min(2, p.bondMods.gifts || 0) * Math.min(1, Math.sqrt(3000 / Math.max(3000, ns.t))); // iron and gifts count for less the bigger the daughter
  // shared threats
  let shared = 0;
  for (const w of state.wars) {
    const pSide = w.a.includes(p.id) ? 'a' : w.d.includes(p.id) ? 'd' : null;
    if (pSide && w[pSide].includes(parent.id)) shared = 2;
  }
  parts.threat = shared;
  if (commit) {
    p.bondMods.voyM = 0;
    p.bondMods.demands = Math.max(0, (p.bondMods.demands || 0) * 0.5 - 0.2);
    p.bondMods.kin = Math.max(0, (p.bondMods.kin || 0) - 0.15); // kin ties fade in a few years
    if (p.bondMods.seat && parent.estates) parent.estates.chiefs.loy = Math.max(0, parent.estates.chiefs.loy - 0.4); // a seat at the thing is resented every year it is occupied
    p.bondMods.gifts = Math.max(0, (p.bondMods.gifts || 0) * 0.6 - 0.1);
    parts.noise = (rand(state) - 0.5) * 1.2;
  }
  let t = 0; for (const k in parts) t += parts[k];
  parts.total = t;
  return parts;
}

function hybridShare(state, pid) {
  let h = 0, t = 0;
  for (const pr of state.prov) if (pr.o === pid) for (const c in pr.pop) { t += pr.pop[c]; if (c.startsWith('h_')) h += pr.pop[c]; }
  return t ? h / t : 0;
}

export function bordering(world, state, a, b) {
  for (let i = 0; i < state.prov.length; i++) {
    if (state.prov[i].o !== a) continue;
    for (const j of world.P[i].nb) if (state.prov[j].o === b) return true;
    for (const [j] of world.P[i].sea) if (state.prov[j].o === b) return true;
  }
  return false;
}

export function severColony(world, state, p, why) {
  const parentId = p.parent;
  p.status = 'severed'; p.severedFrom = parentId; p.severedYear = state.y; p.parent = null; p.bond = null;
  p.history.push({ y: state.y, t: 'severed', from: parentId });
  const r = getRel(state, p.id, parentId);
  r.op = Math.max(r.op, 30); r.kin = true;
  log(state, `${polityName(state, p)} no longer sends to the thing. It has drifted free — not in rebellion, only in distance.`, 'major', p.id, p.cap);
  fireEventHook(state, 'severed', parentId, { pid: p.id, why });
}

// ---------- native expansion into empty land; Thule migration; Cahokia's decline ----------
export function landYear(world, state) {
  const y = state.y;
  for (let i = 0; i < state.prov.length; i++) {
    const pr = state.prov[i], W = world.P[i];
    if (pr.o) continue;
    // Thule push east across the Arctic, displacing the Dorset (real history baseline)
    for (const j of W.nb.concat(W.sea.map((s) => s[0]))) {
      const o = state.prov[j].o;
      if (!o || !state.pol[o]) continue;
      const q = state.pol[o];
      if (q.norse || q.type === 'european' || !q.alive) continue;
      const tot = total(pr.pop);
      const sameCulture = (pr.pop[q.culture] || 0) > tot * 0.5;
      let pc = sameCulture ? 0.012 : 0.003;
      if (W.nb.some((k) => state.prov[k].o && state.pol[state.prov[k].o] && state.pol[state.prov[k].o].norse) && state.y < 1300) pc = 0;
      if (q.id === 'thu') pc = W.terrain === 'tundra' && W.lon < thuleFront(y) ? 0.06 : 0;
      if (q.id === 'dor' && y > 1150) pc = 0;
      if (CANON_SITES.has(W.id) || (NORD_SITES.has(W.id) && y < 1400)) pc = 0; // canonical colony sites stay open
      if (chance(state, pc)) {
        pr.o = q.id;
        if (q.id === 'thu') { const d = pr.pop.dorset || 0; pr.pop.dorset = d * 0.5; pr.pop.inuit = (pr.pop.inuit || 0) + 60 + d * 0.3; }
        break;
      }
    }
  }
  // Thule take Dorset lands
  const thu = state.pol.thu;
  if (thu && thu.alive && y > 1050) {
    for (let i = 0; i < state.prov.length; i++) {
      const pr = state.prov[i];
      if (pr.o !== 'dor') continue;
      if (world.P[i].lon > thuleFront(y) || (NORD_SITES.has(world.P[i].id) && y < 1400)) continue;
      const nearThule = world.P[i].nb.concat(world.P[i].sea.map((s) => s[0])).some((j) => state.prov[j].o === 'thu');
      if (nearThule && chance(state, 0.05)) {
        const d = pr.pop.dorset || 0; pr.pop.dorset = d * 0.4; pr.pop.inuit = (pr.pop.inuit || 0) + 80 + d * 0.3;
        pr.o = 'thu';
      }
    }
    for (let i = 0; i < state.prov.length; i++) { const pr = state.prov[i]; if (pr.pop.dorset && world.P[i].lon < thuleFront(y) + 4) pr.pop.dorset *= 0.985; }
  }
  // Cahokia's decline: depopulated by c. 1350 (real history baseline), scattering peoples
  const cah = state.pol.cah;
  if (cah && cah.alive && y >= 1200) {
    for (const i of ownedProvinces(state, 'cah')) {
      const pr = state.prov[i];
      for (const c in pr.pop) {
        const out = pr.pop[c] * 0.025;
        pr.pop[c] -= out;
        const nb = world.P[i].nb.filter((j) => state.prov[j].o !== 'cah');
        if (nb.length) { const j = pick(state, nb); state.prov[j].pop.oneota = (state.prov[j].pop.oneota || 0) + out * 0.5; }
      }
    }
    if (y >= 1350 && !state.flags.cahokiaFell) {
      state.flags.cahokiaFell = y;
      for (const i of ownedProvinces(state, 'cah')) {
        const pr = state.prov[i];
        const nbOwner = world.P[i].nb.map((j) => state.prov[j].o).find((o) => o && o !== 'cah' && state.pol[o] && !state.pol[o].norse);
        pr.o = i === cah.cap ? null : nbOwner || null;
      }
      cah.alive = false;
      log(state, 'The great mound city at Cahokia stands empty. Its peoples have scattered north and east.', 'major', null, world.idx.cahokia);
      fireEventHook(state, 'cahokia_fall', state.player);
    }
  }
}

const CANON_SITES = new Set(['straumsholmr', 'vatnabygd', 'virgins', 'okak']);
const thuleFront = (y) => -88 + (y - 1100) * 0.087;
const NORD_SITES = new Set(['okak', 'nain', 'torngat', 'georgeriver', 'ungava', 'metaincognita']);

// keep capitals valid
export function fixCapitals(world, state) {
  for (const p of Object.values(state.pol)) {
    if (!p.alive) continue;
    // the steadings are empty: a people of nobody is no people
    if (p.norse && p.type !== 'lifeline' && polityPop(state, p.id) < 20) for (const pr of state.prov) if (pr.o === p.id) { pr.o = null; pr.occ = null; pr.siege = 0; }
    if (p.cap != null && state.prov[p.cap].o === p.id) continue;
    const own = ownedProvinces(state, p.id);
    if (!own.length) {
      if (p.type === 'european') continue;
      p.alive = false;
      p.armies = [];
      p.history.push({ y: state.y, t: 'destroyed' });
      log(state, `${polityName(state, p)} is no more.`, 'major', p.id);
      if (p.id === state.player) { state.playerDead = state.y; state.inbox = state.inbox.filter((e) => e.pid !== p.id); }
      continue;
    }
    own.sort((a, b) => total(state.prov[b].pop) - total(state.prov[a].pop));
    p.cap = own[0];
  }
}
