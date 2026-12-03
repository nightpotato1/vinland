// The Ledger ("the reckoning"): every number of the realm, what feeds it and what it drives.
// Sheet kind 'reckon'; G.open('reckon', arg, tab); tabs realm, estates, goods, war, people, peoples, bond, world.
// It only reads: the breakdowns come from sim/explain.js, which mirrors the sim's own formulas (js/test/ledger.js).
import { h, govLabel } from './panels.js';
import { ESTATES, PTYPE, MONTHS, TERRAIN, SHIP_TRADITIONS } from '../sim/content.js';
import { polityName, fmt, peekRel, polityNorse, ownedProvinces, isAtWar, warsOf, cultureInfo, provName, total, clamp } from '../sim/util.js';
import { UPKEEP, bondDelta, GOV_BY_FUSION } from '../sim/core.js';
import { relationsList, opinionExplain, acceptChance, canDo, ACTIONS, OPINION_DRIFT, CALL, DEMAND, demandAmount, strengthOf, COVENANT } from '../sim/diplo.js';
import { armyCap, MAX_ARMIES, MIN_HOST, SURRENDER, peaceAcceptable, WEARY, ARMS, armsFactor, CALL_SHARE, CALL_GRUDGE, DEFEAT } from '../sim/war.js';
import { reachBudget, SETTLE_COST, COLONY_COST } from '../sim/colonies.js';
import { faithOf, faithName, familyNames, FAITH, faithBetween, TIER_WORDS, DEVELOPMENTS } from '../sim/faith.js';
import { MARRIAGE_STEP_LOY, MARRIAGE_HOLD, BUILD, KEEPERS_SENT, COURT, courtOffers } from '../sim/commands.js';
import { THREAT, WAR_RATE, CONTACT } from '../sim/ai.js';
import { TIES, leagueName } from '../sim/ties.js';
import { norseIn } from '../sim/util.js';
import { warOutlook } from '../sim/outlook.js';
import { K as XK, SAGA as XSAGA, SEAT, isSeat, activeDevsPeek, bondInputs, cultureExplain, devYearsPeek, estatesExplain, goodsPrice, goodsYearExplain, incomeExplain, ironExplain, levyExplain, qualityExplain, settlersExplain } from '../sim/explain.js';

// (imports are kept in the one form tools/bundle.py reads; the namespaces below keep the code that uses them short)
const DP = { CALL };
const FA = { faithOf, faithName, familyNames, FAITH, faithBetween, TIER_WORDS, DEVELOPMENTS };
const CMD = { MARRIAGE_STEP_LOY, MARRIAGE_HOLD, BUILD, KEEPERS_SENT };
const X = { K: XK, SAGA: XSAGA, SEAT, isSeat, activeDevsPeek, bondInputs, cultureExplain, devYearsPeek, estatesExplain, goodsPrice, goodsYearExplain, incomeExplain, ironExplain, levyExplain, qualityExplain, settlersExplain };

const K = X.K, SAGA = X.SAGA;
const SENT = CMD.KEEPERS_SENT || { goods: 15, saga: 3 }; // saga-keepers sent to a daughter: the listed price, and the saga-memory that goes with them
const TABS = [['realm', 'Realm'], ['estates', 'Estates'], ['goods', 'Goods'], ['war', 'War'], ['people', 'Folk'], ['peoples', 'Peoples'], ['bond', 'Bond'], ['world', 'World']];
const M = '−'; // a true minus
const num = (v, d = 1) => (v < 0 ? M : '') + Math.abs(v).toFixed(d);
const sg = (v, d = 1) => (v < 0 ? M : '+') + Math.abs(v).toFixed(d);
const mul = (f, d = 2) => '×' + f.toFixed(d);
const pc = (f, d = 0) => (f * 100).toFixed(d) + '%';
const yn = (b) => (b ? 'yes' : 'no');

// A figure: label / value, beneath it the parts (number, label) and what it drives.
const fig = (label, value, ...kids) => h('div', { class: 'lg-fig' }, h('div', { class: 'row' }, h('span', {}, label), h('span', {}, value)), kids.flat(Infinity));
const parts = (rows) => h('div', { class: 'lg-parts' }, rows.filter(Boolean).map(([n, label, off]) => h('div', { class: off ? 'off' : '' }, h('b', {}, n), h('span', {}, label))));
const drives = (...text) => h('div', { class: 'lg-drv' }, h('i', {}, 'drives: '), text);
const note = (...text) => h('div', { class: 'lg-note' }, text);
const head = (t) => h('h3', {}, t);

let scrolledTo = null; // the people last scrolled into view on the Peoples tab (so a re-render does not pull the page back)

export function reckonSheet(G, tab, arg) {
  const { world, state } = G;
  const p = state.pol[state.player];
  tab = TABS.some(([k]) => k === tab) ? tab : 'realm';
  const body = [];
  if (state.inbox && state.inbox.length && G.openEvents) body.push(h('button', { class: 'act lg-back', onclick: () => G.openEvents() }, `Back to the matter before the thing`, h('small', {}, `${state.inbox.length} waiting. The ledger stays as it is.`)));
  if (!p) return { title: 'The ledger', tabs: TABS, tab, body: [note('No people to reckon for.')] };
  try {
    ({ realm: realmTab, estates: estatesTab, goods: goodsTab, war: warTab, people: peopleTab, peoples: peoplesTab, bond: bondTab, world: worldTab })[tab](G, p, body, arg);
  } catch (e) { console.error(e); body.push(note('This page could not be reckoned: ' + (e && e.message ? e.message : e))); }
  if (tab !== 'peoples') scrolledTo = null;
  return { title: `The ledger of ${polityName(state, p)}`, tabs: TABS, tab, body };
}

// ---------------- realm ----------------
function realmTab(G, p, body) {
  const { world, state } = G;
  const ns = polityNorse(state, p.id);
  const own = ownedProvinces(state, p.id);
  const inc = X.incomeExplain(world, state, p);
  body.push(note('Every figure as it stands this month: what feeds it, and what it drives. Each has its own page above.'));
  body.push(fig('Government', govLabel(state, p)));
  { // people by culture
    const by = {};
    for (const i of own) for (const c in state.prov[i].pop) by[c] = (by[c] || 0) + state.prov[i].pop[c];
    const list = Object.entries(by).filter(([, n]) => n >= 1).sort((a, b) => b[1] - a[1]);
    body.push(fig('People', `${fmt(ns.t)} in ${own.length} province${own.length === 1 ? '' : 's'}`,
      parts(list.slice(0, 6).map(([c, n]) => [fmt(n), `${cultureInfo(state, c).name} (${pc(n / (ns.t || 1), n < 0.01 * ns.t ? 1 : 0)})`]).concat(list.length > 6 ? [[fmt(list.slice(6).reduce((s, x) => s + x[1], 0)), `${list.length - 6} other peoples`]] : [])),
      drives(`the land's yield (by the square root of each province's people), the levy (${pc((PTYPE[p.type] || PTYPE.chiefdom).levy)} of them), the cap on men under arms, iron worn away (${K.ironNeedHead} kg a Norse-descended head a year), settlers. ${pc(ns.share)} are Norse-descended.`)));
  }
  const gy = X.goodsYearExplain(world, state, p);
  body.push(fig('Goods', `${num(p.goods, 1)}`,
    parts([[sg(inc.total, 2), `a month from land and upkeep (${sg(inc.total * 12, 1)} a year)`], ...yearRows(G, p, gy)]),
    drives(`everything bought: buildings, gifts, settling, voyages, the price of cards. Never above ${K.goodsMax} or below ${M}${-K.goodsMin}. Below 0 with men under arms, every host loses ${pc(K.unpaidMen)} of its men and ${K.unpaidMorale} of its spirit each month. Above ${gy.store.keep}, ${pc(gy.store.spoil)} of the excess spoils each year${gy.store.seat ? ` (the rule for the people we lead; the others keep ${K.spoilAbove} and lose ${pc(K.spoil)})` : ''}.`)));
  if (gy.store.seat) { // the seat's prices
    const k = gy.store.priceNow, eg = (n) => `${n} → ${X.goodsPrice(state, p, n)}`;
    body.push(fig('Prices in goods', mul(k, 1),
      parts([[mul(gy.store.priceNext, 1), `next January as things stand: they are set once a year from our income before hosts and knarr-yards (now ${sg(gy.gross, 2)} a month), never under ${mul(1, 0)}`], [eg(ACTIONS.gift.cost.goods), 'an exchange of gifts'], CMD.BUILD && CMD.BUILD.jarn ? [eg(CMD.BUILD.jarn.goods), 'a járnhof'] : null, [eg(SETTLE_COST.goods + 3 * Math.min(20, own.length)), 'settling a province beside ours']]),
      drives('every listed price in goods for the people we lead: gifts and envoys, buildings, settling and founding, dealings with Greenland, keepers sent to a colony. The other peoples pay the listed price.')));
  }
  { // renown
    const hs = own.reduce((s, i) => s + state.prov[i].h, 0);
    const fade = -Math.abs(p.prestige) * K.renownFade * Math.sign(p.prestige || 1);
    body.push(fig('Renown', num(p.prestige, 1),
      parts([[sg(fade, 2), `fades ${pc(K.renownFade)} a year`], [sg(K.horseRenown * Math.min(K.horseRenownCap, hs), 2), `a year from ${Math.round(hs)} horses (${K.horseRenown} each, counted up to ${K.horseRenownCap})`]]),
      drives(`what can be asked: a marriage alliance costs ${ACTIONS.marriage.cost.prestige}, condolence ${ACTIONS.condolence.cost.prestige}, mediation at the thing 5, kin ties to a colony 5. A battle won +3, lost ${M}3; a war won +8, lost ${M}8 (${M}${8 + SURRENDER.renown} for the leader who yields); open strife ${M}${K.strifeRenown}. It runs from ${M}50 to 100.`)));
  }
  if (p.norse && p.type !== 'lifeline') {
    const s = X.settlersExplain(world, state, p);
    body.push(fig('Settlers', `${Math.floor(p.settlers)} of at most ${Math.round(s.cap)}`,
      parts([[num(K.settlersBase, 0), 'households that will always wait'], [sg(K.settlersShare * s.norse, 0), `${pc(K.settlersShare)} of ${fmt(s.norse)} Norse-descended people`], [sg(s.next, 0), `expected next year, from ${s.from} province${s.from === 1 ? '' : 's'} where our own are the majority (3% of them where the land is over 60% full, 1% over 10%, else 0.4%)`]]),
      drives(`settling land beside ours (${SETTLE_COST.settlers} settlers or 4% of the people already there, whichever is more, at most 1,200; and ${SETTLE_COST.goods} goods + 3 for each province we hold, up to 20); a colony (${COLONY_COST.settlers} settlers, ${COLONY_COST.goods} goods, ${COLONY_COST.iron} kg of iron, and for a farther shore 10 settlers more for each 50 km of the voyage, 1 good for each 40 km, 1 kg of iron for each 100 km). The pool never passes ${K.settlersMax}. Settlers have left their farms: they are not counted among the people.`)));
  }
  if (p.norse && p.estates) {
    const ls = p.lawspeaker, skill = ls ? ls.skill : 2;
    body.push(fig('Law-speaker', ls ? `${ls.name} of ${ls.house} · skill ${ls.skill} · until ${ls.until}` : 'none (skill counts as 2)',
      drives(`the chance of a new feud each year, ${M}${pc(K.feudSkill, 1)} for each point of skill (now ${M}${pc(K.feudSkill * skill, 1)}); mediation of a feud holds ${pc(Math.min(1, K.mediateBase + K.mediateSkill * skill))} of the time (${pc(K.mediateBase)} + ${pc(K.mediateSkill)} a point); a feud brought before the great thing is settled ${Math.min(K.thingFeudMax, K.thingFeudBase + K.thingFeudSkill * skill)}% of the time. Skill runs 1 to 5; a law-speaker sits ${K.lawTerm} years.`)));
  }
  body.push(head('Iron'));
  const ir = X.ironExplain(world, state, p);
  const men = inc.inField || 100;
  body.push(fig('Iron in store', `${Math.round(p.iron)} kg`,
    parts([[sg(ir.made, 0), `kg expected from next autumn's smelt (last: ${p.lastSmelt || 0})`], ir.norse ? [num(-ir.used, 0), `kg the households will wear away (need ${num(ir.need, 1)}: ${K.ironNeedHead} kg a head; plenty is spent up to four times over, so the store settles near ${ir.years} years’ wear${ir.seat ? ` (${K.ironYears} for the other peoples)` : ''}; never more than 60% of the store)`] : [mul(0.97), 'kept each year (3% rusts or is traded away)'], gy.ship ? [sg(gy.ship.iron, 0), `kg if the Greenland ship comes (${pc(gy.ship.chance)} a year)`] : null, inc.inField ? [num(-K.ironWear * inc.inField * 12, 1), `kg a year worn by ${inc.inField} men under arms (${K.ironWear} kg a man a month)`] : null]),
    drives(`in battle, iron edges are worth ${mul(1 + Math.min(0.3, (p.iron / Math.max(40, men * 1.5)) * 0.3))} for a host of ${men} (at most ${mul(1.3)}, reached at ${Math.round(Math.max(40, men * 1.5))} kg: 1.5 kg a man, never less than 40); swords cost 60 kg, edges for the farms 40 kg, an iron gift ${ACTIONS.irongift.cost.iron} kg.`)));
  if (p.norse && p.type !== 'lifeline') {
    const cover = p.ironCover ?? 1;
    body.push(fig('Iron cover', pc(cover),
      parts([[num(p.ironNeed || 0, 1), 'kg needed a year when last counted (September)'], [pc(ir.coverNext), 'expected next September']]),
      drives(`production ${mul(0.8 + 0.2 * cover)} (0.8 + 0.2 × cover)${inc.worth.iron != null ? `, which is ${sg(inc.worth.iron, 2)} goods a month now` : ''}.`)));
  }
  body.push(fig('Edges on the farms’ tools', num(p.tools || 0, 1),
    parts([[num(-ir.toolWear, 1), `a year: the edges wear away${ir.seat ? ` (${K.toolWear} for the other peoples)` : ''}`], [sg(3, 0), 'each time 40 kg is forged into edges']]),
    drives(`production ${mul(1 + Math.min(0.3, (p.tools || 0) * 0.03))} (3% a point, at most 30%)${inc.worth.tools != null ? `, which is ${sg(inc.worth.tools, 2)} goods a month now` : ''}.`)));
  if (ir.rows.length) {
    body.push(fig('Next autumn’s smelt, hall by hall', `${Math.round(ir.made)} kg`, parts(ir.rows.map((r) => r.rest
      ? [num(0, 0), `${provName(world, state, r.i)}: ${r.jarn ? 'resting' : 'no járnhof'} · bog ${pc(r.bog)}`, true]
      : [num(r.v, 0), `${provName(world, state, r.i)}: ${r.base} × ore ${r.lvl} × bog ${pc(r.bog)} × harvest ${r.inten} × smiths ${r.smithF.toFixed(2)} × coppice ${r.cop} × hands ${r.labour.toFixed(2)} · bog after: ${pc(Math.max(0.02, r.bogNext))}`])),
      note(`Harvest: rest 0, light 0.6, rotation 1.0, hard 1.7. A bog regrows 2% of what is missing each year and loses 0.9% × harvest². Hands: 0.1 + Norse-descended people there / 4000, at most 1.`)));
  }
  if (p.ships) {
    const s = p.ships, w = { coastal: 14, ocean: 10, river: 5, canoe: 5, dugout: 5, kayak: 4, raiding: 8 };
    body.push(head('Ships'));
    body.push(fig('Voyage reach', `${Math.round(reachBudget(p))} km`,
      parts([[num(450, 0), 'km any people can go'], ...Object.keys(w).filter((k) => s[k] >= 0.5).map((k) => [sg(s[k] * w[k], 0), `${SHIP_TRADITIONS[k]} ${Math.round(s[k])} × ${w[k]} km`])]),
      drives(`where a colony can be founded, and the Bond: the best tradition (${Math.round(Math.max(s.ocean || 0, s.coastal || 0, s.river || 0, s.canoe || 0, s.dugout || 0, s.kayak || 0, s.raiding || 0))}) shortens the road to every daughter. The ocean hull loses ${p.policy.knarr ? '0.12' : '0.45'} a year once Greenland's ships stop (0.45, or 0.12 with the knarr-yards kept working at ${K.knarr} goods a month).`)));
  }
}

