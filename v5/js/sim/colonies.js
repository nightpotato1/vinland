// Colonisation, reach, and the founding of daughter colonies (brief §6.5, §6.7).
import { CANON_COLONIES, TERRAIN } from './content.js';
import { shortestPaths } from './world.js';
import { log, polityName, ownedProvinces, mix, getRel, total, norseIn } from './util.js';
import { makePolity, initNorseInstitutions } from './setup.js';
import { invalidatePopCache, goodsPrice } from './core.js';

export const SETTLE_COST = { settlers: 100, goods: 10 };
export const COLONY_COST = { settlers: 200, goods: 35, iron: 20 };

export function reachBudget(p) {
  const s = p.ships;
  // the knarr is the largest single term: losing it shortens every voyage
  return 450 + s.coastal * 14 + s.ocean * 10 + s.river * 5 + s.canoe * 5 + s.dugout * 5 + s.kayak * 4 + s.raiding * 8;
}

// Distance (voyage-km) from a polity's lands to every province.
export function reachMap(world, state, pid) {
  const p = state.pol[pid];
  const sources = [];
  for (let i = 0; i < state.prov.length; i++) {
    const o = state.prov[i].o;
    if (o === pid || (o && state.pol[o] && state.pol[o].parent === pid && state.pol[o].status === 'colony')) sources.push(i);
  }
  const riverCraft = Math.max(p.ships.river, p.ships.canoe);
  return shortestPaths(world, sources, (i, j, kind) => {
    const d = world.dist(i, j);
    if (kind === 'sea') {
      const seaCraft = Math.max(p.ships.coastal, p.ships.dugout, p.ships.kayak, p.ships.raiding);
      return seaCraft < 15 ? Infinity : d * (1.1 - seaCraft / 250) + 25;
    }
    const W = world.P[i], V = world.P[j];
    // coasting along shore counts as sea travel for a sea people
    const coastwise = W.coastal && V.coastal ? 0.75 : 1;
    const riverF = W.river > 30 && V.river > 30 ? 1 - riverCraft / 140 : 1;
    const lakeF = W.lake > 20 && V.lake > 20 ? 0.6 : 1;
    return (d / TERRAIN[V.terrain].move) * Math.min(coastwise, riverF, lakeF) * 1.15;
  }, reachBudget(p) * 1.05).dist;
}

export function settleCost(world, state, pid, i) {
  const T = total(state.prov[i].pop);
  return { settlers: Math.round(Math.min(1200, Math.max(100, T * 0.04))), goods: goodsPrice(state, state.pol[pid], 10 + 3 * Math.min(20, ownedProvinces(state, pid).length)) };
}

export function canSettle(world, state, pid, i) {
  const p = state.pol[pid], pr = state.prov[i], W = world.P[i];
  if (pr.o === pid) return { ok: false, why: 'Already yours.' };
  const adj = W.nb.some((j) => state.prov[j].o === pid) || W.sea.some(([j]) => state.prov[j].o === pid);
  if (!adj) return { ok: false, why: 'Not next to your lands. Found a colony instead.' };
  const cost = settleCost(world, state, pid, i);
  // every requirement is weighed at once, so the player is never sent to meet one only to be told of the next
  const checks = settleChecks(world, state, pid, i);
  const unmet = checks.filter((c) => !c.ok);
  if (unmet.length) return { ok: false, why: unmet.length === 1 ? unmet[0].text : `${unmet.length} things are wanting: ` + unmet.map((c, k) => `(${k + 1}) ${c.text}`).join(' '), cost, checks };
  return { ok: true, cost, checks };
}

