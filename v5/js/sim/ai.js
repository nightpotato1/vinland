// AI for every polity (the player's polity runs on the same rules when under AI).
import { PTYPE, CANON_COLONIES } from './content.js';
import { rand, chance, pick } from './rng.js';
import { peekRel, total, clamp, getRel, polityName, isAtWar, warsOf, enemiesOf, neighborsOfPolity, ownedProvinces, log, nearPolities, seaCraft } from './util.js';
import { declareWar, endWar, peaceAcceptable, orderMarch, raiseArmy, armiesOf, mainArmy, heldByFriend, armsFactor, DEFEAT, peaceLand, seatHeldYear } from './war.js';
import { shortestPaths } from './world.js';
import { polityPopCached, bordering, homeland, invalidatePopCache } from './core.js';
import { settle, canSettle } from './colonies.js';
import { doAction, peaceWords } from './diplo.js';
import { fire } from './events.js';
import { faithAccept, devAggr, devRecover } from './faith.js';
import { TIES, lordOf, leagueMates } from './ties.js';

export const WAR_RATE = 0.014; // chance per year, times a people's aggression, that it looks for a war it can win
// The seat must have something to fear: a people that borders the human's land and has no marriage, alliance or truce
// with it is THREAT times as likely to look for a war, and then it is the seat it looks at. Not in the first ten years
// of a game. An all-AI game has no human seat: the same dice are thrown and nothing changes.
export const THREAT = { times: 5, grace: 10 };
// Dealings between neighbours led by the AI: how often one people turns to another, and what it takes to trade or swear.
export const CONTACT = { rate: 0.15, trade: 20, ally: 45, allyChance: 0.3 };

function strength(state, p) {
  const pop = polityPopCached(state, p.id);
  // what counts is the host a people can actually field, not the size of its pool
  return Math.min(p.maxMp || pop * 0.1, 3 * (200 + 4 * Math.sqrt(pop))) * (p.mounted ? 1.4 : 1) * (1 + Math.min(0.3, p.iron / 1000)) * (p.type === 'european' ? 3 : 1) * armsFactor(state, p);
}