// yearly flows of goods, as rows for a parts list
function yearRows(G, p, gy) {
  const { state } = G;
  const nm = (id) => polityName(state, state.pol[id]);
  const rows = [];
  for (const t of gy.trade) rows.push([sg(t.g, 1), `a year: trade with ${nm(t.pid)}`]);
  for (const t of gy.tribute) rows.push(t.done ? [num(0, 0), `tribute ${t.pay ? 'to' : 'from'} ${nm(t.pid)}: paid out (${t.amt} a year until ${t.until}; the last was paid this winter)`, true]
    : [sg(t.pay ? -t.amt : t.amt, 0), `a year: tribute ${t.pay ? 'to' : 'from'} ${nm(t.pid)}${t.until ? `, until ${t.until}` : ', with no end set'}${t.canPay ? '' : ` (the payer has no more than ${t.amt} goods: it will lapse, and opinion falls 20)`}`]);
  for (const v of gy.voyages) rows.push([num(-v.month * 12, 1), `a year: summer voyages to ${nm(v.pid)} (${v.month.toFixed(2)} a month)`]);
  for (const c of gy.colonies) rows.push([sg(c.g, 1), `a year: ${pc(K.bondTribute)} of the goods of ${nm(c.pid)}, a bound colony`]);
  if (gy.toParent) rows.push([num(-gy.toParent.g, 1), `a year: ${pc(K.bondTribute)} of our goods to ${nm(gy.toParent.pid)} while we are bound`]);
  if (gy.dues) rows.push([num(-gy.dues.g, 1), `a year: dues to the council fire of ${nm(gy.dues.pid)}, ${pc(COVENANT.dues)} of a year’s income (never more than we have)`]);
  for (const d of gy.duesIn || []) rows.push([sg(d.g, 1), `a year: dues from ${nm(d.pid)}, a member nation (${pc(COVENANT.dues)} of its year’s income)`]);
  if (gy.ship) rows.push([sg(gy.ship.goods, 0), `if the Greenland ship comes (${pc(gy.ship.chance)} a year)`]);
  if (gy.fleet) rows.push([sg(gy.fleet, 0), 'a year: trade with the fishing fleets']);
  if (gy.spoil) rows.push([num(-gy.spoil, 1), `a year: ${pc(gy.store.spoil)} of what is stored above ${gy.store.keep} spoils`]);
  return rows;
}