// Every requirement for settling province i, met or not: [{ ok, text }]. Shown as a list in the province sheet.
export function settleChecks(world, state, pid, i) {
  const p = state.pol[pid], pr = state.prov[i], W = world.P[i];
  const out = [];
  const q = pr.o ? state.pol[pr.o] : null;
  if (q) {
    const nm = polityName(state, q);
    if (q.id === pid || q.norse || q.type === 'european') return [{ ok: false, text: 'Already held.' }];
    if (q.cap === i) return [{ ok: false, text: `This is the heart of ${nm}'s lands; it is never given.` }];
    const lands = ownedProvinces(state, q.id).length;
    const r = state.rel[[pid, q.id].sort().join('|')];
    const op = r ? r.op : 0;
    const need = Math.min(100, 50 + 2 * Math.max(0, ownedProvinces(state, pid).length - 6));
    out.push({ ok: !!(r && r.mar >= 1), text: `A marriage tie with ${nm} (${r && r.mar >= 1 ? 'made' : 'none yet'}).` });
    out.push({ ok: op >= need, text: `Opinion ${need} or more with ${nm} (now ${Math.round(op)}).` });
    out.push({ ok: lands > 3, text: `${nm} must keep more than 3 lands of their own (they hold ${lands}).` });
    out.push({ ok: (q.grants || 0) < 2, text: `${nm} give land no more than twice (given ${q.grants || 0}).` });
    out.push({ ok: !(q.lastGrant && state.y - q.lastGrant < 20), text: q.lastGrant ? `Twenty years since their last gift of land (in ${q.lastGrant}; again from ${q.lastGrant + 20}).` : 'Twenty years since their last gift of land (none yet).' });
    // settlers go out from steadings where our own people are the majority
    const mine = W.nb.concat(W.sea.map((x) => x[0])).filter((j) => state.prov[j].o === pid);
    const share = (j) => { const T = total(state.prov[j].pop); return T > 0 ? norseIn(state.prov[j].pop) / T : 0; };
    out.push({ ok: mine.some((j) => share(j) > 0.5), text: `One of our lands bordering it must be more than half our own people (${mine.length ? mine.map((j) => `${world.P[j].name} ${Math.round(share(j) * 100)}%`).join(', ') : 'none border it'}).` });
  }
  const cost = settleCost(world, state, pid, i);
  out.push({ ok: p.settlers >= cost.settlers, text: `${cost.settlers} settlers (have ${Math.floor(p.settlers)}; households gather each year from our steadings).` });
  out.push({ ok: p.goods >= cost.goods, text: `${cost.goods} goods (have ${Math.floor(p.goods)}).` });
  return out;
}

// Friendly native owners may grant land (not their capital). Accommodation, not conquest.
export function grantable(world, state, pid, i, needBorder) {
  const pr = state.prov[i];
  const q = state.pol[pr.o];
  if (!q || q.id === pid || q.norse || q.type === 'european') return { ok: false, why: 'Already held.' };
  const nm = polityName(state, q);
  if (q.cap === i) return { ok: false, why: `This is the heart of ${nm}'s lands.` };
  if (ownedProvinces(state, q.id).length <= 3) return { ok: false, why: `${nm} have too little land left to give any away.` };
  const r = state.rel[[pid, q.id].sort().join('|')];
  const op = r ? r.op : 0;
  // they give land to kin they do not fear: the larger we grow, the warmer they must feel (and twice is enough)
  const need = Math.min(100, 50 + 2 * Math.max(0, ownedProvinces(state, pid).length - 6));
  if ((q.grants || 0) >= 2) return { ok: false, why: `${nm} have given land twice. They will give no more.` };
  if (op < need || !(r && r.mar >= 1)) return { ok: false, why: `${nm} hold this land. They give land only to kin: a marriage tie and opinion ${need}+ (now ${Math.round(op)}${r && r.mar ? '' : ', no marriage yet'}). Gifts and trade raise opinion.` };
  if (q.lastGrant && state.y - q.lastGrant < 20) return { ok: false, why: `${nm} gave land in ${q.lastGrant}. They will not give more for a generation.` };
  if (needBorder) {
    const W = world.P[i];
    const ok = W.nb.concat(W.sea.map((s) => s[0])).some((j) => state.prov[j].o === pid && norseIn(state.prov[j].pop) > total(state.prov[j].pop) * 0.5);
    if (!ok) return { ok: false, why: 'Settlers go out from steadings where your own people are the majority; none of those border this land yet.' };
  }
  return { ok: true, grant: q.id };
}

