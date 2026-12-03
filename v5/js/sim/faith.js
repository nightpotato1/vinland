// Faith: families, kinship between faiths, and the dated developments (docs/FAITH_SCHEMA.md).
// Faith changes only by drift (the Norse ladder, core.cultureYear) and by developments. There is no conversion.
// Every number that touches balance lives in FAITH below, and all of it is scaled by FAITH.weight.
import { RELIGIONS, FAMILIES, FUSION_BY_FAITH } from './content.js';
import { cultureInfo, polityName, log, total } from './util.js';

export const FAITH = {
  enabled: true,        // faith_effects_enabled: off = faith is a label again (map colour and names only)
  weight: 1.0,          // FAITH_WEIGHT: scales every diplomatic effect below
  scope: 'all',         // 'norse' = only relations with a Norse people on one side (rollout phase A); 'all' = everyone (phase B)
  developments: true,   // the five dated developments
  // opinion: added to the level a relation drifts toward each year (opinion runs −100..100)
  op: { same: 10, kin: 5, stranger: -5 },
  // Where zero sits. The game was tuned before faith counted, when in effect every Norse people was a stranger to every
  // native one, and neighbouring native peoples were on average kin (measured: 59% of neighbouring native pairs share a
  // faith, 12% are kin, 28% strangers; the raw table averages +5.1 over them). Centring the table on those two cases
  // keeps the gaps between the tiers exactly as written above and leaves the tuned game where it was: only who likes
  // whom changes. So a Norse people gets 0 with strangers, +10 with kin, +15 with its own faith; two native peoples get
  // +5 of one faith, 0 kin, -10 strangers. The raw table (centre: null) failed the balance runs: the homeland lost about
  // ten opinion with every neighbour, and native wars fell by a fifth (docs/PROGRESS.md, v4).
  centre: { norse: 'stranger', native: 'kin' },
  // acceptance: added to the roll that decides whether an offer is taken (0.10 = ten points in a hundred)
  marriage: { same: 0.10, kin: 0.05, stranger: 0 },
  ally: { same: 0.10, kin: 0.05, stranger: 0 },
  covenant: { same: 0.20, kin: 0.10, stranger: -0.10 },
};

// ---------- what a people holds ----------
const LADDER = ['norse_christian', 'folk_christian', 'old_gods'];
export function faithReligion(p) {
  if (p.faith >= 3) return p.fusion && RELIGIONS[p.fusion] ? p.fusion : 'fusion_other';
  return LADDER[p.faith] || 'norse_christian';
}
// The faith id of a people: the Norse by their place on the ladder, everyone else by their culture.
export function faithOf(state, p) {
  if (!p) return null;
  if (p.norse) return faithReligion(p);
  return cultureInfo(state, p.culture).rel || null;
}
export const faithName = (fid) => (RELIGIONS[fid] ? RELIGIONS[fid].name : fid || '—');
export const familiesOf = (fid) => (RELIGIONS[fid] && RELIGIONS[fid].fam) || [];
export const familyNames = (fid) => familiesOf(fid).map((f) => FAMILIES[f].name).join(' & ');
// The fusion a colony reaches when it has married into a people of this culture.
export function fusionFor(state, culture) {
  const rel = culture ? cultureInfo(state, culture).rel : null;
  return FUSION_BY_FAITH[rel] || 'fusion_other';
}

// ---------- kinship between two faiths ----------
export function tierOfFaiths(fa, fb) {
  if (!fa || !fb) return null;
  if (fa === fb) return 'same';
  const A = familiesOf(fa), B = familiesOf(fb);
  for (const f of A) if (B.includes(f)) return 'kin';
  return 'stranger';
}
export function faithTier(state, A, B) { return tierOfFaiths(faithOf(state, A), faithOf(state, B)); }
export const TIER_WORDS = { same: 'of one faith with', kin: 'kin in faith to', stranger: 'strangers in faith to' };