// ---------------- estates ----------------
function estatesTab(G, p, body) {
  const { world, state } = G;
  const E = X.estatesExplain(world, state, p);
  if (!E) { body.push(note('This people keeps no estates.')); return; }
  const inc = X.incomeExplain(world, state, p);
  const lv = X.levyExplain(state, p);
  const cu = p.norse && p.type !== 'lifeline' ? X.cultureExplain(world, state, p) : null;
  body.push(note(`Four estates. Loyalty and influence both run 0 to 100. Each year loyalty closes ${pc(K.estateDrift)} of its gap to 50; the four influences are shares of 100.`));
  const changes = (p.changes || []).slice(-20).reverse();
  if (changes.length) { const c = changes[0]; body.push(note(h('b', {}, 'Last change: '), `${changeLine(c)} (more at the foot of this page).`)); }
  for (const k in ESTATES) {
    const e = E.est[k]; if (!e) continue;
    body.push(head(ESTATES[k].name));
    const lp = [[sg(e.drift, 2), `a year: ${pc(K.estateDrift)} of the gap to 50`]];
    if (k === 'chiefs') {
      lp.push([sg(E.horses >= K.horseLoyAt ? K.horseLoy : 0, 1), `a year while we keep ${K.horseLoyAt} horses or more (now ${Math.round(E.horses)})`, E.horses < K.horseLoyAt]);
      lp.push([num(-E.seats * K.seatLoy, 1), `a year: ${E.seats} colon${E.seats === 1 ? 'y sits' : 'ies sit'} at the thing (${K.seatLoy} each)`, !E.seats]);
    }
    lp.push([num(e.next, 1), 'next year, if no card or deed touches it']);
    const d = [];
    if (k === 'farmers') d.push(`production ${mul(E.farmersF)} (0.8 + 0.4 × loyalty/100)${inc.worth.farmers != null ? `, which is ${sg(inc.worth.farmers, 2)} goods a month now` : ''}. At 0 it is ${mul(0.8)}, at 100 ${mul(1.2)}.`);
    if (k === 'chiefs') {
      d.push(`the levy ${mul(E.chiefsF)} (0.7 + 0.6 × loyalty/100): it can hold ${Math.round(lv.cap)} men (${Math.round(lv.pop * lv.rate * 0.7)} at loyalty 0, ${Math.round(lv.pop * lv.rate * 1.3)} at 100).`);
      d.push(`the shield-wall: discipline ${E.disc.toFixed(2)} (0.6 + 0.6 × loyalty/100) makes each man worth ${mul(1 + 0.4 * E.disc)} on open ground, woodland and hills (1 + 0.4 × discipline), ${mul(1 + 0.4 * E.disc * 0.6)} elsewhere, less against a foe who has learned to break it.`);
    }
    if (k === 'smiths') d.push(`every smelt ${mul(E.smithsF)} (0.6 + 0.8 × loyalty/100). At 0 it is ${mul(0.6)}, at 100 ${mul(1.4)}.`);
    if (k === 'keepers') {
      if (cu && cu.home) d.push(`saga-memory: its resting level gains 0.4 for each point of their loyalty (now ${sg(e.loy * 0.4, 1)}) and 0.6 for each point of influence (now ${sg(e.inf * 0.6, 1)}); it stands at ${num(cu.saga.target, 1)} and saga-memory (${num(p.saga, 1)}) closes ${pc(K.sagaPull)} of the gap a year. Saga-memory in turn slows the drift of speech, lowers the chance of a feud and holds the daughter colonies: its figures are under Folk. Their influence also slows the drift of faith by 0.003 a point (now ${M}${(0.3 * e.inf / 100).toFixed(2)} a year).`);
      else d.push('nothing by the year in a daughter colony: here saga-memory falls 0.25 a year whatever the keepers think, unless the mother-land sends keepers. Cards still read and change their loyalty.');
    }
    // the people we lead: below one loyalty and above another the estate gives less, or more, a second time (core.SEAT)
    if (E.seat && X.SEAT && X.SEAT[k] && !(k === 'keepers' && !(cu && cu.home))) {
      const S = X.SEAT, [lo, hi] = S[k], now = E.edge[k], none = k === 'keepers' ? 0 : 1;
      const f = (v) => (k === 'keepers' ? `${sg(v, 1)} a year` : mul(v));
      const what = { farmers: 'production again', smiths: 'every smelt again', chiefs: 'the most men we can keep under arms', keepers: 'saga-memory' }[k];
      const tail = k === 'farmers' && inc.worth.farmersEdge != null ? `, which is ${sg(inc.worth.farmersEdge, 2)} goods a month` : k === 'chiefs' ? `: ${Math.round(lv.armyCap)} men` : '';
      d.push(`${what}, because we lead this people: ${f(lo)} while loyalty is below ${S.low}, ${f(hi)} while it is above ${S.high}. Now ${now === none ? `neither (loyalty ${num(e.loy, 1)})` : f(now)}${now === none && k !== 'chiefs' ? '' : tail}.`);
    }
    body.push(fig('Loyalty', num(e.loy, 1), parts(lp), d.map((t) => drives(t))));
    const ip = k === 'chiefs' ? [[sg(K.chiefsInfYear, 2), 'a year: the leading houses gather power'], [num(e.infNext, 1), 'next year, once the four are scaled back to 100']] : [[num(e.infNext, 1), `next year (the chiefs gain ${K.chiefsInfYear}, then the four are scaled back to 100)`]];
    const id = k === 'chiefs' ? `the strongman card (influence above ${K.strongInf} with loyalty below ${K.strongLoy}); the end of the thing (influence ${K.oligInf} or more from ${K.oligFrom}).` : k === 'keepers' ? (cu && cu.home ? 'saga-memory and the drift of faith, as above.' : 'nothing by the year in a daughter colony.') : 'nothing of its own: it is only the share the other estates do not hold.';
    body.push(fig('Influence', num(e.inf, 1), parts(ip), drives(id)));
    if (k === 'chiefs') {
      const S = E.strongman, F = E.feud;
      body.push(fig('A strongman claims the high-seat', S.loy && S.inf && !S.cd && S.after ? 'the card comes this winter' : 'not now',
        parts([[yn(S.loy), `loyalty below ${K.strongLoy} when the winter is reckoned (it will be ${num(e.atThing, 1)})`], [yn(S.inf), `influence above ${K.strongInf} (it will be ${num(e.infNext, 1)})`], [yn(!S.cd), S.cd ? `not again before ${S.cd + 2}: the card last came in ${S.cd - K.strongEvery}` : `none in the last ${K.strongEvery} years`], [yn(S.after), `after ${K.strongAfter}`]])));
      if (E.oligarchy.applies) body.push(fig('The thing gives way to the great houses', (E.oligarchy.inf && E.oligarchy.from) || E.oligarchy.sure ? 'this winter' : 'not yet',
        parts([[yn(E.oligarchy.inf), `the chiefs’ influence ${K.oligInf} or more (it will be ${num(e.infNext, 1)})`], [yn(E.oligarchy.from), `the year ${K.oligFrom} or later (in ${K.oligSure} it happens whatever their influence)`]])));
      body.push(fig('Chance of a new feud', F.can && !F.full ? `${pc(F.chance, 1)} a year` : F.full ? `none: ${K.feudMax} feuds already run` : 'none: fewer than two houses',
        parts([...F.parts.map(([v, key]) => [sg(v * 100, 1) + '%', ({ base: 'the default order', chiefs: `the chiefs’ loyalty: (50 ${M} ${num(e.loy, 1)}) / ${K.feudLoy}`, lawspeaker: `the law-speaker’s skill ${F.ls} × ${pc(K.feudSkill, 1)}`, peace: 'the Great Law keeps the peace', saga: `saga-memory, the law remembered: (${SAGA.mid} ${M} ${num(p.saga || 0, 1)}) × ${pc(SAGA.feud, 2)}${SAGA.feudMax ? `, never more than ${pc(SAGA.feudMax, 1)} either way; only for the people we lead` : ''}` })[key] || key + ' (unnamed part)', !v]), [pc(F.chance, 1), `a year in all (never less than ${pc(K.feudMin)})`]]),
        note(`A feud grows ${K.feudGrow} a year from 1; at ${K.feudStrife} it becomes open strife: every province loses ${pc(K.strifePop, 1)} of its people, renown ${M}${K.strifeRenown}, chiefs ${M}${K.strifeChiefs}, farmers ${M}${K.strifeFarmers}.`)));
      for (const f of p.feuds || []) body.push(fig(`Feud: ${f.a} against ${f.b}`, `${num(f.int, 2)} of ${K.feudStrife}`, parts([[String(Math.max(0, Math.ceil((K.feudStrife - f.int) / K.feudGrow))), `years to open strife if nothing is done (since ${f.since})`]])));
    }
  }
  body.push(head('What moves loyalty besides the cards'));
  body.push(parts([
    [sg(8, 0), 'smiths: a járnhof raised'],
    [num(-10, 0), `chiefs: a colony given a seat at the thing (then ${M}${K.seatLoy} a year)`],
    [num(-8, 0), 'chiefs: war declared on allies or kin by marriage'],
    [num(-SURRENDER.chiefs, 0), 'chiefs: a war ended by yielding'],
    [num(-K.emptyPeaceChiefs, 0), `chiefs: a war we began, ended in a white peace (and renown ${M}${K.emptyPeaceRenown})`],
    [num(-5, 0), 'smiths: a smith carried off after a lost battle (35% of battles lost to a people who are not Norse)'],
    [`${M}${K.strifeChiefs} / ${M}${K.strifeFarmers}`, 'chiefs / farmers: a feud become open strife'],
    CMD.MARRIAGE_STEP_LOY != null ? [num(-CMD.MARRIAGE_STEP_LOY, 0), `each step the marriage custom is changed: keepers when it is opened, farmers when it is closed${CMD.MARRIAGE_HOLD != null ? ` (and it then stands ${CMD.MARRIAGE_HOLD} years)` : ''}`] : null,
  ]));
  if (isSeat(state, p)) body.push(note(`A long war wears on them: at war-weariness ${WEARY.farmers} or more the farmers lose ${WEARY.loss} loyalty a month, at ${WEARY.chiefs} or more the chiefs too (ours is ${num(p.exhaustion || 0, 1)}; it rises ${K.wearyWar} for each month of each war and falls ${K.wearyPeace} a month at peace).`));
  const court = courtOffers(state, p.id);
  if (court.length) {
    body.push(head('Courting an estate'));
    body.push(parts(court.map((o) => [o.ok ? sg(COURT.gain, 0) : M, `${o.name}: ${o.desc}${o.ok ? '' : ` Not now: ${o.why}`}`, !o.ok])), note('Done from Realm, under the thing. Each is written among the recent changes below.'));
  }
  body.push(head('Recent changes'));
  if (!changes.length) body.push(note('None recorded yet. Changes made by cards and deeds are listed here as they happen, newest first.'));
  else body.push(h('div', { class: 'lg-log' }, changes.map((c) => h('div', {}, changeLine(c)))));
}
function changeLine(c) {
  const d = typeof c.d === 'number' ? sg(c.d, Math.abs(c.d % 1) > 0.04 ? 1 : 0) : String(c.d ?? '');
  return `${c.m != null && MONTHS[c.m] ? MONTHS[c.m] + ' ' : ''}${c.y ?? ''} · ${c.src || 'a deed'}: ${c.what || 'a figure'} ${d}${c.to != null ? `, now ${typeof c.to === 'number' ? num(c.to, Math.abs(c.to % 1) > 0.04 ? 1 : 0) : c.to}` : ''}`;
}

// ---------------- goods ----------------
function goodsTab(G, p, body) {
  const { world, state } = G;
  const inc = X.incomeExplain(world, state, p);
  const gy = X.goodsYearExplain(world, state, p);
  body.push(fig('Goods in store', num(p.goods, 1), parts([[sg(inc.total, 2), 'a month'], [sg(inc.total * 12, 1), 'a year from the months alone']])));
  body.push(head('Each month'));
  const pv = inc.provs.slice().sort((a, b) => b.v - a.v);
  const rows = pv.slice(0, 10).map((r) => (r.occ ? [num(0, 2), `${provName(world, state, r.i)}: held by ${polityName(state, state.pol[r.occ])}, it yields nothing`, true] : [num(r.v, 2), `${provName(world, state, r.i)}: ${fmt(r.pop)} people, trade ${r.trade.toFixed(2)}${r.dev ? `, improvements ${r.dev}` : ''}`]));
  if (pv.length > 10) rows.push([num(pv.slice(10).reduce((s, r) => s + r.v, 0), 2), `${pv.length - 10} lesser provinces`]);
  const st = Object.fromEntries(inc.steps.map((s) => [s.key, s]));
  body.push(fig('The land’s yield', num(st.land.g, 2), parts(rows), note('Each province: 0.02 × √people × (1 + 0.3 × its trade value) × (1 + 0.1 × improvements). A province held by an enemy yields nothing.')));
  const w = (k) => (inc.worth[k] != null ? ` · worth ${sg(inc.worth[k], 2)} a month` : '');
  const off = ' · not in force';
  const line = (s, n, label) => [n, `${label}${s.on ? w(s.key) : off} → ${num(s.g, 2)}`, !s.on];
  const farm = p.estates ? p.estates.farmers.loy : null;
  body.push(fig('From yield to income', `${sg(inc.total, 2)} a month`, parts([
    [num(st.land.g, 2), 'the land’s yield'],
    line(st.tools, mul(st.tools.f), `iron edges on the farms’ tools (${num(p.tools || 0, 1)} × 3%, at most 30%)`),
    line(st.farmers, mul(st.farmers.f), farm != null ? `the free farmers’ loyalty ${num(farm, 1)} (0.8 + 0.4 × loyalty/100${st.farmers.edge !== 1 ? `, and ${mul(st.farmers.edge)} more because it is ${st.farmers.edge < 1 ? `below ${X.SEAT.low}` : `above ${X.SEAT.high}`}` : ''})` : 'no estates'),
    line(st.lifeline, sg(st.lifeline.f, 2), `timber for Greenland (0.3 × the lifeline’s strength ${pc(state.lifeline.str)})`),
    line(st.quarantine, mul(st.quarantine.f), 'quarantine of the strangers’ landings'),
    line(st.iron, mul(st.iron.f), `iron cover ${pc(p.ironCover ?? 1)} (0.8 + 0.2 × cover)`),
    [mul(0.8), `and to the power 0.6: a wide realm is not richer in step with its size (${num(st.curve.f, 2)} → ${num(st.curve.g, 2)})`],
    st.wide && st.wide.seat ? line(st.wide, num(-st.wide.f, 2), `holding a wide realm together: ${st.wide.held} provinces, ${st.wide.over} beyond ${X.SEAT.wide}, at ${X.SEAT.widePrice} goods a year each (only the people we lead pay it)`) : null,
    line(st.upkeep, num(-st.upkeep.f, 2), `${inc.inField} men under arms × ${UPKEEP} goods a man`),
    line(st.knarr, num(-st.knarr.f, 2), 'the knarr-yards kept working'),
    [sg(inc.total, 2), 'income a month'],
  ]), note(`Because of the power 0.6, a tenth more yield brings about 6% more income. The sim's own figure for last month: ${sg(inc.stored || 0, 2)}.`)));
  body.push(head('By the year'));
  const yr = yearRows(G, p, gy);
  let net = inc.total * 12;
  for (const t of gy.trade) net += t.g;
  for (const t of gy.tribute) if (!t.done && t.canPay) net += t.pay ? -t.amt : t.amt;
  for (const v of gy.voyages) net -= v.month * 12;
  for (const c of gy.colonies) net += c.g;
  if (gy.toParent) net -= gy.toParent.g;
  if (gy.dues) net -= gy.dues.g;
  for (const d of gy.duesIn || []) net += d.g;
  net += gy.fleet - gy.spoil;
  body.push(fig('A year as things stand', sg(net, 1), parts([[sg(inc.total * 12, 1), 'twelve months of income'], ...yr, [sg(net, 1), `net${gy.ship ? ' (the Greenland ship not counted)' : ''}`]]),
    note(`Trade is worth 2 + √(both peoples / 5000) goods a year to each side, at most 6. Tribute is paid each winter while the payer has more than the sum; if not, it lapses and opinion falls 20. A voyage costs ${K.voyBase} + distance / ${Math.round(1 / K.voyPerKm)} km goods a month and stops by itself if our goods fall below ${M}${-K.voyStop}.`)));
  if (!yr.length) body.push(note('No trade, tribute, voyages or bound colonies yet: nothing moves by the year but the months.'));
}