export function aiYear(world, state) {
  const y = state.y;
  const pols = Object.values(state.pol).filter((p) => p.alive && p.ai);
  for (const p of pols) {
    if (p.type === 'european' || p.type === 'lifeline') continue;
    if (p.norse) norseEconomy(world, state, p);
    // peace
    for (const w of warsOf(state, p.id)) {
      const leader = w.a[0] === p.id || w.d[0] === p.id;
      if (!leader) continue;
      const side = w.a[0] === p.id ? 'a' : 'd';
      const score = side === 'a' ? w.score : -w.score;
      const otherId = side === 'a' ? w.d[0] : w.a[0];
      const other = state.pol[otherId];
      if (!other) continue;
      if (w.name === 'The Straumshólmr Wars' && y < 1545) continue; // neither side can destroy the other (canon §6.5)
      if (other.type === 'european' && score < 20) continue; // the Castilians do not negotiate on our terms
      // a player's chief seat held a full year with the war in our favour: we name the peace ourselves (war.DEFEAT)
      if (!other.ai && score > 0 && seatHeldYear(state, other, side === 'a' ? w.a : w.d)) {
        endWar(world, state, w, side === 'a' ? 'attacker' : 'defender');
        if (state.offers) state.offers = state.offers.filter((o) => o.wid !== w.id);
        if (other.alive) fire(world, state, 'news', other.id, { title: `${polityName(state, p)} name the peace`, text: `${polityName(state, p)} held our chief seat for ${DEFEAT.months} months with the war in their favour, and have named the peace themselves. ${peaceWords(state, other.id)}` });
        continue;
      }
      const months = w.months || 0;
      const myTerms = score > 30 ? (side === 'a' ? 'attacker' : 'defender') : score < -35 ? (side === 'a' ? 'defender' : 'attacker') : 'white';
      if ((months > 18 && chance(state, 0.35)) || p.exhaustion > 45) {
        if (!other.ai) {
          // a human enemy is asked, never told (state.offers; the UI shows a card). We never dictate our own terms.
          const losing = score < -30;
          if (state.headless) { if (months > 60 || losing) endWar(world, state, w, losing ? (side === 'a' ? 'defender' : 'attacker') : 'white'); continue; }
          const offers = state.offers || (state.offers = []);
          if (score > 30 && !offers.some((o) => o.wid === w.id) && (!w.offered || y - w.offered >= 5) && !peaceLand(state, w, side === 'a' ? 'attacker' : 'defender').ends.includes(other.id)) {
            w.offered = y;
            offers.push({ id: state.nextId++, wid: w.id, from: p.id, terms: 'pay', y }); state.pause = true;
            continue;
          }
          if ((w.noOffer || 0) > y) continue;
          const pend = offers.find((o) => o.wid === w.id);
          if (pend) { if (y - pend.y >= 1) { offers.splice(offers.indexOf(pend), 1); if (pend.terms !== 'pay') endWar(world, state, w, pend.terms === 'concede' ? (side === 'a' ? 'defender' : 'attacker') : 'white'); } continue; }
          if (losing || (months > 36 && Math.abs(score) <= 30)) { offers.push({ id: state.nextId++, wid: w.id, from: p.id, terms: losing ? 'concede' : 'white', y }); state.pause = true; }
          continue;
        }
        if (peaceAcceptable(state, w, p.id, myTerms) || p.exhaustion > 70) endWar(world, state, w, myTerms);
      }
    }
    // war
    const aggr = (PTYPE[p.type] || PTYPE.chiefdom).aggr;
    const roll = !warsOf(state, p.id).length && p.exhaustion < 20 ? rand(state) : 2;
    const base = aggr * WAR_RATE * devAggr(state, p);
    const seat = state.pol[state.player];
    const onSeat = roll >= base && roll < base * THREAT.times && seat && seat.alive && seat.ai === false && seat.id !== p.id && y >= (state.scenario || 1000) + THREAT.grace;
    if (roll < base || onSeat) {
      const nb = [...neighborsOfPolity(world, state, p.id)].map((id) => state.pol[id]).filter((q) => q && q.alive && q.type !== 'european' && q.type !== 'lifeline');
      const myS = strength(state, p);
      const targets = nb.filter((q) => {
        const r = peekRel(state, p.id, q.id);
        if (r.ally || r.truce > y || (r.mar || 0) >= 1) return false;
        if (TIES.enabled && r.tribute && r.tribute.to === p.id) return false; // a lord makes no war on the people who pay it (they may rise against it: the tests below)
        if (p.cap != null && q.cap != null && world.dist(p.cap, q.cap) > (p.mounted ? 1500 : 900)) return false; // wars are with neighbours, not across the continent
        if (q.overlord && (q.overlord === p.overlord || q.overlord === p.id)) return false;
        if (p.overlord && (q.id === p.overlord)) return false;
        if (q.parent === p.id || p.parent === q.id || q.severedFrom === p.id || p.severedFrom === q.id) return false;
        let qs = strength(state, q);
        if (TIES.enabled) {
          const lord = lordOf(state, q.id);
          if (lord && lord !== p.id && strength(state, state.pol[lord]) > myS) return false; // a stronger lord stands behind them
          for (const m of leagueMates(state, q.id)) qs += strength(state, state.pol[m]); // a league is weighed as one
        }
        return (r.op < -15 && qs < myS * 1.2) || (qs < myS * (0.3 + 0.4 * aggr) && r.op <= 10 * aggr);
      });
      if (onSeat) { if (targets.includes(seat)) declareWar(world, state, p.id, seat.id); }
      else if (targets.length) declareWar(world, state, p.id, pick(state, targets).id);
    }
    if (p.exhaustion > 0 && !warsOf(state, p.id).length) p.exhaustion = Math.max(0, p.exhaustion - 6 - devRecover(state, p));
    // diplomacy among neighbours
    if (chance(state, CONTACT.rate)) {
      const nb = [...neighborsOfPolity(world, state, p.id)].filter((q) => state.pol[q].ai && state.pol[q].type !== 'european');
      if (nb.length) {
        const q = pick(state, nb);
        const r = getRel(state, p.id, q);
        if (!isAtWar(state, p.id, q)) {
          if (r.op > CONTACT.trade && !r.trade) { r.trade = true; }
          else if (r.op > CONTACT.ally && !r.ally && !r.feud && chance(state, CONTACT.allyChance + faithAccept(state, p, state.pol[q], 'ally'))) r.ally = true;
          else { const fr = 0.5 * (aggr + (PTYPE[state.pol[q].type] || PTYPE.chiefdom).aggr); r.op += chance(state, 0.2 + fr) ? -(6 + 12 * fr) : 6; } // contact is not always friendly
        }
      }
    }
  }
  canonNudges(world, state);
}

