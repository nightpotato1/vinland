// Player commands. The UI dispatches these; it never mutates state itself.
import { settle, foundColony, canSettle, canFound, reachMap, reachBudget, SETTLE_COST, COLONY_COST } from './colonies.js';
import { doAction, canDo, ACTIONS, peaceWords } from './diplo.js';
import { endWar, orderMarch, raiseArmy, disbandArmy, splitArmy, mergeArmies, haltArmy, armiesOf, armyById, mainArmy, whyNot, pathMonths } from './war.js';
import { resolveInbox, switchPlayer } from './events.js';
import { log, polityName, warsOf, getRel, ownedProvinces } from './util.js';
import { SWORD_NAMES } from './content.js';
import { tutorialDo } from './tutorial.js';
import { kinOf } from './ties.js';

// Breaking with the mother: the opinion lost with every people married into her houses.
export const BREAK_KIN = 15;
import { pick, chance } from './rng.js';
import { invalidatePopCache, severColony, shipFever, shipborneEpidemic, goodsPrice, sagaGain } from './core.js';

export const BUILD = {
  jarn: { name: 'Raise a járnhof', desc: 'A bloomery hall — half smithy, half shrine. Smelts bog iron every autumn.', goods: 25 },
  cop: { name: 'Plant a charcoal coppice', desc: 'Managed woods bound by assembly law. +30% iron from this járnhof.', goods: 10 },
  pal: { name: 'Raise a palisade', desc: 'A palisaded town is far harder to take.', goods: 15 },
};

// Dealings with Greenland, for as long as the ships still run (state.lifeline.str > 0). Every figure scales with the
// strength of the lifeline, so the trade thins as the ice closes and ends at the Severance. Each sailing risks fever
// ashore: half the chance a Greenland ship carries (core.shipFever), since our own crews spend less time in harbour.
export const GREENLAND = {
  timber: { name: 'Send a cargo of timber', goods: 12, every: 1, iron: (str) => Math.round(4 + 18 * str) },
  stock: { name: 'Ask for breeding horses', goods: 20, every: 5, horses: (str) => (str > 0.5 ? 6 : 4) },
  folk: { name: 'Bring over kin', goods: 10, prestige: 5, every: 10, settlers: (str) => Math.round(40 * str) },
};
// What can be asked of Greenland now: [{ what, name, desc, ok, why }]. Pure.
export function greenlandOffers(world, state, pid) {
  const p = state.pol[pid], L = state.lifeline, grl = state.pol.grl;
  const out = [];
  if (!p || !p.homeland || !grl || !grl.alive) return out;
  const str = L.str, fever = Math.round(50 * shipFever(state.y));
  const risk = fever ? ` Each sailing risks fever ashore: ${fever} in 100.` : '';
  for (const what in GREENLAND) {
    const g = GREENLAND[what];
    const last = (p.grlY || {})[what];
    const price = goodsPrice(state, p, g.goods);
    let why = null;
    if (str <= 0) why = 'No ship has come back from Greenland. The road is closed.';
    else if ((p.ships.ocean || 0) < 20) why = `Needs ocean hulls of 20 or more (now ${Math.round(p.ships.ocean || 0)}).`;
    else if (last != null && state.y - last < g.every) why = `Done in ${last}; again from ${last + g.every}.`;
    else if (p.goods < price) why = `Needs ${price} goods (have ${Math.floor(p.goods)}).`;
    else if (g.prestige && p.prestige < g.prestige) why = `Needs ${g.prestige} renown (have ${Math.floor(p.prestige)}).`;
    const gets = what === 'timber' ? `${g.iron(str)} kg of iron and 1 renown` : what === 'stock' ? `${g.horses(str)} horses at the chief seat` : `${g.settlers(str)} settlers`;
    out.push({ what, name: g.name, ok: !why, why, price, desc: `Costs ${price} goods${g.prestige ? ` and ${g.prestige} renown` : ''}; brings ${gets} (the lifeline stands at ${Math.round(str * 100)}%: less comes as it fails). Once every ${g.every === 1 ? 'year' : g.every + ' years'}.${risk}` });
  }
  return out;
}