// ---------------- war ----------------
function warTab(G, p, body) {
  const { world, state } = G;
  const lv = X.levyExplain(state, p);
  const type = (PTYPE[p.type] || PTYPE.chiefdom);
  body.push(fig('The levy: men who can be called', `${Math.floor(p.manpower)} of ${Math.round(lv.cap)}`,
    parts([[fmt(lv.pop), 'people'], [mul(lv.rate), `the levy rate of a ${type.name.toLowerCase()}`], [mul(lv.f), lv.byChiefs ? `the chiefs’ loyalty ${num(p.estates.chiefs.loy, 1)} (0.7 + 0.6 × loyalty/100)` : 'their faith’s developments'], [num(lv.cap, 0), 'the most the levy can hold'], [sg(lv.recover, 1), `men a month come back (a ${K.recoverMonths}th of the cap: ten years from nothing)`], p.manpower > lv.cap + 0.5 ? [num(lv.cap - p.manpower, 0), 'over the cap (men sent home, or the cap has fallen): cut to the cap next month'] : null]),
    drives(`how many can be mustered now: ${lv.canRaise} (the levy, or the room left under arms, whichever is less; a host needs ${MIN_HOST}). A host sent home returns four men in five to the levy.`)));
  body.push(fig('Men under arms', `${lv.field} of at most ${Math.round(lv.armyCap)}`,
    parts(lv.european ? [[num(2500, 0), 'a European crown']] : [[num(lv.armyBase, 0), 'any people'], [sg(lv.armyRaw - lv.armyBase, 0), `${lv.armyPer} × √${fmt(lv.pop)} people`],
      X.SEAT && X.isSeat(state, p) ? [mul(lv.armyEdge), `the chiefs’ loyalty ${num(p.estates ? p.estates.chiefs.loy : 50, 1)}: ${mul(X.SEAT.chiefs[0])} below ${X.SEAT.low}, ${mul(X.SEAT.chiefs[1])} above ${X.SEAT.high} (only for the people we lead)`, lv.armyEdge === 1] : null]),
    drives(`upkeep and the wear of iron below. No more than ${MAX_ARMIES} hosts at once.`)));
  body.push(fig('Upkeep', `${num(lv.field * UPKEEP, 2)} goods a month`,
    parts([[num(UPKEEP, 3), `goods a man a month (100 men: ${num(100 * UPKEEP, 1)} a month, ${num(1200 * UPKEEP, 1)} a year)`], [num(K.ironWear, 3), `kg of iron a man a month (now ${num(lv.field * K.ironWear, 2)})`]]),
    drives(`income: it is taken after everything else. With goods below 0 each host loses ${pc(K.unpaidMen)} of its men and ${K.unpaidMorale} of its spirit a month, and a host under 10 men goes home.`)));
  const wars = warsOf(state, p.id);
  body.push(fig('War-weariness', num(p.exhaustion || 0, 1),
    parts([[sg(K.wearyWar * wars.length, 2), `a month: ${K.wearyWar} for each war we are in (now ${wars.length})`, !wars.length], [num(-K.wearyPeace, 1), 'a month at peace', !!wars.length]]),
    drives(`the loyalty of our estates in a long war, because we lead this people: at ${WEARY.farmers} or more the farmers lose ${WEARY.loss} loyalty each month of war, at ${WEARY.chiefs} or more the chiefs as well (now: ${(p.exhaustion || 0) >= WEARY.chiefs ? 'both' : (p.exhaustion || 0) >= WEARY.farmers ? 'the farmers' : 'neither'}${wars.length ? '' : ', and we are at peace'}). At ${K.wearyWar} a month that is ${Math.ceil(WEARY.farmers / K.wearyWar)} months of war for the farmers, ${Math.ceil(WEARY.chiefs / K.wearyWar)} for the chiefs.`),
    drives(`for the others, more: a people under its own chiefs seeks peace above 45, takes any terms above 70, and starts no war above 20 (it sheds ${K.wearyPeaceAi} a year at peace; after 18 months of war it also looks for peace 35 years in 100). Theirs is listed with each war below.`)));
  if (wars.some((w) => w.calledIn && Object.values(w.calledIn).includes(p.id))) body.push(note(`Allies who answered our call to arms came for a share: ${pc(CALL_SHARE)} of the goods a peace brings us goes to them (divided among them), and if the war ends with nothing won each thinks ${CALL_GRUDGE} the worse of us.`));
  for (const w of wars) {
    const mine = w.a.includes(p.id), sc = mine ? w.score : -w.score;
    const foe = state.pol[(mine ? w.d : w.a)[0]];
    const ex = foe ? foe.exhaustion || 0 : 0, mo = w.months || 0;
    const side = mine ? 'attacker' : 'defender', lead = w.a[0] === p.id || w.d[0] === p.id;
    const began = w.a[0] === p.id, leader = (mine ? w.a : w.d)[0], allyLed = !lead && leader != null && !!peekRel(state, p.id, leader).ally;
    let white = false, terms = false;
    try { white = peaceAcceptable(state, w, p.id, 'white'); terms = peaceAcceptable(state, w, p.id, side); } catch (e) { /* a war with no one left on the other side */ }
    body.push(fig(w.name, `score ${sg(sc, 0)}`,
      parts([[String(mo), `months of war (since ${w.start})`], [num(ex, 0), `the weariness of ${foe ? polityName(state, foe) : 'the enemy'}`], [sg(0.15 * ((mine ? w.occA : w.occD) || 0) - 0.15 * ((mine ? w.occD : w.occA) || 0), 2), `score a month from lands held (0.15 each: we hold ${(mine ? w.occA : w.occD) || 0}, they hold ${(mine ? w.occD : w.occA) || 0}); a battle won moves it 8, a land taken 6, a chief seat 16; it fades 0.5% a month`]]),
      note(`Would they take a white peace today: ${yn(white && !(began && (mo < K.emptyPeaceMonths || Math.round(w.score) < 0)))}. Our terms: ${yn(terms)}.${lead ? '' : ` (Only the leader of a side can make terms; we can only go home, with a truce of 5 years${allyLed ? `, and since a sworn ally leads this war the alliance ends, their opinion falls ${K.oathOpinion} and our renown ${K.oathRenown}` : ''}.)`}${began ? ` We began this war: it cannot end in a white peace before it has run ${K.emptyPeaceMonths} months and stands at 0 or better for us, and ending it so costs ${K.emptyPeaceRenown} renown and ${K.emptyPeaceChiefs} of the chiefs’ loyalty.` : ''} A white peace is taken after 6 months if the score is above ${M}15 for us, or their weariness is above 30, or the war has run more than 60 months; a people that attacked us takes none in its first 12 months unless its weariness has reached 30; a European crown takes one only at a score above 20 for us. Our terms are taken at a score above 35, or above 15 with their weariness above 40, or above 10 while we hold their chief seat, or above 0 once we have held it ${DEFEAT.months} months.`)));
  }
  body.push(note(`Who yields a war we are in: hands over a third of their goods (at least ${SURRENDER.min}, if they have it), pays ${SURRENDER.tribute} goods a year for ${SURRENDER.years} years, loses up to three provinces the victor holds, renown ${M}${8 + SURRENDER.renown}, chiefs’ loyalty ${M}${SURRENDER.chiefs}. A truce of 10 years follows any peace.`));
  body.push(note(`Defeat. The chief seat is among the lands a victor may keep, if it holds it. A people that loses its seat and has other land gathers at its largest; a people left with no land is no more: all its goods go to whoever took the seat, and every people that bordered it thinks ${DEFEAT.dread} worse of them. If an enemy holds our chief seat for ${DEFEAT.months} months and the war stands in its favour at the winter reckoning, it names the peace itself; we may do the same to them. (This holds in wars we are in. Among themselves the other peoples never take a chief seat.)`));
  // the worth of a man
  const at = p.cap != null ? p.cap : ownedProvinces(state, p.id)[0];
  if (at != null) {
    const men = lv.field || Math.max(MIN_HOST, lv.canRaise) || 100;
    const q = X.qualityExplain(world, state, p, at, null, true, men, 1);
    body.push(head('The worth of a man'));
    body.push(fig(`At ${provName(world, state, at)}, ${TERRAIN[q.terrain].name.toLowerCase()}`, mul(q.q),
      parts(q.notes.map((n) => [mul(n.f), noteWords(p, n.text, men)])),
      note(`For a host of ${men} with whole spirit, against a foe who has not learned our ways. A host's strength is its men × this; each side's is then thrown between 75% and 125%. The loser loses 25 to 50% of his men and 0.3 of spirit, the winner 8 to 26%.`)));
    const learned = Object.values(state.pol).filter((x) => x.alive && x.id !== p.id && (x.adapt || 0) > 0.02).sort((a, b) => b.adapt - a.adapt).slice(0, 6);
    if (learned.length && p.norse && p.type !== 'raiders') body.push(fig('Against those who have fought the shield-wall', '', parts(learned.map((x) => [mul(X.qualityExplain(world, state, p, at, x, true, men, 1).q), `${polityName(state, x)}: they have learned ${pc(x.adapt)} of it (at most 60%; +5% each time they beat Norse men, +3.5% each time they lose to them)`]))));
  }
  const hosts = p.armies || [];
  if (hosts.length) {
    body.push(head('Hosts'));
    for (const a of hosts) body.push(fig(a.name || 'A host', `${a.men} men`, parts([[num(a.morale, 2), 'spirit (0.3 to 1; +0.02 a month at rest, +0.04 on the march; a battle won +0.05, lost −0.3)'], [num(a.men * UPKEEP, 2), 'goods a month'], ['at', `${world.P[a.loc] ? provName(world, state, a.loc) : '?'}${a.path && a.path.length ? `, on the march to ${provName(world, state, a.path[a.path.length - 1])}` : ''}`]])));
  }
}
function noteWords(p, text, men) {
  if (text === 'iron edges') return `iron edges: ${Math.round(p.iron)} kg for ${men} men (full at ${Math.round(Math.max(40, men * 1.5))} kg; at most ×1.30)`;
  if (text === 'heirloom swords and mail') return `heirloom swords (${p.swords.length} × 4%, at most 15%) and mail (${p.mail || 0} × 2%, at most 10%)`;
  if (text.startsWith('the shield-wall')) return `${text}: 1 + 0.4 × discipline ${p.estates ? (0.6 + 0.6 * p.estates.chiefs.loy / 100).toFixed(2) : '0.80'} (from the chiefs’ loyalty)`;
  if (text === 'high spirits' || text === 'shaken men') return 'the host’s spirit';
  return text;
}