function counts(A, B) {
  if (!FAITH.enabled || !FAITH.weight || !A || !B || A === B) return false;
  if (A.type === 'lifeline' || B.type === 'lifeline') return false;
  if (FAITH.scope !== 'all' && !A.norse && !B.norse) return false;
  return true;
}
// Added to the opinion two peoples drift toward (diplo.diploYear).
export function faithOpinion(state, A, B) {
  if (!counts(A, B)) return 0;
  const t = faithTier(state, A, B);
  if (!t) return 0;
  const zero = FAITH.centre ? FAITH.op[A.norse || B.norse ? FAITH.centre.norse : FAITH.centre.native] : 0;
  return (FAITH.op[t] - zero) * FAITH.weight;
}
// Added to an acceptance roll. kind: 'marriage' | 'ally' | 'covenant'.
export function faithAccept(state, A, B, kind) {
  if (!counts(A, B) || !FAITH[kind]) return 0;
  const t = faithTier(state, A, B);
  return t ? FAITH[kind][t] * FAITH.weight : 0;
}
// For the UI: everything faith does between two peoples, in one object.
export function faithBetween(state, A, B) {
  const fa = faithOf(state, A), fb = faithOf(state, B);
  const tier = tierOfFaiths(fa, fb);
  const shared = familiesOf(fa).filter((f) => familiesOf(fb).includes(f)).map((f) => FAMILIES[f].name);
  return { fa, fb, tier, shared, op: faithOpinion(state, A, B), marriage: faithAccept(state, A, B, 'marriage'), ally: faithAccept(state, A, B, 'ally'), covenant: faithAccept(state, A, B, 'covenant') };
}

