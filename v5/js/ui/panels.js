// Panels: province sheet, realm, peoples (diplomacy), colonies, map modes, saga ledger, menu.
// Everything here reads state and dispatches commands through G.exec().
import { TERRAIN, RES, ESTATES, SHIP_TRADITIONS, RELIGIONS, CULTURES, isNorseDescended, PTYPE } from '../sim/content.js';
import { total, norseIn, polityName, cultureInfo, fmt, getRel, isAtWar, ownedProvinces, warsOf, polityNorse } from '../sim/util.js';
import { FAITH_NAMES, faithReligion, bondDelta } from '../sim/core.js';
import { capacity, provName, majorityCulture } from '../sim/util.js';
import { canSettle, canFound, reachMap, reachBudget, SETTLE_COST, COLONY_COST, BUILD } from '../sim/commands.js';
import { colonyCost } from '../sim/colonies.js';
import { canDo, ACTIONS, relationsList, opinionExplain, acceptChance, OPINION_DRIFT } from '../sim/diplo.js';
import { MODES, legendFor, provinceReligion, religionLegend } from './modes.js';
import { armiesOf, armyById, armiesAt, armyCap, fieldMen, oddsAt, siegeRate, planPath, pathMonths, MAX_ARMIES, MIN_HOST, SURRENDER, peaceAcceptable } from '../sim/war.js';
import { MARRIAGE_HOLD, MARRIAGE_STEP_LOY, KEEPERS_SENT, BREAK_KIN } from '../sim/commands.js';
import { enemiesOf, peekRel } from '../sim/util.js';
import { UPKEEP, polityPopCached } from '../sim/core.js';
import { clamp } from '../sim/util.js';
import { FAITH, faithOf, faithName, familiesOf, familyNames, faithBetween, tierOfFaiths, TIER_WORDS, DEVELOPMENTS, activeDevs, devLevy, devAggr, devRecover, devDisease } from '../sim/faith.js';
import { FAMILIES } from '../sim/content.js';
// The rules of the seat, the colony's tithe, the price of a voyage, saga-memory, the call to arms, the limits on trade,
// tribute and the covenant: the sim's own constants and reckonings, so that these sheets follow them when they change.
// (tools/bundle.py reads only `import { ... } from '...';` on a line of its own: no namespace imports, no trailing comment.)
import { SEAT, estateEdge, goodsPrice, priceScale, COLONY_TRIBUTE, VOYAGE, SAGA, sagaTargetParts } from '../sim/core.js';
import { CALL, TRADE, tradeRoom, DEMAND, demandAmount, strengthOf as simStrengthOf, COVENANT } from '../sim/diplo.js';
import { isSeat } from '../sim/util.js';
import { greenlandOffers, courtOffers, COURT } from '../sim/commands.js';
import { warOutlook, fieldable } from '../sim/outlook.js';
import { TIES, tiesOf, lordOf, leagueHeadOf, leagueName, lawName, membersOf } from '../sim/ties.js';
import { THREAT } from '../sim/ai.js';
import { CALL_SHARE, CALL_GRUDGE, WEARY, DEFEAT, peaceLand } from '../sim/war.js';
import { neighborsOfPolity } from '../sim/util.js';
const CMD = { MARRIAGE_HOLD, MARRIAGE_STEP_LOY, KEEPERS_SENT, BREAK_KIN };
const CORE = { SEAT, estateEdge, goodsPrice, priceScale, COLONY_TRIBUTE, VOYAGE, SAGA, sagaTargetParts };
const DIP = { CALL, TRADE, tradeRoom, DEMAND, demandAmount, strengthOf: simStrengthOf, COVENANT };
const UTL = { isSeat };
const WARX = { CALL_SHARE, CALL_GRUDGE, WEARY };

// Numbers the simulation applies as bare literals (they are not exported). Each is copied from the line named beside it;
// if that line changes, change it here too. Everything else on these sheets is read from the sim's own constants or computed live.
const N = {
  ironWear: 0.004,      // kg of iron a man under arms a month (core.economyMonth)
  levyHome: 0.8,        // share of a host that returns to the levy when sent home (war.disbandArmy)
  unpaidMen: 0.04,      // share of a host that walks off each month the store is below nothing (core.economyMonth)
  knarrCost: 0.35,      // goods a month for the knarr-yards (core.economyMonth)
  oceanDecay: 0.45, oceanSaved: 0.33, // ocean tradition lost a year; how much of that the yards save (core.shipsYear)
  quarYield: 0.85, quarOutbreak: 0.6, // quarantine: the land's yield; how much rarer a landing sickness (core.economyMonth, history.js)
  yieldPow: 0.6,        // income = 0.8 x yield ^ 0.6 (core.economyMonth)
  spoilAbove: 100, spoil: 0.15, renownFade: 0.02, // core.storeYear (the seat: SEAT.keep, SEAT.spoil), sim.js yearly
  toolsEach: 3, toolsPct: 3, toolsMax: 30, toolsWear: 0.1, // forge 'tools' (commands.js), core.economyMonth, core.ironYear (the seat wears SEAT.toolWear)
  swordRenown: 8, swordEdge: 4, swordMax: 15, swordYears: 20, // commands.js forge, war.quality
  bogI: { '-1': 0, 0: 0.6, 1: 1.0, 2: 1.7 }, copBonus: 30, jarnSmiths: 8, // core.ironYear, commands.js build
  grantOp: 12, grantYears: 20, grantMax: 2, // colonies.settle / grantable
  bondStart: 85, // colonies.foundColony (the tithe is core.COLONY_TRIBUTE: tithePct())
  keepersBond: 1.0, keepersYears: 20, keepersSaga: 10, keepersSpeech: 0.12, keepersFusion: 0.7, // core.bondDelta, commands.js, core.cultureYear
  ironGift: 6, kinStep: 1, seatBond: 0.8, seatChiefs: 10, seatChiefsYear: 0.4, demandBond: 6, // commands.js colonyAct, core.bondDelta
  demandShare: 0.3, demandMin: 5, demandIronMax: 40, // commands.js colonyAct 'demand'
  severOp: 30,          // a daughter that breaks away keeps opinion at least 30 (core.severColony)
  scoreBattle: 8, scoreLand: 6, scoreSeat: 10, scoreHeld: 0.15, // war.js
  peaceScore: 35, peaceWeary: 15, peaceSeat: 10, truce: 10, lostRenown: 8, // war.peaceAcceptable, war.endWar
  feudStrife: 4, feudStep: 0.25, strifeDead: 1.5, strifeRenown: 10, strifeChiefs: 12, strifeFarmers: 8, // core.estatesYear
  doorOp: 10, doorSaga: 4, // diplo.opinionParts, core.cultureYear
  marK: [0.008, 0.05, 0.1], // core.MARRIAGE_K: how fast the peoples marry into one another, by policy
  kinWarRenown: 10, kinWarChiefs: 8, warOp: -50, feudOp: 30, // diplo.doAction 'war', war.declareWar, diplo.opinionParts
  leaveTruce: 5, leaveOp: 30, leaveRenown: 8, // a follower who leaves a war; and what it costs to leave a sworn ally's war (diplo.doAction peace_*)
  wearyWar: 0.25, wearyPeace: 0.5, // war-weariness a month for each war we are in; shed a month at peace by a human-led people (war.warMonth, core.economyMonth)
  levyFill: 120, unpaidSpirit: 0.03, // the levy refills by 1/120 of its full strength a month; an unpaid host loses this much spirit a month (core.economyMonth)
  whiteMonths: 12, whiteRenown: 5, whiteChiefs: 5, // a war we began, ended for nothing (diplo.doAction peace_white)
  tributeOp: 20, tributeLevel: 12, tributeStop: 15, tributeLapse: 20, // diplo.doAction tribute_offer / tribute_stop, opinionParts, diploYear
  rebindBond: 25,       // a strayed daughter forced back (war.endWar)
  regrow: 0.02, harvest: 0.009, // a bog regrows 2% of what it lacks and loses 0.9% x intensity squared a year (core.ironYear)
  faithFolk: 30, faithOld: 95, fusionAt: 70, // core.cultureYear
  ironEdge: 30, ironPerMan: 1.5, ironMin: 40, // a host fights up to 30% better with 1.5 kg of iron in store for each man, 40 kg at the least (war.quality)
  grantNeed: 50, grantStep: 2, grantFree: 6, // land is given at opinion 50, and 2 more for each province we hold beyond six (colonies.grantable)
  bondAuto: 60, bondEstranged: 35, bondSever: 12, // core.bondYear
  bondFaithAhead: 0.4, bondFused: 1.5, // Bond lost a year by a daughter whose faith has gone further than her mother's, or has fused (core.bondDelta)
  sagaSpeech: 0.0009,   // each point of saga-memory slows the homeland's drift of speech by this much a year (core.cultureYear)
};
// The seat (the people a human leads) lives under a few rules of its own: core.SEAT, or null for everyone else.
const seatOf = (state, p) => (CORE.SEAT && UTL.isSeat && UTL.isSeat(state, p) ? CORE.SEAT : null);
// What a listed price in goods comes to for this people now (core.goodsPrice: the seat's prices grow with its income).
const priceOf = (state, p, base) => (CORE.goodsPrice ? CORE.goodsPrice(state, p, base) : base);
const priceNote = (state, p) => { const k = CORE.priceScale ? CORE.priceScale(state, p) : 1; return k > 1 ? ` Prices in goods stand at ×${num(k, 1)} this year: they follow our income.` : ''; };
const edgeOf = (state, p, k) => (CORE.estateEdge ? CORE.estateEdge(state, p, k) : k === 'keepers' ? 0 : 1);
const tithePct = () => (CORE.COLONY_TRIBUTE != null ? Math.round(CORE.COLONY_TRIBUTE * 100) : 6); // core.bondYear
// Goods a month a summer-voyage route costs the mother-land (sim.tick).
function voyageMonth(world, c, me) {
  const V = CORE.VOYAGE, both = c.cap != null && me.cap != null;
  return V ? V.base + (both ? world.dist(c.cap, me.cap) * V.perKm : 0.25) : 0.25 + (both ? world.dist(c.cap, me.cap) / 4000 : 0.5);
}
const sg = (v, d) => { const r = Number((+v || 0).toFixed(d == null ? 1 : d)); return (r > 0 ? '+' : r < 0 ? '−' : '') + (d == null ? String(Math.abs(r)) : Math.abs(r).toFixed(d)); }; // +5, −5, 0, +2.5
const pct = (v) => `${Math.round(v * 100)}%`;
const num = (v, d = 1) => String(Number(v.toFixed(d)));
// A read-only view for the faith helpers: activeDevs() fixes the developments' years on the state the first time it is asked,
// and the UI must never write to the game. On a state that has them already this is the state itself.
const devView = (state) => (state.dev ? state : { ...state });
const faithLine = (fid) => { const n = familiesOf(fid).length; return n ? `${faithName(fid)} · ${familyNames(fid)} ${n > 1 ? 'families' : 'family'}` : faithName(fid); };
// Mirrors diplo.js strength(): what a tribute demand is weighed by.
function strengthOf(state, pid) {
  if (DIP.strengthOf) return DIP.strengthOf(state, pid);
  const p = state.pol[pid];
  const pop = polityPopCached(state, pid);
  return Math.min(p.maxMp || pop * 0.1, 3 * (200 + 4 * Math.sqrt(pop))) * (1 + (p.iron > 100 ? 0.2 : 0)) * (p.mounted ? 1.4 : 1) * (p.type === 'european' ? 3 : 1);
}
// What a Bond modifier is worth over the years it lasts: it counts min(cap, v) x k each year, then fades (v -> v x keep - drop). (core.bondDelta)
function bondSeries(v, cap, k, keep, drop) {
  let sum = 0, first = Math.min(cap, v) * k, years = 0;
  while (v > 0.001 && years < 60) { sum += Math.min(cap, v) * k; v = Math.max(0, v * keep - drop); years++; }
  return { first, sum, years };
}

export const h = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const k in attrs) {
    const v = attrs[k];
    if (k === 'class') e.className = v; else if (k === 'html') e.innerHTML = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
};
const row = (a, b) => h('div', { class: 'row' }, h('span', {}, a), h('span', {}, b));
const meter = (v, cls = '') => h('div', { class: 'meter ' + cls }, h('div', { style: `width:${Math.max(0, Math.min(100, v))}%` }));
const act = (label, sub, onclick, disabledWhy, cls = '') => h('button', { class: 'act ' + cls, onclick, disabled: !!disabledWhy }, label, h('small', {}, disabledWhy || sub));
const opClass = (v) => (v > 5 ? 'pos' : v < -5 ? 'neg' : '');
const oddsWord = (r) => (r == null ? '' : r > 1.6 ? 'strongly in our favour' : r > 1.15 ? 'in our favour' : r > 0.87 ? 'even' : r > 0.6 ? 'against us' : 'heavily against us');
const oddsCls = (r) => (r > 1.15 ? 'good' : r < 0.87 ? 'bad' : '');
const months = (n) => `${n} month${n === 1 ? '' : 's'}`;
function hostStatus(G, p, a) {
  const { world, state } = G;
  const pr = state.prov[a.loc];
  if (a.path.length) return `marching to ${world.P[a.path[a.path.length - 1]].name} · about ${months(pathMonths(world, state, p, a.loc, a.path))}`;
  if (pr.o && pr.o !== p.id && isAtWar(state, p.id, pr.o)) return pr.occ === p.id ? `holding ${world.P[a.loc].name}, which we have taken` : `besieging ${world.P[a.loc].name} · ${Math.round(pr.siege * 100)}%`;
  return `at ${world.P[a.loc].name}`;
}
// One line per host standing in a province; ours can be taken in hand.
function hostRow(G, p, a) {
  const { state } = G;
  const mine = p.id === state.player;
  const foe = isAtWar(state, state.player, p.id);
  return h('button', { class: 'host' + (mine ? '' : ' foe'), onclick: () => (mine ? G.selectArmy(a.id) : G.open('polity', p.id)) },
    h('span', { class: 'sw', style: `background:${p.color}` }),
    h('span', { class: 'grow' }, mine ? a.name : `Host of the ${polityName(state, p)}`, h('small', {}, mine ? hostStatus(G, p, a) + ' · tap to give orders' : foe ? 'enemy' : 'not at war with us')),
    h('b', {}, fmt(a.men)));
}