// ---------------- people (our own folk: faith, speech, memory) ----------------
// Who lives in the realm: every people by number and share, our own against the others, and the same land by land.
// Several rules count only "our own people" (the Norse-descended): the households a sailing may take, the iron worn
// away, the settlers who gather. This table is where that figure can be read.
function demography(G, p, body) {
  const { world, state } = G;
  const own = ownedProvinces(state, p.id);
  const by = {}; let T = 0, N = 0;
  for (const i of own) { const pop = state.prov[i].pop; for (const c in pop) { by[c] = (by[c] || 0) + pop[c]; T += pop[c]; } N += norseIn(pop); }
  const share = (x) => (T > 0 ? Math.round(100 * x / T) + '%' : '0%');
  const rows = Object.entries(by).filter(([, n]) => n >= 1).sort((a, b) => b[1] - a[1]).map(([c, n]) => [`${fmt(n)} · ${share(n)}`, cultureInfo(state, c).name]);
  body.push(head('Who lives in the realm'));
  body.push(fig('Everyone on our land', fmt(T), parts(rows)));
  body.push(fig('Our own people (Norse-descended)', `${fmt(N)} · ${share(N)}`, parts([[fmt(T - N), 'of other peoples living among us (not counted as ours)'], [fmt(Math.floor(p.settlers || 0)), 'settlers waiting for land (they have left the farms and are not counted either)']]),
    drives('how many may sail to found a daughter people (20 at home for each settler), the iron worn away each year (20 g a head), and how many settlers gather.')));
  if (own.length > 1) body.push(fig('Land by land', `${own.length} lands`, parts(own.slice().sort((a, b) => total(state.prov[b].pop) - total(state.prov[a].pop)).map((i) => { const t = total(state.prov[i].pop); return [fmt(t), `${provName(world, state, i)} · ${t > 0 ? Math.round(100 * norseIn(state.prov[i].pop) / t) : 0}% our own`]; }))));
}

function peopleTab(G, p, body) {
  const { world, state } = G;
  demography(G, p, body);
  if (!p.norse || p.type === 'lifeline') { body.push(note('Faith, speech and saga-memory are reckoned only for the Norse-descended peoples.')); return; }
  const c = X.cultureExplain(world, state, p);
  const fid = FA.faithOf(state, p);
  body.push(fig('Our people', fmt(c.ns.t), parts([[pc(c.vin), 'Vínlandic Norse'], [pc(c.hybrid), 'of mixed lineage'], [pc(c.native), 'of the peoples of the land']]),
    drives('the drift of speech, faith and memory below; the first two shares together are "Norse-descended".')));
  // faith
  body.push(head('Faith'));
  const LAD = ['norse_christian', 'folk_christian', 'old_gods'];
  body.push(fig('Faith', FA.faithName(fid), parts([['family', FA.familyNames(fid) || M], [p.faith >= 3 ? 'fused' : `${p.faith + 1} of 3`, 'on the ladder: ' + LAD.map((x, k) => `${k + 1} ${FA.faithName(x)} (${FA.familyNames(x)})`).join(' → ') + ' → a fusion faith (daughter colonies only)']])));
  const nextAt = p.faith === 0 ? K.faith.folk : p.faith === 1 ? K.faith.old : null;
  const fp = c.home
    ? [[sg(1, 2), 'a year once the lifeline is below 20%', !c.cut], [num(c.faith.parts[1][0], 2), `the keepers’ influence ${num(c.keepers.inf, 1)} × 0.003`, !c.cut], [sg(c.faith.parts[2][0], 2), `the marriage custom (0.15 a step, now ${c.m})`, !c.cut], [sg(c.faith.rate, 2), c.cut ? 'a year in all' : `a year now: the lifeline stands at ${pc(state.lifeline.str)}, so faith does not drift yet`]]
    : [[sg(c.faith.rate, 2), c.faith.on ? 'a year' : p.faith >= 2 ? 'a year: the ladder is climbed' : `a year: the lifeline stands at ${pc(state.lifeline.str)}`]];
  if (nextAt != null && c.faith.rate > 0) fp.push([String(Math.max(0, Math.ceil((nextAt - p.faithP) / c.faith.rate))), `years to ${nextAt} at this rate`]);
  body.push(fig('Drift of faith', `${num(p.faithP || 0, 1)}${nextAt != null ? ` of ${nextAt}` : ''}`, parts(fp),
    drives(`the ladder: at ${K.faith.folk} we become Folk Christian, at ${K.faith.old} the old gods return (the family changes from Latin Christian to Norse: see what that does below).`)));
  if (!c.home) {
    const f = c.fusion;
    const fz = [[sg(f.parts[0][0], 2), `partners: ${pc(c.partnerShare)} of the people are mixed or native × 1.3`], [sg(f.parts[1][0], 2), `${pc(c.mixed)} of the colonists are of mixed lineage × 1.4`], [sg(f.parts[2][0], 2), 'the old gods already kept (0.3)', p.faith < 2], [num(f.parts[3][0], 2), 'keepers sent by the mother-land (0.7)', !c.kept], [sg(f.rate, 2), 'a year in all']];
    if (p.faith < 3 && f.rate > 0) fz.push([String(Math.max(0, Math.ceil((K.faith.fusion - (p.fusionP || 0)) / f.rate))), `years to ${K.faith.fusion} at this rate`]);
    body.push(fig('Drift toward a fusion faith', `${num(p.fusionP || 0, 1)} of ${K.faith.fusion}`, parts(fz),
      drives(p.faith >= 3 ? 'nothing more: the fusion is made.' : `at ${K.faith.fusion} the faith becomes ${FA.faithName(f.into)} (${FA.familyNames(f.into)})${GOV_BY_FUSION[f.into] ? ', and government takes the partner people’s form' : ''}; the Bond then loses 1.5 a year for faith.`)));
  }
  { // what faith does
    const F = FA.FAITH, wgt = F.weight;
    const t = (o) => (o ? `one faith ${sg(o.same * (o === F.op ? wgt : wgt * 100), 0)}, kin in faith ${sg(o.kin * (o === F.op ? wgt : wgt * 100), 0)}, strangers ${sg(o.stranger * (o === F.op ? wgt : wgt * 100), 0)}` : M);
    const known = relationsList(world, state, p.id).map((id) => state.pol[id]);
    const tiers = { same: [], kin: [], stranger: [] };
    for (const q of known) { const fb = FA.faithBetween(state, p, q); if (fb.tier && tiers[fb.tier]) tiers[fb.tier].push(polityName(state, q)); }
    const who = (a) => (a.length ? a.slice(0, 5).join(', ') + (a.length > 5 ? ` and ${a.length - 5} more` : '') : 'none we know');
    body.push(fig('What our faith does', F.enabled && wgt ? `in force, weight ${wgt}` : 'switched off',
      parts([[String(tiers.same.length), `of one faith with us: ${who(tiers.same)}`], [String(tiers.kin.length), `kin in faith (a shared family): ${who(tiers.kin)}`], [String(tiers.stranger.length), `strangers in faith: ${who(tiers.stranger)}`]]),
      drives(`the level opinion drifts toward (${t(F.op)}${F.centre ? `; counted from the "${F.centre.norse}" tier as zero where a Norse people is one side` : ''}); the chance a marriage is taken (${t(F.marriage)} in a hundred), an alliance (${t(F.ally)}), a covenant (${t(F.covenant)}). ${F.scope === 'all' ? 'It counts between all peoples.' : 'It counts only where a Norse people is one side.'}`),
      p.parent ? drives('our Bond: −1.5 a year once we hold a fusion faith, −0.4 while we stand further down the ladder than the mother-land.') : null));
  }
  // speech
  body.push(head('Speech'));
  const LL = { base: 'the years themselves', saga: `saga-memory ${num(p.saga, 1)} × ${SAGA.speech}`, native: `${pc(c.native)} of the people are of the land × ${c.home ? 0.07 : 0.3}`, marriage: `the marriage custom (0.02 a step, now ${c.m})`, hybrid: `${pc(c.hybrid)} are of mixed lineage × 0.55`, keepersSent: 'keepers sent by the mother-land (0.12)' };
  const sp = c.lang.parts.map(([v, k]) => [sg(-v, 3), LL[k], k === 'keepersSent' && !c.kept]);
  sp.push([num(-c.lang.rate, 3), `a year in all${p.langRate != null ? ` (last winter it fell ${num(p.langRate, 3)})` : ''}`]);
  if (c.home && state.y < 1520) sp.push([pc(Math.max(0, p.lang - c.lang.rate * (1520 - state.y)) / 100), 'about where it will stand in 1520 at this rate']);
  body.push(fig(c.home ? 'Speech, against Old Norse' : 'Speech, against the mother-land', `${num(p.lang, 1)}% understood`, parts(sp),
    drives(c.home ? 'how the strangers know us when they come (between 1515 and 1530): at 60 or more, as lost kin (renown +15); at 45, one word in three.' : `our Bond: −1.6 × (100 − speech)/100 a year, now ${num(-1.6 * (100 - p.lang) / 100, 2)}. Below 50 interpreters are needed (a card for the mother-land).`)));
  // saga
  body.push(head('Saga-memory'));
  if (c.home) {
    const SL = { base: 'what any people keeps', loyalty: `the keepers’ loyalty ${num(c.keepers.loy, 1)} × 0.4`, influence: `the keepers’ influence ${num(c.keepers.inf, 1)} × 0.6`, marriage: `the marriage custom (4 a step, now ${c.m})`, natives: `${pc(c.native)} of the people are of the land × 15`, kept: `kept for good: ${pc(SAGA.keep)} of every gain or loss a decision has made (it runs ${num(SAGA.keptMin, 0)} to +${SAGA.keptMax})` };
    const bondMem = clamp((p.saga - SAGA.bondMid) * SAGA.bond, -SAGA.bondMax, SAGA.bondMax);
    const E = X.estatesExplain(world, state, p), fsp = E && E.feud.parts.find(([, k]) => k === 'saga'), feudSaga = fsp ? fsp[0] : null; // the part as the sim reckons it
    body.push(fig('Saga-memory', num(p.saga, 1), parts([...c.saga.parts.map(([v, k]) => [sg(v, 1), SL[k] || k + ' (unnamed part)', k === 'kept' && !v]), [num(c.saga.target, 1), 'the level it rests at'], [sg((c.saga.target - p.saga) * K.sagaPull, 2), `a year: ${pc(K.sagaPull)} of the gap`],
      X.SEAT && X.isSeat(state, p) ? [sg(c.saga.edge, 1), `a year from the keepers’ loyalty ${num(c.keepers.loy, 1)}: ${sg(X.SEAT.keepers[0], 1)} below ${X.SEAT.low}, ${sg(X.SEAT.keepers[1], 1)} above ${X.SEAT.high} (only for the people we lead)`, !c.saga.edge] : null,
      [sg(c.saga.rate, 2), 'this year in all']]),
      drives(`the drift of speech: ${M}${SAGA.speech} a point, now ${num(-p.saga * SAGA.speech, 3)} a year (at 100 it would be ${M}${(100 * SAGA.speech).toFixed(2)}, the whole of the years’ own drift).`),
      SAGA.feud && feudSaga != null ? drives(`the chance of a new feud: ${M}${pc(SAGA.feud, 2)} for each point above ${SAGA.mid}, +${pc(SAGA.feud, 2)} for each point below${SAGA.feudMax ? `, never more than ${pc(SAGA.feudMax, 1)} either way` : ''}; now ${sg(feudSaga * 100, 2)}% a year${SAGA.feudMax && !X.isSeat(state, p) ? ' (it counts only for the people we lead)' : ''}.`) : null,
      SAGA.bond ? drives(`the Bond of every daughter colony: +${SAGA.bond} a year for each point above ${SAGA.bondMid}, ${M}${SAGA.bond} for each point below, never more than ${SAGA.bondMax} either way; now ${sg(bondMem, 2)} a year.`) : null,
      note(`Sending saga-keepers to a colony costs ${SENT.saga} of it and ${X.goodsPrice(state, p, SENT.goods)} goods.`)));
  } else {
    body.push(fig('Saga-memory', num(p.saga, 1), parts([[num(-0.25, 2), 'a year in a daughter colony'], [sg(0.4, 2), 'a year while the mother-land’s keepers are with us', !c.kept], [sg(c.saga.rate, 2), 'a year in all']]),
      drives('nothing by the year in a daughter colony as the rules stand; cards read it.')));
  }
  // marriage custom
  body.push(head('The marriage custom'));
  const m = c.m, names = ['Closed', 'Customary', 'Open'];
  body.push(fig('Intermarriage', names[m] || String(m), parts([
    [num(K.marriageK[m] ?? 0, 3), `marriages a year for each pairing of our people with the people of the land in a province (closed ${K.marriageK[0]}, customary ${K.marriageK[1]}, open ${K.marriageK[2]}); mixed households grow 5% faster`],
    [sg((m - 1) * 10, 0), 'to the level every people of the land drifts toward in its opinion of us (10 a step from customary)'],
    c.home ? [sg(0.15 * m, 2), 'a year to the drift of faith'] : null,
    c.home ? [sg(0.02 * m, 3), 'a year to the drift of speech'] : null,
    c.home ? [num(-4 * m, 0), 'to the level saga-memory rests at'] : null,
  ]), CMD.MARRIAGE_HOLD != null ? note(`Once changed, the custom stands ${CMD.MARRIAGE_HOLD} years${p.policy.marY ? ` (last settled in ${p.policy.marY}: until ${p.policy.marY + CMD.MARRIAGE_HOLD})` : ''}; each step costs the keepers (opening) or the farmers (closing) ${CMD.MARRIAGE_STEP_LOY} loyalty.`) : null));
  // immunity
  body.push(head('Sickness'));
  body.push(fig('Immunity to the crowd-sicknesses', pc(state.vinImmunity ?? 0),
    parts([[mul(1 - (state.vinImmunity ?? 0) * 0.9), 'the deaths of Norse-descended people in an epidemic, against a people with none'], [String(K.immFrom), 'whole until this year'], [String(K.immTo), 'gone by this year (it falls evenly between)']]),
    drives(`who dies when a sickness comes: each month of an epidemic a province loses its severity × this / 6 of each people. A province that has had the sickness is 85% safe after, less 2 points a year. No crowd-sickness runs between 1200 and 1492.`)));
  // horses
  body.push(head('Horses'));
  const own = ownedProvinces(state, p.id);
  const hs = own.reduce((s, i) => s + state.prov[i].h, 0);
  const herds = own.filter((i) => state.prov[i].h >= 0.5).sort((a, b) => state.prov[b].h - state.prov[a].h);
  body.push(fig('Horses in our herds', String(Math.round(hs)), parts(herds.slice(0, 6).map((i) => { const W = world.P[i]; return [String(Math.round(state.prov[i].h)), `${provName(world, state, i)}: room for ${Math.round(25 + (W.res.has('pasture') ? 90 : 0) + W.grass * 150)} (25 + 90 for pasture + 150 × grass)`]; })),
    drives(`renown +${K.horseRenown} a horse a year up to ${K.horseRenownCap} (now ${sg(K.horseRenown * Math.min(K.horseRenownCap, hs), 2)}); the chiefs’ loyalty +${K.horseLoy} a year at ${K.horseLoyAt} or more. A herd grows 7% a year toward its room; in the hungry years 1140 to 1195 the homeland’s herds lose 12% a year (5.5% while a herd-law holds).`)));
}

