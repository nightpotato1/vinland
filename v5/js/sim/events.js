// Events: fixed (canon, cannot be prevented), default-canon (happen under AI unless the player
// changes them) and saga-style flavour. Text draws on the canon packet; nothing after 1550.
import { CANON_COLONIES, MALE_NAMES, SWORD_NAMES, FEMALE_NAMES } from './content.js';
import { chance, pick, randInt, rand } from './rng.js';
import { total, norseIn, clamp, log, polityName, polityNorse, ownedProvinces, getRel, peekRel, neighborsOfPolity, isNorsePolity, isAtWar, nearPolities, isSeat } from './util.js';
import { homeland, polityPopCached, invalidatePopCache, bordering, bondDelta, UPKEEP, SEAT, VOYAGE, goodsPrice, sagaGain } from './core.js';
import { foundColony, canonSiteFree, COLONY_COST } from './colonies.js';
import { declareWar, ARMS, sellArms, REBIND } from './war.js';
import { warOutlook } from './outlook.js';
import { admitToCovenant, COVENANT, acceptChance } from './diplo.js';
import { TIES, lordOf } from './ties.js';

const P = (ctx) => ctx.p;
const nm = (ctx, pid) => polityName(ctx.state, ctx.state.pol[pid || ctx.p.id]);
const capName = (ctx) => (ctx.p.cap != null ? ctx.world.P[ctx.p.cap].name : 'the steadings');
// Card text and option lists never touch the RNG: names are rolled once, when the card is made (the `roll` hook, run by
// fire) and kept in ev.data. Only `roll` and option effects (`fx`) may call rollHouse / pick / chance.
const rollHouse = (ctx) => (ctx.p.houses && ctx.p.houses.length ? pick(ctx.state, ctx.p.houses).name : 'a leading house');
const house = (ctx) => (ctx.data && ctx.data.house) || 'a leading house';
const needHouse = (ctx) => { if (!ctx.data.house) ctx.data.house = rollHouse(ctx); };
// what the assembly is called under each form of government (only a thing has a law-speaker)
const hasThing = (ctx) => !ctx.p.gov || ctx.p.gov === 'thing' || ctx.p.gov === 'oligarchy';
const moot = (ctx) => (hasThing(ctx) ? 'the thing' : { council: 'the council', towns: 'the town council', headmen: 'the headmen’s council', captains: 'the captains’ council' }[ctx.p.gov] || 'the assembly');
const cap1 = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const feudOf = (ctx) => (ctx.data && ctx.data.feud != null && ctx.p.feuds ? ctx.p.feuds.find((f) => f.id != null && f.id === ctx.data.feud) : null) || null;
const endFeud = (ctx) => { const k = ctx.p.feuds.findIndex((f) => f.id != null && f.id === ctx.data.feud); if (k >= 0) ctx.p.feuds.splice(k, 1); };
// What a card did to the estates and to renown is written down for the Ledger: p.changes, newest last, 40 at most.
// Display only: nothing in the simulation may read it (old saves have none).
const noteChange = (ctx, what, d, to) => {
  if (!d) return;
  const list = ctx.p.changes || (ctx.p.changes = []);
  list.push({ y: ctx.state.y, m: ctx.state.m, src: (ctx.data && ctx.data.title) || ctx.title || 'A matter before the assembly', what, d: Math.round(d) || Math.round(d * 10) / 10, to: Math.round(to) });
  if (list.length > 40) list.splice(0, list.length - 40);
};
const est = (ctx, k, loy, inf = 0) => {
  if (!ctx.p.estates) return;
  const e = ctx.p.estates[k], l0 = e.loy, i0 = e.inf;
  e.loy = clamp(e.loy + loy, 0, 100); e.inf = clamp(e.inf + inf, 0, 100);
  if (e.loy !== l0) { noteChange(ctx, `${k} loyalty`, e.loy - l0, e.loy); ctx.estChanged = true; }
  if (e.inf !== i0) { noteChange(ctx, `${k} influence`, e.inf - i0, e.inf); ctx.estChanged = true; }
};
const allHorses = (ctx) => ownedProvinces(ctx.state, ctx.p.id).reduce((s, i) => s + ctx.state.prov[i].h, 0);

