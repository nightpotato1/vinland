// Ties among the peoples (v5). The native peoples are bound to each other the way the player's people is bound to
// its neighbours: by marriage, by tribute and its protection, and by leagues. This module only READS the state: who is
// kin to whom, who pays whom, who sits at whose council fire, and what each of those is worth in numbers. The yearly
// behaviour that makes and breaks the ties is in natives.js; war.js, diplo.js, ai.js and outlook.js read them here.
// It imports nothing that imports it (no war.js, no diplo.js).
import { CULTURES } from './content.js';
import { peekRel, polityName } from './util.js';

export const TIES = {
  enabled: true,
  // --- marriage among the native peoples
  wed: 0.012,       // chance a year that a native people looks for a match with a neighbour
  wedOp: 10,        // the opinion a match needs
  wedBase: 0.4,     // the chance a match is taken at opinion 0: base + opinion/100 + faith
  wedGain: 8,       // opinion at once when the houses are joined
  // --- the web of kin (every pair of peoples, the player's included)
  kinOfKin: 5, kinCap: 10,   // opinion settles this much higher for each people both are married into
  foeOfKin: 8, foeCap: 16,   // and this much lower for each of one's marriage-kin the other is at war with
  kinAnger: 10,              // opinion lost at once with each marriage-kin of a people we declare war on
  // --- tribute and its protection
  demand: 0.05,     // chance a year, times its readiness for war, that a strong people asks tribute of a weaker neighbour
  askEdge: 1.4,     // it asks only of a people it outmatches this many times over (their sworn friends and league counted)
  lordEdge: 1.8,    // a people outmatched this many times over pays; one less outmatched refuses, and that is a cause for war
  hold: 1.1,        // a tributary pays only while its lord is at least this many times as strong as it
  shake: 0.3,       // chance a year that it stops paying once the lord is weaker than that
  yieldOp: 10,      // opinion lost when a people is made to pay
  yoke: 12,         // tribute taken by threat: opinion between the two settles this much lower for as long as it is paid
  shakeOp: 20,      // opinion lost when tribute is thrown off
  freedOp: 10,      // opinion gained with the victor when a beaten lord's tributaries are set free
  askAgain: 15,     // years before the same people asks tribute of the same neighbour again
  refuseWar: 0.15,  // chance that a refusal is answered with war at once
  payRenown: 4, payChiefs: 6, // what agreeing to pay costs a Norse people: renown, the chiefs' loyalty
  refuseOp: 15,     // opinion lost by refusing
  dropRenown: 5,    // renown lost by leaving the defence of a people who pays us
  // --- leagues
  league: 0.08,     // chance a year that a people in need joins a neighbour's council fire
  leagueOp: 45,     // the opinion it needs with that neighbour (and a marriage tie or a sworn alliance)
  threat: 1.3,      // the need: a neighbour this many times as strong as it, with opinion below 0
  leagueLeave: 15,  // a member whose opinion of the council falls below this goes its own way
  leagueMates: 20,  // opinion settles this much higher between two members of one league
  leaveOp: 30, leaveMates: 10, leaveRenown: 5, // what leaving a league costs: opinion with the council, with each member, renown
};

const live = (state, id) => { const p = state.pol[id]; return p && p.alive ? p : null; };

// The marriage-kin of every people and the foes of every people, gathered in one pass (for the yearly drift).
export function webOf(state) {
  const kin = {}, foe = {};
  for (const k in state.rel) {
    const r = state.rel[k];
    if (!(r.mar >= 1)) continue;
    const [a, b] = k.split('|');
    if (!live(state, a) || !live(state, b)) continue;
    (kin[a] || (kin[a] = [])).push(b); (kin[b] || (kin[b] = [])).push(a);
  }
  for (const w of state.wars) for (const x of w.a) for (const y of w.d) {
    (foe[x] || (foe[x] = new Set())).add(y); (foe[y] || (foe[y] = new Set())).add(x);
  }
  return { kin, foe };
}
export const kinOf = (state, pid, web) => (web || webOf(state)).kin[pid] || [];

// What the web adds to the level opinion settles at between a and b: kin they share, and kin of one at war with the other.
export function webParts(web, a, b) {
  const ka = web.kin[a] || [], kb = web.kin[b] || [];
  const shared = [], foes = [];
  for (const x of ka) if (x !== b && kb.includes(x)) shared.push(x);
  const fa = web.foe[a], fb = web.foe[b];
  if (fb) for (const x of ka) if (x !== b && fb.has(x)) foes.push(x);
  if (fa) for (const x of kb) if (x !== a && fa.has(x) && !foes.includes(x)) foes.push(x);
  return { shared, foes, kinweb: Math.min(TIES.kinCap, shared.length * TIES.kinOfKin), foekin: -Math.min(TIES.foeCap, foes.length * TIES.foeOfKin) };
}