// ---------------- peoples (the others) ----------------
const OFFERS = [['trade', 'Trade agreement', 5], ['ally', 'Alliance', 40], ['marriage', 'Marriage alliance', -20], ['covenant', 'Covenant', 55]];
function peoplesTab(G, me, body, arg) {
  const { world, state } = G;
  const list = relationsList(world, state, me.id).map((id) => state.pol[id]).sort((a, b) => peekRel(state, me.id, b.id).op - peekRel(state, me.id, a.id).op);
  body.push(note(`Opinion runs −100 to +100. Each winter it closes ${pc(OPINION_DRIFT)} of the gap to the level its parts add up to. Tap a people for the reckoning.`));
  if (!list.length) { body.push(note('We know no other people yet.')); othersDo(body); return; }
  const openAll = !arg && list.length <= 2;
  let target = null;
  for (const q of list) {
    const r = peekRel(state, me.id, q.id);
    const ex = opinionExplain(world, state, me.id, q.id);
    const open = openAll || arg === q.id;
    const btn = h('button', { class: 'host lg-who', onclick: () => G.open('reckon', open && !openAll ? '-' : q.id, 'peoples') },
      h('span', { class: 'sw', style: `background:${q.color}` }),
      h('span', { class: 'grow' }, polityName(state, q), h('small', {}, `opinion ${sg(r.op, 0)} · drifts toward ${sg(ex.parts.total, 0)} · next winter ${sg(ex.next, 1)}`)),
      h('b', {}, open ? '▾' : '▸'));
    body.push(btn);
    if (!open) continue;
    if (arg === q.id) target = btn;
    peopleBlock(G, me, q, r, ex, body);
  }
  othersDo(body);
  if (target && scrolledTo !== arg) {
    scrolledTo = arg;
    try { requestAnimationFrame(() => { try { if (target.isConnected) target.scrollIntoView({ block: 'start' }); } catch (e) { /* not on a page */ } }); } catch (e) { /* headless */ }
  }
}
// What every people but ours does of itself, each winter, in the sim's own numbers (ai.aiYear, natives.tiesYear).
function othersDo(body) {
  const ag = (t) => PTYPE[t].aggr;
  body.push(head('What the other peoples do'));
  body.push(note('Every people but ours is led by these rules, each winter. Each is its own realm with its own goods, levy and hosts; they marry, pay and take tribute, and league together as we may.'));
  body.push(fig('They look for a war', `${pc(WAR_RATE, 1)} × readiness`, parts([
    [`${ag('bands')} to ${ag('mounted')}`, `readiness for war: hunting bands ${ag('bands')}, chiefdoms and confederacies ${ag('chiefdom')}, paramount chiefdoms ${ag('paramount')}, empires ${ag('empire')}, mounted nations ${ag('mounted')}, Norse peoples ${ag('norse')}`],
    ['only if', 'they are at peace and their war-weariness is under 20'],
    ['never on', 'an ally, kin by marriage, a people under truce, their lord or their tributary, a member of their own league, their mother or daughter'],
    ['a grudge', 'opinion below −15, and the other no more than 1.2 times as strong'],
    ['or prey', 'the other under (0.3 + 0.4 × readiness) of their strength, and opinion no better than 10 × readiness'],
    ['leagues', 'a league is weighed as one people; a people whose lord is stronger than the attacker is left alone'],
    [`×${THREAT.times}`, `against a people a player leads, once ${THREAT.grace} years have passed, when no marriage, alliance or truce binds the two`],
  ]), drives('the wars on the map. Each people’s page says under Strength whether it would attack us today, and why.')));
  body.push(fig('They make peace', '', parts([
    ['18 months', 'after that a war leader weighs peace each winter (35%), or at once when war-weariness passes 45'],
    ['+30 / −35', 'the war score at which they demand terms, or yield'],
  ])));
  body.push(fig('They deal with a neighbour', `${pc(CONTACT.rate)} a year`, parts([
    [`above ${CONTACT.trade}`, 'opinion: they agree to trade'],
    [`above ${CONTACT.ally}`, `opinion: they swear an alliance (${pc(CONTACT.allyChance)}, more for one faith)`],
    ['otherwise', 'a quarrel (opinion −8 to −14, worse between warlike peoples) or a kindness (+6)'],
  ])));
  body.push(fig('They marry', `${pc(TIES.wed)} a year`, parts([
    [`${TIES.wedOp}+`, 'opinion: a native people seeks a match with the neighbour it likes best'],
    [pc(TIES.wedBase), 'the chance it is taken at opinion 0; one point more for each point of opinion, more for one faith'],
    [`+${TIES.wedGain}`, 'opinion at once; 8 more to where it settles for each tie; kin do not attack each other; a tie lapses after 40 years'],
    [`+${TIES.kinOfKin} / −${TIES.foeOfKin}`, `the web: each people two peoples are both married into draws them ${TIES.kinOfKin} closer (${TIES.kinCap} at most); being at war with the other’s marriage-kin sets them ${TIES.foeOfKin} apart (${TIES.foeCap} at most)`],
    [`−${TIES.kinAnger}`, 'opinion at once with every people married into a people one attacks'],
  ]), drives('who will not fight whom, and who takes a war ill. This binds us as it binds them.')));
  body.push(fig('The strong take tribute', `${pc(TIES.demand)} × readiness a year`, parts([
    [`×${TIES.askEdge}`, 'they ask only of a neighbour they outmatch this many times over, its sworn friends and league counted; never of kin by marriage, an ally, a people under truce, or a people that already has a lord'],
    [`×${TIES.lordEdge}`, `a people outmatched this many times over pays; one less outmatched refuses (opinion −${TIES.refuseOp}), and ${pc(TIES.refuseWar)} of refusals are answered with war at once`],
    ['a tenth', 'of the payer’s yearly income, 5 goods at the least, each year'],
    ['the lord', 'joins the payer’s defence and makes no war on it; other peoples leave alone a people whose lord is stronger than they are'],
    [`−${TIES.yoke}`, 'where opinion settles between the two while tribute taken by threat is paid; a payer with a grudge (opinion below −15) rises against a lord no more than 1.2 times as strong'],
    [`×${TIES.hold}`, `a people pays only while its lord is at least this many times as strong; under that, ${pc(TIES.shake)} a year that it stops (opinion −${TIES.shakeOp})`],
    ['beaten', `a lord that loses a war loses its tributaries; each thinks ${TIES.freedOp} better of the victor`],
    [`${TIES.askAgain} years`, `before the same people asks tribute of the same neighbour again; none is asked of us in a game’s first ${THREAT.grace} years`],
  ]), drives('lords and tributaries on each people’s page under Ties. We may take a lord (Offer tribute) or be one (Demand tribute).')));
  body.push(fig('The threatened league together', `${pc(TIES.league)} a year`, parts([
    [`×${TIES.threat}`, 'the need: a neighbour this many times as strong as they are, with opinion below 0'],
    [`${TIES.leagueOp}+`, 'opinion with a neighbour of their own culture group or faith, already kin by marriage or a sworn ally, and no weaker than they are: they take a seat at its council fire'],
    ['members', 'no war among them; each joins the defence of every other; 10% of a member’s income goes to the council'],
    [`under ${TIES.leagueLeave}`, 'opinion of the council: a member leaves'],
  ]), drives('leagues from play, beside the Haudenosaunee Confederacy of 1142. We may petition any league for a seat, and leave it.')));
  body.push(fig('Our own daughters', '', parts([
    ['build', 'a járnhof on bog iron, then a coppice; they rest or work the bogs by how full they are'],
    ['settle', 'neighbouring land that is free or given, when they have 100 settlers'],
    ['12% a year', 'they seek a marriage with a native neighbour when their custom allows it'],
    ['25% a year', 'they send gifts to their marriage-kin when they have goods to spare'],
  ])));
}
function peopleBlock(G, me, q, r, ex, body) {
  const { world, state } = G;
  const A = me.id < q.id ? me : q, B = A === me ? q : me; // the order the sim keeps the pair in
  const aggr = (P) => (PTYPE[P.type] || PTYPE.chiefdom).aggr;
  const door = (P) => (P.policy ? (P.policy.marriage - 1) * 10 : 0);
  const L = {
    trade: 'a trade agreement (15)', ally: 'an alliance (25)', marriage: `${r.mar || 0} marriage${r.mar === 1 ? '' : 's'} (8 each, at most 30)`, kin: 'mother and daughter (20)', feud: 'unmourned blood (−30)', culture: 'one culture (15)',
    friction: `neighbours with no tie: −${A.norse || B.norse ? 9 : 16} × (their readiness for war ${aggr(q)} + ours ${aggr(me)})`,
    door: `the marriage custom of the Norse side (10 a step from customary: ${sg(me.norse && !q.norse ? door(me) : door(q), 0)})`, peace: 'one council fire: a member and the head of its league (40)', faith: 'faith (see below)',
    league: `two members of one league (${TIES.leagueMates})`,
    kinweb: `kin we share: ${TIES.kinOfKin} for each people both of us are married into, ${TIES.kinCap} at most${ex.web && ex.web.shared.length ? ` (${ex.web.shared.map((x) => polityName(state, state.pol[x])).join(', ')})` : ''}`,
    foekin: `one of us is at war with the other’s marriage-kin: −${TIES.foeOfKin} for each, −${TIES.foeCap} at most${ex.web && ex.web.foes.length ? ` (${ex.web.foes.map((x) => polityName(state, state.pol[x])).join(', ')})` : ''}`,
    tribute: 'tribute freely given, for as long as it is paid (12)', yoke: `tribute taken by threat, for as long as it is paid (−${TIES.yoke})`,
  };
  const rows = Object.keys(ex.parts).filter((k) => k !== 'total').map((k) => [sg(ex.parts[k], 1), L[k] || k + ' (unnamed part)', !ex.parts[k]]);
  rows.push([sg(ex.parts.total, 1), 'the level it drifts toward'], [sg((ex.parts.total - r.op) * OPINION_DRIFT, 2), `this winter: ${pc(OPINION_DRIFT)} of the gap`], [sg(ex.next, 1), 'next winter, if nothing else touches it']);
  body.push(fig('Their opinion of us', sg(r.op, 1), parts(rows),
    drives(`what they will agree to (below); whether they give us land (a marriage tie and opinion ${Math.min(100, 50 + 2 * Math.max(0, ownedProvinces(state, me.id).length - 6))} or more: 50, and 2 more for each province we hold beyond six); whether they would go to war with us (next).`)));
  let o = null;
  try { o = warOutlook(world, state, me.id, q.id); } catch (e) { o = null; }
  if (o) {
    const af = armsFactor(state, q), seatRule = X.isSeat(state, me);
    body.push(fig('War with them', isAtWar(state, me.id, q.id) ? 'at war' : o.wouldAttack ? 'they may attack us' : 'they will not attack us',
      parts([
        [yn(o.wouldAttack), o.why],
        [String(o.strengthUs), 'our strength as they weigh it'],
        [String(o.strengthThem), 'their own'],
        [pc(o.chanceAYear, 1), `a year that they look for a war at all (their readiness for war ${o.aggr} × 1.4%), and only while at peace with weariness under 20${seatRule ? `; ${THREAT.times} times as often against the people we lead, once a game is ${THREAT.grace} years old` : ''}`],
        [String(o.ourMen), `men we could field today${o.ours.length > 1 ? `, with ${o.ours.length - 1} who would march with us` : ''}`],
        [String(o.theirMen), `men they could field${o.theirs.length > 1 ? `, with ${o.theirs.length - 1} who would join their defence` : ''}`],
        af > 1 ? [mul(af), `Norse blades sold to them (until ${q.armsUntil}): each of their men fights that much better, and they weigh their strength that much higher (${pc(ARMS.edge)} a sale, ${ARMS.max} sales at most, ${ARMS.years} years)`] : null,
      ]),
      note(`They attack a neighbour when its opinion is below ${M}15 and its strength under 1.2 times theirs, or when its strength is under ${(0.3 + 0.4 * o.aggr).toFixed(2)} of theirs and opinion is ${num(10 * o.aggr, 0)} or less; never an ally, kin by marriage, or under a truce. Strength: the levy cap (at most three times the cap on men under arms), × 1.4 mounted, up to × 1.3 for iron (1,000 kg), × 3 a European crown.`)));
  }
  const fb = FA.faithBetween(state, me, q);
  body.push(fig('Standing in faith', fb.tier ? `${FA.TIER_WORDS[fb.tier]} us` : M,
    parts([['ours', `${FA.faithName(fb.fa)} (${FA.familyNames(fb.fa) || M})`], ['theirs', `${FA.faithName(fb.fb)} (${FA.familyNames(fb.fb) || M})`], ['shared', fb.shared.length ? `the ${fb.shared.join(' and the ')} family` : 'no family'], [sg(fb.op, 1), 'to the level opinion drifts toward'], [sg(fb.marriage * 100, 0), 'points in a hundred to a marriage being taken'], [sg(fb.ally * 100, 0), 'to an alliance'], [sg(fb.covenant * 100, 0), 'to a covenant']])));
  const war = isAtWar(state, me.id, q.id);
  const tr = r.tribute;
  const tg = r.trade ? 2 + Math.min(4, Math.sqrt((polPop(state, me.id) + polPop(state, q.id)) / 5000)) : 0;
  body.push(fig('Ties', [war ? 'at war' : null, r.ally ? 'allied' : null, r.trade ? 'trade' : null, r.mar ? `${r.mar} marriage${r.mar > 1 ? 's' : ''}` : null, r.kin ? 'kin' : null, r.feud ? 'blood-feud' : null].filter(Boolean).join(' · ') || 'none',
    parts([
      [yn(r.trade), r.trade ? `trade: ${sg(tg, 1)} goods a year to each side` : 'trade', !r.trade],
      [yn(r.ally), 'alliance: each joins the other’s defence', !r.ally],
      [String(r.mar || 0), r.mar ? `marriages, the last in ${r.marY || '?'}: one tie fades ${40} years after the last (${(r.marY || 0) + 41}); a new one can be asked from ${(r.marY || 0) + 20}` : 'marriages', !r.mar],
      [yn(r.kin), 'kin: mother-land and daughter', !r.kin],
      [yn(r.feud), `blood-feud: no alliance or covenant until condolence is made (${ACTIONS.condolence.cost.goods} goods, ${ACTIONS.condolence.cost.prestige} renown)`, !r.feud],
      [r.truce > state.y ? String(r.truce) : 'no', r.truce > state.y ? 'truce until this year: no war can be declared' : 'truce', !(r.truce > state.y)],
      [tr ? sg(tr.to === me.id ? tr.amt : -tr.amt, 0) : 'no', tr ? `goods a year in tribute, ${tr.to === me.id ? 'paid to us' : 'paid by us'}${tr.until ? ` until ${tr.until}, sworn in a peace` : `, freely given: it can be stopped (opinion ${M}15)`}; if the payer has no more than the sum it lapses and opinion falls ${K.tributeLapse}` : 'tribute', !tr],
      [num(r.gifts || 0, 1), `gifts remembered (0.5 forgotten a year): the next gift of goods is worth ${sg(Math.max(4, 20 - (r.gifts || 0) * 4), 0)} opinion, of iron ${sg(Math.max(6, 25 - Math.round(r.gifts || 0) * 6), 0)}; one gift a year to one people${r.giftY === state.y ? ' (given this year)' : ''}`],
      war ? [sg(war.a.includes(me.id) ? war.score : -war.score, 0), `the score of ${war.name} for us`] : null,
    ])));
  const offers = OFFERS.map(([act, name, need]) => {
    const c = canDo(world, state, me.id, q.id, act);
    const ch = acceptChance(world, state, me.id, q.id, act);
    const has = (act === 'trade' && r.trade) || (act === 'ally' && r.ally);
    const cmp = `needs opinion ${need < 0 ? M + -need : need} or more (now ${sg(r.op, 0)})`;
    if (act === 'covenant' && q.type !== 'confederacy') return [M, `${name}: only a confederacy admits member nations`, true];
    const price = ACTIONS[act].cost || {}, costs = [price.goods ? `${X.goodsPrice(state, me, price.goods)} goods` : null, price.iron ? `${price.iron} kg of iron` : null, price.prestige ? `${price.prestige} renown` : null].filter(Boolean).join(', ');
    return [has ? 'held' : ch == null ? M : pc(ch), `${name}: ${cmp}${costs ? `; costs ${costs}` : ''}${has ? '' : c.ok ? '' : ` · barred: ${c.why}`}`, !has && (!c.ok || !ch)];
  });
  if (ACTIONS.call && DP.CALL) {
    const C = DP.CALL, c = canDo(world, state, me.id, q.id, 'call'), ch = acceptChance(world, state, me.id, q.id, 'call');
    offers.push([c.ok && ch != null ? pc(ch) : M, `Call to arms: an ally can be asked into a war we lead, for ${ACTIONS.call.cost.prestige} renown and ${C.op} opinion whether they come or not; they answer once in ${C.again} years${c.ok ? '' : ` · barred: ${c.why}`}`, !c.ok || !ch]);
  }
  { // tribute demanded of a weaker people
    const sa = strengthOf(state, me.id), sb = strengthOf(state, q.id), c = canDo(world, state, me.id, q.id, 'tribute_demand'), yes = sa >= sb * DEMAND.edge;
    offers.push([c.ok ? yn(yes) : M, `Demand tribute: they yield if our strength (${Math.round(sa)}) is ${DEMAND.edge} times theirs (${Math.round(sb)}); then ${demandAmount(q)} goods a year (${pc(DEMAND.share)} of their year’s income, ${DEMAND.min} at the least) and opinion ${M}25; refused, opinion ${M}15${c.ok ? '' : ` · barred: ${c.why}`}`, !c.ok || !yes]);
  }
  body.push(fig('What they would agree to', '', parts(offers), note(`The chance is that of a yes if asked today: 55% for a marriage, 45% for trade, 60% for an alliance${DP.CALL ? `, ${pc(DP.CALL.base)} for a call to arms (less their weariness, now ${num(q.exhaustion || 0, 0)}, as points in a hundred, and ${pc(DP.CALL.busy)} less if they fight a war of their own)` : ''}; plus opinion/100, plus 10 if we are the stronger (else ${M}5), plus faith, with a throw of ±15. A covenant: 50% + (opinion ${M} 55) + faith.`),
  h('div', { class: 'acts' }, h('button', { class: 'act', onclick: () => G.open('polity', q.id) }, `Deal with ${polityName(state, q)}`, h('small', {}, 'Their page: gifts, offers, war and peace.')))));
}
const polPop = (state, pid) => { let t = 0; for (const pr of state.prov) if (pr.o === pid) t += total(pr.pop); return t; };