// How a polity is governed, in the player's words (brief §6.6: colonies drift toward their partners' forms).
export function govLabel(state, p) {
  if (!p.norse) return ((PTYPE[p.type] || {}).name || '') + (p.overlord && state.pol[p.overlord] ? ` · member of ${leagueName(state, p.overlord)}` : p.league && membersOf(state, p.id).length ? ' · head of a league' : '');
  if (p.overlord) return `Member nation of ${polityName(state, state.pol[p.overlord])}: a council under ${lawName(state, p.overlord)}`;
  switch (p.gov) {
    case 'oligarchy': return 'An oligarchy of leading houses under a powerful law-speaker';
    case 'headmen': return 'Hunting bands under headmen of reputation';
    case 'towns': return 'A league of palisaded town councils';
    case 'captains': return 'Raid-captaincies: authority follows the successful captain';
    case 'council': return 'A council under the Great Law';
    default: return 'Governed by the thing — no king';
  }
}

// How long a siege of this province would take for so many besiegers, with or without a palisade (war.siegeRate on a copy).
const siegeMonths = (pr, men, pal) => Math.ceil(1 / siegeRate({ prov: [{ pop: pr.pop, pal }] }, 0, men));
const levySpent = (p) => (p.maxMp == null ? `The levy has not been counted yet: let a month pass. A host needs ${MIN_HOST} men.` : `The levy is spent for now: ${Math.floor(p.manpower || 0)} men could answer and a host needs ${MIN_HOST}. It refills by ${num((p.maxMp || 0) / N.levyFill, 1)} men a month, up to ${Math.floor(p.maxMp || 0)}.`);
const musterTip = (n) => `Every 100 men under arms cost ${num(UPKEEP * 100, 2)} goods and ${num(N.ironWear * 100, 2)} kg of iron a month${n > 0 ? `: these ${n}, ${num(n * UPKEEP, 2)} goods and ${num(n * N.ironWear, 2)} kg` : ''}. Sent home, ${pct(N.levyHome)} of them return to the levy.`;
// What declaring war on q does at once, in numbers (diplo.doAction 'war', war.declareWar).
function warTip(state, me, q) {
  const r = peekRel(state, me.id, q.id);
  const kin = r.ally || (r.mar || 0) >= 1;
  return `Their opinion falls to ${sg(N.warOp)}; trade, alliance and tribute between you end.`
    + (kin ? ` They are ${r.ally ? 'sworn allies' : 'kin by marriage'}: renown −${N.kinWarRenown}, the chiefs’ loyalty −${N.kinWarChiefs}, and the marriage ties are cut.` : '')
    + ` Each people married into theirs thinks ${TIES.kinAnger} worse of us at once and ${TIES.foeOfKin} worse while the war lasts; their lord and league join them (see Strength).`
    + (q.type === 'confederacy' || me.type === 'confederacy' ? ` A confederacy counts its dead: a blood-feud, −${N.feudOp} to where their opinion settles, until condolence is made.` : '');
}
// What a building does here, in numbers.
function buildTip(G, k, i) {
  const { world, state } = G;
  const pr = state.prov[i], W = world.P[i], p = state.pol[pr.o];
  if (k === 'pal') return `A siege takes longer: 200 besiegers would need about ${months(siegeMonths(pr, 200, true))} here instead of ${siegeMonths(pr, 200, false)}.`;
  // this autumn's smelt as things stand: mirrors core.ironYear
  const smelt = (cop) => 100 * (W.bog + (pr.bogx || 0)) * pr.bog * (N.bogI[p.policy.bog] ?? 0.6) * (p.estates ? (0.6 + 0.8 * p.estates.smiths.loy / 100) * edgeOf(state, p, 'smiths') : 0.8) * (cop ? 1 + N.copBonus / 100 : 1) * Math.min(1, 0.1 + norseIn(pr.pop) / 4000);
  if (k === 'jarn') return `A bloomery hall — half smithy, half shrine. As things stand it would smelt about ${Math.round(smelt(false))} kg of iron each autumn; the smiths’ loyalty +${N.jarnSmiths}.`;
  if (k === 'cop') return `Managed woods bound by assembly law. +${N.copBonus}% iron from this járnhof: about ${Math.round(smelt(true))} kg each autumn instead of ${Math.round(smelt(false))}.`;
  return null;
}

export function provinceSheet(G, i) {
  const { world, state } = G;
  const W = world.P[i], pr = state.prov[i];
  const owner = pr.o ? state.pol[pr.o] : null;
  const me = state.pol[state.player];
  const T = total(pr.pop);
  let body = [];
  const ownerBtn = owner ? h('button', { class: 'act', style: 'min-height:38px;padding:4px 10px', onclick: () => G.open('polity', owner.id) }, h('span', { class: 'sw', style: `display:inline-block;width:12px;height:12px;border:1px solid #3a3226;margin-right:6px;background:${owner.color}` }), polityName(state, owner), h('small', {}, owner.id === state.player ? 'your people' : (PTYPE[owner.type] || {}).name || '')) : h('div', { class: 'sub' }, T > 50 ? `Lands of the ${cultureInfo(state, majorityCulture(pr.pop)).name} — no single authority` : 'Empty land');
  body.push(ownerBtn);
  if (pr.occ) body.push(h('div', { class: 'sub', style: 'color:#8b2e2a' }, `Occupied by ${polityName(state, state.pol[pr.occ])}`));
  const hostsHere = armiesAt(state, i);
  if (pr.siege > 0 && !pr.occ) {
    const men = hostsHere.filter((e) => owner && isAtWar(state, e.p.id, owner.id) && !e.a.path.length).reduce((n, e) => n + e.a.men, 0);
    const left = men ? Math.ceil((1 - pr.siege) / siegeRate(state, i, men)) : null;
    body.push(h('div', { class: 'row', style: 'border:0;color:#8b2e2a' }, h('span', { style: 'color:#8b2e2a' }, `Under siege${pr.sieger ? ' by ' + polityName(state, state.pol[pr.sieger]) : ''}`), h('span', {}, `${Math.round(pr.siege * 100)}%${left ? ` · falls in about ${months(left)}` : ' · the siege is lifted'}`)));
    body.push(meter(pr.siege * 100, 'red'));
  }
  if (hostsHere.length) {
    body.push(h('h3', {}, hostsHere.length > 1 ? 'Hosts here' : 'A host is here'));
    for (const e of hostsHere.sort((u, v) => (v.p.id === state.player) - (u.p.id === state.player) || v.a.men - u.a.men)) body.push(hostRow(G, e.p, e.a));
  }
  const head = body; body = []; // what can be done here comes first; the description follows
  body.push(row('Land', `${TERRAIN[W.terrain].name}${W.coastal ? ' · coast' : ''}${W.river > 30 ? ' · river' : ''}${W.lake > 20 ? ' · lakeshore' : ''} · ${W.lat.toFixed(0)}°N`));
  body.push(row('Resources', [...W.res].map((r) => RES[r] ? RES[r].name : r).join(', ') || '—'));
  // people
  body.push(h('h3', {}, `People · ${fmt(T)} of about ${fmt(capacity(world, state, i))}`));
  const cults = Object.entries(pr.pop).filter(([, n]) => n >= 1).sort((a, b) => b[1] - a[1]);
  if (cults.length) {
    body.push(h('div', { class: 'bar' }, cults.map(([c, n]) => h('div', { style: `width:${(n / T) * 100}%;background:${cultureInfo(state, c).color}` }))));
    body.push(h('div', { class: 'legend' }, cults.slice(0, 6).map(([c, n]) => h('span', {}, h('i', { style: `background:${cultureInfo(state, c).color}` }), `${cultureInfo(state, c).name} ${Math.round((n / T) * 100)}%`))));
  } else body.push(h('div', { class: 'sub' }, 'No one lives here now.'));
  const rel = provinceReligion(state, i);
  if (rel) {
    const t = me && me.alive ? tierOfFaiths(faithOf(state, me), rel) : null;
    body.push(row('Faith', faithLine(rel) + (t === 'kin' ? ' · kin to ours' : t === 'stranger' ? ' · strange to ours' : '')));
  }
  if (pr.h > 0 || pr.f > 0.02) body.push(row('Horses', `${pr.h > 0 ? Math.round(pr.h) + ' in herds' : ''}${pr.h > 0 && pr.f > 0.02 ? ' · ' : ''}${pr.f > 0.02 ? 'feral herds ' + Math.round(pr.f * 100) + '%' : ''}`));
  if (W.bog || pr.bogx) body.push(row('Bog iron', `${['', 'poor', 'fair', 'rich', 'rich'][Math.min(4, W.bog + (pr.bogx || 0))]} · bog ${Math.round(pr.bog * 100)}%${pr.bogDead ? ' (spent)' : ''}${pr.jarn ? ' · járnhof' : ''}${pr.cop ? ' · coppice' : ''}`));
  if (pr.pal) body.push(row('Defences', `Palisaded town · 200 besiegers need about ${months(siegeMonths(pr, 200, true))}`));
  if (pr.inf > 0) body.push(row('Sickness', h('span', { style: 'color:#8b2e2a' }, 'Epidemic raging')));
  // actions
  const acts = [], lists = [];
  if (me && me.alive) {
    if (owner && owner.id === me.id) {
      for (const k of ['jarn', 'cop', 'pal']) {
        const b = BUILD[k];
        if (pr[k]) continue;
        if (k === 'jarn' && !W.bog && !pr.bogx) continue;
        if (k === 'cop' && !pr.jarn) continue;
        const price = priceOf(state, me, b.goods);
        acts.push(act(`${b.name} · ${price} goods`, (buildTip(G, k, i) || b.desc) + priceNote(state, me), () => G.exec({ type: 'build', what: k, i }), me.goods < price ? `Needs ${price} goods (have ${Math.floor(me.goods)}).` : null));
      }
    }
    if (!owner || (owner && owner.id !== me.id && !owner.norse)) {
      const s = canSettle(world, state, me.id, i);
      const adj = W.nb.some((j) => state.prov[j].o === me.id) || W.sea.some(([j]) => state.prov[j].o === me.id);
      if (adj && !s.ok && s.checks) lists.push(checkList(owner ? 'To be given this land, all of these:' : 'To settle here, all of these:', s.checks));
      if (adj) acts.push(act(`${owner ? 'Ask this land to settle' : 'Settle'} (it joins our realm)${s.cost ? ` · ${s.cost.settlers} settlers, ${s.cost.goods} goods` : ''}`, `${SETTLE_WHY(state, me)} ` + (owner ? `${polityName(state, owner)} give land to kin; their people stay and will marry in. The asking costs ${N.grantOp} of their opinion; they give land ${N.grantMax} times at most, ${N.grantYears} years apart.` : T > 50 ? `Steadings among the ${fmt(T)} people already here; they stay, and will marry in.` : 'Young households clear new steadings here.'), () => G.exec({ type: 'settle', i }), s.ok ? null : wanting(s)));
      else if (me.norse) {
        const r = G.reachCache();
        const c = canFound(world, state, me.id, i, r);
        const cc = c.cost || colonyCost(r[i] === Infinity ? 0 : r[i], state, me);
        if (!c.ok && c.checks) lists.push(checkList('To found a daughter people here, all of these:', c.checks));
        acts.push(act(`Found a daughter people (a realm of her own) · ${cc.settlers} settlers, ${cc.goods} goods, ${cc.iron} kg iron`, `This land does not touch ours, so it cannot join our realm: a daughter people is founded instead, with her own goods, levy and Bond to us. She begins bound at Bond ${N.bondStart}, and will drift: under 60 she is autonomous, under 35 estranged, under 12 she severs. While bound she sends ${tithePct()}% of her goods a year.${owner ? ` The asking costs ${N.grantOp} of their opinion.` : ''}`, () => G.exec({ type: 'colony', i }), c.ok ? null : wanting(c)));
      }
    }
    // hosts: send one here, or muster on our own land
    const foes = hostsHere.filter((e) => isAtWar(state, me.id, e.p.id));
    for (const a of armiesOf(me)) {
      if (a.loc === i) continue;
      const path = planPath(world, state, me.id, i, a.loc);
      const odds = foes.length ? oddsAt(world, state, [{ p: me, a }], foes, i) : null;
      const enemyLand = owner && isAtWar(state, me.id, owner.id);
      acts.push(act(`Send the ${a.name.replace(/^Host/, 'host')} here · ${a.men} men`, path ? `About ${months(pathMonths(world, state, me, a.loc, path))}.${foes.length ? ` An enemy host of ${foes.reduce((n, e) => n + e.a.men, 0)} is here: the odds are ${oddsWord(odds)}.` : enemyLand ? ' It will besiege this land.' : ''}` : '', () => { G.exec({ type: 'march', i, aid: a.id }); G.armySel = a.id; }, path ? null : 'No route: it lies across water your ships cannot cross.', odds != null && odds < 0.87 ? 'danger' : ''));
    }
    if (owner && owner.id === me.id && !(pr.occ && pr.occ !== me.id)) {
      const room = Math.floor(Math.min(me.manpower, armyCap(state, me) - fieldMen(me)));
      const hereMine = armiesOf(me).some((a) => a.loc === i);
      if (hereMine || armiesOf(me).length < MAX_ARMIES) acts.push(act(hereMine ? `Call up more men here · ${Math.max(0, room)} can come` : `Muster a host here · ${Math.max(0, room)} men`, musterTip(room), () => { const r = G.exec({ type: 'raise', i }); if (r && r.ok && r.aid != null) G.armySel = r.aid; }, room < MIN_HOST ? (me.manpower < MIN_HOST ? levySpent(me) : 'Every man the land can spare is already under arms.') : null));
    }
    if (owner && owner.id !== me.id) {
      const w = isAtWar(state, me.id, owner.id);
      if (!w) { const c = canDo(world, state, me.id, owner.id, 'war'); acts.push(act(`Declare war on ${polityName(state, owner)}`, `A host musters at your chief seat. ${warTip(state, me, owner)}`, () => G.confirmWar(owner.id), c.ok ? null : c.why, 'danger')); }
    }
  }
  if (acts.length) head.push(h('div', { class: 'acts', style: 'margin-bottom:10px' }, acts));
  for (const l of lists) head.push(l);
  return { title: h('span', {}, h('em', { style: 'font-style:italic' }, provName(world, state, i))), body: [...head, ...body] };
}