// ---------- the numbers on the cards ----------
// A tip never names a cost or an effect without its number, in the order: what is paid, what is gained, what is risked.
// Figures the sim exports are imported (UPKEEP, COLONY_COST, SEAT, VOYAGE) or asked of its own functions (bondDelta); the rest are copied
// here, once, from the lines named. js/test/ev_cards.js §17 checks the copies against what the sim really does.
export const CARD_NUM = {
  knarr: 0.35, // goods a month for the knarr-yards: core.js economyMonth
  hullFall: 0.45, hullKept: 0.12, // ocean-hull points lost a year without / with the yards: core.js shipsYear (0.45 − 0.33)
  herdLoss: 12, herdFed: 5.5, // % of the homeland herd lost a year in the hungry years: core.js horsesYear (×0.88, ×0.945)
  hungryFrom: 1140, hungryTo: 1195,
  yardsHeld: 25, // years the yards stay open once the thing has chosen to keep them (commands.js policy)
  hrossHold: 45, // the chiefs' loyalty at which a forbidden hrossreka stays forbidden in 1116 (eventsYear)
  threatTimes: 5, // an untied neighbour looks at a human-led people this many times as often: ai.js THREAT.times
  marry: [0.8, 5, 10], // % a year marrying across the fence, by custom: core.js MARRIAGE_K
  door: 10, // the level neighbours' opinion settles at moves this much per step of the custom: diplo.js opinionParts
  speech: 0.02, // speech lost a year per step of the custom: core.js cultureYear
  kin: 20, // opinion level between severed kin: diplo.js opinionParts
  toolYield: 3, toolCap: 30, toolWear: 0.1, // % yield a tool point, its ceiling, points worn away a year (the seat: SEAT.toolWear): core.js economyMonth, ironYear
  curve: 0.6, // goods income = 0.8 × yield^0.6: core.js economyMonth
  quarYield: 0.85, // a quarantine's share of the yield: core.js economyMonth
  sword: 4, swordCap: 15, // % battle strength a lineage blade, and the most blades can give: war.js
  sick: 15, fleetX: 1.5, quarX: 0.4, warnedX: 0.7, fleetGoods: 6, // % of years a sickness lands, and what changes it; goods a year from the fleets: history.js
  voyFar: 0.25, // goods a month, beyond VOYAGE.base, for summer voyages to a daughter with no seat to measure to: sim.js tick
  keeperSpeech: 0.12, keeperSaga: 0.4, // a daughter's speech and saga a year while keepers are with her: core.js cultureYear
  bond0: 85, sever: 12, // the Bond a daughter starts with, and where she breaks free: colonies.js foundColony, core.js bondYear
  strife: { heat: 4, grow: 0.25, renown: 10, chiefs: 12, farmers: 8, dead: 1.5 }, // a feud at heat 4 is open strife: core.js estatesYear
  devYield: 10, devRoom: 8, devMax: 5, // % yield and % room for people a point of development: core.js economyMonth, util.js capacity
  localReach: 2, // lands a sickness kept on the islands can travel: core.js diseaseMonth
  coppice: 30, // % more iron from a járnhof with a coppice: core.js ironYear
  smelt: [0.6, 0.8], // the smelt is × (0.6 + 0.8 × smiths' loyalty / 100): core.js ironYear
  estate: { farmers: 0.4, chiefs: 0.6, smiths: 0.8, keepers: 0.4 }, // goods / levy / smelt swing across an estate's whole loyalty; saga-memory held by a point of the keepers': core.js
  unanswered: 36, // months a small card waits before the assembly settles it: eventsYear below
};
const N = CARD_NUM;
const minus = (s) => String(s).replace('-', '−');
const n0 = (x) => minus(Math.round(x)); // a whole number with a true minus
const n1 = (x) => minus(Math.round(x * 10) / 10);
const n2 = (x) => minus(Math.round(x * 100) / 100);
const big = (x) => minus(String(Math.round(x)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')); // people, by the thousand
const sg = (x, f = n0) => (x < 0 ? '' : '+') + f(x); // signed
const pct = (x) => n1(x * 100); // a share as a percentage, one decimal at most
const opNow = (c, pid) => peekRel(c.state, c.p.id, pid).op || 0; // read only: getRel would make the relation
const opTip = (c, pid, d) => { const o = opNow(c, pid); return `${sg(d)} opinion (${n0(o)} → ${n0(clamp(o + d, -100, 100))})`; };
const fieldMen = (p) => (p.armies || []).reduce((n, a) => n + a.men, 0);
// goods income a month before hosts and the knarr-yards (what economyMonth's curve gave), or null before the first month
const wideCost = (c) => (isSeat(c.state, c.p) ? Math.max(0, c.state.prov.reduce((k, pr) => k + (pr.o === c.p.id ? 1 : 0), 0) - SEAT.wide) * SEAT.widePrice / 12 : 0); // the seat pays for a wide realm, after the curve
const yieldNow = (c) => (c.p.income == null ? null : c.p.income + fieldMen(c.p) * UPKEEP + (c.p.policy && c.p.policy.knarr ? N.knarr : 0) + wideCost(c));
const toolWear = (c) => (isSeat(c.state, c.p) ? SEAT.toolWear : N.toolWear);
const perMonth = (g, k) => (g > 0 ? ` (${sg(g * k, n2)} a month now)` : '');
// a quarantine multiplies the whole yield, so income changes by 0.85^0.6
const quarIncome = (c) => { const k = Math.pow(N.quarYield, N.curve) - 1; return `goods income ${pct(k)}%${perMonth(yieldNow(c), k)}`; };
// tools multiply only what the steadings yield (not the Greenland timber): the same sums as economyMonth, run back from p.income
function toolsIncome(c, add) {
  const p = c.p, g = yieldNow(c), tf = (t) => 1 + Math.min(N.toolCap / 100, (t || 0) * N.toolYield / 100);
  const f = tf((p.tools || 0) + add) / tf(p.tools);
  if (!(g > 0)) return `the steadings’ yield ${sg((f - 1) * 100, n1)}%`;
  const rest = (p.policy && p.policy.quarantine ? N.quarYield : 1) * (p.norse ? 0.8 + 0.2 * (p.ironCover ?? 1) : 1);
  const raw = Math.pow(g / 0.8, 1 / N.curve) / rest, timber = p.homeland ? 0.3 * c.state.lifeline.str : 0;
  const then = 0.8 * Math.pow((Math.max(0, raw - timber) * f + Math.min(raw, timber)) * rest, N.curve);
  return `goods income ${sg((then / g - 1) * 100, n1)}%${perMonth(g, then / g - 1)}`;
}
// how often a sickness comes ashore from the fleets, in % of years (history.js historyYear)
const sickPct = (c, trade, quar, warned) => n1(N.sick * (trade ? N.fleetX : 1) * (quar ? N.quarX : 1) * (warned ? N.warnedX : 1));
const sickNow = (c) => sickPct(c, c.state.flags.fleetTrade, c.p.policy.quarantine, c.state.flags.warned && c.p.policy.quarantine);
// the smelt at the smiths' loyalty after a change of d, against now
// (for the seat a loyalty under SEAT.low or over SEAT.high multiplies it again: core.js estateEdge)
const band = (x) => (x < SEAT.low ? 0 : x > SEAT.high ? 1 : -1);
const smeltTip = (c, d) => { const l = c.p.estates ? c.p.estates.smiths.loy : 50, seat = isSeat(c.state, c.p), f = (x) => { const y = clamp(x, 0, 100); return (N.smelt[0] + N.smelt[1] * y / 100) * (seat && band(y) >= 0 ? SEAT.smiths[band(y)] : 1); }; return `${sg((f(l + d) / f(l) - 1) * 100, n0)}%`; };
// An estate's loyalty after a card, and for the seat what crossing SEAT.low or SEAT.high brings with it: "Farmers’ loyalty −12 (to 33, under 35: goods yield ×0.8)"
const EDGE = { farmers: 'goods yield', smiths: 'the smelt', chiefs: 'the most men under arms' };
const edgeWords = (k, x) => (k === 'keepers' ? `saga-memory ${sg(x, n1)} a year` : `${EDGE[k]} ×${x}`);
const L = (c, K, d, edge = true) => {
  const k = K.toLowerCase(), head = `${K}’ loyalty ${sg(d)}`, e = c.p.estates && c.p.estates[k];
  if (!e) return head;
  const a = e.loy, b = clamp(a + d, 0, 100), A = band(a), B = band(b);
  let note = `to ${Math.round(b) === SEAT.low || Math.round(b) === SEAT.high ? n1(b) : n0(b)}`;
  if (edge && A !== B && SEAT[k] && isSeat(c.state, c.p)) note += B >= 0 ? `, ${B ? `over ${SEAT.high}` : `under ${SEAT.low}`}: ${edgeWords(k, SEAT[k][B])}` : `, no longer ${A ? `over ${SEAT.high}` : `under ${SEAT.low}`}: ${edgeWords(k, SEAT[k][A])} ends`;
  return `${head} (${note})`;
};
const herdRate = (c, until) => (c.p.homeland && until > c.state.y ? N.herdFed : N.herdLoss);
const hungry = (c) => c.p.homeland && c.state.y <= N.hungryTo;
const skillOf = (c) => (c.p.lawspeaker ? c.p.lawspeaker.skill : 2);
const lawWords = (c) => `${hasThing(c) ? 'the law-speaker’s skill' : 'the law-keepers’ skill'} ${skillOf(c)}`;
const heat = (f) => `${n1(f.int)} of ${N.strife.heat}`;
const STRIFE = `open strife: renown −${N.strife.renown}, chiefs’ loyalty −${N.strife.chiefs}, farmers’ −${N.strife.farmers}, ${N.strife.dead}% of the people dead`;
// What summer voyages to a daughter cost her mother a month, and what they add to her Bond a year. The Bond figure is the
// sim's own (bondDelta, on a copy of the daughter with the ships sailing); nothing is changed.
export function voyageNums(world, state, parent, q) {
  const month = VOYAGE.base + (q.cap != null && parent.cap != null ? world.dist(q.cap, parent.cap) * VOYAGE.perKm : N.voyFar);
  let bond = null;
  try { bond = bondDelta(world, state, { ...q, bondMods: { ...q.bondMods, voyages: true } }, parent, false).voyages; } catch (e) { bond = null; }
  return { month, bond };
}
// the marriage custom in numbers, against the custom as it stands
const marryTip = (v) => (c) => {
  const cur = c.p.policy.marriage ?? 1, d = v - cur;
  const head = `Intermarriage ${['closed', 'customary', 'open'][v]}: ${N.marry[v]}% a year marry across the fence${d ? ` (now ${N.marry[cur]}%)` : ''}.`;
  const hold = ' The custom then stands 10 years.';
  if (!d) return `${head} Speech drift and the neighbours’ opinion stay as they are.${hold}`;
  return `${head}${hold} Speech is lost ${n2(Math.abs(d) * N.speech)} a year ${d > 0 ? 'faster' : 'slower'}; the neighbours’ opinion settles ${Math.abs(d) * N.door} ${d > 0 ? 'higher' : 'lower'}.`;
};
const hull = (c) => (c.p.ships ? c.p.ships.ocean || 0 : 0);
// feeding the herd first (the card of the failing herd, the thing's horse law): it tells only in the homeland's hungry years
const herdLaw = (c, years) => {
  const u = Math.max((c.p.flags && c.p.flags.herdUntil) || 0, c.state.y + years), span = `${N.hungryFrom}–${N.hungryTo}`;
  if (!c.p.homeland) return `Feeding the herd first tells only in the old homeland’s hungry years (${span}): it changes nothing here.`;
  if (c.state.y > N.hungryTo || u <= N.hungryFrom) return `The herd is fed first until ${u}, but that tells only in the hungry years (${span}): it changes nothing ${u <= N.hungryFrom ? 'unless renewed' : 'now'}.`;
  return `Until ${u} the herd is fed first: in the hungry years (${span}) it loses ${N.herdFed}% a year, not ${N.herdLoss}%.`;
};
const speakerTip = (who, estate) => (c) => { const x = c.data[who]; return `Law-speaker until ${c.state.y + 15}${x ? `; at skill ${x.skill} a mediated feud holds ${Math.min(100, 35 + 12 * x.skill)}%` : ''}. ${L(c, estate, 8)}, influence +2.`; };
const keeperBond = (c, q) => { try { return bondDelta(c.world, c.state, { ...q, bondMods: { ...q.bondMods, keepers: c.state.y + 20 } }, c.p, false).keepers; } catch (e) { return null; } };

// A colony loosens its ties: the two answers when no ships sail to her yet
const LOOSEN_OPTS = [
      { t: 'Send a voyage every summer.', tip: (c) => { const q = c.state.pol[c.data.pid]; if (!q || !q.bondMods) return ''; const v = voyageNums(c.world, c.state, c.p, q); return `${n2(v.month)} goods a month (${n0(v.month * 12)} a year) while the ships sail. Their Bond${v.bond != null ? ` ${sg(v.bond, n1)} a year` : ' is held'} (it stands at ${n0(q.bond || 0)}${q.bondLast != null ? `, moving ${sg(q.bondLast, n1)} a year` : ''}).`; }, fx: (c) => { const q = c.state.pol[c.data.pid]; if (q) q.bondMods.voyages = true; } },
      { t: 'Let it go its own way.', fx: () => {} },
];
const voyOn = (c) => { const q = c.state.pol[c.data.pid]; return !!(q && q.bondMods && q.bondMods.voyages); };

export const EVENTS = {
  landfall: {
    title: 'Landfall', art: 'ᚠ',
    text: (c) => `The year is ${c.state.y}. A few hundred of us have come from Greenland to the land of grapes and timber, with cattle, sheep, goats, pigs and a handful of Icelandic horses. The skrælings of this coast — the people who call themselves Beothuk — watch from the tree-line.\n\nGreenland sends ships for timber and brings iron. It will not always be so. How shall our households deal with the people of the land?`,
    options: [
      { t: 'Keep to ourselves. Marry within the ships.', tip: marryTip(0), fx: (c) => { c.p.policy.marriage = 0; c.p.policy.marY = c.state.y; } },
      { t: 'Deal fairly; let marriages come as they come.', tip: marryTip(1), fx: (c) => { c.p.policy.marriage = 1; c.p.policy.marY = c.state.y; } },
      { t: 'Seek wives and husbands among them.', tip: marryTip(2), fx: (c) => { c.p.policy.marriage = 2; c.p.policy.marY = c.state.y; } },
    ], ai: 1,
  },
  severance_hindsight: {
    title: 'No ship from Greenland', art: '⚓',
    text: (c) => `At the spring thing an old man asked when the Greenland ship had last come. No one could say. The law-speaker counted back through the winters and found it was more than a generation.\n\nNo one marked the last ship; contact simply failed to recur. We are alone in this land. Our iron must now come from the bogs, our learning from our own memory.`,
    options: [
      { t: 'Then we are Vínlanders now.', tip: (c) => `Renown +5. The knarr-yards are closed for good and no thing reopens them: nothing more is paid for them (they cost ${N.knarr} goods a month), and our ocean-hull craft (now ${n0(hull(c))}) falls ${N.hullFall} a year${c.p.policy.knarr ? `, not ${N.hullKept}` : ''}.`, fx: (c) => { c.p.prestige += 5; c.p.policy.knarr = false; (c.p.flags || (c.p.flags = {})).knarrClosed = c.state.y; } },
      { t: 'Keep the knarr-yards working, against the day.', tip: (c) => `${N.knarr} goods a month (${n1(N.knarr * 12)} a year), and the thing binds itself: the yards cannot be closed before ${c.state.y + N.yardsHeld}. Our ocean-hull craft (now ${n0(hull(c))}) falls ${N.hullKept} a year, not ${N.hullFall}.`, fx: (c) => { c.p.policy.knarr = true; (c.p.flags || (c.p.flags = {})).knarrHeld = c.state.y + N.yardsHeld; } },
    ], ai: 0,
  },
  herd_failing: {
    title: 'The herd is failing', art: '♞',
    text: (c) => `These are hungry years. The hay ran short again and the mares lose their foals. Only ${Math.round(allHorses(c))} horses are left in all our steadings. Some say slaughter them and eat; the chiefs say a house without a horse is no house at all.`,
    options: [
      { t: 'Feed the horses before the cattle.', tip: (c) => `−20 goods. ${herdLaw(c, 30)} ${L(c, 'Chiefs', 8)}.`, cost: { goods: 20 }, fx: (c) => { c.p.flags = c.p.flags || {}; c.p.flags.herdUntil = Math.max(c.p.flags.herdUntil || 0, c.state.y + 30); est(c, 'chiefs', 8); } },
      { t: 'Let the great houses keep them as riding-stock only.', tip: (c) => `Renown +3; ${L(c, 'chiefs', 4)}, influence +3. ${L(c, 'Farmers', -5)}.${hungry(c) ? ` The herd goes on losing ${herdRate(c, (c.p.flags && c.p.flags.herdUntil) || 0)}% a year.` : ''}`, fx: (c) => { c.p.prestige += 3; est(c, 'chiefs', 4, 3); est(c, 'farmers', -5); } },
    ], ai: 1,
  },
  hrossreka: {
    title: 'The hrossreka', art: '♘', roll: needHouse,
    text: (c) => `${house(c)} and others short of pasture want to drive breeding herds inland, up the Straumfjörð-leið — the great river route — to where the forest thins into grass. It is costly and dangerous. What reaches the grass may never come back to us.`,
    options: [
      { t: 'Let the houses drive the herds west.', tip: (c) => { const h = allHorses(c); return `${n0(h * 0.45)} of our ${n0(h)} horses (45%) go west and are lost to us. Renown +5; ${L(c, 'chiefs', 8)}. They found a feral herd on the western grass, beyond our control.`; }, fx: (c) => doHrossreka(c, 0.45) },
      { t: 'Forbid it. The herd stays home.', tip: (c) => `${L(c, 'Chiefs', -15)}. In 1116 the houses go regardless, taking 30% of the herd, unless the chiefs’ loyalty is then ${N.hrossHold} or more: then the herd stays for good, no horse reaches the western grass, and no people of the plains becomes a mounted nation.`, fx: (c) => { est(c, 'chiefs', -15); c.state.flags.hrossrekaForbidden = c.state.y; } },
    ], ai: 0,
  },
  hrossreka_defiance: {
    title: 'The herds go west in defiance', art: '♘', roll: needHouse,
    text: (c) => `In spite of the thing, ${house(c)} rounded up mares and stallions from three steadings and drove them up the river road. Word came back at midwinter: they reached the grass, and loosed the herd there.`,
    options: [{ t: 'What is done is done.', tip: (c) => { const h = allHorses(c); return `${n0(h * 0.3)} of our ${n0(h)} horses (30%) are gone west. Renown +5; ${L(c, 'chiefs', 13)}, influence +4.`; }, fx: (c) => { doHrossreka(c, 0.3); est(c, 'chiefs', 5, 4); } }], ai: 0,
  },
  peacemaker: {
    title: 'The Great Law of Peace', art: '☀',
    text: () => `Far up the rivers, among the Five Nations south of the great lake, a peacemaker has gone from fire to fire. The Mohawk, Oneida, Onondaga, Cayuga and Seneca have buried their weapons and bound themselves under one law. Our traders say the Írakvíslir now speak with one voice in council.\n\n(The Haudenosaunee Confederacy is founded. Founding date 1142 is a proposal, canon packet §12.1.)`,
    options: [{ t: 'Note it well.', fx: () => {} }], ai: 0, pause: false, // news, not a decision: it does not stop the clock
  },
  cahokia_fall: {
    title: 'The mound city empties', art: '▲',
    text: () => `Traders from the west speak of the great city of mounds on the Mississippi. Its plazas are grass now; its people have scattered up the rivers in every direction. New peoples press north and east toward the lakes.`,
    options: [{ t: 'Strange news.', fx: () => {} }], ai: 0, pause: false,
  },
  mounted_nation: {
    title: 'Horsemen on the grass', art: '♞',
    text: (c) => `Hunters returning from the west say the people of the plains, ${nm(c, c.data.pid)}, now ride the feral horses descended from the herds our forefathers drove inland. They hunt the great cattle from horseback and range farther in a season than a man walks in a year.`,
    options: [{ t: 'Our horses, their nation.', fx: () => {} }], ai: 0,
  },
  faith_folk: {
    title: 'The priests are gone', art: '✝',
    text: () => `The last priest ordained across the sea is dead, and no bishop will come to ordain another. The households keep the feast days as they remember them, and mix them with older observances. Hvítakristr is still named at graves.`,
    options: [{ t: 'We keep what we can.', tip: 'Saga-memory +2.', fx: (c) => { sagaGain(c.p, 2); } }, { t: 'Let the keepers write down the rites.', tip: (c) => `−10 goods. Saga-memory +5; ${L(c, 'keepers', 8)}, influence +3.`, cost: { goods: 10 }, fx: (c) => { sagaGain(c.p, 5); est(c, 'keepers', 8, 3); } }], ai: 0,
  },
  faith_oldgods: {
    title: 'The old gods return', art: 'ᛏ',
    text: () => `Thor is god of the free farmers and fishers again; Freyr of harvest and sea; Odin of the chiefly houses and of saga-craft. Hvítakristr has slipped back into the older company of gods: a lesser, ambiguous figure of death and healing. The keepers refresh the old lore from the sagas themselves.`,
    options: [{ t: 'So it is.', tip: (c) => `${L(c, 'Keepers', 5)}, influence +4; ${L(c, 'chiefs', 3)}.`, fx: (c) => { est(c, 'keepers', 5, 4); est(c, 'chiefs', 3); } }], ai: 0, pause: false,
  },
  faith_fusion: {
    title: 'A new rite in the colony', art: '◈',
    text: (c) => `In ${nm(c, c.data.pid)}, the Norse gods now sit beside the powers of the people they married into. The old names are still spoken, but the ceremonies are theirs.`,
    options: [{ t: 'They are far from us.', fx: () => {} }], ai: 0, pause: false,
  },
  oligarchy: {
    title: 'The great houses rule the thing', art: '⚖',
    text: () => `A handful of dominant lineages now control the assembly. The thing grows richer and more authoritative, and its law-speaker more powerful — but it is the leading houses that decide who speaks. There is still no king, and the idea is still distrusted.`,
    options: [{ t: 'An oligarchy under the law-speaker.', tip: (c) => `${L(c, 'Chiefs', 10)}, influence +8. ${L(c, 'Farmers', -6)}.`, fx: (c) => { est(c, 'chiefs', 10, 8); est(c, 'farmers', -6); } }], ai: 0, pause: false,
  },
  feud: {
    title: 'Blood-feud', art: '⚔',
    // the card names its feud by id (c.data.feud); the houses are copied in so the card can still speak of them once the feud is gone
    roll: (c) => { const f = feudOf(c); if (f) { c.data.a = f.a; c.data.b = f.b; } },
    text: (c) => {
      const f = feudOf(c);
      if (!f) return c.data.a ? `The feud between ${c.data.a} and ${c.data.b} is no longer a matter for judgment: it ended before ${moot(c)} could hear the case.` : `An old feud has burned itself out before ${moot(c)} could hear the case.`;
      return `A man of ${f.a} killed a man of ${f.b} over a disputed boundary-stone. ${f.b} have sworn to answer blood with blood. ${hasThing(c) && c.p.lawspeaker ? `The law-speaker ${c.p.lawspeaker.name} asks` : 'The elders ask'} whether ${moot(c)} will hear the case.`;
    },
    options: (c) => (feudOf(c) ? FEUD_OPTIONS : [{ t: 'So it ends.', fx: () => {} }]), ai: 0,
  },
  lawspeaker: {
    title: 'A law-speaker is chosen', art: '⚖',
    roll: (c) => { if (!c.data.a) c.data.a = mkCandidate(c); if (!c.data.b) c.data.b = mkCandidate(c); },
    text: (c) => { const a = c.data.a, b = c.data.b; return `The law-speaker's term is ended. Two men can recite the whole law from memory: ${a ? `${a.name} of ${a.house}` : 'one'}, favoured by the saga-keepers, and ${b ? `${b.name} of ${b.house}` : 'another'}, favoured by the chiefly houses.`; },
    options: [
      { t: (c) => `${c.data.a ? c.data.a.name : 'The keepers’ man'} (skill ${c.data.a ? c.data.a.skill : '?'})`, tip: speakerTip('a', 'Keepers'), fx: (c) => { const a = c.data.a || mkCandidate(c); c.p.lawspeaker = { ...a, until: c.state.y + 15 }; est(c, 'keepers', 8, 2); } },
      { t: (c) => `${c.data.b ? c.data.b.name : 'The chiefs’ man'} (skill ${c.data.b ? c.data.b.skill : '?'})`, tip: speakerTip('b', 'Chiefs'), fx: (c) => { const b = c.data.b || mkCandidate(c); c.p.lawspeaker = { ...b, until: c.state.y + 15 }; est(c, 'chiefs', 8, 2); } },
    ], ai: 0, pause: false,
  },
  strongman: {
    title: 'A strongman claims the high-seat', art: '♛',
    roll: (c) => { if (!c.data.who) c.data.who = pick(c.state, MALE_NAMES); needHouse(c); },
    text: (c) => `${c.data.who || 'A man'} of ${house(c)}, with a following of armed men, rode to ${moot(c)} and sat in ${hasThing(c) ? 'the law-speaker\'s seat' : 'the high seat'}. He says the assembly is weak and quarrelsome and the land needs one hand on the steering-oar. Many are afraid of him; some are glad.`,
    options: [
      { t: (c) => `${cap1(moot(c))} stands against him.`, tip: (c) => `${L(c, 'Keepers', 10)}, influence +3; ${L(c, 'farmers', 6)}. ${L(c, 'Chiefs', -10)}, influence −10. 50%: he is outlawed in blood, and 1% of the people die.`, fx: (c) => { est(c, 'chiefs', -10, -10); est(c, 'keepers', 10, 3); est(c, 'farmers', 6); if (chance(c.state, 0.5)) { for (const i of ownedProvinces(c.state, c.p.id)) for (const k in c.state.prov[i].pop) c.state.prov[i].pop[k] *= 0.99; c.result = 'He is outlawed, but not before blood is shed.'; } else c.result = 'He yields to the thing and goes into exile.'; } },
      { t: 'Let him lead — for a season.', tip: (c) => { const cap = c.p.maxMp || 100, add = cap * 0.5, mp = c.p.manpower || 0; return `Levy +${n0(add)} men (half its cap; now ${n0(mp)} of ${n0(cap)}${mp + add > cap ? ', and what is over the cap goes home within the month' : ''}), goods +20, renown +8; ${L(c, 'chiefs', 15)}, influence +5. ${L(c, 'Keepers', -15)}; ${L(c, 'farmers', -10)}.`; }, fx: (c) => { c.p.manpower += (c.p.maxMp || 100) * 0.5; c.p.goods += 20; c.p.prestige += 8; est(c, 'keepers', -15); est(c, 'farmers', -10); est(c, 'chiefs', 15, 5); } },
    ], ai: 0,
  },
  thing: {
    title: 'The great thing', art: '⚖',
    // What can be carried is fixed when the assembly gathers (kept in the card's data): the tithe and the catch follow the
    // size of the realm, a muster is only called in wartime, and a feud that is running can be brought before it.
    roll: (c) => {
      const d = c.data, id = c.p.id;
      if (d.tithe == null) d.tithe = Math.round(clamp(3 * (c.p.ironNeed || 20), 60, 600));
      if (d.catch == null) d.catch = Math.round(8 + 4 * Math.sqrt(polityNorse(c.state, id).n / 1000));
      if (d.war == null) d.war = c.state.wars.some((w) => w.a.includes(id) || w.d.includes(id));
      if (d.feud == null) { const f = (c.p.feuds || []).find((x) => x.id != null); if (f) d.feud = f.id; }
      if (!hasThing(c) && !d.title) d.title = cap1(moot(c)); // a daughter under another government meets under its own name
    },
    text: (c) => (hasThing(c)
      ? `The free households have gathered at ${capName(c)} for the great thing. The law-speaker recites a third of the law, as is the custom. One matter can be carried this year.`
      : `The households have gathered at ${capName(c)} for ${moot(c)}, as their fathers once gathered for the thing. One matter can be carried this year.`),
    options: (c) => thingAgenda(c), ai: 0, // it stops the clock: the thing is where the realm is steered
  },
  ore_walkers: {
    title: 'The ore-walkers read a bog', art: '⛏',
    text: (c) => `An ore-walker of the smiths' families came back from ${c.world.P[c.data.i].name} with rust on his boots. He read iron in the sheen on the water and the red on the reeds. There is a bog there worth working, if a járnhof is raised.`,
    options: [{ t: 'Good news for the smiths.', tip: (c) => `Bog-iron at ${c.world.P[c.data.i].name}: +1 bog level there, where a járnhof can now be raised. ${L(c, 'Smiths', 5)}, influence +2.`, fx: (c) => { if (!c.data.placed) c.state.prov[c.data.i].bogx = (c.state.prov[c.data.i].bogx || 0) + 1; est(c, 'smiths', 5, 2); } }], ai: 0, pause: false,
  },
  smelt: {
    title: 'A great smelt', art: '🜂',
    text: (c) => `The smelt at the járnhof of ${c.world.P[c.data.i].name} came at midsummer, at the right moon, with the right words spoken over the furnace. The bloom was the best in living memory. What shall be made of it?`,
    options: [
      // the bloom is the iron: none of its three uses draws on the store
      { t: 'An heirloom sword for a lineage.', tip: (c) => { const k = c.p.swords.length, b = (x) => Math.min(N.swordCap, x * N.sword); return `Renown +8. Battle strength +${N.sword}% for each lineage blade, ${N.swordCap}% at most: we have ${k}, so ${b(k)}% becomes ${b(k + 1)}%. One blade in 20 years.`; }, can: (c) => (c.p.swords.some((s) => c.state.y - s.y < 20) ? 'A lineage blade was forged within this generation; the smiths will not make another so soon.' : null), fx: (c) => { forgeSword(c); } },
      { t: 'Edges for the farms.', tip: (c) => `Tools +3 (now ${n1(c.p.tools || 0)}; ${toolWear(c)} wears away a year): ${toolsIncome(c, 3)}. ${L(c, 'Farmers', 5)}.`, fx: (c) => { c.p.tools += 3; est(c, 'farmers', 5); } },
      { t: 'Into the iron-store.', tip: (c) => `+40 kg iron; ${L(c, 'smiths', 3)}.`, fx: (c) => { c.p.iron += 40; est(c, 'smiths', 3); } },
    ], ai: 2, pause: false,
  },
  foal: {
    title: 'A foal of note', art: '♘', roll: needHouse,
    text: (c) => `A grey foal was born to the herd of ${house(c)}, sired by a stallion whose line runs back to the ships. The house will ride it at the thing.`,
    options: [{ t: 'A good omen.', tip: (c) => `Renown +3${c.p.cap != null ? '; +3 horses at the chief seat' : ''}.`, fx: (c) => { c.p.prestige += 3; if (c.p.cap != null) c.state.prov[c.p.cap].h += 3; } }], ai: 0, pause: false,
  },
  last_shipwright: {
    title: 'The last shipwright of the knarr', art: '⚓',
    text: () => `Old Ketill died this winter. He was the last who could lay the keel of an ocean-going knarr and knew how the strakes should rise. His sons build good boats for the fishing banks — clinker-built, quick and dry — but none could cross the ocean. There has been no need, so no one learned.`,
    options: [{ t: 'The sea-road is closed to us.', fx: () => {} }], ai: 0, pause: false,
  },
  interpreters: {
    title: 'Envoys need interpreters', art: '❝',
    text: (c) => `Envoys came from ${nm(c, c.data.pid)}. They spoke our tongue, they said — but so changed, and so thick with words of their wives' people, that the law-speaker needed a trader who knew both to follow them.`,
    options: [{ t: 'Our children are becoming strangers.', fx: () => {} }, { t: 'Send saga-keepers to them.', tip: (c) => { const q = c.state.pol[c.data.pid], b = q && q.parent === c.p.id && q.bondMods ? keeperBond(c, q) : null; return `−15 goods, −3 saga-memory. Until ${c.state.y + 20}: ${b ? `their Bond ${sg(b, n1)} a year; ` : ''}their speech is lost ${N.keeperSpeech} a year slower${q && q.langRate ? ` (now ${n2(q.langRate)} a year)` : ''}; their saga-memory +${N.keeperSaga} a year.`; }, cost: { goods: 15, saga: 3 }, can: (c) => { const q = c.state.pol[c.data.pid]; return !q || !q.alive || !q.bondMods || q.id === c.p.id ? 'There is no one to send them to.' : null; }, fx: (c) => { const q = c.state.pol[c.data.pid]; q.bondMods.keepers = Math.max(q.bondMods.keepers || 0, c.state.y + 20); } }], ai: 0,
  },
  saga_feast: {
    title: 'A saga-feast', art: '❦', roll: needHouse,
    text: (c) => `At midwinter ${house(c)} would hold a saga-feast at ${capName(c)}: three nights of the founding, the voyages from Greenland and the deeds of the first winters, recited by the keepers.`,
    options: [{ t: 'Pay for the feast.', tip: (c) => `−10 goods. Saga-memory +3; ${L(c, 'keepers', 5)}.`, cost: { goods: 10 }, fx: (c) => { sagaGain(c.p, 3); est(c, 'keepers', 5); } }, { t: 'Not this year.', tip: (c) => `${L(c, 'Keepers', -3)}.`, fx: (c) => { est(c, 'keepers', -3); } }], ai: 1, pause: false,
  },
  skraeling_trade: {
    title: 'Strangers come to trade', art: '⇄',
    text: (c) => `People of ${nm(c, c.data.pid)} came down to the shore in skin boats with furs and fresh meat. They want red cloth, milk and metal. The elders say what they have always said: we do not sell them weapons.`,
    options: [
      { t: 'Trade fairly.', tip: (c) => `+${gain(c, 8)} goods; ${opTip(c, c.data.pid, 12)}.`, fx: (c) => { c.p.goods += gain(c, 8); getRel(c.state, c.p.id, c.data.pid).op += 12; getRel(c.state, c.p.id, c.data.pid).contact = true; } },
      { t: 'Send them away.', tip: (c) => `${opTip(c, c.data.pid, -8)}; ${L(c, 'keepers', 5)}.`, fx: (c) => { getRel(c.state, c.p.id, c.data.pid).op -= 8; est(c, 'keepers', 5); } },
      { t: 'Take the furs.', tip: (c) => `+${gain(c, 25)} goods; ${opTip(c, c.data.pid, -45)}.`, fx: (c) => { c.p.goods += gain(c, 25); getRel(c.state, c.p.id, c.data.pid).op -= 45; } },
      { t: 'Sell them weapons.', tip: (c) => {
        const q = c.state.pol[c.data.pid], o = q && q.alive ? warOutlook(c.world, c.state, c.p.id, q.id) : null;
        const twice = q && q.armsUntil > c.state.y;
        return `−${ARMS.iron} kg iron, as blades in their hands. +${gain(c, ARMS.goods)} goods; ${opTip(c, c.data.pid, ARMS.opinion)}. For ${ARMS.years} years their hosts fight ${Math.round(100 * ARMS.edge * (twice ? 2 : 1))}% better${twice ? ' (a second sale)' : ''}, and they count themselves that much stronger when they look for a war.${o ? ` Today they could field ${o.theirMen} men to our ${o.ourMen}.` : ''}`;
      }, cost: { iron: ARMS.iron }, can: (c) => { const q = c.state.pol[c.data.pid]; return q && q.alive ? null : 'That people is no more.'; },
      fx: (c) => { const q = c.state.pol[c.data.pid], r = getRel(c.state, c.p.id, q.id); c.p.goods += gain(c, ARMS.goods); r.op = clamp(r.op + ARMS.opinion, -100, 100); r.contact = true; sellArms(c.state, q); } },
    ], ai: 0, pause: false,
  },
  mixed_chief: {
    title: 'A chief of two peoples', art: '⚭',
    text: (c) => `At ${c.world.P[c.data.i].name} a man whose mother was of the land and whose father was of the ships has become the leading voice. He speaks both tongues and keeps both sets of feasts.`,
    options: [{ t: 'Honour him at the thing.', tip: (c) => `Renown +2${c.data.native ? `; ${opTip(c, c.data.native, 15)} with ${nm(c, c.data.native)}` : ''}.`, fx: (c) => { const o = c.data.native; if (o) getRel(c.state, c.p.id, o).op += 15; c.p.prestige += 2; } }, { t: 'Keep him at arm’s length.', tip: (c) => `${L(c, 'Chiefs', 3)}.`, fx: (c) => { est(c, 'chiefs', 3); } }], ai: 0, pause: false,
  },
  iron_dowry: {
    title: 'An iron-dowry', art: '⚭', roll: needHouse,
    text: (c) => `A great family of ${nm(c, c.data.pid)} asks for a bride of ${house(c)}. Their speaker makes it plain: the bride must bring iron.`,
    options: [
      { t: 'Send her with 30 kg of iron.', tip: (c) => `−30 kg iron, which becomes theirs. +1 marriage tie; ${opTip(c, c.data.pid, 25)}. 30%: a smith goes with the bride, and they gain one.`, cost: { iron: 30 }, can: (c) => { const q = c.state.pol[c.data.pid]; return q && q.alive ? null : 'That people is no more.'; }, fx: (c) => { const r = getRel(c.state, c.p.id, c.data.pid); r.mar = (r.mar || 0) + 1; r.marY = c.state.y; r.op += 25; const q = c.state.pol[c.data.pid]; q.iron += 30; if (chance(c.state, 0.3)) q.smiths += 1; } },
      { t: 'No iron leaves our hands.', tip: (c) => `${opTip(c, c.data.pid, -8)}; ${L(c, 'smiths', 3)}.`, fx: (c) => { getRel(c.state, c.p.id, c.data.pid).op -= 8; est(c, 'smiths', 3); } },
    ], ai: 1, pause: false,
  },
  pigs: {
    title: 'Pigs in the woods', art: '✿',
    text: (c) => `Pigs strayed from the steadings at ${c.world.P[c.data.i].name} years ago. Now they run wild in the oak woods, rooting up the ground-nuts the people of the land gather. A new fauna is taking hold of the country.`,
    options: [{ t: 'Hunt them for the pot.', tip: (c) => { const d = c.state.prov[c.data.i].dev || 0, up = (k) => sg(((1 + (d + 1) * k / 100) / (1 + d * k / 100) - 1) * 100); return d >= N.devMax ? `${c.world.P[c.data.i].name} is already at development ${N.devMax} of ${N.devMax}: no change.` : `${c.world.P[c.data.i].name}: development ${d} → ${d + 1} of ${N.devMax}; its yield ${up(N.devYield)}%, its room for people ${up(N.devRoom)}%.`; }, fx: (c) => { c.state.prov[c.data.i].dev = Math.min(5, (c.state.prov[c.data.i].dev || 0) + 1); } }], ai: 0, pause: false,
  },
  good_fishing: {
    title: 'A great run of fish', art: '≈',
    text: (c) => `The cod came in so thick off ${capName(c)} that the boats were loaded to the gunwales twice a day. The drying-racks are full.`,
    options: [{ t: 'Good.', tip: (c) => `+12 goods; ${L(c, 'farmers', 4)}.`, fx: (c) => { c.p.goods += 12; est(c, 'farmers', 4); } }], ai: 0, pause: false,
  },
  hard_winter: {
    title: 'A hard winter', art: '❄',
    text: (c) => `The ice stayed in the bays until midsummer. Cattle died in the byres at ${c.world.P[c.data.i].name}.`,
    options: [{ t: 'We endure.', tip: (c) => { const pr = c.state.prov[c.data.i]; return `${c.world.P[c.data.i].name} loses 3% of its people (${big(total(pr.pop) * 0.03)}) and 15% of its horses (${n0(pr.h)} → ${Math.floor(pr.h * 0.85)}).`; }, fx: (c) => { const pr = c.state.prov[c.data.i]; for (const k in pr.pop) pr.pop[k] *= 0.97; pr.h = Math.floor(pr.h * 0.85); } }], ai: 0, pause: false,
  },
  colony_proposal: {
    title: 'A house would sail', art: '⛵', roll: needHouse,
    text: (c) => { const cc = CANON_COLONIES.find((x) => x.key === c.data.key); return `Land-hungry younger sons of ${house(c)} have built boats and gathered families. They mean to found a settlement — ${cc.name} — at ${c.world.P[c.data.i].name}. They ask the thing's blessing, ships' stores and a little iron.`; },
    // if the colony has been founded meanwhile, or the shore taken, there is nothing left to bless or forbid
    options: (c) => { const bar = colonyBar(c); return bar ? [{ t: 'Then they must look to another shore.', tip: bar, fx: () => {} }] : COLONY_OPTIONS; }, ai: 0,
  },
  colony_loosens: {
    title: 'A colony loosens its ties', art: '⛓',
    text: (c) => `${nm(c, c.data.pid)} has sent no one to the thing for two summers, and its tribute came short. It is now ${c.data.status}. Distance, marriage and its own neighbours draw it away.${voyOn(c) ? ' Our ships already sail to them every summer; it has not been enough.' : ''}`,
    options: (c) => (voyOn(c) ? [EVENTS.interpreters.options[1], LOOSEN_OPTS[1]] : LOOSEN_OPTS), ai: 1,
  },
  severed: {
    title: 'A daughter drifts free', art: '✂',
    text: (c) => { const q = c.state.pol[c.data.pid]; return `${nm(c, c.data.pid)} no longer sends to the thing, nor counts its years by our law-speakers. There was no rebellion — only distance, marriage and time. Its people speak a tongue our grandchildren will not understand.`; },
    options: (c) => {
      const opts = [{ t: 'Let them go in peace.', tip: (cc) => `They remain kin: opinion between us settles ${N.kin} higher for it (now ${n0(opNow(cc, cc.data.pid))}).`, fx: () => {} }];
      if (c.p.id === c.state.player) opts.push({ t: (cc) => `Follow the drift: lead ${nm(cc, cc.data.pid)}.`, tip: 'Switch to the breakaway and play on as them.', fx: (cc) => { switchPlayer(cc.state, cc.data.pid); } });
      opts.push({ t: 'Hold them by force.', tip: (cc) => `War on our own kin: their opinion falls to −50 (now ${n0(opNow(cc, cc.data.pid))}) and the levy is called out. A host costs ${n1(UPKEEP * 100)} goods a month for every 100 men. If we win, they are bound again at Bond ${REBIND.bond} and cannot leave for ${REBIND.years} years; no land changes hands between kin.`, fx: (cc) => { const q = cc.state.pol[cc.data.pid]; if (q) { declareWar(cc.world, cc.state, cc.p.id, q.id, `War of the drift`); } } });
      return opts;
    }, ai: 0,
  },
  covenant_offer: {
    title: 'The council offers the Great Peace', art: '☀',
    text: (c) => `Speakers of ${nm(c, c.data.by)} came with strings of shell beads and asked to be heard. Their council has decided, with one mind: if ${nm(c)} will set aside the feud and live under the Great Law, it may enter the Confederacy as a member nation. It would keep its speech and its lineages; it would bury its weapons with theirs, and take its seat at their council fire.`,
    options: [
      { t: 'Accept the covenant.', tip: (c) => { const par = c.p.parent ? c.state.pol[c.p.parent] : null; return `We become a member nation of ${nm(c, c.data.by)}: allied, opinion 60 at least (now ${n0(opNow(c, c.data.by))}); any war or tribute between us ends. Each year ${pct(COVENANT.dues)}% of our income goes to their council fire${c.p.income > 0 ? ` (${n1(COVENANT.dues * 12 * c.p.income)} goods now)` : ''}, and we begin no war unless their opinion is ${COVENANT.war} or more.${par ? ` Our Bond to ${polityName(c.state, par)} (now ${n0(c.p.bond || 0)}) ends.` : ''}${c.data.by === 'hau' ? ' A council rules us from then on.' : ''}`; }, fx: (c) => { admitToCovenant(c.world, c.state, c.p, c.state.pol[c.data.by]); } },
      { t: 'Refuse.', tip: (c) => `${opTip(c, c.data.by, -15)}. The council will not ask again within 15 years.`, fx: (c) => { getRel(c.state, c.p.id, c.data.by).op -= 15; const f = c.state.flags; f.covenantRefused = f.covenantRefused || {}; f.covenantRefused[c.p.id] = c.state.y; } },
    ], ai: 0,
  },
  join_us: {
    title: 'Two peoples become one', art: '⚭',
    text: (c) => `So many of the ${nm(c, c.data.pid)} have married into our households, and so many of ours into theirs, that their elders propose an end to the difference: their bands and lands would join our thing.`,
    options: [
      { t: 'Welcome them as Vínlanders.', tip: (c) => { const q = c.state.pol[c.data.pid]; return q ? `Their ${ownedProvinces(c.state, q.id).length} lands and ${big(polityPopCached(c.state, q.id))} people come under our law. They remain their own people, and marry in at ${N.marry[c.p.policy.marriage] ?? N.marry[1]}% a year.` : ''; }, can: (c) => { const q = c.state.pol[c.data.pid]; return q && q.alive ? null : 'That people is no more.'; }, fx: (c) => { const q = c.state.pol[c.data.pid]; for (const i of ownedProvinces(c.state, q.id)) c.state.prov[i].o = c.p.id; q.alive = false; invalidatePopCache(); log(c.state, `${polityName(c.state, q)} have joined ${polityName(c.state, c.p)}.`, 'major', c.p.id); } },
      { t: 'Better as neighbours.', tip: (c) => `${opTip(c, c.data.pid, 5)}. They will not ask again for 15 years.`, fx: (c) => { const r = getRel(c.state, c.p.id, c.data.pid); r.op += 5; r.joinRefused = c.state.y; } },
    ], ai: (c) => (c.data.pid === 'beo' ? 0 : 1), // AI homeland: the Beothuk merge; the Mi'kmaq and Innu stay neighbours (proposal §12.3)
  },
  columbus: {
    title: 'Castile in the southern isles', art: '✠',
    text: (c) => `Ships of a kind no one has seen — three of them, high-sided, with crosses on their sails — have come to the southern islands. Their captain claims the land for a queen across the sea. ${c.state.pol[c.data.sun] ? `They met the raiders of the Sunnureyjar, iron-bearing, fair-haired some of them, and could not believe they were Norse. They speak of Madoc, of Goths, of lost tribes.` : ''}`,
    options: [{ t: 'The eastern water has opened again.', fx: () => {} }], ai: 0, pause: false,
  },
  cabot: {
    title: 'A strangers’ ship', art: '⚓',
    text: () => `A ship under a foreign banner coasted our shores at midsummer and put men ashore at Cape Breton. They raised a cross and a flag and sailed away. The first ship from the east in longer than anyone living can reckon.`,
    options: [
      { t: 'Send the law-speaker down to meet them next time.', tip: 'Renown +5.', fx: (c) => { c.p.prestige += 5; c.state.flags.metEurope = true; } },
      { t: 'Watch from the headlands.', fx: () => {} },
    ], ai: 0,
  },
  grand_banks: {
    title: 'The fishing fleets', art: '≈',
    text: () => `Basque, Breton, Portuguese and English ships now work the great banks every summer. They dry their fish on our beaches and trade knives and kettles for furs. They bring something else, too: the sicknesses of their crowded towns, which our people have not known for three hundred years.`,
    options: [
      { t: 'Trade with them.', tip: (c) => `+${N.fleetGoods} goods a year. A sickness comes ashore in ${sickPct(c, true, c.p.policy.quarantine, c.state.flags.warned)}% of years, not ${sickNow(c)}%.`, fx: (c) => { c.state.flags.fleetTrade = true; } },
      { t: 'Keep them at the water’s edge.', tip: (c) => (c.p.policy.quarantine ? 'Their landings are quarantined already: no change.' : `Quarantine their landings: a sickness comes ashore in ${sickPct(c, c.state.flags.fleetTrade, true, c.state.flags.warned)}% of years, not ${sickNow(c)}%; ${quarIncome(c)}.`), fx: (c) => { c.p.policy.quarantine = true; } },
    ], ai: 0,
  },
  recognition: {
    title: 'The recognition', art: '❝',
    // speech 60+ : known as lost kin. 45–59: one word in three, no kinship claimed. Below: natives like any others.
    text: (c) => c.p.lang >= 60
      ? `A sailor with the fishing fleet — an Icelander — heard our people bargaining on the shore and went white. He understood them. Not all, but enough: the old words for ship and sea and kin. He wept. Word has gone back across the sea that the lost Greenlanders' children live.\n\nThe northern Europeans now call us lost kin — with condescension, and not without contempt. But kin.`
      : c.p.lang >= 45
        ? `An Icelander with the fishing fleet listened to our people bargaining on the shore, and frowned, and listened again. He knew one word in three: ship, sea, kin, and the names of the days. It was not enough to speak with them. The strangers call us a people who once had Norse among them.`
        : `An Icelander with the fishing fleet listened hard to our people and shook his head. Some words he knew — ship, sea, kin — but the tongue had drifted too far. The strangers treat us as natives like any others.`,
    options: [{ t: (c) => (c.p.lang >= 60 ? 'Claim the kinship.' : c.p.lang >= 45 ? 'One word in three.' : 'So be it.'), tip: (c) => (c.p.lang >= 60 ? 'Renown +15. We are known as lost kin.' : `Our speech stands at ${Math.round(c.p.lang)}; he would have known it at 60.`), fx: (c) => { if (c.p.lang >= 60) { c.state.flags.recognized = c.state.y; c.p.prestige += 15; } } }], ai: 0,
  },
  cortes: {
    title: 'The fall of the Mexica', art: '✠',
    text: () => `Word comes up the coasts by many mouths: the great tribute-empire in the south has fallen to the Castilians and their native allies, and a sickness that kills one in three walks ahead of them.`,
    options: [{ t: 'Steel and smallpox.', fx: () => {} }], ai: 0, pause: false,
  },
  verrazzano: {
    title: 'A ship in the harbour of currents', art: '⚓',
    text: () => `A ship sailing for the French king anchored in the narrows at Straumshólmr. The emporium's traders went out in canoes to look at it. Its captain wrote down what he saw and sailed on.`,
    options: [{ t: 'Strangers again.', fx: () => {} }], ai: 0, pause: false,
  },
  cartier: {
    title: 'Cartier enters the river', art: '⚓',
    text: () => `A French captain has sailed into the great river — the ancient inland Vínlandic highway, the Straumfjörð-leið — and means to go up it. He asks the names of everything.`,
    options: [
      { t: 'Show him the river road.', tip: 'Renown +5; +10 goods from what his ship trades.', fx: (c) => { c.p.prestige += 5; c.p.goods += 10; } },
      { t: 'Tell him nothing.', fx: () => {} },
    ], ai: 0,
  },
  remnant: {
    title: 'A remnant from the south', art: '✝',
    text: () => `A few battered boats came up the coast from the southern isles. The survivors of the Sunnureyjar tell of a sickness that killed nine in ten, and of steel-clad men on great horses. They came north with the first warning.`,
    options: [
      { t: 'Shelter them; heed the warning.', tip: (c) => `${c.p.cap != null ? `+150 people at ${capName(c)}. ` : ''}Quarantine and the warning heeded: a sickness comes ashore in ${sickPct(c, c.state.flags.fleetTrade, true, true)}% of years, not ${sickNow(c)}%${c.p.policy.quarantine ? '' : `; ${quarIncome(c)}`}. The warning tells only while the quarantine is kept.`, fx: (c) => { if (c.p.cap != null) c.state.prov[c.p.cap].pop.vinlandic = (c.state.prov[c.p.cap].pop.vinlandic || 0) + 150; c.p.policy.quarantine = true; c.state.flags.warned = true; } },
      { t: 'Shelter them.', tip: (c) => (c.p.cap != null ? `+150 people at ${capName(c)}.` : ''), fx: (c) => { if (c.p.cap != null) c.state.prov[c.p.cap].pop.vinlandic = (c.state.prov[c.p.cap].pop.vinlandic || 0) + 150; } },
    ], ai: 0,
  },
  desoto: {
    title: 'An entrada in the south', art: '✠',
    text: () => `A Castilian army with horses and pigs has landed in the south and marches inland, burning and demanding gold and guides. Rumour says the horsed peoples and the iron-trading chiefdoms are bleeding it at every river crossing.`,
    options: [{ t: 'Let them bleed.', fx: () => {} }], ai: 0, pause: false,
  },
  turning: {
    title: 'The tide of war turns', art: '⚔',
    text: (c) => `In the long war with ${nm(c, c.data.enemy)}, the old advantages are gone. They have captured our iron and our smiths; they have learned to break the shield-wall. Neither side can destroy the other.`,
    options: [{ t: 'Then we must find another way.', fx: () => {} }], ai: 0, pause: false,
  },
  epidemic_north: {
    title: 'The strangers’ sickness', art: '✝',
    text: (c) => `A sickness came ashore from the fishing fleet at ${c.world.P[c.data.i].name}. Our people have no defence against it — three hundred years without the crowd-sicknesses have left us as naive as the people of the land.`,
    options: [
      { t: 'Carry the sick out to the islands.', tip: (c) => `−10 goods. The sickness can travel no more than ${N.localReach} lands from ${c.world.P[c.data.i].name}; otherwise nothing bounds it.`, cost: { goods: 10 }, fx: (c) => { c.state.prov[c.data.i].local = true; } },
      { t: 'Nurse them in the halls, and pray to Hvítakristr.', tip: (c) => `${L(c, 'Keepers', 5)}. Nothing bounds how far the sickness travels.`, fx: (c) => { est(c, 'keepers', 5); } },
      { t: 'Burn the landing-booths.', tip: (c) => `Quarantine from now on, and the fleet trade ends${c.state.flags.fleetTrade ? ` (−${N.fleetGoods} goods a year)` : ''}: a sickness comes ashore in ${sickPct(c, false, true, c.state.flags.warned)}% of years, not ${sickNow(c)}%${c.p.policy.quarantine ? '' : `; ${quarIncome(c)}`}.`, fx: (c) => { c.p.policy.quarantine = true; c.state.flags.fleetTrade = false; } },
    ], ai: 1,
  },
  // ---- matters before the thing: the estates and the neighbours make demands (human seat only; trigger in eventsYear) ----
  chiefs_demand: {
    title: 'The great houses want the common', art: '⚖', roll: needHouse,
    text: (c) => `${house(c)} and two other houses came to ${moot(c)} with their followings behind them. They ask that the common pasture above ${capName(c)} be divided among the houses that can stock it. The free farmers stood silent, counting spears.`,
    options: [
      { t: 'Divide the common among the houses.', tip: (c) => `${L(c, 'Chiefs', 12)}, influence +4; +6 horses at the chief seat. ${L(c, 'Farmers', -12)}, influence −2.`, fx: (c) => { est(c, 'chiefs', 12, 4); est(c, 'farmers', -12, -2); if (c.p.cap != null) c.state.prov[c.p.cap].h += 6; } },
      { t: 'The common stays common.', tip: (c) => `${L(c, 'Farmers', 8)}, influence +2. ${L(c, 'Chiefs', -10)}${c.p.houses && c.p.houses.length >= 2 && c.p.feuds.length < 2 ? '; 40%: a slighted house starts a feud' : ''}.`, fx: (c) => { est(c, 'farmers', 8, 2); est(c, 'chiefs', -10); if (c.p.houses && c.p.houses.length >= 2 && c.p.feuds.length < 2 && chance(c.state, 0.4)) { c.p.feuds.push({ id: c.state.nextId++, a: c.p.houses[0].name, b: c.p.houses[1].name, int: 1, since: c.state.y }); c.result = `${c.p.houses[0].name} took it as an insult. There is a new feud.`; } } },
      { t: 'Buy the houses off with iron.', tip: (c) => `−40 kg iron. ${L(c, 'Chiefs', 6)}.`, cost: { iron: 40 }, fx: (c) => { est(c, 'chiefs', 6); } },
    ], ai: 1,
  },
  smiths_demand: {
    title: 'The smiths ask for the charcoal-woods', art: '⛏',
    text: (c) => `The smiths and ore-walkers came to ${moot(c)} black to the elbows. A bloomery eats a wood in a season, they say, and the farmers fell what the furnaces need. They ask that the woods nearest the bogs be theirs alone, by law.`,
    options: [
      { t: 'Give them the woods.', tip: (c) => `−10 goods. ${L(c, 'Smiths', 12, false)}, influence +3: the smelt ${smeltTip(c, 12)} at that loyalty. ${L(c, 'Farmers', -8)}.`, cost: { goods: 10 }, fx: (c) => { est(c, 'smiths', 12, 3); est(c, 'farmers', -8); } },
      { t: 'The woods are every household’s.', tip: (c) => `${L(c, 'Farmers', 5)}. ${L(c, 'Smiths', -12, false)}: the smelt ${smeltTip(c, -12)} at that loyalty.`, fx: (c) => { est(c, 'farmers', 5); est(c, 'smiths', -12); } },
    ], ai: 1,
  },
  keepers_demand: {
    title: 'The keepers would write down the law', art: '❦', roll: needHouse,
    text: (c) => `${hasThing(c) && c.p.lawspeaker ? `The law-speaker ${c.p.lawspeaker.name}` : 'The eldest of the keepers'} is old, and only two men living can recite the whole law. The keepers ask for calfskins and a winter’s keep to set it down in runes. ${house(c)} mutter that a law written down cannot be remembered differently when a great house needs it to be.`,
    options: [
      { t: 'Pay for the calfskins.', tip: (c) => `−25 goods. Saga-memory +8; ${L(c, 'keepers', 10)}, influence +4. ${L(c, 'Chiefs', -6)}.`, cost: { goods: 25 }, fx: (c) => { sagaGain(c.p, 8); est(c, 'keepers', 10, 4); est(c, 'chiefs', -6); } },
      { t: 'The law lives in the mouth.', tip: (c) => `${L(c, 'Chiefs', 6)}. ${L(c, 'Keepers', -8)}; saga-memory −4.`, fx: (c) => { est(c, 'chiefs', 6); est(c, 'keepers', -8); sagaGain(c.p, -4); } },
    ], ai: 1,
  },
  fosterage: {
    title: 'A foster-son is offered', art: '⚭',
    text: (c) => `A leading man of ${nm(c, c.data.pid)} came with his youngest son, a boy of eight winters. Let him grow up in a hall of the ship-people, he says, and learn their speech; and let a boy of yours come to us. That is how kin are made where there has been no wedding.`,
    options: [
      { t: 'Take the boy, and send one of ours.', tip: (c) => `+1 marriage tie; ${opTip(c, c.data.pid, 25)}. Our speech −3 (now ${n0(c.p.lang)}). 15%: they learn what a smith’s boy knows, and gain a smith.`, can: (c) => { const q = c.state.pol[c.data.pid]; return q && q.alive ? null : 'That people is no more.'; }, fx: (c) => { const r = getRel(c.state, c.p.id, c.data.pid); r.mar = (r.mar || 0) + 1; r.marY = c.state.y; r.op = clamp(r.op + 25, -100, 100); r.contact = true; c.p.lang = Math.max(0, c.p.lang - 3); if (chance(c.state, 0.15)) c.state.pol[c.data.pid].smiths += 1; } },
      { t: 'Take the boy; ours stay home.', tip: (c) => `${opTip(c, c.data.pid, 10)}. No marriage tie.`, fx: (c) => { const r = getRel(c.state, c.p.id, c.data.pid); r.op = clamp(r.op + 10, -100, 100); r.contact = true; } },
      { t: 'Send him home with gifts.', tip: (c) => `−10 goods. No offence is taken; ${L(c, 'keepers', 5)}.`, cost: { goods: 10 }, fx: (c) => { est(c, 'keepers', 5); } },
    ], ai: 1,
  },
  hunger_winter: {
    title: 'They come to the fences, starving', art: '❄',
    text: (c) => `The caribou did not come and the ice took the seal-hunters’ luck. Families of ${nm(c, c.data.pid)} stand at the fences of ${capName(c)} with nothing in their hands. Our own byres are not full.`,
    options: [
      { t: 'Open the storehouses.', tip: (c) => { const q = c.state.pol[c.data.pid], k = q && q.alive && q.cap != null && c.p.cap != null ? Math.min(200, (c.state.prov[q.cap].pop[q.culture] || 0) * 0.03) : 0; return `−25 goods. ${opTip(c, c.data.pid, 25)}.${k > 1 ? ` ${n0(k)} of them stay at ${capName(c)} and marry in.` : ''}`; }, cost: { goods: 25 }, fx: (c) => { const r = getRel(c.state, c.p.id, c.data.pid); r.op = clamp(r.op + 25, -100, 100); r.contact = true; const q = c.state.pol[c.data.pid]; if (q && q.alive && q.cap != null && c.p.cap != null) { const src = c.state.prov[q.cap], dst = c.state.prov[c.p.cap]; const n = Math.min(200, (src.pop[q.culture] || 0) * 0.03); if (n > 1) { src.pop[q.culture] -= n; dst.pop[q.culture] = (dst.pop[q.culture] || 0) + n; invalidatePopCache(); } } } },
      { t: 'Meat for furs, at a hard price.', tip: (c) => `+8 goods; ${opTip(c, c.data.pid, -12)}.`, fx: (c) => { c.p.goods += 8; const r = getRel(c.state, c.p.id, c.data.pid); r.op = clamp(r.op - 12, -100, 100); } },
      { t: 'We have none to spare.', tip: (c) => `${opTip(c, c.data.pid, -20)}.`, fx: (c) => { const r = getRel(c.state, c.p.id, c.data.pid); r.op = clamp(r.op - 20, -100, 100); } },
    ], ai: 2,
  },
  tribute_asked: {
    title: 'They ask tribute of us', art: '⚖',
    text: (c) => { const o = warOutlook(c.world, c.state, c.p.id, c.data.by); return `Envoys of ${nm(c, c.data.by)} sat in the hall and named the price of their friendship: ${c.data.amt} goods every year.${o ? ` They can field ${o.theirMen} men; we, ${o.ourMen}.` : ''} Among the peoples of this country the strong take tribute of the weak, and defend those who pay.`; },
    options: [
      { t: 'Pay it.', tip: (c) => `We pay ${c.data.amt} goods a year: a tenth of our yearly income, 5 at the least, fixed today. While we pay they are our lord: they join our defence when we are attacked and make no war on us; ${opTip(c, c.data.by, 10)}, and it settles 12 higher. Renown −${TIES.payRenown}; ${L(c, 'Chiefs', -TIES.payChiefs)}. To stop paying later costs 15 opinion.`,
        can: (c) => { const l = lordOf(c.state, c.p.id); return l && l !== c.data.by ? `We already pay tribute to ${nm(c, l)}: a people has one lord.` : null; },
        fx: (c) => { const r = getRel(c.state, c.p.id, c.data.by); r.tribute = { from: c.p.id, to: c.data.by, amt: c.data.amt }; r.contact = true; r.op = clamp(r.op + 10, -100, 100); c.p.prestige -= TIES.payRenown; est(c, 'chiefs', -TIES.payChiefs); } },
      { t: 'Refuse.', tip: (c) => {
        const q = c.state.pol[c.data.by], o = q && q.alive ? warOutlook(c.world, c.state, c.p.id, q.id) : null;
        const after = opNow(c, c.data.by) - TIES.refuseOp;
        return `${opTip(c, c.data.by, -TIES.refuseOp)}. Nothing is paid.${o ? ` A people looks for a war with us when its opinion is below −15 and it does not think us much stronger${after < -15 ? ' (it will be)' : ' (it will not be yet)'}: ${n1(o.chanceAYear * N.threatTimes * 100)}% a year for them, while no marriage, alliance or truce binds us.` : ''} ${pct(TIES.refuseWar)}%: they answer the refusal with war at once. They will not ask again before ${c.state.y + TIES.askAgain}.`;
      }, fx: (c) => { const r = getRel(c.state, c.p.id, c.data.by); r.contact = true; r.op = clamp(r.op - TIES.refuseOp, -100, 100); if (chance(c.state, TIES.refuseWar)) declareWar(c.world, c.state, c.data.by, c.p.id); } },
      { t: 'Offer a marriage instead.', tip: (c) => {
        const ch = acceptChance(c.world, c.state, c.p.id, c.data.by, 'marriage'), r = peekRel(c.state, c.p.id, c.data.by);
        return `−5 renown for the asking. ${n0((ch || 0) * 100)}%: they take the match. Then nothing is paid, we are kin by marriage (they do not attack kin), and ${opTip(c, c.data.by, 22 - 2 * ((r.mar || 0) + 1))}. Otherwise they take it for a refusal with an insult added: ${opTip(c, c.data.by, -TIES.refuseOp - 3)}, and ${pct(TIES.refuseWar)}% that they answer with war at once.`;
      }, cost: { prestige: 5 },
        can: (c) => { const r = peekRel(c.state, c.p.id, c.data.by); return r.marY && c.state.y - r.marY < 20 ? `The houses were joined in ${r.marY}; there is no one to wed before ${r.marY + 20}.` : (r.op || 0) < -20 ? 'They will not hear of a match below opinion −20.' : null; },
        fx: (c) => {
          const r = getRel(c.state, c.p.id, c.data.by), ch = acceptChance(c.world, c.state, c.p.id, c.data.by, 'marriage') || 0;
          r.contact = true;
          if (chance(c.state, ch)) { r.mar = (r.mar || 0) + 1; r.marY = c.state.y; r.op = clamp(r.op + 22 - r.mar * 2, -100, 100); log(c.state, `${nm(c)} and ${nm(c, c.data.by)} are joined by marriage.`, 'diplo', c.p.id); }
          else { r.op = clamp(r.op - TIES.refuseOp - 3, -100, 100); if (chance(c.state, TIES.refuseWar)) declareWar(c.world, c.state, c.data.by, c.p.id); }
        } },
    ], ai: 1,
  },
  raid: {
    title: 'Cattle driven off in the night', art: '⚔',
    text: (c) => `Young men of ${nm(c, c.data.pid)} came down on the outlying steading at ${c.data.i != null ? c.world.P[c.data.i].name : capName(c)}, drove off the cattle and burned a hayrick. No one was killed. We have no kin among them to carry a complaint.`,
    options: [
      { t: 'Send to their elders for wergild.', tip: (c) => { const o = opNow(c, c.data.pid); return `${Math.round(100 * Math.min(1, 0.35 + Math.max(0, o) / 100))}%: they pay, +12 goods, +5 opinion. Otherwise renown −4, −5 opinion (now ${n0(o)}).`; }, fx: (c) => { const r = getRel(c.state, c.p.id, c.data.pid); if (chance(c.state, 0.35 + Math.max(0, r.op) / 100)) { c.p.goods += 12; r.op = clamp(r.op + 5, -100, 100); c.result = 'Their elders sent furs and two of the cattle back. The young men were shamed.'; } else { c.p.prestige -= 4; r.op = clamp(r.op - 5, -100, 100); c.result = 'Their elders said they could not tell young men where to hunt.'; } } },
      { t: 'Answer in kind.', tip: (c) => `+15 goods, renown +3; ${opTip(c, c.data.pid, -30)}.${isAtWar(c.state, c.p.id, c.data.pid) ? '' : ' 30%: they answer with war.'}`, can: (c) => { const q = c.state.pol[c.data.pid]; return q && q.alive ? null : 'That people is no more.'; }, fx: (c) => { c.p.goods += 15; c.p.prestige += 3; const r = getRel(c.state, c.p.id, c.data.pid); r.op = clamp(r.op - 30, -100, 100); if (!isAtWar(c.state, c.p.id, c.data.pid) && chance(c.state, 0.3)) { declareWar(c.world, c.state, c.data.pid, c.p.id); c.result = 'They answered with every man they have. It is war.'; } } },
      { t: 'Let it pass.', tip: (c) => `${L(c, 'Farmers', -8)}; renown −3.`, fx: (c) => { est(c, 'farmers', -8); c.p.prestige -= 3; } },
    ], ai: 2,
  },
  news: {
    title: 'News', art: '❝',
    text: (c) => c.data.text,
    options: [{ t: 'So the world turns.', fx: () => {} }], ai: 0, pause: false,
  },
  legacy: {
    title: 'The year 1550', art: '❧',
    text: () => `Five centuries since the landfall. The world you built is tested now against smallpox and steel. The sagas will tell it as they choose — but here is how it stands.`,
    options: [{ t: 'Open the Legacy.', fx: (c) => { c.state.over = true; } }], ai: 0,
  },
};

const FEUD_OPTIONS = [
  {
    t: (c) => `Mediate at ${moot(c)}.`, tip: (c) => { const f = feudOf(c); return `−5 renown, −10 goods. ${Math.round(100 * Math.min(1, 0.35 + 0.12 * skillOf(c)))}% it holds (${lawWords(c)}): the feud ends, ${L(c, 'keepers', 5)}, influence +2. Otherwise its heat +1${f ? ` (now ${heat(f)})` : ''}.`; }, cost: { prestige: 5, goods: 10 },
    fx: (c) => {
      const f = feudOf(c); if (!f) return;
      if (chance(c.state, 0.35 + 0.12 * (c.p.lawspeaker ? c.p.lawspeaker.skill : 2))) { endFeud(c); est(c, 'keepers', 5, 2); c.result = 'Wergild is paid. The feud is settled.'; } else { f.int += 1; c.result = 'The judgment is not accepted. The feud goes on.'; }
    },
  },
  { t: 'Back the stronger house.', tip: (c) => `The feud ends. Renown −3; ${L(c, 'chiefs', -8)}.`, fx: (c) => { if (!feudOf(c)) return; endFeud(c); est(c, 'chiefs', -8); c.p.prestige -= 3; } },
  { t: 'Let blood answer blood.', tip: (c) => { const f = feudOf(c); return `${L(c, 'Chiefs', 2)}, influence +3. The feud’s heat${f ? ` (now ${heat(f)})` : ''} grows ${N.strife.grow} a year; at ${N.strife.heat} it is ${STRIFE}.`; }, fx: (c) => { est(c, 'chiefs', 2, 3); } },
];

function colonyBar(c) {
  if ((c.state.flags.coloniesFounded || []).includes(c.data.key)) return 'They have already sailed.';
  const o = c.state.prov[c.data.i].o, q = o && c.state.pol[o];
  return o && (!q || q.norse || q.type === 'european' || !q.ai || q.cap === c.data.i) ? 'The place they meant to settle is no longer free.' : null;
}
const COLONY_OPTIONS = [
  {
    t: 'Give them our blessing.',
    tip: (c) => {
      const need = COLONY_COST.settlers, pool = Math.max(0, Math.min(need, c.p.settlers || 0)), seat = seatCanGive(c, need - pool);
      const g = Math.min(10, Math.max(0, c.p.goods)), fe = Math.min(15, Math.max(0, c.p.iron));
      return `−${n0(g)} goods, −${n0(fe)} kg iron (what can be spared, 10 and 15 at most). ${n0(pool + seat)} people sail: ${n0(pool)} of our settlers${seat >= 0.5 ? ` and ${n0(seat)} from ${capName(c)}` : ''}. The daughter begins at Bond ${N.bond0} of 100, and will drift.`;
    },
    fx: (c) => {
      const need = COLONY_COST.settlers, pool = Math.max(0, Math.min(need, c.p.settlers || 0));
      const r = foundColony(c.world, c.state, c.p.id, c.data.i, { free: true, key: c.data.key });
      if (r.ok) {
        // the colony's people are real people: from the settler pool first, then from the seat; whoever cannot be found does not sail
        c.p.settlers -= pool;
        const got = pool + drawFromSeat(c, need - pool);
        const cp = c.state.prov[c.data.i].pop;
        cp.vinlandic = Math.max(0, (cp.vinlandic || 0) - (need - got));
        c.p.goods -= Math.min(10, Math.max(0, c.p.goods)); c.p.iron -= Math.min(15, Math.max(0, c.p.iron));
        invalidatePopCache();
      }
      c.result = r.msg;
    },
  },
  { t: 'Forbid it.', tip: (c) => { const cc = CANON_COLONIES.find((x) => x.key === c.data.key), again = cc && !c.state.flags['forbid2_' + c.data.key] && c.state.y + 20 <= cc.year + 40; return `${L(c, 'Chiefs', -10)}. ${again ? `They will ask once more, in ${c.state.y + 20}.` : 'They will not ask again.'}`; }, fx: (c) => { est(c, 'chiefs', -10); c.state.flags['forbid_' + c.data.key] = c.state.y; } },
];

// rolls the RNG: call only from `roll` or an option effect
function mkCandidate(c) {
  return { name: pick(c.state, MALE_NAMES), house: rollHouse(c), skill: randInt(c.state, 1, 5) };
}

// ---------- what options cost ----------
// An option may carry `cost: { goods, iron, prestige, saga }` (taken when it is chosen) and `can: (c) => null | 'why not'`.
// One helper decides whether it may be chosen; the UI greys out what cannot be paid, the AI passes over it.
const STOCK_WORDS = { goods: 'goods', iron: 'kg of iron', prestige: 'renown', saga: 'saga-memory' };
// what an option's price comes to for the people answering: goods follow the seat's price scale (core.goodsPrice)
const priceOf = (c, o, k) => (k === 'goods' ? goodsPrice(c.state, c.p, o.cost[k]) : o.cost[k]);
// goods a card pays out, on the same scale, so a reward weighs the same late in the game as early
const gain = (c, n) => goodsPrice(c.state, c.p, n);
function optBlock(c, o) {
  if (o.can) { const why = o.can(c); if (why) return why; }
  if (o.cost) for (const k in o.cost) if (!((c.p[k] || 0) >= priceOf(c, o, k))) return `Needs ${priceOf(c, o, k)} ${STOCK_WORDS[k] || k} (we have ${Math.max(0, Math.floor(c.p[k] || 0))}).`;
  return null;
}
// every option of a card with the reason it is barred (null = open); a card always keeps one way out
function optionsOf(def, c) {
  const opts = typeof def.options === 'function' ? def.options(c) : def.options;
  const why = opts.map((o) => optBlock(c, o));
  if (why.every((w) => w)) why[why.length - 1] = null;
  return { opts, why };
}
// pay, then act. The price never takes a stock below nothing (and never lifts one that is already below it).
function carry(c, o) {
  const renown0 = c.p.prestige; c.estChanged = false;
  if (o.cost) for (const k in o.cost) { const v = c.p[k] || 0, pr = priceOf(c, o, k); if (k === 'saga') sagaGain(c.p, -Math.min(pr, Math.max(0, v))); else c.p[k] = v - Math.min(pr, Math.max(0, v)); }
  o.fx(c);
  // for the Ledger: renown the card moved (price included), when an estate moved with it or it is 5 or more
  const dr = c.p.prestige - renown0;
  if (dr && (c.estChanged || Math.abs(dr) >= 4.999)) noteChange(c, 'renown', dr, c.p.prestige);
}
// the option an AI polity (or the thing, for a matter left unanswered) takes: its usual one, or the next it can pay for
function aiPick(def, c, opts, why) {
  let k = typeof def.ai === 'function' ? def.ai(c) : def.ai || 0;
  k = Math.max(0, Math.min(opts.length - 1, k | 0));
  for (let n = 0; n < opts.length && why[k]; n++) k = (k + 1) % opts.length;
  return k;
}
const ctxOf = (world, state, ev) => ({ state, world, p: state.pol[ev.pid], data: ev.data || {}, y: ev.y != null ? ev.y : state.y, title: EVENTS[ev.eid] ? EVENTS[ev.eid].title : '' });
function autoResolve(world, state, ev) {
  const def = EVENTS[ev.eid], p = state.pol[ev.pid];
  if (!def || !p || !p.alive) return;
  const ctx = ctxOf(world, state, ev);
  try { const { opts, why } = optionsOf(def, ctx); carry(ctx, opts[aiPick(def, ctx, opts, why)]); } catch (e) { console.warn('event', ev.eid, e); }
}

// people for a blessed colony come out of the seat when the settler pool is short (nobody is made from nothing)
function drawFromSeat(c, n) {
  if (!(n > 0) || c.p.cap == null) return 0;
  const pop = c.state.prov[c.p.cap].pop;
  const keys = Object.keys(pop).filter((k) => (k === 'vinlandic' || k === c.p.culture || k.startsWith('h_')) && pop[k] > 0);
  const have = keys.reduce((s, k) => s + pop[k], 0);
  const take = Math.min(n, have * 0.5);
  if (take > 0) for (const k of keys) pop[k] -= take * pop[k] / have;
  return take;
}
// the same count without taking anyone (for the card)
function seatCanGive(c, n) {
  if (!(n > 0) || c.p.cap == null) return 0;
  const pop = c.state.prov[c.p.cap].pop;
  let have = 0; for (const k in pop) if ((k === 'vinlandic' || k === c.p.culture || k.startsWith('h_')) && pop[k] > 0) have += pop[k];
  return Math.min(n, have * 0.5);
}

function doHrossreka(c, frac) {
  let taken = 0;
  for (const i of ownedProvinces(c.state, c.p.id)) { const t = c.state.prov[i].h * frac; c.state.prov[i].h -= t; taken += t; }
  const dest = ['prairiepen', 'chicago'].map((id) => c.world.idx[id]).filter((x) => x !== undefined);
  for (const i of dest) c.state.prov[i].f = Math.max(c.state.prov[i].f, 0.18 + Math.min(0.2, taken / 200));
  c.state.flags.hrossreka = c.state.y;
  c.p.prestige += 5; est(c, 'chiefs', 8);
  log(c.state, `The hrossreka: herds driven up the Straumfjörð-leið reach the grass at the Prairie Peninsula.`, 'major', c.p.id, dest[0]);
}

function forgeSword(c) {
  const used = new Set(c.p.swords.map((s) => s.name));
  const free = SWORD_NAMES.filter((n) => !used.has(n));
  const name = free.length ? pick(c.state, free) : 'Ættartangi ' + (c.p.swords.length + 1);
  const h = rollHouse(c);
  c.p.swords.push({ name, house: h, y: c.state.y });
  c.p.prestige += 8;
  log(c.state, `The sword ${name} is forged for ${h}. It will be re-forged down the generations until the blade carries names.`, 'iron', c.p.id);
}

function thingAgenda(c) {
  const d = c.data || {};
  const tithe = d.tithe != null ? d.tithe : 60, haul = d.catch != null ? d.catch : 8;
  const all = [
    { t: 'A coppice law for the járnhof woods.', tip: (() => { const j = ownedProvinces(c.state, c.p.id).filter((i) => c.state.prov[i].jarn), k = j.filter((i) => !c.state.prov[i].cop).length; return `${k ? `${k} of our ${j.length} járnhofs gain a coppice (+${N.coppice}% iron from each)` : `None of our ${j.length} járnhofs lacks a coppice: no iron is gained`}. ${L(c, 'Smiths', 8)}, influence +3.`; })(), fx: (cc) => { for (const i of ownedProvinces(cc.state, cc.p.id)) if (cc.state.prov[i].jarn) cc.state.prov[i].cop = true; est(cc, 'smiths', 8, 3); } },
    { t: 'An iron-tithe on every household.', tip: `+${tithe} kg iron; ${L(c, 'smiths', 4)}. ${L(c, 'Farmers', -10)}.`, fx: (cc) => { cc.p.iron += tithe; est(cc, 'farmers', -10); est(cc, 'smiths', 4); } },
    { t: 'New privileges for the chiefly houses.', tip: `${L(c, 'Chiefs', 12)}, influence +5. ${L(c, 'Farmers', -6)}.`, fx: (cc) => { est(cc, 'chiefs', 12, 5); est(cc, 'farmers', -6); } },
    { t: 'Honour the saga-keepers.', tip: `−10 goods. Saga-memory +5; ${L(c, 'keepers', 10)}, influence +3.`, cost: { goods: 10 }, fx: (cc) => { sagaGain(cc.p, 5); est(cc, 'keepers', 10, 3); } },
    { t: 'Fishing rights for the free farmers.', tip: `+${haul} goods; ${L(c, 'farmers', 10)}, influence +3. ${L(c, 'Chiefs', -5)}.`, fx: (cc) => { est(cc, 'farmers', 10, 3); est(cc, 'chiefs', -5); cc.p.goods += haul; } },
    { t: 'A law for the horse-herds.', tip: `+4 horses at the chief seat; ${L(c, 'chiefs', 4)}. ${herdLaw(c, 15)}`, fx: (cc) => { cc.p.flags = cc.p.flags || {}; cc.p.flags.herdUntil = Math.max(cc.p.flags.herdUntil || 0, cc.state.y + 15); if (cc.p.cap != null) cc.state.prov[cc.p.cap].h += 4; est(cc, 'chiefs', 4); } },
  ];
  // a muster is only called while there is war
  if (d.war) all.push({ t: 'A muster of every free man.', tip: (() => { const mp = c.p.manpower || 0, cap = c.p.maxMp || mp; return `Levy to its cap: ${sg(cap - mp)} men (${n0(mp)} → ${n0(cap)}). ${L(c, 'Farmers', -4)}.`; })(), fx: (cc) => { cc.p.manpower = cc.p.maxMp || cc.p.manpower; est(cc, 'farmers', -4); } });
  // three matters, fixed by the year the assembly was called (the card's own year, not the year it is read or settled);
  // no RNG: the year is scrambled so that successive things do not walk the list in step
  const s = c.y != null ? c.y : c.state.y;
  let hsh = Math.imul(s, 0x9e3779b1) >>> 0;
  const pool = [...all], out = [];
  for (let k = 0; k < 3 && pool.length; k++) { hsh = Math.imul(hsh ^ (hsh >>> 15), 0x85ebca6b) >>> 0; out.push(pool.splice((hsh >>> 8) % pool.length, 1)[0]); }
  // a feud that is still running can be brought before the assembly
  const f = feudOf(c);
  if (f) {
    const pct = (cc) => Math.min(95, 50 + 10 * (cc.p.lawspeaker ? cc.p.lawspeaker.skill : 2));
    out.push({
      t: `Bring the feud of ${f.a} and ${f.b} before ${moot(c)}.`, tip: `−5 renown. ${pct(c)}% it is settled (${lawWords(c)}): the feud ends, ${L(c, 'keepers', 5)}. Otherwise its heat +1 (now ${heat(f)}).`, cost: { prestige: 5 },
      fx: (cc) => { const g = feudOf(cc); if (!g) return; if (chance(cc.state, pct(cc) / 100)) { endFeud(cc); est(cc, 'keepers', 5); cc.result = 'Wergild is paid before the whole assembly. The feud is settled.'; } else { g.int += 1; cc.result = 'The judgment is not accepted. The feud is the worse for it.'; } },
    });
  }
  return out;
}

let _world = null; // the map the cards were last dealt on (switchPlayer is called without it)
export function switchPlayer(state, pid, world = _world) {
  const old = state.pol[state.player];
  const nw = state.pol[pid];
  if (!nw || !nw.alive) return;
  if (old) old.ai = true;
  nw.ai = false;
  const oldId = state.player;
  state.player = pid;
  // matters still waiting for the people we leave are settled by their own assembly (the AI option), not by their former leader
  if (oldId !== pid) {
    for (const ev of state.inbox.filter((e) => e.pid === oldId && e.eid !== 'legacy')) {
      const k = state.inbox.indexOf(ev); if (k < 0) continue;
      state.inbox.splice(k, 1);
      if (world) autoResolve(world, state, ev);
    }
  }
  state.followedDrift = state.followedDrift || [];
  state.followedDrift.push({ y: state.y, to: pid, from: old ? old.id : null });
  log(state, `You now lead ${polityName(state, nw)}.`, 'major', pid);
}

// ---------- firing ----------
export function fire(world, state, eid, pid, data = {}) {
  const def = EVENTS[eid];
  const p = state.pol[pid];
  if (!def || !p || !p.alive) return;
  _world = world;
  if (data == null) data = {};
  const ctx = { state, world, p, data, y: state.y, title: def.title };
  // names and houses are rolled once, here, and kept in the card's data: reading a card never consumes the RNG
  if (def.roll) { try { def.roll(ctx); } catch (e) { console.warn('event roll', eid, e); } }
  if (pid === state.player && !state.headless) {
    state.inbox.push({ uid: state.nextId++, eid, pid, data, y: state.y, m: state.m });
    if (def.pause !== false) state.pause = true;
    return;
  }
  try { const { opts, why } = optionsOf(def, ctx); carry(ctx, opts[aiPick(def, ctx, opts, why)]); } catch (e) { console.warn('event', eid, e); }
}

export function resolveInbox(world, state, uid, optIndex) {
  const k = state.inbox.findIndex((e) => e.uid === uid);
  if (k < 0) return null;
  const ev = state.inbox[k];
  const def = EVENTS[ev.eid];
  const p = state.pol[ev.pid];
  // a card of a people that is gone is dropped unanswered (the Legacy card alone outlives its people)
  if (!def || !p || (!p.alive && ev.eid !== 'legacy')) { state.inbox.splice(k, 1); return null; }
  _world = world;
  const ctx = ctxOf(world, state, ev);
  const { opts, why } = optionsOf(def, ctx);
  const j = Math.max(0, Math.min(optIndex | 0, opts.length - 1));
  if (why[j]) return why[j]; // it cannot be paid for: nothing happens and the card stays
  state.inbox.splice(k, 1);
  carry(ctx, opts[j]);
  return ctx.result || null;
}

export const isMajor = (ev) => EVENTS[ev.eid] && EVENTS[ev.eid].pause !== false;

export function renderEvent(world, state, ev) {
  const def = EVENTS[ev.eid];
  _world = world;
  const ctx = ctxOf(world, state, ev);
  const text = def.text(ctx);
  // each option says whether it can be chosen: `disabled` with the reason in `why` when its price cannot be paid
  const { opts: list, why } = optionsOf(def, ctx);
  // a tip that cannot be worked out (an old save lacking a field) is left blank rather than breaking the card
  const tipOf = (o) => {
    let t = '';
    try { t = (typeof o.tip === 'function' ? o.tip(ctx) : o.tip) || ''; } catch (e) { console.warn('event tip', ev.eid, e); return ''; }
    // the tip names the listed price; for the seat the price in goods is higher, and the tip must say what is charged
    if (o.cost && o.cost.goods) { const pr = priceOf(ctx, o, 'goods'); if (pr !== o.cost.goods) { const a = `−${o.cost.goods} goods`; t = t.includes(a) ? t.replace(a, `−${pr} goods`) : `−${pr} goods. ${t}`; } }
    return t;
  };
  const opts = list.map((o, k) => ({ t: typeof o.t === 'function' ? o.t(ctx) : o.t, tip: tipOf(o), disabled: !!why[k], why: why[k] || '' }));
  return { title: (ev.data && ev.data.title) || def.title, art: def.art || '❧', text, opts };
}

// ---------- yearly random & scheduled triggers ----------
export function eventsYear(world, state) {
  const y = state.y;
  // minor matters the player leaves unanswered are settled by the thing after a year
  for (const ev of [...state.inbox]) {
    const def = EVENTS[ev.eid];
    if (def && def.pause === false && (y * 12 + state.m) - (ev.y * 12 + ev.m) >= (ev.eid === 'thing' ? 44 : CARD_NUM.unanswered)) {
      const k = state.inbox.indexOf(ev); state.inbox.splice(k, 1);
      autoResolve(world, state, ev); // the card's own year decides its agenda; what cannot be paid for is passed over
    }
  }
  _world = world;
  // matters before the thing: about one real decision every dozen years for the human seat, from the estates and the
  // neighbours (8 quiet years, then 20 % a year). Nothing here runs, or rolls, in a headless / all-AI game.
  {
    const me = state.pol[state.player];
    const own = me && me.alive ? ownedProvinces(state, me.id) : [];
    if (me && me.alive && me.norse && me.estates && !state.headless && own.length) {
      me.flags = me.flags || {};
      if (y - (me.flags.lastMatter || 1000) >= 8 && chance(state, 0.2)) {
        const nb = [...nearPolities(world, state, me.id, 2)].map((q) => state.pol[q]).filter((q) => q && q.alive && !q.norse && q.type !== 'european' && q.type !== 'lifeline' && !isAtWar(state, me.id, q.id));
        const cold = nb.filter((q) => { const r = state.rel[[me.id, q.id].sort().join('|')]; return (r ? r.op : 0) < 25 && !(r && r.mar >= 1); });
        const pool = ['chiefs_demand', 'smiths_demand', 'keepers_demand'];
        if (nb.length) pool.push('fosterage', 'hunger_winter');
        if (cold.length) pool.push('raid', 'raid');
        const eid = pick(state, pool);
        me.flags.lastMatter = y;
        if (eid === 'raid') fire(world, state, eid, me.id, { pid: pick(state, cold).id, i: pick(state, own) });
        else if (eid === 'fosterage' || eid === 'hunger_winter') fire(world, state, eid, me.id, { pid: pick(state, nb).id });
        else fire(world, state, eid, me.id, {});
      }
    }
  }
  const home = homeland(state);
  // the hrossreka window (canon c. 1080–1120)
  if (home && !state.flags.hrossreka && y >= 1080 && y <= 1120) {
    const horses = ownedProvinces(state, home.id).reduce((s, i) => s + state.prov[i].h, 0);
    if (!state.flags.hrossrekaForbidden && horses >= 20 && (chance(state, 0.12) || y >= 1110) && !state.flags.hrossrekaAsked) { state.flags.hrossrekaAsked = y; fire(world, state, 'hrossreka', home.id); }
    else if (state.inbox.some((e) => e.eid === 'hrossreka_defiance')) { /* the news is already waiting to be read */ }
    else if (state.flags.hrossrekaHeld) { /* the thing's word held in 1116: the herd stays home */ }
    else if (state.flags.hrossrekaForbidden && y >= 1116) {
      if (home.estates && home.estates.chiefs.loy >= N.hrossHold) { state.flags.hrossrekaHeld = y; fire(world, state, 'news', home.id, { title: 'The herd stays home', text: `The houses that wanted the western grass asked again, and the chiefs held to the thing’s word (their loyalty stands at ${Math.round(home.estates.chiefs.loy)}; ${N.hrossHold} was needed). No herd goes west. The horse remains a beast of our own steadings, and the peoples of the plains will not ride.` }); }
      else fire(world, state, 'hrossreka_defiance', home.id);
    }
    else if (y === 1120 && !state.flags.hrossreka) fire(world, state, 'hrossreka_defiance', home.id);
  }
  if (home && y >= 1145 && y <= 1185 && !state.flags.herdAsked) {
    const horses = ownedProvinces(state, home.id).reduce((s, i) => s + state.prov[i].h, 0);
    if (horses < 60 || y >= 1160) { state.flags.herdAsked = y; fire(world, state, 'herd_failing', home.id); }
  }
  // canonical colonies (default-canon: happen unless the homeland forbids)
  if (home) {
    for (const cc of CANON_COLONIES) {
      state.flags.coloniesFounded = state.flags.coloniesFounded || [];
      if (state.flags.coloniesFounded.includes(cc.key)) continue;
      const forb = state.flags['forbid_' + cc.key];
      if (forb && y < forb + 20) continue;
      if (forb && state.flags['forbid2_' + cc.key]) continue;
      if (state.inbox.some((e) => e.eid === 'colony_proposal' && e.data && e.data.key === cc.key)) continue; // already before the thing
      if (y >= cc.year && y <= cc.year + 40) {
        const i = canonSiteFree(state, world, cc.key);
        if (i == null) continue;
        if (forb) state.flags['forbid2_' + cc.key] = true;
        fire(world, state, 'colony_proposal', home.id, { key: cc.key, i });
      }
    }
  }
  // the great thing every eighth year: for the homeland while it keeps a thing, and for the human seat's own people under
  // whatever government they now have (a daughter's council or captains' feast gets the same card under its own name)
  for (const p of Object.values(state.pol)) {
    if (!p.alive || !p.norse || !p.estates) continue;
    if ((y - p.founded) % 8 === 2 && (p.id === state.player || (p.homeland && (p.gov === 'thing' || p.gov === 'oligarchy')))) fire(world, state, 'thing', p.id);
  }
  // integration of homeland partner peoples
  if (home) {
    for (const q of Object.values(state.pol)) {
      if (!q.alive || !['beo', 'mik', 'inn'].includes(q.id)) continue;
      const r = state.rel[[home.id, q.id].sort().join('|')];
      if (!r || (r.mar || 0) < 2 || r.op < 55) continue;
      if (polityPopCached(state, q.id) > polityPopCached(state, home.id) * 0.7) continue;
      if (!bordering(world, state, home.id, q.id)) continue;
      // an offer that was declined is not made again for 15 years, nor while one still waits for an answer
      // (the roll comes first, so the RNG stream does not depend on the refusal)
      if (chance(state, 0.08) && !(r.joinRefused && y - r.joinRefused < 15) && !state.inbox.some((e) => e.eid === 'join_us' && e.data && e.data.pid === q.id)) fire(world, state, 'join_us', home.id, { pid: q.id });
    }
  }
  // flavour for Norse polities
  for (const p of Object.values(state.pol)) {
    if (!p.alive || !p.norse || !p.estates) continue;
    const own = ownedProvinces(state, p.id);
    if (!own.length) continue;
    const isPlayer = p.id === state.player;
    if (!isPlayer && !p.homeland) continue;
    const r = rand(state) * 1.7;
    if (r < 0.05) { const cands = own.filter((i) => !world.P[i].bog && !(state.prov[i].bogx) && ['boreal', 'forest', 'marsh'].includes(world.P[i].terrain)); if (cands.length) { const i = pick(state, cands); state.prov[i].bogx = (state.prov[i].bogx || 0) + 1; fire(world, state, 'ore_walkers', p.id, { i, placed: true }); } }
    else if (r < 0.1) { const j = own.filter((i) => state.prov[i].jarn); if (j.length && p.iron > 60) fire(world, state, 'smelt', p.id, { i: pick(state, j) }); }
    else if (r < 0.13) { if (own.some((i) => state.prov[i].h > 8)) fire(world, state, 'foal', p.id); }
    else if (r < 0.18) fire(world, state, 'saga_feast', p.id);
    else if (r < 0.22 && y < 1150) { const nb = [...nearPolities(world, state, p.id, 2)].filter((q) => !state.pol[q].norse && state.pol[q].type !== 'lifeline'); if (nb.length) fire(world, state, 'skraeling_trade', p.id, { pid: pick(state, nb) }); }
    else if (r < 0.26) { const mixed = own.filter((i) => { const t = total(state.prov[i].pop), n = norseIn(state.prov[i].pop); return t > 100 && n / t > 0.25 && n / t < 0.75; }); if (mixed.length) { const i = pick(state, mixed); const nat = Object.keys(state.prov[i].pop).find((k) => !k.startsWith('h_') && k !== 'vinlandic'); const owner = Object.values(state.pol).find((q) => q.alive && q.culture === nat); fire(world, state, 'mixed_chief', p.id, { i, native: owner ? owner.id : null }); } }
    else if (r < 0.29) { const nb = [...nearPolities(world, state, p.id, 2)].filter((q) => !state.pol[q].norse && state.pol[q].type !== 'european'); if (nb.length && p.iron > 40) fire(world, state, 'iron_dowry', p.id, { pid: pick(state, nb) }); }
    else if (r < 0.31 && y > 1100) { const woods = own.filter((i) => ['forest', 'boreal', 'hills'].includes(world.P[i].terrain)); if (woods.length) fire(world, state, 'pigs', p.id, { i: pick(state, woods) }); }
    else if (r < 0.35) { if (p.cap != null && world.P[p.cap].coastal && world.P[p.cap].lat > 40) fire(world, state, 'good_fishing', p.id); }
    else if (r < 0.38) { const north = own.filter((i) => world.P[i].lat > 46); if (north.length) fire(world, state, 'hard_winter', p.id, { i: pick(state, north) }); }
  }
}