// Courting an estate: the one thing the seat can do of its own will to raise an estate's loyalty. Each has a price,
// angers the estate that loses by it, and can be done for one estate once in COURT.every years.
export const COURT = {
  every: 5, gain: 8, rival: 3,
  farmers: { name: 'Remit the tithe', goods: 15, rival: 'chiefs', says: 'The free farmers keep what they would have sent to the thing.' },
  chiefs: { name: 'Iron for the great houses', iron: 30, rival: 'farmers', says: 'Edges and arm-rings for the chiefly houses.' },
  smiths: { name: 'Charcoal rights for the smiths', goods: 10, rival: 'farmers', says: 'The smiths may cut and burn in the common woods.' },
  keepers: { name: 'A feast for the saga-keepers', goods: 12, rival: 'chiefs', saga: 3, says: 'The sagas are told through, and the lineages recited.' },
};
// What courting each estate costs now, what it gives, and whether it can be done: [{ key, name, desc, ok, why }]. Pure.
export function courtOffers(state, pid) {
  const p = state.pol[pid];
  if (!p || !p.estates) return [];
  const out = [];
  for (const k of ['farmers', 'chiefs', 'smiths', 'keepers']) {
    const c = COURT[k], price = c.goods ? goodsPrice(state, p, c.goods) : 0;
    const last = (p.courtY || {})[k];
    let why = null;
    if (last != null && state.y - last < COURT.every) why = `Done in ${last}; again from ${last + COURT.every}.`;
    else if (price && p.goods < price) why = `Needs ${price} goods (have ${Math.floor(p.goods)}).`;
    else if (c.iron && p.iron < c.iron) why = `Needs ${c.iron} kg of iron (have ${Math.floor(p.iron)}).`;
    const e = p.estates[k], r = p.estates[c.rival];
    out.push({ key: k, name: c.name, price, ok: !why, why, desc: `${c.says} Costs ${price ? price + ' goods' : c.iron + ' kg of iron'}. Their loyalty +${COURT.gain} (now ${Math.round(e.loy)})${c.saga ? `, saga-memory +${c.saga}` : ''}; the ${c.rival} lose by it: their loyalty −${COURT.rival} (now ${Math.round(r.loy)}). Once in ${COURT.every} years.` });
  }
  return out;
}

export const KEEPERS_SENT = { goods: 15, saga: 6 }; // sending saga-keepers to a daughter: the listed price in goods, and the saga-memory that goes with them

// The marriage custom: once the thing has settled it, it stands this many years; each step costs one estate this much loyalty.
export const MARRIAGE_HOLD = 10, MARRIAGE_STEP_LOY = 4;