// The way into the ledger of every number (sheet kind 'reckon'); with a people's id it opens at that people.
// every requirement of an act, met or not, as a list with ticks and crosses (colonies.settleChecks / foundChecks)
const checkList = (title, checks) => h('div', { class: 'checks' }, h('b', {}, title), checks.map((c) => h('div', { class: c.ok ? 'yes' : 'no' }, h('i', {}, c.ok ? '✓' : '✗'), c.text)));
const wanting = (res) => { const n = res.checks ? res.checks.filter((c) => !c.ok).length : 0; return n > 1 ? `${n} things are wanting: each is listed below.` : res.why; };
// Whom a people is bound to: marriage, tribute, league, oaths, truces (ties.tiesOf). Names open that people's page.
function tiesBlock(G, q) {
  const { state } = G, me = state.pol[state.player];
  const t = tiesOf(state, q.id);
  const nm = (id) => (id === me.id ? 'us' : polityName(state, state.pol[id]));
  const link = (id, extra) => h('button', { class: 'tie', onclick: () => (id === me.id ? null : G.open('polity', id)) }, nm(id) + (extra ? ` ${extra}` : ''));
  const line = (label, items) => h('div', { class: 'row ties' }, h('span', {}, label), h('span', { class: 'tielist' }, items));
  const out = [h('h3', {}, 'Ties')];
  let any = false;
  if (t.head) {
    any = true;
    const head = state.pol[t.head];
    out.push(line(t.head === q.id ? 'Heads a league' : 'Member of', t.head === q.id ? t.members.map((m) => link(m)) : [link(t.head, '(the council fire)'), ...t.members.filter((m) => m !== q.id).map((m) => link(m))]));
    out.push(h('div', { class: 'sub note' }, `${leagueName(state, t.head)}: no war among them, and each joins the defence of every other. ${head && head.type === 'confederacy' ? '' : `A member whose opinion of the council falls under ${TIES.leagueLeave} leaves.`}`));
  }
  if (t.lord) { any = true; out.push(line('Pays tribute to', [link(t.lord.id, `· ${t.lord.amt} goods a year${t.lord.until ? ` until ${t.lord.until}` : ''}`)])); out.push(h('div', { class: 'sub note' }, `${nm(t.lord.id) === 'us' ? 'We join' : `${nm(t.lord.id)} joins`} their defence, and no people attacks them whose strength is less than their lord’s.`)); }
  if (t.tributaries.length) { any = true; out.push(line('Is paid tribute by', t.tributaries.map((x) => link(x.id, `· ${x.amt} a year${x.until ? ` until ${x.until}` : ''}`)))); out.push(h('div', { class: 'sub note' }, 'Beaten in war, they lose every tributary not sworn in a peace.')); }
  if (t.kin.length) { any = true; out.push(line('Kin by marriage', t.kin.map((k) => link(k.id, `· ${k.n} tie${k.n > 1 ? 's' : ''}, to ${k.lapses}`)))); }
  if (t.allies.length) { any = true; out.push(line('Sworn allies', t.allies.map((a) => link(a)))); }
  if (t.trade.length) { any = true; out.push(line('Trades with', t.trade.map((a) => link(a)))); }
  const wars = state.wars.filter((w) => w.a.includes(q.id) || w.d.includes(q.id));
  if (wars.length) { any = true; out.push(line('At war with', wars.flatMap((w) => (w.a.includes(q.id) ? w.d : w.a)).filter((x, i, L) => L.indexOf(x) === i).map((x) => link(x)))); }
  if (t.truces.length) { any = true; out.push(line('Truce with', t.truces.map((x) => link(x.id, `· until ${x.until}`)))); }
  if (!any) out.push(h('div', { class: 'sub note' }, 'Bound to no one: no marriage, tribute, league, oath or truce.'));
  return out;
}
// what a war with them would look like today (outlook.warOutlook), in plain lines
function strengthBlock(G, q) {
  const { world, state } = G, me = state.pol[state.player];
  let o = null;
  try { o = warOutlook(world, state, me.id, q.id); } catch (e) { return []; }
  if (!o) return [];
  const side = (L) => L.map((x) => `${x.name}${x.why ? ` (${x.why})` : ''} ${x.men} men (at most ${x.cap} under arms${x.mounted ? ', mounted' : ''}${x.arms > 1 ? `, Norse blades sold to them: +${Math.round((x.arms - 1) * 100)}% in battle` : ''})`).join('; ');
  const out = [h('h3', {}, 'Strength')];
  out.push(row('If war came today', `${o.ourMen} of ours against ${o.theirMen} of theirs`));
  out.push(h('div', { class: 'sub note' }, `With us: ${side(o.ours)}.`));
  out.push(h('div', { class: 'sub note' }, `With them: ${side(o.theirs)}.${o.theirs.length > 1 ? ' Sworn allies, bound colonies, the league and the lord they pay join a defence.' : ' No one is sworn to defend them.'}`));
  if (o.kin && o.kin.length) out.push(h('div', { class: 'sub note' }, `Married into them: ${o.kin.map((k) => polityName(state, state.pol[k])).join(', ')}. If we attack, each thinks ${TIES.kinAnger} worse of us at once and ${TIES.foeOfKin} worse (${TIES.foeCap} at most) while the war lasts.`));
  if (q.ai !== false && q.type !== 'european') {
    const seatRule = UTL.isSeat(state, me) && state.y >= (state.scenario || 1000) + THREAT.grace;
    const pc = (x) => (100 * x).toFixed(1);
    out.push(h('div', { class: 'sub note' }, `${o.why} ${o.wouldAttack ? `Each year at peace they look for a war with a chance of ${pc(o.chanceAYear)}%${seatRule ? `, and of ${pc(o.chanceAYear * THREAT.times)}% they look at us in particular, having no marriage, alliance or truce with us` : ''}.` : `(A people looks for a war with a chance of ${pc(o.chanceAYear)}% a year; a marriage tie, an alliance or a truce with us rules us out.)`}`));
  }
  return out;
}

// one line on what settling is for, with its running price for the seat
const SETTLE_WHY = (state, me) => `A settled land is ours: its people add to our goods and our levy${UTL.isSeat(state, me) ? `, and each land beyond ${CORE.SEAT.wide} costs ${CORE.SEAT.widePrice} goods a year to hold` : ''}.`;

const ledgerLink = (G, arg, tab) => h('button', { class: 'act link', onclick: () => G.open('reckon', arg, tab) }, arg ? 'Ledger: every number between us' : 'Ledger: every number and what it does');
// Where a Norse people's faith is drifting, with the count (core.cultureYear). Faith changes only by drift.
function faithDrift(state, p) {
  if (!p.norse || p.type === 'lifeline' || p.faith >= 3) return null;
  const still = !(state.lifeline && state.lifeline.str < 0.2);
  const cur = faithOf(state, p), nextId = p.faith === 0 ? 'folk_christian' : 'old_gods', at = p.faith === 0 ? N.faithFolk : N.faithOld;
  const fam = familyNames(nextId) !== familyNames(cur) ? ` It is of the ${familyNames(nextId)} family, not the ${familyNames(cur)}.` : '';
  if (p.homeland) {
    if (p.faith >= 2) return 'The homeland keeps the old gods. Its faith does not fuse; only daughters fuse.';
    const inf = p.estates ? p.estates.keepers.inf : 10;
    const rate = 1 - 0.3 * inf / 100 + 0.15 * p.policy.marriage;
    return `Drifting toward ${faithName(nextId)}: ${Math.round(p.faithP || 0)} of ${at}, ${still ? 'held still while the Greenland ships come' : `${sg(rate, 2)} a year`}.${fam}`;
  }
  const step = p.faith < 2 ? `Drifting toward ${faithName(nextId)}: ${Math.round(p.faithP || 0)} of ${at}, ${still ? 'held still while the Greenland ships come' : '+1 a year'}.${fam} ` : '';
  return `${step}Fusing with the faith of the people we marry into: ${Math.round(p.fusionP || 0)} of ${N.fusionAt}. The fused faith keeps the Norse family and joins theirs.`;
}
// What an estate's loyalty turns for the seat once it is under SEAT.low or over SEAT.high (core.estateEdge).
function edgeLine(state, p, k) {
  const S = seatOf(state, p);
  if (!S || !S[k]) return '';
  const what = { farmers: 'production', smiths: 'every smelt', chiefs: 'the most men under arms at once', keepers: 'saga-memory' }[k];
  const f = (v) => (k === 'keepers' ? `${sg(v)} a year` : `×${v}`);
  const now = edgeOf(state, p, k), on = k === 'keepers' ? now !== 0 : now !== 1;
  return `. Under ${S.low} loyalty: ${what} ${f(S[k][0])}; over ${S.high}: ${f(S[k][1])} (${on ? `now ${f(now)}` : 'neither now'})`;
}
// What saga-memory is worth to the homeland now (core.cultureYear, core.bondDelta parts.memory, core.feudParts).
function sagaDrives(state, p) {
  const S = CORE.SAGA || { speech: N.sagaSpeech };
  const out = [`At ${Math.round(p.saga)} it slows the drift of speech by ${num(p.saga * S.speech, 3)} a year`];
  if (S.bond) out.push(`each point above ${S.bondMid} adds ${S.bond} a year to every daughter’s Bond, each below takes as much (now ${sg(clamp((p.saga - S.bondMid) * S.bond, -S.bondMax, S.bondMax), 2)})`);
  if (S.feud && seatOf(state, p)) out.push(`each point above ${S.mid} takes ${num(S.feud * 100, 2)} off the yearly chance in a hundred of a new feud, each below adds as much (now ${sg(clamp(-(p.saga - S.mid) * S.feud, -S.feudMax, S.feudMax) * 100)})`);
  return out.join('; ') + '.';
}
function keepersLine(state, p, ns) {
  const e = p.estates.keepers;
  if (p.homeland) {
    const parts = CORE.sagaTargetParts ? CORE.sagaTargetParts(p, 1 - ns.share) : null; // core.cultureYear
    const target = clamp(parts ? parts.total : 25 + e.loy * 0.4 + e.inf * 0.6 - N.doorSaga * p.policy.marriage - 15 * (1 - ns.share), 0, 100);
    const kept = parts && Math.abs(parts.kept || 0) >= 0.5 ? `, of which ${sg(parts.kept)} is kept for good from what we have decided` : '';
    return `Their loyalty and influence hold saga-memory: it settles toward ${Math.round(target)}${kept} (now ${Math.round(p.saga)}, closing 3% of the gap a year)`;
  }
  return p.bondMods && p.bondMods.keepers > state.y ? 'Saga-memory rises 0.15 a year while the homeland’s keepers are with us' : 'Saga-memory falls 0.25 a year here; saga-keepers sent from the homeland turn that to +0.15';
}
// Years a full bog lasts worked Hard; how full a spent bog is after so many years of rest (both mirror core.ironYear).
function bogHardYears() { let b = 1, yrs = 0; while (b >= 0.02 && yrs < 500) { b += N.regrow * (1 - b) * (b > 0.05 ? 1 : 0.1) - N.harvest * N.bogI[2] * N.bogI[2]; yrs++; } return yrs; }
function bogRested(years) { let b = 0.02; for (let y = 0; y < years; y++) b = Math.min(1, b + N.regrow * (1 - b) * (b > 0.05 ? 1 : 0.15)); return b; }
function bogLine() {
  const eq = (I) => Math.round((1 - (N.harvest / N.regrow) * I * I) * 100);
  const yrs = bogHardYears();
  return `A worked bog regrows ${pct(N.regrow)} of what it lacks each year and loses ${num(N.harvest * 100)}% times the square of how hard it is worked. Light (×${N.bogI[0]} the smelt) settles at ${eq(N.bogI[0])}% full; Rotation (×${N.bogI[1]}) at ${eq(N.bogI[1])}%, and gives the most iron over the generations; Hard (×${N.bogI[2]}) empties a full bog in about ${yrs} years. Rest takes nothing and lets it regrow.`;
}
function swordWait(state, p) {
  const last = p.swords.reduce((t, x) => Math.max(t, x.y), 0);
  return state.y - last < N.swordYears ? `The smiths will not make another before ${last + N.swordYears}.` : null;
}
function knarrTip(state, p) {
  const f = p.flags || {};
  if (f.knarrClosed) return `Closed for good in ${f.knarrClosed}, when the Greenland ship was given up: no thing reopens them. Ocean-going falls ${N.oceanDecay} a year (now ${Math.round(p.ships.ocean)}).`;
  const cost = `Costs ${N.knarrCost} goods a month (${num(N.knarrCost * 12)} a year).${f.knarrHeld > state.y ? ` The thing bound itself: they cannot be closed before ${f.knarrHeld}.` : ''}`;
  if (p.homeland && state.lifeline && state.lifeline.str > 0.3) return `${cost} While the Greenland ships still come, ocean-going holds at 75 or more without them: the yards buy nothing yet.`;
  return `${cost} Ocean-going then falls ${num(N.oceanDecay - N.oceanSaved, 2)} a year instead of ${N.oceanDecay} (now ${Math.round(p.ships.ocean)}).`;
}
function marriageLines(state, p) {
  const k = N.marK.map((x) => num(x * 100));
  const out = [`In numbers. Where both peoples live in one province, a share of the households that could marry across do so each year: Closed ${k[0]}%, Customary ${k[1]}%, Open ${k[2]}%; a mixed household counts 5% larger. Native peoples’ opinion of us settles ${N.doorOp} lower while the door is Closed and ${N.doorOp} higher while it is Open.`];
  if (p.homeland) out.push(`For each step from Closed: speech drifts 0.02 a year faster, saga-memory settles ${N.doorSaga} lower, and once the Greenland ships have stopped the faith slips 0.15 a year faster.`);
  const hold = CMD.MARRIAGE_HOLD, loy = CMD.MARRIAGE_STEP_LOY;
  if (hold && loy) { const since = p.policy.marY; out.push(`Changing the custom costs ${loy} loyalty a step — the saga-keepers’ when the door opens, the free farmers’ when it closes — and it then stands ${hold} years${since && state.y - since < hold ? `: settled in ${since}, it cannot be changed before ${since + hold}` : ''}.`); }
  return out;
}