// Tribute: the people `pid` pays (its lord), and the peoples that pay `pid`. A people has one lord: the one it pays most.
export function lordOf(state, pid) {
  let best = null, amt = -1;
  for (const k in state.rel) {
    const t = state.rel[k].tribute;
    if (t && t.from === pid && t.amt > amt && live(state, t.to)) { best = t.to; amt = t.amt; }
  }
  return best;
}
export function tributeOf(state, pid) { // { to, amt, until } or null
  const l = lordOf(state, pid);
  return l ? peekRel(state, pid, l).tribute : null;
}
export function tributariesOf(state, pid) {
  const out = [];
  for (const k in state.rel) {
    const t = state.rel[k].tribute;
    if (t && t.to === pid && live(state, t.from)) out.push({ id: t.from, amt: t.amt, until: t.until || null });
  }
  return out;
}

// Leagues: a head (a confederacy, or a people others have joined) and its member peoples (member.overlord = head.id).
export const isLeagueHead = (p) => !!p && (p.type === 'confederacy' || !!p.league);
export function leagueHeadOf(state, pid) { // the head of the league pid belongs to (itself, if it is one), or null
  const p = state.pol[pid];
  if (!p) return null;
  if (p.overlord && live(state, p.overlord)) return p.overlord;
  return isLeagueHead(p) && membersOf(state, pid).length ? pid : null;
}
export function membersOf(state, head) {
  const out = [];
  for (const q of Object.values(state.pol)) if (q.alive && q.overlord === head) out.push(q.id);
  return out;
}
export function leagueMates(state, pid) { // every other people of pid's league, the head included
  const head = leagueHeadOf(state, pid);
  if (!head) return [];
  return [head, ...membersOf(state, head)].filter((x) => x !== pid);
}
export const sameLeague = (state, a, b) => { const h = leagueHeadOf(state, a); return !!h && h === leagueHeadOf(state, b); };
// What a league calls its law, and itself (the Haudenosaunee have their own words for both).
export const lawName = (state, head) => (head === 'hau' ? 'the Great Law' : 'the league’s law');
export const leagueName = (state, head) => { const H = state.pol[head]; return !H ? 'the league' : H.type === 'confederacy' ? polityName(state, H) : `the league of the ${polityName(state, H)}`; };

// Who stands behind a people beyond its own men: its lord and its league. (Sworn allies and bound colonies are
// counted by war.declareWar; these are the ties this module adds.)
export function backers(state, pid) {
  const out = leagueMates(state, pid);
  const l = lordOf(state, pid);
  if (l && !out.includes(l)) out.push(l);
  return out;
}

// One culture group or one faith: the peoples that may share a council fire.
export function leagueKin(state, A, B, tier) {
  const ga = (CULTURES[A.culture] || {}).group, gb = (CULTURES[B.culture] || {}).group;
  return (ga && ga === gb) || tier === 'same';
}

// Everything that binds one people, for its page: read only.
export function tiesOf(state, pid) {
  const p = state.pol[pid];
  const out = { kin: [], allies: [], trade: [], truces: [], feuds: [], lord: null, tributaries: tributariesOf(state, pid), head: null, members: [], mates: [] };
  if (!p) return out;
  for (const k in state.rel) {
    const [a, b] = k.split('|');
    if (a !== pid && b !== pid) continue;
    const o = a === pid ? b : a, r = state.rel[k];
    if (!live(state, o)) continue;
    if (r.mar >= 1) out.kin.push({ id: o, n: r.mar, lapses: (r.marY || 0) + 40 });
    if (r.ally) out.allies.push(o);
    if (r.trade) out.trade.push(o);
    if (r.truce > state.y) out.truces.push({ id: o, until: r.truce });
    if (r.feud) out.feuds.push(o);
  }
  const t = tributeOf(state, pid);
  if (t) out.lord = { id: t.to, amt: t.amt, until: t.until || null };
  out.head = leagueHeadOf(state, pid);
  if (out.head) { out.members = membersOf(state, out.head); out.mates = leagueMates(state, pid); }
  return out;
}