// ---------------- bond ----------------
export const BOND_NAMES = { distance: 'distance', culture: 'intermarriage', faith: 'faith', language: 'speech', strength: 'its own strength', pull: 'a great neighbour’s pull', demands: 'our demands', voyages: 'summer voyages', kin: 'kin ties', keepers: 'saga-keepers', seat: 'a seat at the thing', memory: 'the mother-land’s saga-memory', gifts: 'gifts and iron', threat: 'a shared war' };
function bondTab(G, me, body) {
  const { world, state } = G;
  body.push(note(`The Bond runs 0 to 100: ${K.bond.bound} or more a bound colony, ${K.bond.autonomous} to ${K.bond.bound - 1} autonomous, under ${K.bond.autonomous} estranged; under ${K.bond.severed} it severs for good. Each winter it moves by the sum of its parts, and by chance up to ±0.6.`));
  const mine = Object.values(state.pol).filter((q) => q.alive && q.parent === me.id);
  const par = me.parent ? state.pol[me.parent] : null;
  if (par && par.alive) { body.push(head(`Our own Bond to ${polityName(state, par)}`)); bondBlock(G, me, par, body, true); }
  for (const c of mine) { body.push(head(polityName(state, c))); bondBlock(G, c, me, body, false); }
  if (!par && !mine.length) body.push(note('We answer to no mother-land and hold no daughter colony. When a colony is founded its Bond begins at 85.'));
  const gone = Object.values(state.pol).filter((q) => q.severedFrom === me.id);
  if (gone.length) { body.push(head('Daughters gone their own way')); body.push(parts(gone.map((q) => [String(q.severedYear || '?'), `${polityName(state, q)}${q.alive ? '' : ' (no more)'}: severed; opinion was set to at least 30 and they count as kin (+20)`]))); }
}
function bondBlock(G, c, parent, body, ours) {
  const { world, state } = G;
  const d = bondDelta(world, state, c, parent);
  const I = X.bondInputs(world, state, c, parent);
  const mods = I.mods;
  const N = (k) => BOND_NAMES[k];
  const they = ours ? 'our' : 'their', us = ours ? 'their' : 'our';
  const rows = [
    [sg(d.distance, 2), `${N('distance')}: −0.15 × ${num(I.months, 1)} months of sailing (${Math.round(I.dist)} km / 420 × ${num(I.craft, 2)}; the factor is 1.6 − ${us} best ship tradition ${Math.round(I.best)}/100)`],
    [sg(d.culture, 2), `${N('culture')}: −0.3 − 1.1 × the share of ${they} colonists of mixed lineage (${pc(1 - I.vinShare)})`],
    [sg(d.faith, 2), `${N('faith')}: −1.5 with a fusion faith, −0.4 further down the ladder than the mother-land`, !d.faith],
    [sg(d.language, 2), `${N('language')}: −1.6 × (100 − ${num(I.lang, 1)})/100`],
    [sg(d.strength, 2), `${N('strength')}: −1.5 × ${they} people / the mother-land’s (${fmt(I.ns.t)} / ${fmt(I.ppop)}, at most 1)`],
    [sg(d.pull, 2), `${N('pull')}: −(0.8 + opinion/60) of a confederacy, paramount chiefdom, empire or mounted nation on the border that thinks well of the colony (opinion above 25)`, !d.pull],
    [sg(d.demands, 2), `${N('demands')}: remembered ${num(mods.demands || 0, 1)} (each winter it halves and loses 0.2; a demand for tribute adds 6)`, !d.demands],
    [sg(d.voyages, 2), `${N('voyages')}: ${mods.voyages ? 'sailing' : 'not sailing'}; worth 1.2 × (1.75 − ${num(I.craft, 2)}), at least 0.3, counted by the months sailed; costs the mother-land ${num(I.voyMonth, 2)} goods a month (${num(I.voyMonth * 12, 1)} a year)`, !d.voyages],
    [sg(d.kin, 2), `${N('kin')}: 0.6 a tie, at most 1.2 (now ${num(mods.kin || 0, 2)} ties; 0.15 fades a year; a marriage of the lineages costs 5 renown)`, !d.kin],
    [sg(d.keepers, 2), `${N('keepers')}: +1.0 while they stay${mods.keepers > state.y ? ` (until ${mods.keepers})` : ` (20 years for ${X.goodsPrice(state, parent, SENT.goods)} goods and ${SENT.saga} saga-memory)`}`, !d.keepers],
    [sg(d.seat, 2), `${N('seat')}: +0.8 for as long as it is kept (the mother-land’s chiefs −10 at once, −${K.seatLoy} a year)`, !d.seat],
    [sg(d.gifts, 2), `${N('gifts')}: remembered ${num(mods.gifts || 0, 1)} (at most 2 counted, × √(3000 / ${they} people) once they pass 3000; each winter it loses two-fifths and 0.1; 30 kg of iron adds 6, a gift of goods 2)`, !d.gifts],
    d.memory != null ? [sg(d.memory, 2), `${N('memory')}: ${SAGA.bond} for each point above ${SAGA.bondMid} (now ${num(I.parentSaga, 1)}), never more than ${SAGA.bondMax} either way`, !d.memory] : null,
    [sg(d.threat, 2), `${N('threat')}: +2 while both fight on one side`, !d.threat],
    ...Object.keys(d).filter((k) => !(k in BOND_NAMES) && k !== 'total' && k !== 'noise').map((k) => [sg(d[k], 2), k + ' (unnamed part)']),
    [sg(d.total, 2), `a year in all${c.bondLast != null ? ` (last winter, with its chance: ${sg(c.bondLast, 2)})` : ''}`],
  ];
  const to = d.total < 0 ? [K.bond.bound, K.bond.autonomous, K.bond.severed].find((t) => c.bond >= t) : null;
  if (to != null) rows.push([String(Math.ceil((c.bond - to) / -d.total)), `years until it falls below ${to} at this rate`]);
  body.push(fig('Bond', `${num(c.bond ?? 0, 1)} · ${c.status === 'colony' ? 'bound' : c.status || M}`, parts(rows),
    drives(`its standing. Bound (${K.bond.bound}+): ${ours ? 'we send' : 'it sends'} ${pc(K.bondTribute)} of ${ours ? 'our' : 'its'} goods to the mother-land each winter (as its store stands, ${num(Math.max(0, c.goods * K.bondTribute), 1)}${c.lastTribute != null ? `; last winter ${num(c.lastTribute, 1)}` : ''}), ${ours ? 'join' : 'joins'} its wars, and its lands lengthen the mother-land’s reach. Under ${K.bond.severed} it severs: no Bond is kept after that.`)));
}