export function realmSheet(G, tab) {
  const { world, state } = G;
  const p = state.pol[state.player];
  const tabs = p.norse ? ['thing', 'iron', 'reach', 'policy', 'war'] : ['overview', 'war'];
  tab = tabs.includes(tab) ? tab : tabs[0];
  const body = [];
  const ns = polityNorse(state, p.id);
  body.push(ledgerLink(G));
  if (tab === 'thing' || tab === 'overview') {
    body.push(h('div', { class: 'sub' }, govLabel(state, p) + (p.gov === 'thing' || !p.gov ? ' (the assembly of free households)' : '')));
    body.push(row('People', `${fmt(ns.t)} (${Math.round(ns.share * 100)}% Norse-descended)`));
    { const n = ownedProvinces(state, p.id).length, S = seatOf(state, p); body.push(row('Provinces', `${n}${S ? (n > S.wide ? ` · ${(n - S.wide) * S.widePrice} goods a year to hold the ${n - S.wide} beyond ${S.wide}` : ` · each beyond ${S.wide} costs ${S.widePrice} goods a year`) : ''}`)); }
    const seat = seatOf(state, p), keep = seat ? seat.keep : N.spoilAbove, spoil = seat ? seat.spoil : N.spoil;
    body.push(row('Goods', `${Math.round(p.goods)} · ${(p.income || 0) >= 0 ? '+' : ''}${Math.round((p.income || 0) * 12)} a year${p.goods > keep ? ` (what is above ${keep} spoils ${pct(spoil)} a year: ${Math.round((p.goods - keep) * spoil)} this year)` : ` · above ${keep} the store spoils ${pct(spoil)} a year`}`));
    body.push(row('Renown', `${Math.round(p.prestige)} · fades ${pct(N.renownFade)} a year`));
    body.push(row('Settlers', `${Math.floor(p.settlers)} waiting for land (they have left their farms)`));
    { const pf = faithOf(state, p); if (pf) body.push(row('Faith', faithLine(pf))); const fd = faithDrift(state, p); if (fd) body.push(h('div', { class: 'sub note' }, fd)); }
    if (p.norse) {
      body.push(row(p.homeland ? 'Speech (vs. Old Norse)' : 'Speech (vs. homeland)', `${Math.round(p.lang)}% intelligible${p.langRate ? ` · drifting ${p.langRate.toFixed(2)} a year${p.homeland && state.y < 1520 ? ` · about ${Math.max(0, Math.round(p.lang - p.langRate * (1520 - state.y)))}% when the strangers come (they will know us for kin at 60)` : ''}` : ''}`));
      body.push(row('Saga-memory', Math.round(p.saga)));
      if (p.homeland) body.push(h('div', { class: 'sub note' }, sagaDrives(state, p)));
      if (p.lawspeaker) body.push(row('Law-speaker', `${p.lawspeaker.name} of ${p.lawspeaker.house} (skill ${p.lawspeaker.skill}, until ${p.lawspeaker.until})`));
      body.push(h('h3', {}, 'The estates'));
      for (const k in ESTATES) {
        const e = p.estates[k];
        body.push(h('div', {}, h('div', { class: 'row', style: 'border:0' }, h('span', {}, ESTATES[k].name), h('span', {}, `loyalty ${Math.round(e.loy)} · influence ${Math.round(e.inf)}`)), meter(e.loy, e.loy < 30 ? 'red' : ''), h('div', { class: 'sub', style: 'font-size:13.5px;margin:-4px 0 4px' }, { farmers: `Their loyalty sets production: ×${(0.8 + 0.4 * e.loy / 100).toFixed(2)}`, chiefs: `Their loyalty sets the levy (×${(0.7 + 0.6 * e.loy / 100).toFixed(2)}) and the shield-wall: our men fight ×${(1 + 0.4 * (0.6 + 0.6 * e.loy / 100)).toFixed(2)} on open ground, in forest and in hills`, smiths: `Their loyalty sets every smelt: ×${(0.6 + 0.8 * e.loy / 100).toFixed(2)}`, keepers: keepersLine(state, p, ns) }[k] || '', edgeLine(state, p, k))));
      }
      {
        const offers = courtOffers(state, p.id);
        if (offers.length) {
          body.push(h('h3', {}, 'Court an estate'));
          body.push(h('div', { class: 'sub' }, `The one way to raise an estate’s loyalty by our own will: +${COURT.gain} for the estate courted, −${COURT.rival} for the one that loses by it, once in ${COURT.every} years each.`));
          body.push(h('div', { class: 'acts' }, offers.map((o) => act(`${o.name} · ${o.price ? o.price + ' goods' : 'iron'}`, o.desc, () => G.exec({ type: 'court', estate: o.key }), o.ok ? null : o.why))));
        }
      }
      if (p.feuds.length) {
        body.push(h('h3', {}, 'Feuds'));
        for (const f of p.feuds) body.push(row(`${f.a} against ${f.b}`, `since ${f.since} · heat ${num(f.int, 2)} of ${N.feudStrife}${f.int >= 3 ? ' · near open strife' : ''}`));
        body.push(h('div', { class: 'sub note' }, `A feud left alone grows ${N.feudStep} hotter a year. At ${N.feudStrife} it is open strife: ${N.strifeDead}% of the people die, renown −${N.strifeRenown}, the chiefs’ loyalty −${N.strifeChiefs}, the farmers’ −${N.strifeFarmers}.`));
      }
      if (p.houses) { body.push(h('h3', {}, 'Leading houses')); body.push(h('div', { class: 'sub' }, p.houses.map((x) => x.name).join(' · '))); }
    }
  }
  if (tab === 'iron') {
    body.push(row('Iron in store', `${Math.round(p.iron)} kg`));
    body.push(row('Last autumn’s smelt', `${p.lastSmelt || 0} kg`));
    body.push(row('Worn away each year', `${Math.round(p.ironNeed || 0)} kg`));
    if ((p.ironCover ?? 1) < 0.99) body.push(h('div', { class: 'sub', style: 'color:#8b2e2a' }, `Iron is short: the store covers ${Math.round((p.ironCover || 0) * 100)}% of what every farm would use (production −${Math.round(100 * (1 - Math.pow(0.8 + 0.2 * (p.ironCover || 0), 0.6)))}%). A large people never has iron for every farm; what matters in war is ${Math.round(1.5 * Math.max(40, fieldMen(p) || 100))} kg in store for the host.`));
    const own = ownedProvinces(state, p.id);
    const bogs = own.filter((i) => world.P[i].bog || state.prov[i].bogx);
    body.push(row('Bogs / járnhofs', `${bogs.length} / ${own.filter((i) => state.prov[i].jarn).length}`));
    if (p.homeland && !state.lifeline.noticed) body.push(row('From Greenland', 'iron comes with the ships'));
    if (p.mail) body.push(row('Heirloom mail', `${p.mail} fragments — regalia from the ships, never made anew`));
    body.push(h('h3', {}, 'Bog harvest'));
    body.push(h('div', { class: 'sub' }, bogLine()));
    body.push(seg((p.policy.bog === 0 ? [['Rest', -1], ['Light (old)', 0], ['Rotation', 1], ['Hard', 2]] : [['Rest', -1], ['Rotation', 1], ['Hard', 2]]), p.policy.bog, (v) => G.exec({ type: 'policy', key: 'bog', val: v })));
    for (const i of bogs) body.push(row(world.P[i].name, `${Math.round(state.prov[i].bog * 100)}%${state.prov[i].jarn ? '' : ' (no járnhof)'}${state.prov[i].bogDead ? ' spent' : ''}`));
    body.push(h('h3', {}, 'The smithy'));
    body.push(h('div', { class: 'acts' },
      act('Forge an heirloom sword · 60 kg', `A named lineage treasure: renown +${N.swordRenown}, and every host of ours fights ${N.swordEdge}% better for each sword we hold, up to ${N.swordMax}% (now ${Math.min(N.swordMax, p.swords.length * N.swordEdge)}%). One in ${N.swordYears} years.`, () => G.exec({ type: 'forge', what: 'sword' }), p.iron < 60 ? 'Needs 60 kg of iron.' : swordWait(state, p)),
      act('Edges for the farms · 40 kg', `Iron edges on wooden tools: the land yields ${N.toolsEach * N.toolsPct}% more (now +${num(Math.min(N.toolsMax, (p.tools || 0) * N.toolsPct))}%, at most +${N.toolsMax}%). The edges wear away ${num((seatOf(state, p) ? seatOf(state, p).toolWear : N.toolsWear) * N.toolsPct)} points a year.`, () => G.exec({ type: 'forge', what: 'tools' }), p.iron < 40 ? 'Needs 40 kg of iron.' : null)));
    if (p.swords.length) { body.push(h('h3', {}, 'Heirloom swords')); for (const s of p.swords) body.push(row(s.name, `${s.house}, ${s.y}`)); }
  }
  if (tab === 'reach') {
    body.push(row('Voyage reach', `${Math.round(reachBudget(p))} km`));
    body.push(row('Settlers ready', Math.floor(p.settlers)));
    body.push(h('h3', {}, 'Ship traditions'));
    for (const k in p.ships) { if (p.ships[k] < 1 && !['ocean', 'coastal'].includes(k)) continue; body.push(h('div', {}, h('div', { class: 'row', style: 'border:0' }, h('span', {}, SHIP_TRADITIONS[k]), h('span', {}, Math.round(p.ships[k]))), meter(p.ships[k]))); }
    body.push(h('div', { class: 'sub' }, `Each year a tradition grows where it is used and fades where it is not. Ocean-going: −${N.oceanDecay} once the Greenland ships have stopped. Coasting: +0.15 while we hold a coast, else −0.5. River craft: +0.3 for each river province up to three, else −0.2. A native craft: up to +4 while its builders are 3% or more of our people, else −0.3. Each point of ocean-going is 10 km of voyage reach, of coasting 14, of river craft 5.`));
    body.push(toggle('Keep the knarr-yards working', knarrTip(state, p), p.policy.knarr, (v) => G.exec({ type: 'policy', key: 'knarr', val: v })));
    const horses = ownedProvinces(state, p.id).reduce((s, i) => s + state.prov[i].h, 0);
    body.push(h('h3', {}, 'Horses'));
    body.push(row('In our herds', Math.round(horses)));
    body.push(row('Feral herds on the grass', `${state.prov.filter((x) => x.f > 0.2).length} provinces`));
    body.push(h('div', { class: 'acts' }, act('Show reach on the map', 'Highlights where a colony could be founded.', () => { G.showReach(); G.close(); })));
  }
  if (tab === 'policy') {
    body.push(h('h3', {}, 'Intermarriage'));
    body.push(h('div', { class: 'sub' }, 'Marriage with the peoples of the land brings people and friendship, and quickens the drift of speech, faith and memory. Each is given in numbers below. This trade-off is the heart of Vínland.'));
    body.push(seg([['Closed', 0], ['Customary', 1], ['Open', 2]], p.policy.marriage, (v) => G.exec({ type: 'policy', key: 'marriage', val: v })));
    for (const line of marriageLines(state, p)) body.push(h('div', { class: 'sub note' }, line));
    if (state.y >= 1497) body.push(toggle('Quarantine the strangers’ landings', `A landing sickness from the fishing fleets is ${pct(N.quarOutbreak)} less likely each year. The land yields ×${N.quarYield}: about ${Math.round((1 - Math.pow(N.quarYield, N.yieldPow)) * 100)}% fewer goods before upkeep.`, p.policy.quarantine, (v) => G.exec({ type: 'policy', key: 'quarantine', val: v })));
  }
  if (tab === 'war') {
    const hosts = armiesOf(p);
    const cap = Math.round(armyCap(state, p)), out = fieldMen(p);
    const wars = warsOf(state, p.id);
    body.push(h('div', { class: 'sub' }, wars.length ? `At war: ${wars.map((w) => w.name).join('; ')}.` : `At peace. A host kept under arms still costs ${num(UPKEEP * 100, 2)} goods and ${num(N.ironWear * 100, 2)} kg of iron a month for every 100 men.`));
    body.push(row('Under arms', `${out} of at most ${cap} at once`));
    body.push(row('The levy', p.manpower >= cap - out ? 'rested: every host can be filled' : `${Math.floor(p.manpower)} men could answer now`));
    if (out) body.push(row('Upkeep', `${(out * UPKEEP).toFixed(1)} goods and ${(out * N.ironWear).toFixed(1)} kg of iron a month`));
    for (const a of hosts) body.push(hostRow(G, p, a));
    const room = Math.floor(Math.min(p.manpower, cap - out));
    const atSeat = p.cap != null && hosts.some((a) => a.loc === p.cap);
    body.push(h('div', { class: 'acts' },
      act(atSeat ? `Call up more men at ${world.P[p.cap].name} · ${Math.max(0, room)} can come` : `Muster a host at ${p.cap != null ? world.P[p.cap].name : 'the chief seat'} · ${Math.max(0, room)} men`, `${musterTip(room)} To muster elsewhere, tap one of your provinces and choose “Muster a host here”.`, () => { const r = G.exec({ type: 'raise' }); if (r && r.ok) { G.close(); G.focus(p.cap, Math.max(G.view.cam.s, 0.6)); G.selectArmy(r.aid); } }, room < MIN_HOST ? (p.manpower < MIN_HOST ? levySpent(p) : hosts.length >= MAX_ARMIES && !atSeat ? `No more than ${MAX_ARMIES} hosts.` : 'Every man the land can spare is already under arms.') : null),
      hosts.length ? act('Send every host home', `${Math.floor(out * N.levyHome)} of the ${out} men return to the levy (${pct(N.levyHome)}); the rest have drifted off.`, () => G.confirm('Send every host home?', () => G.exec({ type: 'disband' })), null, 'danger') : null));
    if (wars.length) {
      body.push(h('h3', {}, 'Wars'));
      for (const w of wars) { const side = w.a.includes(p.id) ? 1 : -1; const foe = (side === 1 ? w.d : w.a)[0]; const sc = Math.round(w.score * side); body.push(act(w.name, `Going ${sc > 15 ? 'well' : sc < -15 ? 'badly' : 'evenly'} (score ${sc > 0 ? '+' : ''}${sc}) · since ${w.start} · tap to treat for peace`, () => G.open('polity', foe))); }
    }
    body.push(h('h3', {}, 'How war goes'));
    body.push(h('div', { class: 'sub' }, `Tap a host on the map, then tap where it should go. Hosts that meet an enemy host fight at once; the beaten side falls back. A host standing still in an enemy’s land besieges it — the red ring fills — and holds it once it falls. The war score runs from −100 to +100: a battle won moves it ${N.scoreBattle}, a land taken ${N.scoreLand} (their chief seat ${N.scoreLand + N.scoreSeat}), and each land held ${N.scoreHeld} a month; the score fades 0.5% a month. They accept your terms above ${N.peaceScore} (${N.peaceWeary} if they are weary of the war, ${N.peaceSeat} if you hold their chief seat). If the store falls below nothing, ${pct(N.unpaidMen)} of every host walks off each month and its spirit falls ${pct(N.unpaidSpirit)}. Each month of each war adds ${N.wearyWar} war-weariness (now ${num(p.exhaustion || 0)} of 100; ${N.wearyPeace} a month is shed at peace)${WARX.WEARY && seatOf(state, p) ? `: from ${WARX.WEARY.farmers} the free farmers lose ${WARX.WEARY.loss} loyalty a month, and from ${WARX.WEARY.chiefs} the chiefs do too` : ''}. You may keep up to ${MAX_ARMIES} hosts, to guard one border while you strike across another.`));
  }
  return { title: polityName(state, p), tabs: tabs.map((t) => [t, { thing: 'Thing', overview: 'Overview', iron: 'Iron', reach: 'Ships', policy: 'Policy', war: 'Hosts' }[t]]), tab, body };
}

