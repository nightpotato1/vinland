// What the native peoples do with each other, year by year (v5): they marry, the strong ask tribute of the weak, the
// weak throw it off when they can, and peoples in need gather at a neighbour's council fire. Every rule here is one the
// player's own people is under as well (sim/ties.js holds the numbers); this file is only who chooses what, and when.
import { PTYPE } from './content.js';
import { chance, pick } from './rng.js';
import { peekRel, getRel, clamp, log, polityName, isAtWar, warsOf, neighborsOfPolity, nearPolities } from './util.js';
import { strengthOf, demandAmount } from './diplo.js';
import { faithAccept, faithTier } from './faith.js';
import { TIES, lordOf, isLeagueHead, membersOf, sameLeague, leagueKin, leagueName } from './ties.js';
import { declareWar } from './war.js';

const GRACE = 10; // no tribute is asked of the player in the first ten years of a game (as ai.THREAT.grace)
const native = (p) => !!p && p.alive && !p.norse && p.type !== 'european' && p.type !== 'lifeline';

export function tiesYear(world, state, fireEvent) {
  if (!TIES.enabled) return;
  const y = state.y;
  const seat = state.pol[state.player];
  const human = seat && seat.alive && seat.ai === false ? seat : null;
  // the saga log holds only what happens within the player's horizon
  const known = human ? nearPolities(world, state, human.id, 3) : null;
  const tell = (text, a, b, kind = 'diplo') => { if (known && (known.has(a) || known.has(b) || a === human.id || b === human.id)) log(state, text, kind, a, null, b); };
  const S = {};
  const str = (id) => (S[id] != null ? S[id] : (S[id] = strengthOf(state, id)));
  const nm = (id) => polityName(state, state.pol[id]);
  const count = (k) => { const c = state.flags.ties || (state.flags.ties = {}); c[k] = (c[k] || 0) + 1; }; // a tally for the Ledger's World page

  // 1. tribute thrown off: a people pays only while its lord is clearly the stronger (tribute sworn in a peace runs its years)
  for (const k in state.rel) {
    const r = state.rel[k], t = r.tribute;
    if (!t || t.until) continue;
    const F = state.pol[t.from], T = state.pol[t.to];
    if (!F || !T || !F.alive || !T.alive) { r.tribute = null; continue; }
    if (F.ai === false || isAtWar(state, F.id, T.id)) continue; // the player decides for themself
    if (str(T.id) >= TIES.hold * str(F.id) || !chance(state, TIES.shake)) continue;
    r.tribute = null; r.op = clamp(r.op - TIES.shakeOp, -100, 100); count('thrownOff');
    tell(`${nm(F.id)} send no more tribute to ${nm(T.id)}.`, F.id, T.id);
    if (T === human) fireEvent(state, 'news', T.id, { title: `${nm(F.id)} send no more tribute`, text: `The ${nm(F.id)} have stopped paying. A people pays only while its lord is at least ${TIES.hold} times as strong as it: our strength is ${Math.round(str(T.id))} and theirs ${Math.round(str(F.id))}. Their opinion of us falls ${TIES.shakeOp}. We are no longer bound to defend them.` });
  }
  // 2. leagues that have lost their head or their members; members who no longer trust the council
  for (const m of Object.values(state.pol)) {
    if (!m.alive || !m.overlord || !native(m)) continue;
    const H = state.pol[m.overlord];
    if (!H || !H.alive) { m.overlord = null; m.status = null; continue; }
    if (!m.ai || H.type === 'confederacy') continue;
    const r = peekRel(state, m.id, H.id);
    if (r.op >= TIES.leagueLeave) continue;
    m.overlord = null; m.status = null;
    const rr = getRel(state, m.id, H.id); rr.ally = false; rr.op = clamp(rr.op - 10, -100, 100);
    m.history.push({ y, t: 'left_league', with: H.id });
    tell(`${nm(m.id)} leave the council fire of ${nm(H.id)}.`, m.id, H.id);
  }
  for (const p of Object.values(state.pol)) if (p.league && !membersOf(state, p.id).length) delete p.league;

  // 3. each native people in turn
  const pols = Object.values(state.pol).filter((p) => native(p) && p.ai);
  const friendsOf = (id) => { // the sworn allies of a people
    const out = [];
    for (const k in state.rel) { if (!state.rel[k].ally) continue; const [a, b] = k.split('|'); if (a === id && state.pol[b] && state.pol[b].alive) out.push(b); else if (b === id && state.pol[a] && state.pol[a].alive) out.push(a); }
    return out;
  };
  const backed = (id) => { // its own strength and that of everyone sworn to stand with it
    const seen = new Set([id]);
    for (const f of friendsOf(id)) seen.add(f);
    const q = state.pol[id], head = q.overlord || (isLeagueHead(q) ? id : null);
    if (head) { seen.add(head); for (const m of membersOf(state, head)) seen.add(m); }
    let s = 0; for (const x of seen) if (state.pol[x] && state.pol[x].alive) s += str(x);
    return s;
  };
  for (const p of pols) {
    if (!p.alive) continue;
    const aggr = (PTYPE[p.type] || PTYPE.chiefdom).aggr;
    const wed = chance(state, TIES.wed);
    const ask = aggr >= 0.3 && chance(state, TIES.demand * aggr);
    const gather = chance(state, TIES.league);
    if (!wed && !ask && !gather) continue;
    const nb = [...neighborsOfPolity(world, state, p.id)].map((id) => state.pol[id]).filter((q) => q && q.alive && q.type !== 'european' && q.type !== 'lifeline');
    if (!nb.length) continue;

    // marriage: with the best-liked neighbour who will hear of it
    if (wed) {
      let best = null, bo = -Infinity;
      for (const q of nb) {
        if (!native(q) || isAtWar(state, p.id, q.id)) continue;
        const r = peekRel(state, p.id, q.id);
        if (r.op < TIES.wedOp || (r.marY && y - r.marY < 20)) continue;
        if (r.op > bo) { bo = r.op; best = q; }
      }
      if (best && chance(state, clamp(TIES.wedBase + bo / 100 + faithAccept(state, p, best, 'marriage'), 0, 0.95))) {
        const r = getRel(state, p.id, best.id);
        r.mar = (r.mar || 0) + 1; r.marY = y; r.contact = true; r.op = clamp(r.op + TIES.wedGain, -100, 100); count('marriages');
        tell(`${nm(p.id)} and ${nm(best.id)} are joined by marriage.`, p.id, best.id);
      }
    }

    // tribute: asked of a neighbour it outmatches, their sworn friends counted
    if (ask && !p.overlord && !lordOf(state, p.id) && !warsOf(state, p.id).length) {
      const mine = str(p.id);
      const cands = nb.filter((q) => {
        if (!(native(q) || q === human) || isAtWar(state, p.id, q.id)) return false;
        const r = peekRel(state, p.id, q.id);
        if (r.ally || r.truce > y || (r.mar || 0) >= 1 || r.tribute) return false;
        if (r.askY && y - r.askY < TIES.askAgain) return false; // asked not long ago
        if (q.overlord || isLeagueHead(q) || lordOf(state, q.id) || sameLeague(state, p.id, q.id)) return false;
        if (p.cap != null && q.cap != null && world.dist(p.cap, q.cap) > (p.mounted ? 1500 : 900)) return false;
        if (q === human) {
          if (y < (state.scenario || 1000) + GRACE) return false;
          if (state.inbox.some((e) => e.eid === 'tribute_asked')) return false;
        }
        return mine >= TIES.askEdge * backed(q.id);
      });
      if (cands.length) {
        const q = pick(state, cands);
        getRel(state, p.id, q.id).askY = y;
        if (q === human) {
          fireEvent(state, 'tribute_asked', q.id, { by: p.id, amt: demandAmount(q) });
        } else if (mine >= TIES.lordEdge * backed(q.id)) {
          const r = getRel(state, p.id, q.id);
          r.tribute = { from: q.id, to: p.id, amt: demandAmount(q), forced: true }; r.contact = true; r.op = clamp(r.op - TIES.yieldOp, -100, 100); count('tributes');
          tell(`${nm(q.id)} now pay tribute to ${nm(p.id)}, who will defend them.`, q.id, p.id);
        } else { // not outmatched enough to pay without a fight: they refuse, and it is remembered
          const r = getRel(state, p.id, q.id);
          r.contact = true; r.op = clamp(r.op - TIES.refuseOp, -100, 100); count('refusals');
          tell(`${nm(q.id)} refuse tribute to ${nm(p.id)}.`, q.id, p.id);
          if (chance(state, TIES.refuseWar)) { count('refusalWars'); declareWar(world, state, p.id, q.id); }
        }
      }
    }

    // a league: a people with a stronger, hostile neighbour takes a seat at the council fire of a friend
    if (gather && !p.overlord && p.type !== 'confederacy' && p.type !== 'empire' && !lordOf(state, p.id) && !(p.league && membersOf(state, p.id).length)) {
      const mine = str(p.id);
      const threat = nb.find((t) => str(t.id) >= TIES.threat * mine && peekRel(state, p.id, t.id).op < 0);
      if (threat) {
        let best = null, bo = -Infinity;
        for (const q of nb) {
          if (!native(q) || !q.ai || q === threat || q.overlord || q.type === 'confederacy' || q.type === 'empire' || lordOf(state, q.id) || isAtWar(state, p.id, q.id)) continue;
          const r = peekRel(state, p.id, q.id);
          if (r.op < TIES.leagueOp || !(r.ally || (r.mar || 0) >= 1)) continue;
          if (!leagueKin(state, p, q, faithTier(state, p, q))) continue;
          if (str(q.id) < mine && !(q.league && membersOf(state, q.id).length)) continue; // the weaker goes to the stronger's fire
          if (r.op > bo) { bo = r.op; best = q; }
        }
        if (best) {
          p.overlord = best.id; p.status = 'member';
          if (!best.league) best.league = { y };
          const r = getRel(state, p.id, best.id); r.ally = true; r.feud = false; r.tribute = null; r.contact = true; r.op = Math.max(r.op, 60);
          p.history.push({ y, t: 'league', with: best.id }); count('joined');
          tell(`${nm(p.id)} take a seat at the council fire of ${nm(best.id)}: ${leagueName(state, best.id)} stands together against ${nm(threat.id)}.`, p.id, best.id, 'info');
        }
      }
    }
  }
}