export function settle(world, state, pid, i) {
  const c = canSettle(world, state, pid, i);
  if (!c.ok) return { ok: false, msg: c.why };
  const p = state.pol[pid];
  p.settlers -= c.cost.settlers; p.goods -= c.cost.goods;
  const pr = state.prov[i];
  if (pr.o) {
    const q = state.pol[pr.o];
    const r = getRel(state, pid, pr.o); r.op -= 12; q.lastGrant = state.y; q.grants = (q.grants || 0) + 1;
    log(state, `${polityName(state, q)} granted land at ${world.P[i].name} to ${polityName(state, p)}.`, 'diplo', pid, i);
  }
  pr.o = pid; pr.occ = null; pr.siege = 0; pr.sieger = null; pr.pop[p.culture] = (pr.pop[p.culture] || 0) + c.cost.settlers;
  takeStock(state, pid, pr);
  invalidatePopCache();
  log(state, `${polityName(state, p)} settled ${world.P[i].name}.`, 'colony', pid, i);
  return { ok: true, msg: `Steadings rise at ${world.P[i].name}.` };
}

export function canFound(world, state, pid, i, reach) {
  const p = state.pol[pid], pr = state.prov[i];
  if (!p.norse) return { ok: false, why: 'Only Vínlandic polities found colonies.' };
  if (pr.o) { const g = grantable(world, state, pid, i, false); if (!g.ok) return g; }
  const W = world.P[i];
  const adj = W.nb.some((j) => state.prov[j].o === pid);
  if (adj) return { ok: false, why: 'Next to your own lands — settle it directly.' };
  const r = reach || reachMap(world, state, pid);
  if (!(r[i] <= reachBudget(p))) return { ok: false, why: `Beyond your reach (${Math.round(r[i] === Infinity ? 99999 : r[i])} of ${Math.round(reachBudget(p))} voyage-km). Better ships or river craft would help.` };
  const cost = colonyCost(r[i], state, p);
  const checks = foundChecks(world, state, pid, i, r);
  const unmet = checks.filter((c) => !c.ok);
  if (unmet.length) return { ok: false, cost, checks, why: unmet.length === 1 ? unmet[0].text : `${unmet.length} things are wanting: ` + unmet.map((c, k) => `(${k + 1}) ${c.text}`).join(' ') };
  return { ok: true, cost, checks };
}

// Every requirement for founding a colony at province i that is within reach, met or not: [{ ok, text }].
export const HOME_PER_SETTLER = 20; // a sailing may take one household in twenty
export function foundChecks(world, state, pid, i, reach) {
  const p = state.pol[pid];
  const r = reach || reachMap(world, state, pid);
  const cost = colonyCost(r[i], state, p);
  const out = [];
  const last = state.flags.lastSailing, mine = pid === (state.flags.lastSailingBy || pid);
  out.push({ ok: !(last && state.y - last < 25 && mine), text: last && mine ? `Twenty-five years since the last sailing (in ${last}; again from ${last + 25}).` : 'Twenty-five years since the last sailing (none yet).' });
  let n = 0, all = 0;
  for (const pr of state.prov) if (pr.o === pid) { n += norseIn(pr.pop); all += total(pr.pop); }
  const need = HOME_PER_SETTLER * cost.settlers;
  out.push({ ok: n >= need, text: `${need} of our own people living on our land: ${HOME_PER_SETTLER} for each of the ${cost.settlers} settlers who sail (we have ${Math.round(n)}; the ${Math.round(all - n)} of other peoples among us and the settlers already waiting are not counted).` });
  out.push({ ok: (p.settlers || 0) >= cost.settlers, text: `${cost.settlers} settlers (have ${Math.floor(p.settlers || 0)}).` });
  out.push({ ok: (p.goods || 0) >= cost.goods, text: `${cost.goods} goods (have ${Math.floor(p.goods || 0)}).` });
  out.push({ ok: (p.iron || 0) >= cost.iron, text: `${cost.iron} kg of iron (have ${Math.floor(p.iron || 0)}).` });
  return out;
}

// A farther shore needs more households, more stores and more iron.
// (pass state and the founding people to have the goods priced for the seat)
export const colonyCost = (km, state, p) => ({ settlers: 200 + Math.round((km || 0) / 50) * 10, goods: state && p ? goodsPrice(state, p, 35 + Math.round((km || 0) / 40)) : 35 + Math.round((km || 0) / 40), iron: 20 + Math.round((km || 0) / 100) });