export function armySheet(G, aid) {
  const { world, state } = G;
  const me = state.pol[state.player];
  const a = armyById(me, aid);
  if (!a) return { title: 'The host', body: [h('div', { class: 'sub' }, 'This host has gone home, or is no more.'), h('div', { class: 'acts' }, act('All hosts', '', () => G.open('realm', null, 'war')))] };
  const i = a.loc, pr = state.prov[i];
  const owner = pr.o ? state.pol[pr.o] : null;
  const body = [];
  body.push(h('div', { class: 'sub' }, hostStatus(G, me, a).replace(/^./, (c) => c.toUpperCase()) + '.'));
  body.push(row('Men', a.men));
  body.push(row('Spirit', `${a.morale > 0.9 ? 'high' : a.morale > 0.65 ? 'steady' : a.morale > 0.45 ? 'shaken' : 'broken — it needs rest'} · it fights at ${pct(a.morale)} of its strength`));
  body.push(row('Stands in', `${provName(world, state, i)}${owner ? ' · ' + (owner.id === me.id ? 'our land' : polityName(state, owner)) : ''}`));
  body.push(row('Upkeep', `${(a.men * UPKEEP).toFixed(1)} goods and ${(a.men * N.ironWear).toFixed(1)} kg of iron a month`));
  const enemyLand = owner && isAtWar(state, me.id, owner.id);
  if (enemyLand && !a.path.length && pr.occ !== me.id) {
    const men = armiesAt(state, i).filter((e) => isAtWar(state, e.p.id, owner.id) && !e.a.path.length).reduce((n, e) => n + e.a.men, 0);
    body.push(h('div', { class: 'row', style: 'border:0' }, h('span', {}, 'Siege'), h('span', {}, `${Math.round(pr.siege * 100)}% · about ${months(Math.ceil((1 - pr.siege) / siegeRate(state, i, men)))} more`)));
    body.push(meter(pr.siege * 100, 'red'));
  }
  // enemy hosts near
  const foes = [];
  for (const e of enemiesOf(state, me.id)) { const E = state.pol[e]; if (E && E.alive) for (const ea of armiesOf(E)) foes.push({ p: E, a: ea, d: world.dist(i, ea.loc) }); }
  foes.sort((u, v) => u.d - v.d);
  if (foes.length) {
    body.push(h('h3', {}, 'Enemy hosts'));
    for (const f of foes.slice(0, 4)) {
      const odds = oddsAt(world, state, [{ p: me, a }], [f], f.a.loc);
      body.push(h('button', { class: 'host foe', onclick: () => { G.focus(f.a.loc, Math.max(G.view.cam.s, 0.7)); G.select(f.a.loc); } },
        h('span', { class: 'sw', style: `background:${f.p.color}` }),
        h('span', { class: 'grow' }, polityName(state, f.p), h('small', {}, `${f.a.loc === i ? 'here' : 'at ' + world.P[f.a.loc].name + (f.a.path.length ? ', on the march' : '')} · if we met there, the odds are `, h('span', { class: 'odds ' + oddsCls(odds) }, oddsWord(odds)))),
        h('b', {}, fmt(f.a.men))));
    }
  } else if (warsOf(state, me.id).length) body.push(h('div', { class: 'sub', style: 'margin-top:6px' }, 'No enemy host is in the field.'));
  const others = armiesOf(me).filter((b) => b !== a && b.loc === i);
  const room = Math.floor(Math.min(me.manpower, armyCap(state, me) - fieldMen(me)));
  const ownLand = owner && owner.id === me.id && !(pr.occ && pr.occ !== me.id);
  body.push(h('h3', {}, 'Orders'));
  body.push(h('div', { class: 'acts' },
    act('March — tap a destination on the map', 'The panel closes; tap any province. Tap the host itself to cancel.', () => { G.focus(i); G.selectArmy(a.id); }),
    a.path.length ? act('Halt', 'Stop where it stands.', () => G.exec({ type: 'halt', aid })) : null,
    ownLand ? act(`Call up more men · ${Math.max(0, room)} can come`, musterTip(room), () => G.exec({ type: 'raise', i }), room < MIN_HOST ? (me.manpower < MIN_HOST ? levySpent(me) : 'Every man the land can spare is already under arms.') : null) : null,
    others.length ? act(`Join with the other host${others.length > 1 ? 's' : ''} here · ${others.reduce((n, b) => n + b.men, 0)} men`, 'One larger host.', () => G.exec({ type: 'merge', aid })) : null,
    act('Divide the host in two', 'To besiege one land while guarding another.', () => { const r = G.exec({ type: 'split', aid }); if (r && r.ok) G.open('realm', null, 'war'); }, a.men < MIN_HOST * 2 ? 'Too few men to divide.' : armiesOf(me).length >= MAX_ARMIES ? `No more than ${MAX_ARMIES} hosts.` : null),
    act('Send this host home', `${Math.floor(a.men * N.levyHome)} of its ${a.men} men return to the levy (${pct(N.levyHome)}).`, () => G.confirm(`Send the ${a.men} men of this host home?`, () => { G.exec({ type: 'disband', aid }); G.open('realm', null, 'war'); }), null, 'danger'),
    act('All hosts and wars', '', () => G.open('realm', null, 'war'))));
  return { title: a.name, body };
}

function seg(opts, cur, on) { return h('div', { class: 'seg' }, opts.map(([l, v]) => h('button', { class: v === cur ? 'on' : '', onclick: () => on(v) }, l))); }
function toggle(label, sub, on, set) { return act(`${on ? '☑' : '☐'} ${label}`, sub, () => set(!on)); }

const kinCount = (state, pid, not) => tiesOf(state, pid).kin.filter((k) => k.id !== not).length;
// a people's standing among the others, in a word or two for the list
function tieTag(state, me, q) {
  const out = [];
  const l = lordOf(state, q.id);
  if (l) out.push(l === me.id ? 'pays us tribute' : `pays tribute to ${polityName(state, state.pol[l])}`);
  if (lordOf(state, me.id) === q.id) out.push('our lord');
  const hd = leagueHeadOf(state, q.id);
  if (hd) out.push(hd === q.id ? `heads a league of ${membersOf(state, hd).length + 1}` : `of ${leagueName(state, hd)}`);
  return out.join(' · ') || null;
}
export function peoplesSheet(G) {
  const { world, state } = G;
  const me = state.pol[state.player];
  const list = relationsList(world, state, me.id).map((id) => state.pol[id]);
  const body = [];
  const wars = warsOf(state, me.id);
  if (wars.length) {
    body.push(h('h3', {}, 'Wars'));
    for (const w of wars) { const side = w.a.includes(me.id) ? 1 : -1; const foe = (side === 1 ? w.d : w.a)[0]; body.push(act(w.name, `War score ${Math.round(w.score * side)} (yours) · tap to offer or demand peace`, () => G.open('polity', foe))); }
  }
  { // Greenland is no neighbour, but while the ships run there are dealings to be had with it
    const grl = state.pol.grl, L = state.lifeline;
    if (me.homeland && grl && grl.alive && L) { body.push(h('h3', {}, 'Across the sea')); body.push(h('div', { class: 'acts' }, act('Greenland · the ships', L.str > 0 ? `The lifeline stands at ${Math.round(L.str * 100)}%. Timber for iron, breeding horses, kin as settlers: each with its price and its risk of fever.` : 'No ship has come back. The road is closed.', () => G.open('polity', 'grl')))); }
  }
  body.push(h('h3', {}, 'Neighbours and kin · their opinion of us (−100 to +100)'));
  if (!list.length) body.push(h('div', { class: 'sub' }, 'No one yet. Peoples appear here when they border you or you deal with them.'));
  list.sort((a, b) => peekRel(state, me.id, b.id).op - peekRel(state, me.id, a.id).op);
  body.push(h('div', { class: 'list' }, list.map((q) => {
    const r = peekRel(state, me.id, q.id);
    const tags = [isAtWar(state, me.id, q.id) ? 'at war' : null, r.ally ? 'allied' : null, r.trade ? 'trade' : null, r.mar ? `${r.mar} marriage${r.mar > 1 ? 's' : ''}` : null, r.feud ? 'blood-feud' : null, q.parent === me.id ? 'your colony' : null, r.kin ? 'kin' : null, tieTag(state, me, q)].filter(Boolean).join(' · ');
    return h('button', { class: 'item', onclick: () => G.open('polity', q.id) }, h('span', { class: 'sw', style: `background:${q.color}` }), h('span', { class: 'grow' }, polityName(state, q), h('small', {}, `${tags || (PTYPE[q.type] || {}).name}${q.type === 'lifeline' ? '' : ` · ${fieldable(state, q)} men`}`)), h('span', { class: 'op ' + opClass(r.op), title: 'opinion' }, (r.op > 0 ? '+' : '') + Math.round(r.op)));
  })));
  body.push(h('div', { class: 'sub note' }, `The men shown are what each could field today; ours, ${fieldable(state, me)}. Every people is its own realm: they marry, pay and take tribute, and league together by the same rules as we do.`));
  body.push(h('div', { class: 'acts' }, h('button', { class: 'act link', onclick: () => G.open('reckon', null, 'peoples') }, 'Ledger: what the other peoples do each year, in numbers')));
  return { title: 'Peoples', body };
}

// How another people stands to us in faith, in words and numbers (faith.faithBetween).
function faithNote(state, me, q) {
  const fb = faithBetween(state, me, q);
  if (!fb.tier) return null;
  const words = TIER_WORDS[fb.tier] + ' us';
  const lead = words[0].toUpperCase() + words.slice(1) + (fb.tier === 'kin' ? ` (both of the ${fb.shared.join(' and ')} family)` : fb.tier === 'stranger' ? ' (no family in common)' : '');
  if (!FAITH.enabled || !FAITH.weight) return `${lead}. In this game faith is a name only: it moves no opinion and no offer.`;
  if (q.type === 'lifeline' || me.type === 'lifeline') return `${lead}. They are an ocean away: faith does not weigh between us.`;
  const pts = (v) => sg(v * 100);
  return `${lead}. In numbers: where their opinion settles ${sg(fb.op)}; a marriage offer ${pts(fb.marriage)} points in a hundred, an alliance ${pts(fb.ally)}${q.type === 'confederacy' ? `, a petition for covenant ${pts(fb.covenant)}` : ''}.`;
}
// The developments that touch a people now, each with what it is worth to them in numbers (faith.dev*).
function devLines(state, q) {
  const dv = devView(state);
  const ids = q.alive ? activeDevs(dv, q) : [];
  if (!ids.length) return [];
  const out = ids.map((id) => h('div', { class: 'sub note' }, h('b', {}, DEVELOPMENTS[id].name + '. '), DEVELOPMENTS[id].blurb));
  const lv = devLevy(dv, q), ag = devAggr(dv, q), rc = devRecover(dv, q), ds = devDisease(dv, q.culture);
  const nums = [lv !== 1 ? `the levy ×${num(lv, 2)}` : null, ag !== 1 ? `readiness to begin a war ×${num(ag, 2)}` : null, rc ? `war-weariness shed in peace ${sg(rc)} a year` : null, ds !== 1 ? `deaths in a sickness ×${num(ds, 2)}` : null].filter(Boolean);
  if (nums.length) out.push(h('div', { class: 'sub note' }, `In numbers, for them now: ${nums.join(' · ')}.`));
  return out;
}
// Opinion: where it stands, where it is drifting, and every part of that level with its number (diplo.opinionExplain).
const OP_LABEL = { trade: 'trade', ally: 'sworn alliance', marriage: 'kin by marriage', kin: 'mother and daughter', feud: 'blood-feud', culture: 'one culture', friction: 'quarrels over hunting grounds', peace: 'one council fire', tribute: 'tribute paid', yoke: 'tribute taken by threat', league: 'members of one league', kinweb: 'kin we share', foekin: 'at war with the other’s kin' };
function opinionBlock(G, q) {
  const { world, state } = G;
  const me = state.pol[state.player];
  const r = peekRel(state, me.id, q.id);
  const ox = q.alive && me.alive ? opinionExplain(world, state, me.id, q.id) : null;
  if (!ox) return [row('Opinion of us', h('span', { class: 'op ' + opClass(r.op) }, Math.round(r.op)))];
  const lvl = clamp(ox.parts.total, -100, 100);
  const tier = faithBetween(state, me, q).tier;
  const label = (k, v) => (k === 'door' ? (v > 0 ? 'the open door to marriage' : 'the closed door to marriage') : k === 'faith' ? ({ same: 'one faith', kin: 'kin in faith', stranger: 'strangers in faith' }[tier] || 'faith') : OP_LABEL[k] || k);
  const keys = Object.keys(ox.parts).filter((k) => k !== 'total' && Math.abs(ox.parts[k]) >= 0.05);
  const same = Math.round(lvl) === Math.round(r.op);
  return [
    row('Opinion of us', h('span', {}, h('span', { class: 'op ' + opClass(r.op) }, Math.round(r.op)), same ? ', holding there' : `, drifting toward ${Math.round(lvl)}`)),
    h('div', { class: 'legend parts' }, h('span', { class: 'lead' }, keys.length ? `It closes ${pct(OPINION_DRIFT)} of the gap each year. What sets the level:` : `Nothing binds or divides us: it settles at 0, closing ${pct(OPINION_DRIFT)} of the gap each year.`), keys.map((k) => h('span', {}, `${label(k, ox.parts[k])} ${sg(ox.parts[k])}`))),
  ];
}
// A diplomatic act's sub-line with the numbers as they stand now: the chance it is accepted, what it gives, what a refusal costs.
// The figures mirror diplo.doAction; the chance is diplo.acceptChance.
// The lands a peace on these terms would move today, by name, and the peoples it would end (war.peaceLand: the
// list the peace itself acts on). `we` is true when our side is the one that keeps them.
export function peaceLandWords(world, state, w, terms, we) {
  const me = state.pol[state.player];
  const L = peaceLand(state, w, terms);
  if (!L.take.length) return { L, text: `${we ? 'We hold none of their land' : 'They hold none of our side’s land'}, so none changes hands.` };
  const names = L.take.map((t) => `${provName(world, state, t.i)}${t.seat ? ` (the chief seat of ${polityName(state, state.pol[t.from])})` : ''}`).join(', ');
  let text = `${we ? 'We keep' : 'They keep'} ${names}${L.take.length === 3 ? ' (three lands at most)' : ''}.`;
  for (const t of L.take) {
    if (!t.seat) continue;
    const X = state.pol[t.from];
    if (L.ends.includes(t.from)) {
      const n = [...neighborsOfPolity(world, state, t.from)].filter((id) => state.pol[id] && state.pol[id].alive && !L.winners.includes(id)).length;
      text += X === me ? ' We hold no other land: OUR PEOPLE WOULD BE NO MORE.' : ` With no land left ${polityName(state, X)} would be no more: all their goods (${Math.round(Math.max(0, X.goods))}) go to ${t.to === me.id ? 'us' : polityName(state, state.pol[t.to])}, and each of the ${n} people${n === 1 ? '' : 's'} bordering them thinks ${DEFEAT.dread} worse of ${t.to === me.id ? 'us' : 'them'}.`;
    } else text += X === me ? ' Our thing would gather at our largest remaining land.' : ` ${polityName(state, X)} would gather at their largest remaining land.`;
  }
  return { L, text };
}

