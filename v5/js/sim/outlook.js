// What a war between two peoples would look like today, for the diplomacy sheet and the Ledger. Pure: reads only.
// The numbers are the same ones the rules use: the levy pool and cap (core.economyMonth, war.armyCap), who joins a
// defence (war.declareWar), and the test an AI people applies before it attacks a neighbour (ai.aiYear).
import { PTYPE } from './content.js';
import { peekRel, isAtWar, polityName } from './util.js';
import { armyCap, fieldMen, armsFactor } from './war.js';
import { polityPopCached } from './core.js';
import { TIES, lordOf, leagueMates, kinOf } from './ties.js';

// The men a people could put in the field now: its levy at home plus those already under arms, never more than the cap.
export function fieldable(state, p) {
  return Math.round(Math.min(armyCap(state, p), levyNow(state, p) + fieldMen(p)));
}
// The levy at home. In the very first month of a game the pool has not been counted yet: it will open at six tenths
// of its ceiling (core.economyMonth), so that is what is shown.
export function levyNow(state, p) {
  if (p.maxMp != null) return p.manpower || 0;
  let cap = polityPopCached(state, p.id) * (PTYPE[p.type] || PTYPE.chiefdom).levy;
  if (p.norse && p.estates) cap *= 0.7 + 0.6 * p.estates.chiefs.loy / 100;
  return 0.6 * cap;
}
// The strength an AI weighs when it looks for a war (mirrors ai.js strength()).
export function aiStrength(state, p) {
  const pop = polityPopCached(state, p.id);
  return Math.min(p.maxMp || pop * 0.1, 3 * (200 + 4 * Math.sqrt(pop))) * (p.mounted ? 1.4 : 1) * (1 + Math.min(0.3, p.iron / 1000)) * (p.type === 'european' ? 3 : 1) * armsFactor(state, p);
}
// Who would join B's defence if A declared war on B today (mirrors war.declareWar), and who would march with A.
// `why` gives each defender's reason, by id.
export function sidesIfWar(state, a, b) {
  const A = state.pol[a], B = state.pol[b];
  const att = [a], def = [b], why = {};
  const lordA = TIES.enabled ? lordOf(state, a) : null, lordB = TIES.enabled ? lordOf(state, b) : null;
  for (const p of Object.values(state.pol)) {
    if (!p.alive || p.id === a || p.id === b) continue;
    if (p.parent === a && p.status === 'colony') att.push(p.id);
  }
  for (const p of Object.values(state.pol)) {
    if (!p.alive || p.id === a || p.id === b || att.includes(p.id)) continue;
    if (p.parent === a || p.overlord === a || (A.overlord && (p.id === A.overlord || p.overlord === A.overlord))) continue;
    if (p.id === lordA || (TIES.enabled && lordOf(state, p.id) === a)) continue;
    const rb = peekRel(state, p.id, b);
    const reason = rb.ally ? 'sworn ally' : p.parent === b && p.status === 'colony' ? 'bound colony' : B.overlord && p.id === B.overlord ? 'the head of their league' : (p.overlord && p.overlord === B.overlord && B.overlord) || p.overlord === b ? 'of their league' : p.id === lordB ? 'the lord they pay' : B.parent === p.id && B.status === 'colony' && B.ai === false ? 'their mother-land' : null;
    if (reason && !isAtWar(state, p.id, a)) { def.push(p.id); why[p.id] = reason; }
  }
  return { att, def, why };
}
// Everything the player needs to judge a war with B before starting it.
export function warOutlook(world, state, a, b) {
  const A = state.pol[a], B = state.pol[b];
  if (!A || !B) return null;
  const { att, def, why } = sidesIfWar(state, a, b);
  const row = (id) => { const p = state.pol[id]; return { id, name: polityName(state, p), men: fieldable(state, p), levy: Math.round(levyNow(state, p)), cap: Math.round(armyCap(state, p)), mounted: !!p.mounted, iron: Math.round(p.iron || 0), arms: armsFactor(state, p), why: why[id] || null }; };
  const ours = att.map(row), theirs = def.map(row);
  const sum = (L) => L.reduce((n, x) => n + x.men, 0);
  // would B's AI attack A? (ai.aiYear's own test; it also needs to be at peace, rested, and to roll its yearly chance)
  const r = peekRel(state, a, b);
  const aggr = (PTYPE[B.type] || PTYPE.chiefdom).aggr;
  const sB = aiStrength(state, B);
  let sA = aiStrength(state, A);
  // a league is weighed as one, and a lord stronger than they are keeps them off altogether (ai.aiYear)
  const mates = TIES.enabled ? leagueMates(state, a) : [];
  for (const m of mates) sA += aiStrength(state, state.pol[m]);
  const lordA = TIES.enabled ? lordOf(state, a) : null;
  const shield = lordA && lordA !== b && aiStrength(state, state.pol[lordA]) > sB ? lordA : null;
  const barred = r.ally ? 'they are our allies' : r.truce > state.y ? `a truce holds until ${r.truce}` : (r.mar || 0) >= 1 ? 'we are kin by marriage'
    : TIES.enabled && r.tribute && r.tribute.to === b ? 'we pay them tribute'
    : shield ? `${polityName(state, state.pol[shield])}, the lord we pay, is stronger than they are` : null;
  const grudge = r.op < -15 && sA < sB * 1.2;       // they dislike us and we are not much stronger
  const prey = sA < sB * (0.3 + 0.4 * aggr) && r.op <= 10 * aggr; // we look weak and they are not fond of us
  // the peoples married into theirs: each thinks worse of us the day we attack (war.declareWar)
  const kin = TIES.enabled ? kinOf(state, b).filter((k) => k !== a && !att.includes(k)) : [];
  return {
    ours, theirs, ourMen: sum(ours), theirMen: sum(theirs),
    aggr, chanceAYear: aggr * 0.014,
    wouldAttack: !barred && B.ai !== false && B.type !== 'european' && B.type !== 'lifeline' && (grudge || prey),
    why: barred ? `They will not attack: ${barred}.` : grudge ? `They dislike us (opinion ${Math.round(r.op)}, below −15) and do not think us much stronger.` : prey ? 'They think us weak and are not fond of us.' : `They have no cause: opinion ${Math.round(r.op)} is not below −15, and we do not look weak to them.`,
    strengthUs: Math.round(sA), strengthThem: Math.round(sB), leagued: mates.length, kin,
  };
}