// ---------- developments: dated modifiers on a faith (never a conversion, never a new colour) ----------
// Their years come from the game's seed alone, so they are the same in every run of a seed and cost no dice.
function seedRoll(state, salt) {
  let t = ((state.seed | 0) ^ Math.imul(salt, 0x9e3779b1)) + 0x6d2b79f5 | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const between = (state, salt, a, b) => a + Math.floor(seedRoll(state, salt) * (b - a + 1));

export const DEVELOPMENTS = {
  chaco: { name: 'The Chacoan pilgrimage', faith: 'southwest', blurb: 'The roads lead to the great houses: steadier in war-weariness, slower to take up arms.' },
  secc: { name: 'The Southeastern Ceremonial Complex', faith: 'mississippian', blurb: 'The chiefs’ rites bind the mound towns: larger levies and a readier war-spirit.' },
  katsina: { name: 'The katsina cult', faith: 'southwest', blurb: 'The masked dances hold the great towns together: they recover sooner from war.' },
  sundance: { name: 'The Sun Dance', faith: 'plains', blurb: 'The riders gather at midsummer: larger war-bands, and they recover sooner from war.' },
  mide: { name: 'The Midewiwin', faith: 'algonquian', blurb: 'The medicine lodge: fewer die in a sickness, and the people recover sooner from war.' },
};
const DEV = {
  chacoAggr: 0.7, chacoRecover: 3, chacoShock: 25, chacoGoods: 8,
  seccAggr: 1.15, seccLevy: 1.10, seccFaded: 0.5, seccEnd: 1540,
  katsinaRecover: 3, katsinaTown: 8000,
  sunLevy: 1.15, sunRecover: 3, sunFrom: 1400,
  mideRecover: 3, mideDisease: 0.85,
};

export function devYears(state) {
  if (!state.dev) state.dev = { chacoEnd: between(state, 11, 1130, 1150), katsinaFrom: between(state, 12, 1300, 1325), mideFrom: between(state, 13, 1450, 1550), told: {} };
  return state.dev;
}
// Which developments touch this people now (ids).
export function activeDevs(state, p) {
  if (!FAITH.developments || !p || !p.alive || p.norse || p.type === 'european') return [];
  const d = devYears(state), y = state.y, f = faithOf(state, p), out = [];
  if (f === 'southwest') {
    if (y < d.chacoEnd) out.push('chaco');
    if (y >= d.katsinaFrom && bigTown(state, p)) out.push('katsina');
  }
  if (f === 'mississippian' && y >= 1200 && y < DEV.seccEnd && (p.type === 'chiefdom' || p.type === 'paramount')) out.push('secc');
  if (f === 'plains' && p.mounted && y >= DEV.sunFrom) out.push('sundance');
  if (p.culture === 'anishinaabe' && y >= d.mideFrom) out.push('mide');
  return out;
}
// "Large (aggregated) settlements": a people with at least one great town.
function bigTown(state, p) {
  for (const pr of state.prov) if (pr.o === p.id && total(pr.pop) >= DEV.katsinaTown) return true;
  return false;
}
// Multiplier on a people's readiness to look for a war (ai.aiYear).
export function devAggr(state, p) {
  let k = 1;
  for (const id of activeDevs(state, p)) {
    if (id === 'chaco') k *= DEV.chacoAggr;
    if (id === 'secc') k *= 1 + (DEV.seccAggr - 1) * seccStrength(state);
  }
  return k;
}
// Multiplier on the levy a people can call (core.economyMonth).
export function devLevy(state, p) {
  let k = 1;
  for (const id of activeDevs(state, p)) {
    if (id === 'secc') k *= 1 + (DEV.seccLevy - 1) * seccStrength(state);
    if (id === 'sundance') k *= DEV.sunLevy;
  }
  return k;
}
// Extra war-weariness shed each year of peace (ai.aiYear).
export function devRecover(state, p) {
  let r = 0;
  for (const id of activeDevs(state, p)) {
    if (id === 'chaco') r += DEV.chacoRecover;
    if (id === 'katsina') r += DEV.katsinaRecover;
    if (id === 'sundance') r += DEV.sunRecover;
    if (id === 'mide') r += DEV.mideRecover;
  }
  return r;
}
// Multiplier on deaths in an epidemic for one culture in one province (core.diseaseMonth).
export function devDisease(state, culture) {
  if (!FAITH.developments || culture !== 'anishinaabe') return 1;
  return state.y >= devYears(state).mideFrom ? DEV.mideDisease : 1;
}
// The Complex weakens when Cahokia, its greatest centre, stands empty.
const seccStrength = (state) => (state.flags.cahokiaFell ? DEV.seccFaded : 1);

// Yearly: announce developments as they begin and end; the one-time cost of Chaco's end.
export function faithYear(world, state, fireEvent) {
  if (!FAITH.developments) return;
  const d = devYears(state), y = state.y;
  const holders = (fid) => Object.values(state.pol).filter((p) => p.alive && !p.norse && p.type !== 'european' && faithOf(state, p) === fid);
  if (y === d.chacoEnd && !d.told.chacoEnd) {
    d.told.chacoEnd = y;
    const pue = state.pol.pue;
    for (const p of holders('southwest')) { p.exhaustion = Math.min(100, (p.exhaustion || 0) + DEV.chacoShock); p.goods = Math.max(0, p.goods - DEV.chacoGoods); }
    log(state, 'The great houses of Chaco fall silent. The pilgrim roads are empty, and the peoples of the desert go their own ways.', 'info', pue && pue.alive ? 'pue' : null, pue && pue.alive ? pue.cap : null);
  }
  if (y === 1200 && !d.told.secc && holders('mississippian').length) {
    d.told.secc = y;
    log(state, 'Among the mound towns of the south the chiefs’ rites spread from town to town: one ceremonial world from the great river to the sea.', 'info');
  }
  if (y === d.katsinaFrom && !d.told.katsina && holders('southwest').length) {
    d.told.katsina = y;
    log(state, 'Masked dancers are seen in the towns of the desert peoples: the katsinas have come.', 'info');
  }
  if (y === d.mideFrom && !d.told.mide && state.pol.ani && state.pol.ani.alive) {
    d.told.mide = y;
    log(state, 'The Anishinaabe raise the medicine lodge: the Midewiwin is founded.', 'info', 'ani', state.pol.ani.cap);
  }
  if (!d.told.sundance && y >= DEV.sunFrom) {
    const riders = Object.values(state.pol).find((p) => activeDevs(state, p).includes('sundance'));
    if (riders) {
      d.told.sundance = y;
      log(state, `${polityName(state, riders)} gather at midsummer for the Sun Dance. The horse made the gathering possible; the horse came from Vínland.`, 'major', riders.id, riders.cap);
      const me = state.pol[state.player];
      if (fireEvent && me && me.alive && !state.headless) fireEvent(state, 'news', state.player, { title: 'The Sun Dance', text: `Traders from the west speak of a great midsummer gathering among the riders of the grass: ${polityName(state, riders)} raise a lodge to the sun, and whole nations camp together around it. Such camps could not be fed or moved without horses — and the horses on the grass are the grandchildren of the herds our people once drove west.` });
    }
  }
}

// For the UI: the legend of the religion map, grouped by family. present: a Set of faith ids on the map now.
export function faithLegend(present) {
  const out = [];
  for (const fam in FAMILIES) {
    const rows = [];
    for (const id in RELIGIONS) {
      const r = RELIGIONS[id];
      if (present && !present.has(id)) continue;
      // a fusion faith is listed once, under its partner's family (the Norse family holds the old gods alone)
      const home = r.fusion ? (r.fam[1] || 'norse') : r.fam[0];
      if (home === fam) rows.push([r.color, r.name, id]);
    }
    if (rows.length) out.push({ fam, name: FAMILIES[fam].name, rows });
  }
  return out;
}