function diploTip(G, q, a) {
  const { world, state } = G;
  const me = state.pol[state.player];
  const r = peekRel(state, me.id, q.id);
  const ch = acceptChance(world, state, me.id, q.id, a);
  const odds = ch == null ? '' : `Chance they accept now: ${Math.round(ch * 100)}%. `;
  const daughter = q.parent === me.id;
  const giftF = Math.min(1, Math.sqrt(3000 / Math.max(3000, polityNorse(state, q.id).t)));
  const bondGift = (add) => { const g = bondGain((q.bondMods && q.bondMods.gifts) || 0, add, 2, giftF, 0.6, 0.1); return ` As our daughter: Bond ${sg(g.first)} the first year, about ${sg(g.sum)} in all.`; };
  switch (a) {
    case 'gift': { const g = Math.max(4, 20 - (r.gifts || 0) * 4); return `Opinion ${sg(g)} now. Each gift they still remember makes the next worth 4 less (never under +4); they forget one every two years. One gift a year to one people.${daughter ? bondGift(2) : ''}${priceNote(state, me)}`; }
    case 'irongift': { const g = Math.max(6, 25 - Math.round(r.gifts || 0) * 6); return `Opinion ${sg(g)} now: 6 less for each gift they still remember, never under +6. One gift a year to one people.${q.norse ? '' : ' An 8% chance that one of them learns smithing from it.'}${daughter ? bondGift(6) : ''}`; }
    case 'marriage': {
      const pair = me.norse && !q.norse ? [me, q] : q.norse && !me.norse ? [q, me] : null;
      const kin = pair && pair[0].cap != null && pair[1].cap != null ? Math.round(Math.min(120, (state.prov[pair[1].cap].pop[pair[1].culture] || 0) * 0.02)) : 0;
      return `${odds}Opinion ${sg(22 - 2 * ((r.mar || 0) + 1))} at once, and it settles 8 higher for each tie (30 at most; now ${Math.min(30, (r.mar || 0) * 8)}).${kin > 1 ? ` About ${kin} of their kin come to live at ${pair[0] === me ? 'our' : 'their'} chief seat.` : ''} A refusal costs 3 opinion. Once in 20 years; a tie lapses after 40.`;
    }
    case 'trade': { const g = 2 + Math.min(4, Math.sqrt((polityPopCached(state, me.id) + polityPopCached(state, q.id)) / 5000)); const cost = (ACTIONS.trade.cost || {}).goods, T = DIP.TRADE, room = DIP.tradeRoom ? DIP.tradeRoom(world, state, me.id) : null;
      return `${odds}Each side gains ${num(g)} goods a year (2 to 6, more as both peoples grow). Opinion +5 at once, and it settles 15 higher.`
        + (cost ? ` The envoys’ ${priceOf(state, me, cost)} goods are spent whether or not it is agreed${T ? `; refused, they will not hear of it again for ${T.again} years` : ''}.` : '')
        + (room ? ` We keep ${room.have} of the ${room.cap} agreements we may: one, and one more for each province on a coast or river.` : ''); }
    case 'ally': return `${odds}Each joins the other’s defence when attacked. Opinion +10 at once, and it settles 25 higher.`;
    case 'tribute_offer': { const amt = DIP.demandAmount(me); return `We pay ${amt} goods a year (a tenth of our yearly income, ${DIP.DEMAND.min} at the least; fixed today). They become our lord: they join our defence when we are attacked and make no war on us, and no people attacks us while its strength is less than theirs. Opinion +${N.tributeOp} at once, and it settles ${N.tributeLevel} higher for as long as we pay.${me.norse ? ` Bending the knee: renown −${TIES.payRenown}, the chiefs’ loyalty −${TIES.payChiefs}.` : ''} In a year when our store holds ${amt} goods or fewer it lapses, and that costs ${N.tributeLapse} opinion; to stop it ourselves costs ${N.tributeStop}. A people has one lord.`; }
    case 'tribute_stop': return `No more goes to them. Opinion −${N.tributeStop} at once, and it settles ${N.tributeLevel} lower than while we paid.`;
    case 'call': {
      const C = DIP.CALL;
      if (!C) return ACTIONS[a].desc;
      const weary = Math.round(q.exhaustion || 0), busy = warsOf(state, q.id).length > 0;
      return `${odds}They join the war we lead and muster a host. Asking costs ${C.op} opinion whether they come or not, and they answer once in ${C.again} years. Their war-weariness (now ${weary}) takes as many points in a hundred off the chance${busy ? `, and the war they already fight ${Math.round(C.busy * 100)} more` : `; a war of their own would take ${Math.round(C.busy * 100)} more`}.${WARX.CALL_SHARE ? ` They come for a share: ${pct(WARX.CALL_SHARE)} of the goods the peace brings us, split among those we called; if we do not win the war, their opinion −${WARX.CALL_GRUDGE}.` : ''}`;
    }
    case 'tribute_demand': { const k = strengthOf(state, me.id) / Math.max(1, strengthOf(state, q.id)); const D = DIP.DEMAND || { edge: 1.8 }, amt = DIP.demandAmount ? DIP.demandAmount(q) : 5; return `They pay ${amt} goods a year${D.share ? ` (${Math.round(D.share * 100)}% of their yearly income, ${D.min} at the least)` : ''} if our strength is at least ${D.edge} times theirs (now ${num(k, 2)}). Opinion −25 if they yield, −15 if they refuse. While they pay we are their lord: we are called to their defence when they are attacked (to leave it ends the tribute and costs ${TIES.dropRenown} renown); their opinion settles ${TIES.yoke} lower; each year our strength is under ${TIES.hold} times theirs they have a ${Math.round(TIES.shake * 100)}% chance to stop paying, and with opinion below −15 they may rise against us once we are under 1.2 times their strength.${daughter ? ' As our daughter: Bond −5 the first year, about −8 in all.' : ''}`; }
    case 'condolence': return `Formal mourning for their dead. The blood-feud is wiped away (it took ${N.feudOp} from where their opinion settles), and opinion rises by 15, counted from 10 at the least.`;
    case 'covenant_leave': { const n = membersOf(state, q.id).length - 1; return `No more dues (${DIP.COVENANT ? Math.round(DIP.COVENANT.dues * 100) : 10}% of our income) and no more of their law; no one of the league defends us. Opinion −${TIES.leaveOp} with the council${n > 0 ? ` and −${TIES.leaveMates} with each of its ${n} other member${n > 1 ? 's' : ''}` : ''}; the alliance ends; renown −${TIES.leaveRenown}.`; }
    case 'covenant': return `${odds}We would be a member nation under ${lawName(state, q.id)}: allied to them, their opinion 60 or more and settling 40 higher, no war within the league, and every member joins the defence of every other.${DIP.COVENANT ? ` Each year ${Math.round(DIP.COVENANT.dues * 100)}% of our income goes to their council fire${me.income > 0 ? ` (now ${num(DIP.COVENANT.dues * 12 * me.income)} goods a year)` : ''}, and we may begin a war of our own only while their opinion of us is ${DIP.COVENANT.war} or more.` : ''} A bound colony leaves its mother. A refusal costs 2 opinion.`;
    case 'war': return `${warTip(state, me, q)} A host costs ${num(UPKEEP * 100, 2)} goods and ${num(N.ironWear * 100, 2)} kg of iron a month for every 100 men.`;
    case 'peace_white': case 'peace_win': case 'peace_concede': {
      const w = isAtWar(state, me.id, q.id);
      if (!w) return ACTIONS[a].desc;
      if (w.a[0] !== me.id && w.d[0] !== me.id) {
        const lead = state.pol[(w.a.includes(me.id) ? w.a : w.d)[0]], sworn = lead && peekRel(state, me.id, lead.id).ally;
        return `We follow ${lead ? polityName(state, lead) : 'another'} into this war: we go home and the others fight on. A truce of ${N.leaveTruce} years with each enemy.${sworn ? ` It breaks our oath to ${polityName(state, lead)}: the alliance ends, their opinion −${N.leaveOp}, renown −${N.leaveRenown}.` : ''}`;
      }
      const side = w.a.includes(me.id) ? 'attacker' : 'defender', other = side === 'attacker' ? 'defender' : 'attacker';
      const foe = state.pol[side === 'attacker' ? w.d[0] : w.a[0]];
      const would = (terms) => (q.ai === false ? '' : peaceAcceptable(state, w, me.id, terms) ? 'They would accept this now. ' : 'They would refuse this now. ');
      const pay = (L) => Math.round(Math.max(0, Math.min(L.goods, Math.max(SURRENDER.min, L.goods * SURRENDER.share))));
      const lost = N.lostRenown + SURRENDER.renown;
      if (a === 'peace_white') {
        const began = me.ai === false && w.a[0] === me.id, sc = Math.round(w.score), mo = w.months || 0;
        const early = began && (mo < N.whiteMonths || sc < 0) ? `A war we began cannot end for nothing yet: it must have run ${N.whiteMonths} months (now ${mo}) and stand at 0 or better for us (now ${sc}). ` : '';
        return `${early || would('white')}No land or goods change hands. A truce of ${N.truce} years; their opinion rises 20, to 0 at most.${began ? ` We began this war: to end it for nothing costs ${N.whiteRenown} renown and ${N.whiteChiefs} of the chiefs’ loyalty.` : ''}`;
      }
      if (a === 'peace_win') {
        if (foe && foe.severedFrom === me.id && foe.cap != null && state.prov[foe.cap].occ === me.id && !foe.overlord) return `${would(side)}We hold her seat: she is bound to us again, estranged, at Bond ${N.rebindBond}, and will not stay unless she is tended. No land or goods change hands.`;
        const fr = foe ? tiesOf(state, foe.id).tributaries.filter((x) => !x.until && x.id !== me.id) : [];
        const lw = peaceLandWords(world, state, w, side, true), dead = foe && lw.L.ends.includes(foe.id);
        return `${would(side)}${lw.text} ${dead ? '' : `They hand over ${foe ? pay(foe) : 0} goods now and ${SURRENDER.tribute} a year for ${SURRENDER.years} years. `}Renown +${N.lostRenown} for us, −${lost} for them; a truce of ${N.truce} years.${fr.length ? ` Their tributaries go free (${fr.map((x) => polityName(state, state.pol[x.id])).join(', ')}), and each thinks ${TIES.freedOp} better of us.` : ''}`;
      }
      const lw = peaceLandWords(world, state, w, other, false);
      if (lw.L.ends.includes(me.id)) return lw.text;
      return `${lw.text} We hand over ${pay(me)} goods now and ${SURRENDER.tribute} a year for ${SURRENDER.years} years. Renown −${lost}; the chiefs’ loyalty −${SURRENDER.chiefs}; a truce of ${N.truce} years.`;
    }
  }
  return ACTIONS[a].desc;
}
// What adding `add` to a fading Bond modifier is worth: in the first year, and over all the years it lasts.
function bondGain(cur, add, cap, k, keep, drop) {
  const a = bondSeries(cur + add, cap, k, keep, drop), b = bondSeries(cur, cap, k, keep, drop);
  return { first: a.first - b.first, sum: a.sum - b.sum };
}

export function politySheet(G, pid) {
  const { world, state } = G;
  const q = state.pol[pid];
  const me = state.pol[state.player];
  const body = [];
  const ns = polityNorse(state, q.id);
  const r = peekRel(state, me.id, q.id);
  body.push(h('div', { class: 'sub' }, `${govLabel(state, q)}${q.mounted ? ' · mounted' : ''}${q.parent ? ` · colony of ${polityName(state, state.pol[q.parent])}` : ''}`));
  { const np = ownedProvinces(state, q.id).length; body.push(row('People', `${fmt(ns.t)} in ${np} province${np === 1 ? '' : 's'}`)); }
  body.push(row('Culture', cultureInfo(state, q.culture).name));
  { const fq = faithOf(state, q); if (fq) body.push(row('Faith', faithLine(fq))); }
  if (q.id !== me.id && q.alive) { const fn = faithNote(state, me, q); if (fn) body.push(h('div', { class: 'sub note' }, fn)); }
  for (const d of devLines(state, q)) body.push(d);
  if (q.id !== me.id && q.type !== 'lifeline') for (const e of opinionBlock(G, q)) body.push(e);
  if (q.smiths) body.push(row('Smiths', `${q.smiths} — they work iron now`));
  if (q.adapt > 0.05) body.push(row('Shield-breaking tactics', `${Math.round(q.adapt * 100)}%`));
  if (q.cap != null) body.push(h('div', { class: 'acts' }, act('Show on map', world.P[q.cap].name, () => { G.focus(q.cap, Math.max(G.view.cam.s, 0.7)); G.select(q.cap); })));
  if (!q.alive) { body.push(h('div', { class: 'sub', style: 'margin-top:8px' }, 'This people is no more.')); return { title: polityName(state, q), body }; }
  if (q.id === me.id) return { title: polityName(state, q), body };
  if (q.type === 'lifeline') {
    // Greenland: no diplomacy across the ocean, but while the ships run there are dealings to be had
    const L = state.lifeline || { str: 0 }, offers = greenlandOffers(world, state, me.id);
    body.push(h('h3', {}, 'The ships to Greenland'));
    body.push(h('div', { class: 'sub' }, L.str > 0 ? `The lifeline stands at ${Math.round(L.str * 100)}%. Ships still cross in most years, bringing iron for timber. Everything asked of Greenland thins as the lifeline does, and ends for good at the Severance.` : 'No ship has come back from Greenland. The road is closed, and will not open again.'));
    if (offers.length) body.push(h('div', { class: 'acts' }, offers.map((o) => act(`${o.name} · ${o.price} goods`, o.desc, () => G.exec({ type: 'greenland', what: o.what }), o.ok ? null : o.why))));
    else body.push(h('div', { class: 'sub note' }, 'Only the homeland deals with Greenland.'));
    return { title: polityName(state, q), body };
  }
  for (const e of tiesBlock(G, q)) body.push(e);
  for (const e of strengthBlock(G, q)) body.push(e);
  body.push(h('h3', {}, 'Diplomacy'));
  const atWar = isAtWar(state, me.id, q.id);
  const wsc = atWar ? Math.round(atWar.a.includes(me.id) ? atWar.score : -atWar.score) : 0;
  if (atWar) body.push(h('div', { class: 'sub', style: 'color:#8b2e2a' }, `At war since ${atWar.start}. The war stands at ${wsc > 0 ? '+' : ''}${wsc} for us: battles won and lands held raise it. They accept our terms above ${N.peaceScore} (${N.peaceWeary} if they are weary of the war, ${N.peaceSeat} if we hold their chief seat, 0 once we have held it ${DEFEAT.months} months). A chief seat held is lost with the peace, and a people left with no land is no more; if they hold ours for ${DEFEAT.months} months with the war in their favour, they name the peace themselves.`));
  const order = atWar ? ['peace_win', 'peace_white', 'peace_concede'] : ['gift', 'irongift', 'marriage', 'trade', 'ally', 'call', 'condolence', 'covenant', 'covenant_leave', 'tribute_offer', 'tribute_stop', 'tribute_demand', 'war'];
  const acts = [];
  for (const a of order) {
    if (!ACTIONS[a]) continue; // an act this build of the sim does not have
    const c = canDo(world, state, me.id, q.id, a);
    if (!c.ok && a === 'call' && /Only a sworn ally|You lead no war/.test(c.why)) continue;
    if (!c.ok && a === 'tribute_stop' && /You pay them no tribute/.test(c.why)) continue;
    if (!c.ok && a === 'covenant_leave') continue;
    if (a === 'tribute_offer' && r.tribute && r.tribute.from === me.id) continue; // already paid: the way out is 'Stop paying tribute'
    if (!c.ok && ['peace_white', 'peace_win', 'peace_concede', 'condolence', 'covenant'].includes(a) && /Not at war|no blood|Only a confederacy/.test(c.why)) continue;
    if (!c.ok && a === 'war' && /Already/.test(c.why)) continue;
    const A = ACTIONS[a];
    const costs = Object.entries(A.cost || {}).map(([k, v]) => (k === 'iron' ? `${v} kg iron` : k === 'prestige' ? `${v} renown` : `${priceOf(state, me, v)} goods`)).join(', ');
    const fn = () => (a === 'war' ? G.confirmWar(q.id) : G.exec({ type: 'diplo', target: q.id, act: a }));
    acts.push(act(`${A.name}${costs ? ' · ' + costs : ''}`, diploTip(G, q, a), fn, c.ok ? null : c.why, a === 'war' ? 'danger' : ''));
  }
  body.push(h('div', { class: 'acts' }, acts));
  body.push(h('div', { class: 'acts' }, ledgerLink(G, q.id, 'peoples')));
  if (q.severedFrom === me.id || q.parent === me.id) body.push(h('div', { class: 'acts' }, act(`Follow the drift: lead ${polityName(state, q)}`, 'Switch to this daughter and play on as them.', () => G.confirm(`Leave ${polityName(state, me)} to the AI and lead ${polityName(state, q)}?`, () => G.exec({ type: 'follow', target: q.id })), q.parent === me.id && q.status === 'colony' ? 'Only once it has drifted free (estranged or severed).' : null)));
  return { title: polityName(state, q), body };
}