// ---------------- world (for playtesting) ----------------
function worldTab(G, p, body) {
  const { world, state } = G;
  const live = Object.values(state.pol).filter((q) => q.alive);
  const F = FA.FAITH;
  body.push(note('For playtesting: the state of the world behind the map.'));
  body.push(fig('Date', `${MONTHS[state.m]} ${state.y}`, parts([[String(state.seed), 'seed'], [String(state.rng), 'the dice (one stream for the whole game)'], [String(state.scenario ?? 1000), 'scenario begun'], [String(state.player), 'the seat we hold'], [String(state.nextId), 'next id'], [String((state.inbox || []).length), 'cards waiting']])));
  body.push(fig('Living peoples', String(live.length), parts([[String(live.filter((q) => q.norse).length), 'Norse-descended'], [String(live.filter((q) => q.mounted).length), 'mounted nations'], [String(state.wars.length), 'wars'], [String(state.prov.filter((x) => x.inf > 0).length), 'provinces with an epidemic now'], [String(state.prov.filter((x) => x.o).length), `provinces held, of ${state.prov.length}`]])));
  body.push(fig('The lifeline to Greenland', pc(state.lifeline.str), parts([[String(state.lifeline.lastShip), 'the last ship'], [yn(state.lifeline.noticed), 'the silence has been noticed'], [pc(Math.min(1, state.lifeline.str * K.shipChance)), 'chance of a ship this year']]),
    drives(`timber income (+0.3 × strength a month), iron and goods by ship, the ocean hull (kept at 75 while strength is above 30%), and the drift of faith and speech, which begins below 20%. It is 95% until 1090, falls to 0 by 1200, and each year is thrown between 75% and 125% of that.`)));
  body.push(fig('Norse immunity', pc(state.vinImmunity ?? 0), parts([[mul(1 - (state.vinImmunity ?? 0) * 0.9), 'deaths of Norse-descended people in an epidemic']])));
  const dv = X.devYearsPeek(state);
  const holders = (id) => live.filter((q) => X.activeDevsPeek(state, q).includes(id)).map((q) => polityName(state, q));
  const span = { chaco: `until ${dv.chacoEnd}`, secc: '1200 to 1540', katsina: `from ${dv.katsinaFrom}`, sundance: 'from 1400, for mounted peoples', mide: `from ${dv.mideFrom}` };
  body.push(fig('Developments of faith', F.developments ? 'in force' : 'switched off', parts(Object.keys(FA.DEVELOPMENTS).map((id) => { const hd = F.developments ? holders(id) : []; return [hd.length ? String(hd.length) : M, `${FA.DEVELOPMENTS[id].name} (${span[id]}): ${hd.length ? hd.slice(0, 4).join(', ') + (hd.length > 4 ? ` and ${hd.length - 4} more` : '') : 'touches no one now'}`, !hd.length]; }))));
  body.push(fig('Faith settings', F.enabled ? 'enabled' : 'disabled', parts([[String(F.weight), 'weight (scales every effect)'], [String(F.scope), 'scope'], [yn(F.developments), 'developments'], [`${F.op.same} / ${F.op.kin} / ${F.op.stranger}`, 'opinion: one faith / kin / strangers'], F.centre !== undefined ? [F.centre ? `${F.centre.norse} / ${F.centre.native}` : 'none', 'tier counted as zero (Norse side / native pairs)'] : null, [`${F.marriage.same} / ${F.marriage.kin} / ${F.marriage.stranger}`, 'marriage'], [`${F.ally.same} / ${F.ally.kin} / ${F.ally.stranger}`, 'alliance'], [`${F.covenant.same} / ${F.covenant.kin} / ${F.covenant.stranger}`, 'covenant']])));
  const fl = Object.entries(state.flags || {});
  body.push(fig('Flags', String(fl.length), parts(fl.map(([k, v]) => { const s = typeof v === 'object' ? JSON.stringify(v) : String(v); return [s.length > 14 ? s.slice(0, 13) + '…' : s, k]; }))));
  const mine = Object.entries(p.flags || {});
  if (mine.length) body.push(fig('Our own flags', String(mine.length), parts(mine.map(([k, v]) => [String(typeof v === 'object' ? JSON.stringify(v) : v).slice(0, 14), k]))));
}