function norseEconomy(world, state, p) {
  const own = ownedProvinces(state, p.id);
  // build a járnhof where there is bog iron
  if (p.goods > 40) {
    const site = own.find((i) => (world.P[i].bog || state.prov[i].bogx) && !state.prov[i].jarn);
    if (site != null) { state.prov[site].jarn = true; p.goods -= 25; }
  }
  if (p.goods > 60) { const c = own.find((i) => state.prov[i].jarn && !state.prov[i].cop); if (c != null) { state.prov[c].cop = true; p.goods -= 10; } }
  // bog rotation: rest when bogs run low
  const bogs = own.filter((i) => state.prov[i].jarn);
  if (bogs.length) { const avg = bogs.reduce((s, i) => s + state.prov[i].bog, 0) / bogs.length; p.policy.bog = avg < 0.35 ? -1 : avg > 0.7 ? 1 : 0; }
  // settle adjacent unclaimed land
  if (p.settlers >= 100 && p.goods > 15) {
    const cands = [];
    for (const i of own) for (const j of world.P[i].nb.concat(world.P[i].sea.map((s) => s[0]))) if (state.prov[j].o !== p.id && !cands.includes(j)) cands.push(j);
    const canonSites = new Set(CANON_COLONIES.flatMap((c) => c.sites));
    // the AI homeland keeps to Newfoundland and the Gulf coasts, as in canon (Plate I); a player may go further
    const inHome = (W) => !p.homeland || (W.lat > 44.5 && W.lat < 52.6 && W.lon > -65 && W.lon < -52);
    const ok = cands.filter((j) => !canonSites.has(world.P[j].id) && inHome(world.P[j]) && canSettle(world, state, p.id, j).ok);
    if (ok.length) { ok.sort((a, b) => world.P[b].baseCap - world.P[a].baseCap); settle(world, state, p.id, ok[0]); }
  }
  // court the neighbours by marriage
  if (p.policy.marriage >= 1 && chance(state, 0.12) && p.prestige > 8) {
    const nb = [...nearPolities(world, state, p.id, 2)].filter((q) => !state.pol[q].norse && state.pol[q].type !== 'european' && state.pol[q].type !== 'lifeline' && !isAtWar(state, p.id, q));
    if (nb.length) doAction(world, state, p.id, pick(state, nb), 'marriage');
  }
  // gifts keep the kin-peoples friendly enough to give land (a marriage is only once a generation)
  if (p.goods > 55 && chance(state, 0.25)) {
    const kin = [...nearPolities(world, state, p.id, 1)].filter((q) => { const r = peekRel(state, p.id, q); return !state.pol[q].norse && state.pol[q].ai && (r.mar || 0) >= 1 && r.op < 55 && !isAtWar(state, p.id, q); });
    if (kin.length) doAction(world, state, p.id, pick(state, kin), 'gift');
  }
  // the homeland occasionally tends its colonies — but not hard (canon: total drift)
  if (p.homeland) {
    for (const c of Object.values(state.pol)) {
      if (c.parent !== p.id || !c.alive) continue;
      if (c.bond < 45 && !c.bondMods.voyages && p.goods > 80 && chance(state, 0.04)) c.bondMods.voyages = true;
      if (c.bondMods.voyages && p.goods < 10) c.bondMods.voyages = false;
    }
  }
  // daughter colonies spread a little through their own country (canon §4: Norðrsetr's coasts, the islands, the lake country)
  if (!p.homeland && p.colonyKey && p.colonyKey !== 'straumsholmr' && !(p.colonyKey === 'sunnureyjar' && state.y >= 1492) && own.length < 4 && polityPopCached(state, p.id) > 800 && chance(state, 0.07)) {
    const cc = CANON_COLONIES.find((c) => c.key === p.colonyKey);
    const okProv = (j) => { const o = state.prov[j].o, q = o && state.pol[o]; return o !== p.id && total(state.prov[j].pop) < 30000 && !(q && (q.norse || q.type === 'european' || !q.ai || q.cap === j)); };
    let cands = cc.sites.map((s) => world.idx[s]).filter((j) => j !== undefined && okProv(j) && world.dist(j, p.cap) < 900);
    if (!cands.length) for (const i of own) for (const j of world.P[i].nb.concat(world.P[i].sea.map((s) => s[0]))) if (okProv(j) && !cands.includes(j)) cands.push(j);
    if (cands.length) {
      const j = cands[0];
      state.prov[j].o = p.id; state.prov[j].occ = null;
      state.prov[j].pop.vinlandic = (state.prov[j].pop.vinlandic || 0) + 60;
      invalidatePopCache();
      log(state, `${polityName(state, p)} spreads to ${world.P[j].name}.`, 'colony', p.id, j);
    }
  }
}