export function coloniesSheet(G, openId) {
  const { world, state } = G;
  const me = state.pol[state.player];
  const body = [];
  const mine = Object.values(state.pol).filter((q) => q.alive && q.parent === me.id);
  const former = Object.values(state.pol).filter((q) => q.severedFrom === me.id || (q.history || []).some((x) => x.from === me.id));
  body.push(h('div', { class: 'sub' }, 'Every daughter drifts. Distance, marriage, faith and speech pull them away; voyages, kin, saga-keepers and gifts hold them. In the old story, all four were gone by 1550.'));
  if (me.parent && state.pol[me.parent]) {
    const par = state.pol[me.parent];
    const d = bondDelta(world, state, me, par);
    body.push(h('h3', {}, `Our own Bond to ${polityName(state, par)}`));
    body.push(h('div', { class: 'row', style: 'border:0' }, h('span', {}, `Bond ${Math.round(me.bond)} · ${me.status === 'colony' ? `a bound colony: we pay ${tithePct()}% of our goods a year and join their wars; they join our defence` : me.status}`), h('span', {}, `${d.total >= 0 ? '+' : ''}${d.total.toFixed(1)} / year`)));
    body.push(meter(me.bond, 'red'));
    body.push(h('div', { class: 'acts' }, act('Send no more to their thing', `We become our own people at once: no more ${tithePct()}% of our goods a year, no more of their wars${me.status === 'colony' ? ', and they no longer join our defence when we are attacked' : ''}. Their opinion of us stays at ${N.severOp} or better; every people married into their houses thinks ${CMD.BREAK_KIN} worse of us (${kinCount(state, par.id, me.id)} now). It cannot be undone.`, () => G.confirm(`Break with ${polityName(state, par)}?`, () => G.exec({ type: 'breakaway' }), 'Break with them', 'Not now', true), null, 'danger')));
  }
  if (!mine.length) body.push(h('div', { class: 'sub', style: 'margin-top:8px' }, `No bound colonies. To found one: tap an empty or friendly province within reach and choose “Found a colony” (at least ${COLONY_COST.settlers} settlers, ${priceOf(state, me, COLONY_COST.goods)} goods and ${COLONY_COST.iron} kg iron; for every 100 km of voyage 20 settlers, 2.5 goods and 1 kg more; one sailing in 25 years, and only one household in twenty may go). Settlers come from crowded steadings.`));
  if (mine.length) body.push(h('div', { class: 'sub', style: 'margin-top:6px' }, 'Bond (0–100) is how firmly a daughter still answers to you: 60 or more a bound colony, 35–59 autonomous, under 35 estranged, under 12 it severs.'));
  if (mine.length === 1 && openId == null) openId = mine[0].id;
  for (const c of mine) {
    const d = bondDelta(world, state, c, me);
    const open = openId === c.id;
    body.push(h('button', { class: 'host', onclick: () => G.open('colonies', open ? '-' : c.id) }, h('span', { class: 'sw', style: `background:${c.color}` }), h('span', { class: 'grow' }, polityName(state, c), h('small', {}, `${c.status === 'colony' ? 'bound colony' : c.status} · Bond ${Math.round(c.bond)} · ${d.total >= 0 ? '+' : ''}${d.total.toFixed(1)} a year`), meter(c.bond, 'red')), h('b', {}, open ? '▾' : '▸')));
    if (!open) continue;
    const nm = { distance: 'Distance', culture: 'Intermarriage', faith: 'Faith', language: 'Speech', strength: 'Its own strength', pull: 'Neighbours’ pull', demands: 'Our demands', voyages: 'Summer voyages', kin: 'Kin ties', keepers: 'Saga-keepers', seat: 'Seat at the thing', gifts: 'Gifts', threat: 'Shared threats', memory: 'Our saga-memory' };
    body.push(h('div', { class: 'legend', style: 'font-size:13.5px' }, Object.keys(nm).filter((k) => Math.abs(d[k]) >= 0.05).map((k) => h('span', {}, `${nm[k]} ${d[k] > 0 ? '+' : ''}${d[k].toFixed(1)}`))));
    const voy = bondDelta(world, state, { ...c, bondMods: { ...c.bondMods, voyages: true } }, me).voyages; // what a summer voyage is worth now (a copy: nothing is changed)
    const giftF = Math.min(1, Math.sqrt(3000 / Math.max(3000, polityNorse(state, c.id).t)));
    const gIron = bondGain(c.bondMods.gifts || 0, N.ironGift, 2, giftF, 0.6, 0.1);
    const gKin = bondGain(c.bondMods.kin || 0, N.kinStep, 2, 0.6, 1, 0.15);
    const gDem = bondGain(c.bondMods.demands || 0, N.demandBond, Infinity, 1, 0.5, 0.2);
    const KS = CMD.KEEPERS_SENT || { goods: 15, saga: 3 }, kGoods = priceOf(state, me, KS.goods); // commands.js colonyAct 'keepers'
    const take = Math.round(Math.max(0, Math.min(c.goods, Math.max(N.demandMin, c.goods * N.demandShare)))), takeIron = Math.round(Math.max(0, Math.min(c.iron * N.demandShare, N.demandIronMax)));
    body.push(h('div', { class: 'acts' },
      act(c.bondMods.voyages ? 'Stop the summer voyages' : 'Send a voyage every summer', `${num(voyageMonth(world, c, me), 2)} goods a month (${num(voyageMonth(world, c, me) * 12)} a year); they stop of themselves if our store falls below −20. Bond ${sg(voy)} a year while they sail, counted by the months sailed.`, () => G.exec({ type: 'colonyAct', target: c.id, act: 'voyages' })),
      act(`Send saga-keepers · ${kGoods} goods, ${KS.saga} saga`, `Bond ${sg(N.keepersBond)} a year for ${N.keepersYears} years. Her saga-memory +${N.keepersSaga} at once; her speech drifts ${N.keepersSpeech} a year slower and her faith fuses more slowly (${N.keepersFusion} a year off the count to ${N.fusionAt}). Ours falls ${KS.saga}${CORE.SAGA ? `, and the level it settles toward falls ${num(KS.saga * CORE.SAGA.keep)} for good: those who go do not come back` : ''}.`, () => G.exec({ type: 'colonyAct', target: c.id, act: 'keepers' }), c.bondMods.keepers > state.y ? `Keepers are with them until ${c.bondMods.keepers}.` : me.goods < kGoods || me.saga < KS.saga ? `Needs ${kGoods} goods and ${KS.saga} saga-memory (have ${Math.floor(me.goods)} and ${Math.floor(me.saga)}).` : null),
      act('Send iron · 30 kg', `Bond ${sg(gIron.first)} the first year, fading: about ${sg(gIron.sum)} in all. It adds ${N.ironGift} to her memory of gifts (now ${num(c.bondMods.gifts || 0)}); only 2 count in any one year, and two-fifths of the memory fades each year. Gifts count for less the larger she grows: now ×${num(giftF, 2)}.`, () => G.exec({ type: 'colonyAct', target: c.id, act: 'iron' }), me.iron < 30 ? `Needs 30 kg of iron (have ${Math.round(me.iron)}).` : null),
      act('Marry the lineages · 5 renown', `Kin ties between the houses: Bond ${sg(gKin.first)} the first year, fading over about seven: ${sg(gKin.sum)} in all. Two ties at once are the most that count.`, () => G.exec({ type: 'colonyAct', target: c.id, act: 'kin' }), me.prestige < 5 ? `Needs 5 renown (have ${Math.round(me.prestige)}).` : null),
      act('Give them a seat at the thing', `Bond ${sg(N.seatBond)} a year for as long as it is kept. The chiefs’ loyalty −${N.seatChiefs} at once and −${N.seatChiefsYear} every year after.`, () => G.exec({ type: 'colonyAct', target: c.id, act: 'seat' }), c.bondMods.seat ? 'They already sit at the thing.' : null),
      act('Demand tribute in goods and iron', `They hand over ${take} goods and ${takeIron} kg of iron. Bond ${sg(-gDem.first)} the first year, about ${sg(-gDem.sum)} in all. Once a year.`, () => G.exec({ type: 'colonyAct', target: c.id, act: 'demand' }), c.bondMods.lastDemand === state.y ? 'They have already been pressed this year.' : take < 1 && takeIron < 1 ? 'They have nothing to give.' : null, 'danger'),
      act('Show on map', '', () => { G.focus(c.cap, Math.max(G.view.cam.s, 0.8)); G.select(c.cap); })));
  }
  if (former.length) {
    body.push(h('h3', {}, 'Daughters gone their own way'));
    body.push(h('div', { class: 'list' }, former.map((q) => h('button', { class: 'item', onclick: () => G.open('polity', q.id) }, h('span', { class: 'sw', style: `background:${q.color}` }), h('span', { class: 'grow' }, polityName(state, q), h('small', {}, !q.alive ? 'destroyed' : q.overlord ? `member nation of ${polityName(state, state.pol[q.overlord])}` : `severed ${q.severedYear || ''}`))))));
  }
  return { title: 'Colonies & drift', body };
}

// The key of the religion map: every faith on the map now, under its family. Folded, it shows one line a family.
let keyFolded = null; // null: not chosen yet (folded on a short screen)
function faithKey(G) {
  const { state } = G;
  const fams = religionLegend(state);
  const me = state.pol[state.player];
  const mine = me && me.alive ? faithOf(state, me) : null;
  const short = typeof window !== 'undefined' && window.innerHeight < 500;
  const folded = keyFolded == null ? short : keyFolded;
  const n = fams.reduce((t, f) => t + f.rows.length, 0);
  const tag = (id) => { const t = mine ? tierOfFaiths(mine, id) : null; return t === 'same' ? h('em', {}, ' ours') : t === 'kin' ? h('em', {}, ' kin') : null; };
  const kinFam = (f) => mine && f.rows.some((r) => tierOfFaiths(mine, r[2]) !== 'stranger');
  return h('div', { class: 'fkey' + (folded ? ' folded' : '') },
    h('button', { class: 'act link', onclick: () => { keyFolded = !folded; G.open('modes'); } }, folded ? `Show all ${n} faiths by name` : `Fold the key to its ${fams.length} families`),
    fams.map((f) => h('div', { class: 'fam' },
      h('div', { class: 'fh' }, f.name, folded && kinFam(f) ? h('em', {}, f.rows.some((r) => r[2] === mine) ? ' ours' : ' kin') : null),
      h('div', { class: 'fl' }, f.rows.map(([color, name, id]) => h('span', { title: name }, h('i', { style: `background:${color}` }), folded ? null : name, folded ? null : tag(id)))))),
    mine ? h('div', { class: 'sub note' }, `Ours: ${faithLine(mine)}. “kin” marks a faith that shares a family with it; all others are strangers in faith. A fused faith is listed under the family of the people married into, and is of the Norse family too.`) : null);
}

export function modesSheet(G) {
  const body = [h('div', { class: 'seg', style: 'flex-wrap:wrap' }, MODES.map((m) => h('button', { class: G.mode === m.id ? 'on' : '', style: 'min-width:33%', onclick: () => { G.setMode(m.id); if (window.matchMedia && matchMedia('(orientation: landscape)').matches && m.id !== G.lastModeTap) { G.lastModeTap = m.id; G.close(); G.toast(`${m.name} map. Tap Map again for the key, or to change it.`, 3200); } else { G.lastModeTap = null; G.open('modes'); } } }, m.name)))];
  const lg = G.mode === 'religion' ? [] : legendFor(G.world, G.state, G.mode);
  if (G.mode === 'religion') body.push(faithKey(G));
  if (lg.length) body.push(h('div', { class: 'legend', style: 'margin-top:6px' }, lg.map(([a, b]) => h('span', {}, a.startsWith('#') ? h('i', { style: `background:${a}` }) : h('b', {}, a + ': '), b))));
  body.push(h('h3', {}, 'Display'));
  body.push(h('div', { class: 'acts' }, act(`${G.view.provLabels ? '☑' : '☐'} Province names when zoomed in`, '', () => { G.view.provLabels = !G.view.provLabels; G.view.dirty = true; G.open('modes'); })));
  return { title: 'Map modes', body };
}