// A breeding pair goes with the households (brief §6.4: a herd stock per province).
function takeStock(state, pid, pr) {
  let src = null;
  for (const q of state.prov) if (q.o === pid && q !== pr && q.h > 8 && (!src || q.h > src.h)) src = q;
  if (!src) return;
  const h = Math.min(6, src.h * 0.1);
  src.h -= h; pr.h += h;
}

export function foundColony(world, state, pid, i, opts = {}) {
  const p = state.pol[pid];
  if (!opts.free) {
    const c = canFound(world, state, pid, i);
    if (!c.ok) return { ok: false, msg: c.why };
    const cost = c.cost || COLONY_COST;
    p.settlers -= cost.settlers; p.goods -= cost.goods; p.iron -= cost.iron;
    state.flags.lastSailing = state.y; state.flags.lastSailingBy = pid;
  }
  const W = world.P[i];
  state.flags.coloniesFounded = state.flags.coloniesFounded || [];
  let canon = CANON_COLONIES.find((c) => c.sites.includes(W.id) && !state.flags.coloniesFounded.includes(c.key));
  if (opts.key) canon = CANON_COLONIES.find((c) => c.key === opts.key);
  const name = canon ? canon.name : `${W.name} settlement`;
  const id = 'c' + state.nextId++;
  const col = makePolity(state, { id, names: [[1000, name]], type: 'norse', culture: 'vinlandic', color: canon ? canon.color : mix(p.color, '#d8c3a5', 0.35), capIdx: i });
  initNorseInstitutions(state, col);
  col.parent = pid; col.bond = 85; col.status = 'colony'; col.founded = state.y; col.colonyKey = canon ? canon.key : null;
  col.ships = { ...p.ships }; col.faith = p.faith; col.faithP = p.faithP; col.lang = 100; col.saga = p.saga * 0.6;
  col.iron = 20; col.goods = 20; col.policy.marriage = p.policy.marriage >= 1 ? 1 : 0;
  col.estates.chiefs.inf = 55; col.estates.keepers.inf = 10;
  col.houses = col.houses.slice(0, 3);
  state.pol[id] = col;
  const pr = state.prov[i];
  if (pr.o && pr.o !== pid && state.pol[pr.o] && !opts.free) { // land asked of its people: the same price as any grant
    const q = state.pol[pr.o];
    const r = getRel(state, pid, pr.o); r.op -= 12; q.lastGrant = state.y;
    log(state, `${polityName(state, q)} granted land at ${W.name} to ${polityName(state, p)}.`, 'diplo', pid, i);
  }
  const before = pr.o;
  pr.o = id; pr.occ = null; pr.siege = 0; pr.sieger = null; pr.pop.vinlandic = (pr.pop.vinlandic || 0) + COLONY_COST.settlers; pr.pal = true;
  { let src = null; for (const q of state.prov) if (q.o === pid && q.h > 8 && (!src || q.h > src.h)) src = q; if (src) { const h = Math.min(6, src.h * 0.1); src.h -= h; pr.h += h; } }
  if (canon) state.flags.coloniesFounded.push(canon.key);
  if (canon && canon.key === 'sunnureyjar') {
    // "the colony then spreads through the islands" (canon §2): a second island group from the start
    for (const sId of canon.sites) {
      const j = world.idx[sId]; if (j === undefined || j === i) continue;
      const q = state.pol[state.prov[j].o];
      if (state.prov[j].o && (!q || q.norse || !q.ai || q.cap === j)) continue;
      state.prov[j].o = id; state.prov[j].pop.vinlandic = (state.prov[j].pop.vinlandic || 0) + 60; break;
    }
  }
  const r = getRel(state, pid, id); r.op = 60; r.kin = true; r.contact = true;
  invalidatePopCache();
  log(state, `${polityName(state, p)} founded ${name} at ${W.name}.`, 'major', id, i);
  return { ok: true, msg: `${name} is founded at ${W.name}.`, id };
}

export function canonSiteFree(state, world, key) {
  const c = CANON_COLONIES.find((x) => x.key === key);
  for (const s of c.sites) { const i = world.idx[s]; if (i !== undefined && !state.prov[i].o) return i; }
  for (const s of c.sites) {
    const i = world.idx[s]; if (i === undefined) continue;
    const q = state.pol[state.prov[i].o];
    if (q && !q.norse && q.type !== 'european' && q.ai && q.cap !== i) return i;
  }
  return null;
}