// Every command is logged with the month it was given: [month count, command]. The game is deterministic, so the seed,
// the scenario and this list are enough to replay a game exactly (app/js/test/replay.js), which is how a bug the player
// meets can be reproduced. AI-run stretches (scenario pre-runs) give no commands and log nothing.
export function exec(world, state, cmd) {
  if (!state.headless) { (state.cmds = state.cmds || []).push([state.y * 12 + state.m, cmd]); if (state.cmds.length > 30000) state.cmds.splice(0, state.cmds.length - 30000); }
  return execInner(world, state, cmd);
}
function execInner(world, state, cmd) {
  const pid = state.player;
  const p = state.pol[pid];
  if (cmd.type === 'choose') { // event cards can always be answered, even by a people that is gone (the Legacy card)
    const res = resolveInbox(world, state, cmd.uid, cmd.opt);
    invalidatePopCache();
    return { ok: true, msg: res };
  }
  if (cmd.type === 'follow') {
    const t = state.pol[cmd.target];
    const kin = t && p && (t.parent === pid || t.severedFrom === pid || (t.history || []).some((x) => x.from === pid));
    if (!t || !t.alive || !t.norse || t.type === 'lifeline' || !(kin || !p || !p.alive)) return { ok: false, msg: 'They are not ours to lead.' };
    switchPlayer(state, cmd.target); return state.player === cmd.target ? { ok: true, msg: `You now lead ${polityName(state, state.pol[cmd.target])}.` } : { ok: false, msg: 'They are gone.' }; }
  if (cmd.type === 'observe') { state.observer = true; return { ok: true }; }
  if (cmd.type === 'endNow') { state.over = true; state.ended = true; return { ok: true }; }
  if (!p || !p.alive) return { ok: false, msg: 'Your people are gone.' };
  switch (cmd.type) {
    case 'choose': {
      const res = resolveInbox(world, state, cmd.uid, cmd.opt);
      invalidatePopCache();
      return { ok: true, msg: res };
    }
    case 'settle': return settle(world, state, pid, cmd.i);
    case 'colony': return foundColony(world, state, pid, cmd.i);
    case 'build': {
      const b = BUILD[cmd.what]; const pr = state.prov[cmd.i];
      if (pr.o !== pid) return { ok: false, msg: 'Not your land.' };
      if (pr[cmd.what]) return { ok: false, msg: 'Already built.' };
      if (cmd.what === 'jarn' && !world.P[cmd.i].bog && !pr.bogx) return { ok: false, msg: 'There is no bog iron here.' };
      if (cmd.what === 'cop' && !pr.jarn) return { ok: false, msg: 'Needs a járnhof first.' };
      const price = goodsPrice(state, p, b.goods);
      if (p.goods < price) return { ok: false, msg: `Needs ${price} goods (have ${Math.floor(p.goods)}).` };
      p.goods -= price; pr[cmd.what] = true;
      if (cmd.what === 'jarn' && p.estates) p.estates.smiths.loy = Math.min(100, p.estates.smiths.loy + 8);
      return { ok: true, msg: `${b.name.replace(/^Raise |^Plant /, '').replace(/^a /, 'The ')} at ${world.P[cmd.i].name} is done.` };
    }
    case 'policy': {
      if (cmd.key === 'marriage') {
        const v = Math.max(0, Math.min(2, cmd.val | 0)), old = p.policy.marriage;
        if (v === old) return { ok: true };
        const since = p.policy.marY;
        if (since && state.y - since < MARRIAGE_HOLD) return { ok: false, msg: `The thing settled this custom in ${since}. It will not hear the matter again before ${since + MARRIAGE_HOLD}.` };
        p.policy.marriage = v; p.policy.marY = state.y;
        let said = '';
        if (p.estates) {
          // the keepers guard the old ways; the farmers are the ones with kin across the fence
          const k = v > old ? 'keepers' : 'farmers', d = -MARRIAGE_STEP_LOY * Math.abs(v - old), e = p.estates[k];
          e.loy = Math.max(0, Math.min(100, e.loy + d));
          (p.changes = p.changes || []).push({ y: state.y, m: state.m, src: 'The marriage custom changed', what: `${k} loyalty`, d, to: Math.round(e.loy) });
          if (p.changes.length > 40) p.changes.splice(0, p.changes.length - 40);
          said = ` The ${k === 'keepers' ? 'saga-keepers' : 'free farmers'} take it ill (loyalty ${d}).`;
        }
        return { ok: true, msg: `The custom is changed, and stands until ${state.y + MARRIAGE_HOLD}.${said}` };
      }
      else if (cmd.key === 'bog') p.policy.bog = Math.max(-1, Math.min(2, cmd.val | 0));
      else if (cmd.key === 'knarr') {
        const f = p.flags || {};
        if (cmd.val && f.knarrClosed) return { ok: false, msg: `The yards were closed for good in ${f.knarrClosed}, when the Greenland ship was given up. No thing reopens them.` };
        if (!cmd.val && f.knarrHeld > state.y) return { ok: false, msg: `The thing bound itself to keep the yards: they cannot be closed before ${f.knarrHeld}.` };
        p.policy.knarr = !!cmd.val;
      }
      else if (cmd.key === 'quarantine') p.policy.quarantine = !!cmd.val;
      return { ok: true };
    }
    case 'court': { // court an estate (Realm → Thing)
      const o = courtOffers(state, pid).find((x) => x.key === cmd.estate);
      if (!o) return { ok: false, msg: 'There is no such estate.' };
      if (!o.ok) return { ok: false, msg: o.why };
      const c = COURT[cmd.estate];
      if (o.price) p.goods -= o.price;
      if (c.iron) p.iron -= c.iron;
      (p.courtY = p.courtY || {})[cmd.estate] = state.y;
      const note = (k, d) => { const e = p.estates[k]; e.loy = Math.max(0, Math.min(100, e.loy + d)); (p.changes = p.changes || []).push({ y: state.y, m: state.m, src: c.name, what: `${k} loyalty`, d, to: Math.round(e.loy) }); };
      note(cmd.estate, COURT.gain); note(c.rival, -COURT.rival);
      if (c.saga) sagaGain(p, c.saga);
      if (p.changes.length > 40) p.changes.splice(0, p.changes.length - 40);
      return { ok: true, msg: `${c.name}: their loyalty +${COURT.gain}; the ${c.rival}' loyalty −${COURT.rival}.` };
    }
    case 'greenland': {
      const o = greenlandOffers(world, state, pid).find((x) => x.what === cmd.what);
      if (!o) return { ok: false, msg: 'Greenland is beyond our reach.' };
      if (!o.ok) return { ok: false, msg: o.why };
      const g = GREENLAND[cmd.what], str = state.lifeline.str;
      p.goods -= o.price; if (g.prestige) p.prestige -= g.prestige;
      (p.grlY = p.grlY || {})[cmd.what] = state.y;
      let got = '';
      if (cmd.what === 'timber') { const ir = g.iron(str); p.iron += ir; p.prestige += 1; got = `${ir} kg of iron`; }
      else if (cmd.what === 'stock') { const n = g.horses(str); if (p.cap != null) state.prov[p.cap].h += n; got = `${n} horses`; }
      else { const n = g.settlers(str); p.settlers += n; got = `${n} settlers`; }
      const sick = chance(state, 0.5 * shipFever(state.y));
      if (sick) shipborneEpidemic(world, state, p);
      return { ok: true, msg: `The ship is home from Greenland with ${got}.${sick ? ' Fever came ashore with it.' : ''}` };
    }
    case 'diplo': return doAction(world, state, pid, cmd.target, cmd.act);
    case 'raise': { // muster men at one of our provinces (default the chief seat); they join a host already there
      const at = cmd.i != null ? cmd.i : p.cap;
      if (at != null && !state.prov[at]) return { ok: false, msg: 'Nowhere to muster.' };
      const had = at != null ? armiesOf(p).find((a) => a.loc === at) : null;
      const before = had ? had.men : 0;
      const a = raiseArmy(world, state, pid, at, cmd.men);
      if (!a) return { ok: false, msg: whyNot() || 'Too few men to muster.' };
      return { ok: true, aid: a.id, msg: had ? `${a.men - before} more men join the host at ${world.P[a.loc].name}.` : `${a.men} men answer the muster at ${world.P[a.loc].name}.` };
    }
    case 'disband': {
      const a = cmd.aid != null ? armyById(p, cmd.aid) : null;
      if (cmd.aid != null && !a) return { ok: false, msg: 'That host is gone.' };
      if (!armiesOf(p).length) return { ok: false, msg: 'No host to send home.' };
      disbandArmy(state, pid, cmd.aid);
      return { ok: true, msg: a ? `${a.men} men go home to the harvest.` : 'The hosts go home to the harvest.' };
    }
    case 'march': {
      const a = cmd.aid != null ? armyById(p, cmd.aid) : mainArmy(p);
      if (!a) return { ok: false, msg: 'Muster a host first (Realm → Hosts).' };
      if (cmd.i == null || !state.prov[cmd.i]) return { ok: false, msg: 'Nowhere to go.' };
      if (a.loc === cmd.i) { haltArmy(state, pid, a.id); return { ok: true, msg: 'The host holds where it stands.' }; }
      if (!orderMarch(world, state, pid, cmd.i, a.id)) return { ok: false, msg: 'No route there: it lies across water your ships cannot cross.' };
      const mo = pathMonths(world, state, p, a.loc, a.path);
      return { ok: true, msg: `Marching to ${world.P[cmd.i].name}: about ${mo} month${mo > 1 ? 's' : ''}.` };
    }
    case 'halt': return haltArmy(state, pid, cmd.aid) ? { ok: true, msg: 'The host halts.' } : { ok: false, msg: 'That host is gone.' };
    case 'split': {
      const b = splitArmy(world, state, pid, cmd.aid);
      return b ? { ok: true, aid: b.id, msg: `The host divides: ${b.men} men form a second host.` } : { ok: false, msg: whyNot() || 'Cannot divide.' };
    }
    case 'merge': {
      const n = mergeArmies(state, pid, cmd.aid);
      return n ? { ok: true, msg: 'The hosts join.' } : { ok: false, msg: 'No other host of yours stands here.' };
    }
    case 'peaceAnswer': { // an enemy sued for peace (state.offers); the player answers
      const k = (state.offers || []).findIndex((o) => o.id === cmd.id);
      if (k < 0) return { ok: false, msg: 'That offer has lapsed.' };
      const o = state.offers.splice(k, 1)[0];
      const w = state.wars.find((x) => x.id === o.wid);
      if (!w) return { ok: false, msg: 'That war is already over.' };
      if (!cmd.accept) { w.noOffer = state.y + (o.terms === 'pay' ? 5 : 3); return { ok: true, msg: 'The war goes on.' }; }
      const mineA = w.a.includes(pid);
      if (o.terms === 'pay') { // we are losing: pay for the dead and they go home; they keep land they hold (war.peaceLand)
        const q = state.pol[o.from];
        const ir = Math.max(0, Math.min(15, p.iron));
        p.iron -= ir; if (q) q.iron += ir;
        endWar(world, state, w, mineA ? 'defender' : 'attacker'); // the goods and the yearly tribute are the terms of any surrender (war.surrenderTerms)
        const pay = state.lastPeace && state.lastPeace.pay;
        return { ok: true, msg: `We pay ${pay ? pay.goods : 0} goods and ${Math.round(ir)} kg of iron now, and ${pay ? pay.tribute : 5} goods a year for ${pay ? pay.years : 10} years. The fires are put out; there is peace, of a kind.` };
      }
      endWar(world, state, w, o.terms === 'concede' ? (mineA ? 'attacker' : 'defender') : 'white');
      return { ok: true, msg: peaceWords(state, pid) };
    }
    case 'breakaway': { // a daughter we lead stops sending to the parent's thing
      if (!p.parent) return { ok: false, msg: 'We answer to no one.' };
      const par = state.pol[p.parent];
      const kin = par ? kinOf(state, par.id).filter((k) => k !== p.id) : [];
      severColony(world, state, p, 'choice');
      for (const k of kin) { const rk = getRel(state, p.id, k); rk.op = Math.max(-100, rk.op - BREAK_KIN); }
      return { ok: true, msg: `We send no more to the thing of ${par ? polityName(state, par) : 'the old country'}. We are our own people now, and no one of theirs defends us.${kin.length ? ` The ${kin.length} people${kin.length > 1 ? 's' : ''} married into their houses think ${BREAK_KIN} worse of us.` : ''}` };
    }
    case 'tut': return tutorialDo(world, state, cmd.what);
    case 'seenSeat': { if (state.seatFell && state.seatFell.id === cmd.id) state.seatFell.seen = true; return { ok: true }; }
    case 'seenBattle': { for (const b of state.battles || []) if (b.id === cmd.id) b.seen = true; return { ok: true }; }
    case 'colonyAct': {
      const c = state.pol[cmd.target];
      if (!c || c.parent !== pid) return { ok: false, msg: 'Not your colony.' };
      switch (cmd.act) {
        case 'voyages': c.bondMods.voyages = !c.bondMods.voyages; return { ok: true, msg: c.bondMods.voyages ? 'Ships will sail to them every summer.' : 'The summer voyages stop.' };
        case 'keepers':
          const price = goodsPrice(state, p, KEEPERS_SENT.goods);
          if (p.goods < price || p.saga < KEEPERS_SENT.saga) return { ok: false, msg: `Needs ${price} goods and ${KEEPERS_SENT.saga} saga-memory.` };
          p.goods -= price; sagaGain(p, -KEEPERS_SENT.saga); c.bondMods.keepers = state.y + 20; c.saga += 10; // those who go do not come back: half the loss is for good
          return { ok: true, msg: 'Saga-keepers sail to teach the law and the genealogies.' };
        case 'iron':
          if (p.iron < 30) return { ok: false, msg: 'Needs 30 kg of iron.' };
          p.iron -= 30; c.iron += 30; c.bondMods.gifts = (c.bondMods.gifts || 0) + 6;
          return { ok: true, msg: 'Iron goes to the colony. They will remember who sent it.' };
        case 'seat':
          if (c.bondMods.seat) return { ok: false, msg: 'They already sit at the thing.' };
          c.bondMods.seat = true; if (p.estates) p.estates.chiefs.loy -= 10;
          return { ok: true, msg: 'The colony now sends a speaker to the great thing. The chiefly houses grumble.' };
        case 'kin':
          if (p.prestige < 5) return { ok: false, msg: 'Needs 5 renown.' };
          p.prestige -= 5; c.bondMods.kin = (c.bondMods.kin || 0) + 1;
          return { ok: true, msg: 'A marriage between the lineages binds the colony closer.' };
        case 'demand': {
          if (c.bondMods.lastDemand === state.y) return { ok: false, msg: 'They have already been pressed this year.' };
          const take = Math.max(0, Math.min(c.goods, Math.max(5, c.goods * 0.3)));
          const it = Math.max(0, Math.min(c.iron * 0.3, 40));
          if (take < 1 && it < 1) return { ok: false, msg: 'They have nothing to give.' };
          c.bondMods.lastDemand = state.y;
          c.goods -= take; p.goods += take; c.iron -= it; p.iron += it;
          c.bondMods.demands = (c.bondMods.demands || 0) + 6;
          return { ok: true, msg: `They pay ${Math.round(take)} goods and ${Math.round(it)} kg of iron — resentfully.` };
        }
      }
      return { ok: false, msg: '?' };
    }
    case 'forge': {
      if (cmd.what === 'sword') {
        const last = p.swords.reduce((t, s) => Math.max(t, s.y), 0);
        if (state.y - last < 20) return { ok: false, msg: `A lineage blade is the work of a generation: the smiths will not make another before ${last + 20}.` };
        if (p.iron < 60) return { ok: false, msg: 'Needs 60 kg of iron.' };
        p.iron -= 60;
        const used = new Set(p.swords.map((s) => s.name));
        const free = SWORD_NAMES.filter((n) => !used.has(n));
        const name = free.length ? pick(state, free) : 'Blade ' + (p.swords.length + 1);
        const h = p.houses && p.houses.length ? pick(state, p.houses).name : 'the house';
        p.swords.push({ name, house: h, y: state.y }); p.prestige += 8;
        log(state, `The sword ${name} is forged for ${h}.`, 'iron', pid);
        return { ok: true, msg: `${name} is forged for ${h}. A lineage treasure.` };
      }
      if (cmd.what === 'mail') {
        return { ok: false, msg: 'Mail is not made in Vínland. What there is came on the ships: heirloom fragments, worn as regalia.' };
        if (p.iron < 40) return { ok: false, msg: 'Needs 40 kg of iron.' };
        p.iron -= 40; p.mail = (p.mail || 0) + 1; p.prestige += 4;
        return { ok: true, msg: 'A mail collar is made — regalia for a great chief.' };
      }
      if (cmd.what === 'tools') {
        if (p.iron < 40) return { ok: false, msg: 'Needs 40 kg of iron.' };
        p.iron -= 40; p.tools += 3;
        return { ok: true, msg: 'Edges for axes, adzes and fishhooks go out to the steadings.' };
      }
      return { ok: false };
    }
    case 'follow': { switchPlayer(state, cmd.target); return { ok: true } }
  }
  return { ok: false, msg: 'Unknown command.' };
}

export { canSettle, canFound, reachMap, reachBudget, SETTLE_COST, COLONY_COST, canDo, ACTIONS };