// Default-canon pressure: the Straumshólmr–Iroquois wars and the 1547 covenant (canon §2).
function canonNudges(world, state) {
  const y = state.y;
  const hau = state.pol.hau;
  const strm = Object.values(state.pol).find((q) => q.alive && q.colonyKey === 'straumsholmr');
  if (strm && hau && hau.alive) {
    // c. 1450–1490: Straumshólmr expands up the Straumfjörð (the Hudson) — canon §2
    if (strm.ai && y >= 1450 && y < 1496) {
      for (const id of ['lowerhudson', 'straumfjord']) {
        const i = world.idx[id], pr = state.prov[i];
        if (pr.o === strm.id) continue;
        const owner = pr.o && state.pol[pr.o];
        if (pr.o === 'hau' || (owner && !owner.ai)) break;
        if (chance(state, 0.12) || y >= (id === 'lowerhudson' ? 1468 : 1488)) {
          pr.o = strm.id; pr.occ = null; pr.siege = 0;
          pr.pop.vinlandic = (pr.pop.vinlandic || 0) + 120;
          invalidatePopCache();
          log(state, `Straumshólmr pushes up the Straumfjörð: ${world.P[i].name} is theirs.`, 'colony', strm.id, i);
        }
        break; // one step at a time
      }
    }
    // 1490s: the Straumshólmr Wars begin
    if (hau.ai && y >= 1490 && y < 1530 && !state.flags.strmWar && !strm.overlord && !isAtWar(state, 'hau', strm.id)
      && (bordering(world, state, strm.id, 'hau') || state.prov[world.idx.straumfjord].o === strm.id) && (chance(state, 0.3) || y >= 1497)) {
      state.flags.strmWar = y;
      getRel(state, 'hau', strm.id).truce = 0;
      declareWar(world, state, 'hau', strm.id, 'The Straumshólmr Wars');
    }
    const w = isAtWar(state, 'hau', strm.id);
    // the Confederacy adapts: captured iron and smiths, the shield-wall learned (turning point c. 1538)
    if (w && y >= 1515) { hau.adapt = Math.min(0.6, (hau.adapt || 0) + 0.02); if (y % 6 === 0) hau.smiths += 1; }
    if (w && y === 1538) { hau.adapt = Math.max(hau.adapt || 0, 0.5); fire(world, state, 'turning', strm.id, { enemy: 'hau' }); }
    // c. 1547: the treaty of admission
    if (hau.ai && state.flags.strmWar && !strm.overlord && y >= 1545 && !state.inbox.some((e) => e.eid === 'covenant_offer') && (chance(state, 0.4) || y >= 1547) && covenantAsk(state, strm)) fire(world, state, 'covenant_offer', strm.id, { by: 'hau' });
  }
  // the confederacy also admits friendly Norse neighbours by covenant
  if (hau && hau.alive && hau.ai && y >= 1530) {
    for (const q of Object.values(state.pol)) {
      if (!q.alive || !q.norse || q.overlord || q.homeland || q === strm) continue;
      if (!nearPolities(world, state, q.id, 2).has('hau')) continue;
      const r = getRel(state, q.id, 'hau');
      if (!isAtWar(state, q.id, 'hau') && r.op > 40 && !r.feud && chance(state, 0.3 + faithAccept(state, q, hau, 'covenant')) && !state.inbox.some((e) => e.eid === 'covenant_offer') && covenantAsk(state, q)) fire(world, state, 'covenant_offer', q.id, { by: 'hau' });
    }
  }
}