export function ledgerSheet(G, tab) {
  const { state } = G;
  const tabs = [['aims', 'Aims'], ['all', 'All'], ['mine', 'Ours'], ['major', 'Great']];
  tab = tab || 'aims';
  if (tab === 'aims') return { title: 'The saga so far', tabs, tab, body: aimsBody(G) };
  const me = state.player;
  let L = state.log.slice().reverse();
  if (tab === 'mine') L = L.filter((l) => l.pid === me || l.vs === me || (l.pid && state.pol[l.pid] && (state.pol[l.pid].parent === me)));
  if (tab === 'major') L = L.filter((l) => l.kind === 'major');
  const body = L.slice(0, 150).map((l) => h('div', { class: 'logline ' + (l.kind === 'major' ? 'major' : '') + (l.prov != null ? ' go' : ''), onclick: l.prov != null ? () => { G.focus(l.prov); G.select(l.prov); } : null }, h('b', {}, l.y), l.text));
  if (!body.length) body.push(h('div', { class: 'sub' }, 'Nothing yet to tell.'));
  return { title: 'The saga so far', tabs, tab, body };
}

// Aims: not victory conditions (there are none) but what a prudent law-speaker would be trying to do in each age.
function aimsBody(G) {
  const { state } = G;
  const p = state.pol[state.player], y = state.y;
  const own = ownedProvinces(state, p.id);
  const rels = Object.keys(state.rel).filter((k) => k.split('|').includes(p.id)).map((k) => state.rel[k]);
  const horses = own.reduce((s, i) => s + state.prov[i].h, 0);
  const pop = own.reduce((s, i) => s + total(state.prov[i].pop), 0);
  const cols = Object.values(state.pol).filter((q) => q.alive && q.parent === p.id);
  const everCol = Object.values(state.pol).some((q) => q.parent === p.id || q.severedFrom === p.id || (q.history || []).some((x) => x.from === p.id));
  const eras = [
    { name: 'Landfall', from: 1000, to: 1120, note: 'Greenland still sends ships with iron. Root yourselves before they stop coming.', aims: [
      ['Raise a járnhof, an iron-smelting hall, on a bog (tap your province → Raise a járnhof)', own.some((i) => state.prov[i].jarn)],
      ['Marry into a neighbouring people (Peoples → a neighbour → Marriage alliance)', rels.some((r) => r.mar >= 1)],
      ['Hold three provinces (tap land beside yours → Settle, or ask kin for land)', own.length >= 3],
      ['Decide the horse-drives, the hrossreka (a card will come, c. 1080–1120)', !!state.flags.hrossreka || !!state.flags.hrossrekaForbidden]] },
    { name: 'The Cutting', from: 1120, to: 1250, note: 'No ship will come again. Iron must come from the bogs, and memory from the keepers.', aims: [
      ['Bring the horse-herd through the hungry years (10 or more left in 1200)', y >= 1200 ? horses >= 10 : null],
      ['Keep iron for the host: 150 kg or more in store (Realm → Iron)', p.iron >= 150],
      ['Reach 5,000 people', pop >= 5000]] },
    { name: 'A people of its own', from: 1250, to: 1350, note: 'Speech, faith and blood are all changing. Decide what to keep.', aims: [
      ['Keep the sagas: saga-memory 60 or more (honour the keepers at the thing)', p.saga >= 60],
      ['Hold eight provinces', own.length >= 8],
      ['Keep the ships: voyage reach 2,500 km (Realm → Ships)', reachBudget(p) >= 2500]] },
    { name: 'The Age of Voyages', from: 1350, to: 1490, note: 'Land-hunger sends the young away. Every daughter will drift; choose which to hold, and which to follow.', aims: [
      ['Found or bless a daughter colony', everCol],
      ['Hold one colony’s Bond at 60 or more (Colonies)', cols.some((c) => c.bond >= 60)],
      ['Or follow the drift: lead a daughter that has broken away', (state.followedDrift || []).length > 0]] },
    { name: 'The Return', from: 1490, to: 1551, note: 'Ships from the east, and the sicknesses of crowded towns. You cannot stop it; you can only meet it.', aims: [
      ['Decide how to meet the fishing fleets: trade, or quarantine', !!state.flags.fleetTrade || !!p.policy.quarantine],
      ['Be known as lost kin (speech 60 or more when the Icelander listens, c. 1520)', !!state.flags.recognized],
      ['Reach 1550 with your people still standing', y >= 1550 && p.alive]] },
  ];
  const body = [h('div', { class: 'sub' }, 'There is no victory in this saga, only what you make of each age. These are the things a prudent law-speaker would be trying to do.')];
  const kNow = Math.max(0, eras.findIndex((e) => y >= e.from && y < e.to));
  for (const e of [eras[kNow], ...eras.slice(kNow + 1), ...eras.slice(0, kNow)]) {
    const now = y >= e.from && y < e.to;
    if (y >= e.to) { const done = e.aims.filter(([, ok]) => ok).length; body.push(h('div', { class: 'goal ' + (done === e.aims.length ? 'ok' : 'no'), style: 'opacity:.75;margin-top:6px' }, `${e.name} (${e.from}–${e.to}): ${done} of ${e.aims.length} done`)); continue; }
    body.push(h('h3', { style: now ? '' : 'color:#6b5d48' }, `${e.name} · ${e.from}–${Math.min(1550, e.to)}${now ? ' · now' : ''}`));
    if (now) body.push(h('div', { class: 'sub' }, e.note));
    for (const [t, ok] of e.aims) body.push(h('div', { class: 'goal ' + (ok === null ? 'todo' : ok ? 'ok' : y >= e.to ? 'no' : 'todo'), style: now ? '' : 'opacity:0.7' }, t));
  }
  return body;
}

export function menuSheet(G) {
  const body = [];
  body.push(h('h3', {}, 'Save'));
  body.push(h('div', { class: 'acts' }, [1, 2, 3].map((k) => { const m = G.slotMeta(k); return act(`Save to slot ${k}`, m ? `Holds: ${m}` : 'Empty', () => G.save(k)); })));
  body.push(h('h3', {}, 'Load'));
  body.push(h('div', { class: 'acts' }, ['auto', 1, 2, 3].map((k) => { const m = G.slotMeta(k); return act(k === 'auto' ? 'Load autosave' : `Load slot ${k}`, m || 'Empty', () => G.load(k), m ? null : 'Empty'); })));
  body.push(h('h3', {}, 'Game'));
  body.push(h('div', { class: 'acts' },
    G.state ? ledgerLink(G) : null,
    G.state && G.state.over ? act('Open the Legacy', 'Your 1550 beside Plate I.', () => G.legacy()) : null,
    act('Show my chief seat on the map', '', () => { const p = G.state.pol[G.state.player]; G.close(); if (p && p.cap != null) { G.view.centerOn(p.cap, 0.55); G.select(p.cap); } }),
    act('How to play', 'A short guide.', () => G.help()),
    act('Copy a bug report', 'The seed and every command you have given, as text to paste into a message: enough to replay this game exactly.', () => G.bugReport()),
    window.__ARTIFACT__ ? null : act('Export save as a file', 'Keep a copy outside the browser.', () => G.exportSave()),
    act('Import a save file', '', () => G.importSave()),
    G.importReport ? act('Bring a game from another device', 'Paste the text of Menu → Copy a bug report from the other device (or from the version inside Claude): the game is played again here from its seed and commands.', () => G.importReport()) : null,
    act('Back to the title', 'Start a new game or scenario.', () => G.confirm('Leave this game? (It is autosaved.)', () => G.toTitle()))));
  if (!G.storePersistent) body.push(h('div', { class: 'sub', style: 'margin-top:8px' }, 'This browser view cannot keep saves between visits.'));
  const off = G.offlineText ? G.offlineText() : '';
  if (off) body.push(h('div', { class: 'sub', style: 'margin-top:8px' }, off));
  body.push(h('div', { class: 'sub', style: 'margin-top:10px' }, 'Native peoples, their dates and every number in this prototype are real-history baselines or proposals, not Vínland canon. Map: Natural Earth (public domain). Type: Cormorant Garamond (SIL OFL). Pictures: public-domain engravings, woodcuts and paintings from Wikimedia Commons (Egedius, Werenskiold, Krohg, Olaus Magnus, de Bry, John White, Bodmer and others), tinted for the game, and six scenes drawn for it.'));
  return { title: 'Menu', body };
}

// The help's two entries on faith (what it does; how it changes), with the figures of sim/faith.js as they stand (FAITH: tiers, weight, scope, centre).
function faithHelp() {
  const F = FAITH, w = F.weight, fams = Object.keys(FAMILIES).length;
  const head = `Every faith belongs to one of ${fams} families; the key of the Religion map lists them. Another people is of one faith with us, kin in faith (another faith of the same family), or a stranger in faith.`;
  const drift = `No people can be converted: faith changes only by drift. The homeland slips from Norse Christianity to folk Christianity and on to the old gods, which are of the Norse family and not the Latin Christian (Realm → Thing shows the count). A daughter colony goes further and fuses with the faith of the people she marries into. The fused faith is of the Norse family and of theirs: she is kin in faith to her neighbours and to a homeland on the old gods, and of one faith with home no longer. Her Bond falls ${N.bondFused} a year once her faith has fused, ${N.bondFaithAhead} while it has only run ahead of her mother’s.`;
  if (!F.enabled || !w) return [`${head} In this game faith is a name and a colour only: it moves no opinion and no offer.`, drift];
  const zero = (norse) => (F.centre ? F.op[norse ? F.centre.norse : F.centre.native] : 0);
  const op = (norse) => ['same', 'kin', 'stranger'].map((t) => sg((F.op[t] - zero(norse)) * w)).join(', ');
  const pts = (k) => ['same', 'kin', 'stranger'].map((t) => sg(F[k][t] * w * 100)).join(', ');
  return [`${head} In numbers, for one faith, kin and strangers in that order. Added to where opinion settles when one of the two peoples is Norse: ${op(true)}${F.scope === 'all' ? `; between two native peoples: ${op(false)}` : ''}. Points in a hundred on the chance an offer is taken: a marriage ${pts('marriage')}; an alliance ${pts('ally')}; a petition for covenant ${pts('covenant')}.`, drift];
}

export const HELP = [
  ['The pitch', 'You lead Vínland, a tiny Norse colony about to be cut off from Europe forever (the Severance, c. 1120–1200). You survive by marrying into the peoples around you. You send out daughter colonies — which will almost certainly stop being yours. The game ends in 1550, when Castile and the fishing fleets return.'],
  ['War', `War is rare and costly: every 100 men under arms cost ${num(UPKEEP * 100, 2)} goods and ${num(N.ironWear * 100, 2)} kg of iron a month. When it comes, a host musters at your chief seat. Tap a host on the map, then tap where it should go; hosts that meet fight, and a host standing in enemy land besieges it. You can keep up to ${MAX_ARMIES} hosts (Realm → Hosts) — one to guard, one to strike. Peace is made from the enemy’s page: they take your terms once the war score, which runs from −100 to +100, stands above ${N.peaceScore}, and a truce of ${N.truce} years follows. The victor keeps up to three lands it holds, the loser’s chief seat among them, and a people left with no land is no more: guard your seat. An enemy that holds it for ${DEFEAT.months} months, with the war in its favour, names the peace itself.`],
  ['The other peoples', `Every people on the map is its own realm, with its own goods, levy and hosts, led by fixed rules. They marry each other, and kin by marriage do not fight; attack a people and everyone married into it thinks ${TIES.kinAnger} worse of you. The strong take tribute of the weak (a tenth of the payer’s income) and in return join their defence; a people outmatched ${TIES.lordEdge} times over pays, a lesser one refuses and may be attacked for it. Peoples with a stronger, hostile neighbour gather at a friend’s council fire as a league, and then each defends the others. You may do all three: offer or demand tribute, petition a league, marry. Each people’s page lists its ties and the men it can field; Peoples → Ledger gives every rule in numbers.`],
  ['Words', 'The thing: the assembly of free households, which governs. Law-speaker: its elected head. Járnhof: an iron-smelting hall. Knarr: an ocean-going trading ship. Hrossreka: the great horse-drive inland. Skrælings: the old Norse word for the peoples of the land. Bond: how firmly a colony still answers to you. Renown: your standing, spent on marriages. Saga-memory: how well the old speech, law and stories are kept.'],
  ['Time', 'Tap the round button to run or pause time. Tap “speed” to change pace. The game pauses itself when something needs your decision.'],
  ['The map', 'Drag to pan, pinch to zoom. Tap a province for its people, land and actions. Long-press for a quick look. “Map” switches between political, culture, religion, terrain, horses, iron, Bond and trade views.'],
  ['Growing', `Young households gather as settlers each year. Settle land beside your own, or ask a neighbouring people for land: they give it only to kin (a marriage tie and opinion ${N.grantNeed}, ${N.grantStep} more for each province you hold beyond ${N.grantFree}), at most ${N.grantMax} times and ${N.grantYears} years apart, and the asking costs ${N.grantOp} of their opinion. Their people stay and marry in — that is how Vínland grows, and how it changes.`],
  ['What to do first', 'Open Saga → Aims. It lists what a prudent law-speaker would try in each age.'],
  ['Iron', `Raise a járnhof on a bog. Each autumn it smelts iron. Worked Hard, a full bog is spent in about ${bogHardYears()} years; a spent bog left to rest is ${pct(bogRested(30))} full again after 30 years and ${pct(bogRested(60))} after 60. Iron gives your shield-wall its edge: a host fights up to ${N.ironEdge}% better, and the full edge needs ${N.ironPerMan} kg in store for each man (${N.ironMin} kg at the least). It is an edge the native powers will capture and learn.`],
  ['Colonies & drift', `Found colonies far away. A daughter begins at Bond ${N.bondStart} of 100 and, while bound, sends ${tithePct()}% of her goods a year. Her Bond falls each year with distance, marriage, faith and speech; under ${N.bondAuto} she is autonomous, under ${N.bondEstranged} estranged, under ${N.bondSever} she severs. Hold her with voyages, kin, saga-keepers and gifts — the Colonies page gives each its figure — or let her go. When one breaks away you may “follow the drift” and play on as the daughter.`],
  ['Faith', faithHelp()[0]],
  ['How faith changes', faithHelp()[1]],
  ['The end', 'There is no win screen. In 1550 the Legacy compares your world with Plate I — the canonical 1550 — side by side.'],
];
