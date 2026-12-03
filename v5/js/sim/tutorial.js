// The guided first saga ("Learn the game"): small scripted nudges to the world so that each lesson can be done at once.
// Only ever called through exec({type:'tut'}) and only in a game started as the tutorial (state.tutorial).
import { getRel, neighborsOfPolity, polityName, isAtWar, total } from './util.js';
import { declareWar } from './war.js';
import { foundColony } from './colonies.js';
import { fire } from './events.js';
import { invalidatePopCache } from './core.js';
import { CANON_COLONIES } from './content.js';

// The people the lessons on trade, gifts and marriage are about: the Beothuk if they live, else any neighbour.
export function tutorFriend(world, state) {
  const p = state.pol[state.player];
  if (state.pol.beo && state.pol.beo.alive) return 'beo';
  for (const q of neighborsOfPolity(world, state, p.id)) if (state.pol[q] && state.pol[q].alive && !state.pol[q].norse) return q;
  return null;
}

// A shore for the lesson's daughter colony: the nearest unclaimed province that does not touch our land and is no canon site.
export function tutorColonySite(world, state) {
  const p = state.pol[state.player];
  if (p.cap == null) return null;
  const canon = new Set(CANON_COLONIES.flatMap((c) => c.sites));
  let best = null, bd = Infinity;
  for (let i = 0; i < state.prov.length; i++) {
    const W = world.P[i];
    if (state.prov[i].o || canon.has(W.id) || !W.coastal) continue;
    if (W.nb.some((j) => state.prov[j].o === p.id) || W.sea.some(([j]) => state.prov[j].o === p.id)) continue;
    const d = world.dist(p.cap, i);
    if (d > 250 && d < bd) { bd = d; best = i; }
  }
  return best;
}

export function tutorialDo(world, state, what) {
  const p = state.pol[state.player];
  if (!p || !p.alive) return { ok: false };
  if (what === 'begin') {
    state.tutorial = true;
    p.goods = Math.max(p.goods, 120); p.iron = Math.max(p.iron, 200); p.prestige = Math.max(p.prestige, 30);
    return { ok: true };
  }
  if (!state.tutorial) return { ok: false, msg: 'Not in the guided saga.' };
  const friend = tutorFriend(world, state);
  switch (what) {
    case 'card': // a small matter to answer
      if (friend && !state.inbox.some((e) => e.eid === 'skraeling_trade')) fire(world, state, 'skraeling_trade', p.id, { pid: friend });
      return { ok: true };
    case 'warm': { // gifts and a wedding should not fail for want of a few goods
      if (friend) { const r = getRel(state, p.id, friend); r.op = Math.max(r.op, 38); r.contact = true; }
      p.prestige = Math.max(p.prestige, 15); p.goods = Math.max(p.goods, 60);
      return { ok: true };
    }
    case 'settlers':
      p.settlers = Math.max(p.settlers, 160); p.goods = Math.max(p.goods, 50);
      return { ok: true };
    case 'raid': { // a war-band lands beside the chief seat; our levy is at home and ready
      let foe = state.pol.inn && state.pol.inn.alive ? state.pol.inn : null;
      if (!foe) for (const q of Object.values(state.pol)) if (q.alive && !q.norse && q.id !== friend && q.type !== 'european' && q.type !== 'lifeline' && q.cap != null) { foe = q; break; }
      if (!foe || p.cap == null) return { ok: false };
      const nb = world.P[p.cap].nb;
      const at = nb.find((j) => state.prov[j].o === p.id) ?? nb.find((j) => !state.prov[j].o) ?? p.cap;
      const r = getRel(state, p.id, foe.id); r.truce = 0; r.mar = 0; r.ally = false;
      p.manpower = Math.max(p.manpower, 150);
      p.goods = Math.max(p.goods, 60);
      if (!isAtWar(state, foe.id, p.id)) declareWar(world, state, foe.id, p.id, `The ${polityName(state, foe)} raid`);
      foe.manpower = 0;
      foe.armies = [{ id: state.nextId++, men: 45, loc: at, path: [], prog: 0, morale: 1, target: null, name: 'War-band' }];
      return { ok: true, i: at, foe: foe.id };
    }
    case 'sue': { // beaten, they ask for peace
      const w = state.wars.find((x) => x.d.includes(p.id) || x.a.includes(p.id));
      if (!w) return { ok: false };
      const from = (w.a.includes(p.id) ? w.d : w.a)[0];
      const offers = state.offers || (state.offers = []);
      if (!offers.some((o) => o.wid === w.id)) offers.push({ id: state.nextId++, wid: w.id, from, terms: 'concede', y: state.y });
      return { ok: true };
    }
    case 'colony': { // a house sails with the thing's blessing
      const i = tutorColonySite(world, state);
      if (i == null) return { ok: false, msg: 'No free shore within reach.' };
      const res = foundColony(world, state, p.id, i, { free: true });
      if (res.ok) {
        const take = Math.min(200, total(state.prov[p.cap].pop) * 0.2); // the families are real people from the seat
        const cp = state.prov[p.cap].pop;
        const T = total(cp) || 1;
        for (const c in cp) cp[c] -= cp[c] * (take / T);
        state.prov[i].pop.vinlandic = Math.max(0, (state.prov[i].pop.vinlandic || 0) - 200 + take);
        invalidatePopCache();
      }
      return { ok: res.ok, msg: res.msg, i, id: res.id };
    }
  }
  return { ok: false };
}