// The council does not ask a people led by a human twice in fifteen years.
function covenantAsk(state, q) {
  if (q.ai) return true;
  const asked = state.flags.covAsked || (state.flags.covAsked = {});
  if (asked[q.id] && state.y - asked[q.id] < 15) return false;
  asked[q.id] = state.y;
  return true;
}

// Army AI: monthly, for AI polities at war. One main host; a second is raised at the chief seat
// when the enemy is in our land and the main host is away.
export function aiArmiesMonth(world, state) {
  for (const p of Object.values(state.pol)) {
    if (!p.alive || !p.ai) continue;
    const enemies = enemiesOf(state, p.id);
    if (!enemies.size) continue;
    if (!armiesOf(p).length) { raiseArmy(world, state, p.id); if (!p.armies.length) continue; }
    // enemy hosts standing in our land
    const intruders = [];
    for (const e of enemies) { const E = state.pol[e]; if (E) for (const ea of armiesOf(E)) if (state.prov[ea.loc].o === p.id) intruders.push(ea); }
    const main = mainArmy(p);
    // fresh levies join a host that stands on our own land; a home guard forms if the main host is abroad
    if (p.manpower >= 60) {
      if (state.prov[main.loc].o === p.id && !main.path.length) raiseArmy(world, state, p.id, main.loc);
      else if (intruders.length && p.armies.length < 2 && p.cap != null && state.prov[main.loc].o !== p.id && p.manpower >= 100) raiseArmy(world, state, p.id, p.cap);
    }
    const taken = new Set();
    for (const a of p.armies) {
      if (a.path.length) { if (a.target != null) taken.add(a.target); continue; }
      // stay to finish a siege
      const here = state.prov[a.loc];
      if (here.o && enemies.has(here.o) && !heldByFriend(state, here, p.id)) { taken.add(a.loc); continue; }
      // choose a target
      const { dist } = shortestPaths(world, [a.loc], (i, j, kind, sd) => (kind === 'sea' && seaCraft(p) < 20 ? Infinity : world.dist(i, j) + (kind === 'sea' ? 80 : 0)), 3500);
      let best = null, bv = Infinity;
      // defend: enemy army in our land
      for (const ea of intruders) if (dist[ea.loc] < bv && a.men > ea.men * 0.7) { best = ea.loc; bv = dist[ea.loc] * 0.5; }
      if (a === main) {
        for (let i = 0; i < state.prov.length; i++) {
          const pr = state.prov[i];
          if (!pr.o || !enemies.has(pr.o) || heldByFriend(state, pr, p.id) || taken.has(i)) continue;
          let d = dist[i];
          if (i === state.pol[pr.o].cap) d *= 0.7;
          if (d < bv) { bv = d; best = i; }
        }
      }
      // liberate our occupied provinces
      for (let i = 0; i < state.prov.length; i++) if (state.prov[i].o === p.id && state.prov[i].occ && !taken.has(i) && dist[i] * 0.8 < bv) { bv = dist[i] * 0.8; best = i; }
      if (best != null && best !== a.loc) { orderMarch(world, state, p.id, best, a.id); taken.add(best); }
      else if (a !== main && best == null && a.loc === main.loc) { main.men += a.men; a.men = 0; }
    }
    if (p.armies.some((a) => a.men <= 0)) p.armies = p.armies.filter((a) => a.men > 0);
  }
}
