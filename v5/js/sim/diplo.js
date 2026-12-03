// Diplomacy with native powers (brief §6.8): marriage, gifts, trade, tribute, alliance,
// condolence, covenant petition, war and peace.
import { rand, chance } from './rng.js';
import { peekRel, cultureInfo, warsOf, clamp, getRel, polityName, isAtWar, log, polityPop, ownedProvinces, total, neighborsOfPolity, relKey, nearPolities } from './util.js';
import { declareWar, endWar, peaceAcceptable, raiseArmy, armiesOf, disbandArmy, DEFEAT } from './war.js';
import { polityPopCached, bordering, invalidatePopCache, fireEvent, goodsPrice } from './core.js';
import { PTYPE } from './content.js';
import { faithOpinion, faithAccept } from './faith.js';
import { TIES, webOf, webParts, lordOf, isLeagueHead, membersOf, sameLeague, lawName, leagueName } from './ties.js';

export const ACTIONS = {
  marriage: { name: 'Marriage alliance', desc: 'Wed a daughter of a leading house into their lineages. Opinion +20 at once for a first tie (2 less for each tie already held), and it settles 8 higher for each tie, 30 at most. Up to 120 of their kin (2% of the people at their seat) come to live among the Norse. A refusal costs 3 opinion and no renown. Once in 20 years; a tie lapses after 40 unless renewed.', cost: { prestige: 5 } },
  gift: { name: 'Exchange gifts', desc: 'Send goods: 15 at the listed price. Opinion +20; each gift they still remember makes the next worth 4 less, never under +4. They forget one gift every two years. One gift a year to one people.', cost: { goods: 15 } },
  irongift: { name: 'Gift of iron', desc: 'Send 25 kg of iron — a princely gift. Opinion +25; 6 less for each gift they still remember, never under +6. One gift a year to one people. An 8% chance that one of them learns smithing from it: iron leaks out of Vínland this way.', cost: { iron: 25 } },
  trade: { name: 'Trade agreement', desc: 'Regular exchange along the coasts and rivers: both sides gain 2 to 6 goods a year, and opinion settles 15 higher. The envoys cost 10 goods whether or not it is agreed; refused, they will not hear of it again for 3 years. You may keep one agreement, and one more for each of your provinces on a coast or river.', cost: { goods: 10 } },
  ally: { name: 'Alliance', desc: 'Each joins the other’s defence when attacked. Opinion +10 at once, and it settles 25 higher. Needs opinion 40 or more.', cost: {} },
  tribute_offer: { name: 'Offer tribute', desc: 'Take them for our lord: pay a tenth of our yearly income, 5 goods a year at the least (the sum is fixed on the day). While we pay, they join our defence when we are attacked and make no war on us; opinion +20 at once, and it settles 12 higher. Bending the knee costs 4 renown and 6 of the chiefs’ loyalty. Stopping costs 15 opinion. A people has one lord.', cost: {} },
  tribute_stop: { name: 'Stop paying tribute', desc: 'End the tribute you offered. Opinion −15 at once, and the 12 it added to where opinion settles is gone.', cost: {} },
  tribute_demand: { name: 'Demand tribute', desc: 'Demand a tenth of their yearly income, 5 goods a year at the least. They yield only if our strength is at least 1.8 times theirs. Opinion −25 if they yield, −15 if they refuse. While they pay we are their lord: we are called to their defence when they are attacked; their opinion settles 12 lower; they pay only while our strength is at least 1.1 times theirs, and may rise against us if it falls under 1.2 times theirs while their opinion is below −15. A people that pays another lord cannot be asked.', cost: {} },
  condolence: { name: 'Condolence', desc: 'Formal mourning for their dead. Wipes away the blood-feud with a confederacy, which holds their opinion 30 lower, and raises opinion by 15, counted from 10 at the least.', cost: { goods: 10, prestige: 3 } },
  covenant: { name: 'Petition for covenant', desc: 'Ask for a seat at their council fire, as a member nation of their league. Your people would live under its law: allied to them, their opinion 60 or more and settling 40 higher, no war within the league, and every member joins the defence of every other; each year 10% of our income goes to their council fire, and we begin a war of our own only at opinion 60 or more with them. Needs opinion 55: the chance is 50% there and one point more for each point above, before faith. A refusal costs 2 opinion.', cost: {} },
  covenant_leave: { name: 'Leave the league', desc: 'Take our seat from their council fire. No more dues and no more of their law, and no one of the league defends us. Opinion −30 with the council and −10 with every member; renown −5.', cost: {} },
  call: { name: 'Call to arms', desc: 'Ask this ally to join a war you lead. Asking costs 3 renown and 5 opinion with them, whether they come or not; they answer once in three years. They come for a share: a third of the goods the peace brings is theirs, and if the war ends with nothing won, opinion −15.', cost: { prestige: 3 } },
  war: { name: 'Declare war', desc: 'Raise the levy and march. Their opinion falls to −50; trade, alliance and tribute between you end. A host costs 0.4 goods a month for every 100 men. War on an ally or on kin by marriage: renown −10, the chiefs’ loyalty −8, and the marriage ties are cut. A confederacy holds a blood-feud for it: their opinion settles 30 lower until condolence is made. Their lord and their league join their defence. Each people married into theirs thinks 10 worse of us at once, and 8 worse (16 at most) for as long as the war lasts.', cost: {} },
  peace_white: { name: 'Offer white peace', desc: 'End the war with no gains. A war we began must have run 12 months and stand at 0 or better for us; ending it for nothing costs 5 renown and 5 loyalty of the chiefs.', cost: {} },
  peace_win: { name: 'Demand terms', desc: 'End the war. We keep up to three provinces we hold, their chief seat among them if we hold it; a people left with no land is no more. They hand over a third of their goods (10 at the least) and pay 5 goods a year for ten years. Renown +8 for us, −12 for them; a truce of 10 years.', cost: {} },
  peace_concede: { name: 'Concede', desc: 'Yield. They keep up to three provinces they hold, our chief seat among them if they hold it; if that leaves us no land, our people is no more. We hand over a third of our goods now (10 at the least) and 5 goods a year for ten years; renown −12, and the chiefs do not forgive it (loyalty −10). A truce of 10 years.', cost: {} },
};

function strength(state, pid) {
  const p = state.pol[pid];
  const pop = polityPopCached(state, pid);
  return Math.min(p.maxMp || pop * 0.1, 3 * (200 + 4 * Math.sqrt(pop))) * (1 + (p.iron > 100 ? 0.2 : 0)) * (p.mounted ? 1.4 : 1) * (p.type === 'european' ? 3 : 1);
}

export function canDo(world, state, a, b, act) {
  const A = state.pol[a], B = state.pol[b];
  if (!A || !B || !A.alive || !B.alive || a === b) return { ok: false, why: 'Not possible.' };
  const r = peekRel(state, a, b);
  const war = isAtWar(state, a, b);
  const c = ACTIONS[act].cost || {};
  if (B.type === 'lifeline' || A.type === 'lifeline') return { ok: false, why: 'They are an ocean away.' };
  if (c.goods && A.goods < goodsPrice(state, A, c.goods)) return { ok: false, why: `Needs ${goodsPrice(state, A, c.goods)} goods (have ${Math.floor(A.goods)}).` };
  if (c.iron && A.iron < c.iron) return { ok: false, why: `Needs ${c.iron} kg of iron.` };
  if (c.prestige && A.prestige < c.prestige) return { ok: false, why: `Needs ${c.prestige} renown.` };
  if (B.type === 'european' && !['war', 'peace_white', 'peace_win', 'peace_concede', 'gift', 'trade'].includes(act)) return { ok: false, why: 'The strangers do not deal in such things.' };
  switch (act) {
    case 'peace_white': case 'peace_win': case 'peace_concede':
      return war ? { ok: true } : { ok: false, why: 'Not at war.' };
    case 'war':
      if (war) return { ok: false, why: 'Already at war.' };
      if (r.truce > state.y) return { ok: false, why: `Truce until ${r.truce}.` };
      if (B.parent === a || A.parent === b) return { ok: false, why: 'They are your own kin-colony.' };
      if (A.overlord && (B.overlord === A.overlord || B.id === A.overlord)) return { ok: false, why: A.overlord === 'hau' ? 'The Great Law forbids war within the peace.' : 'The league’s law forbids war among its members.' };
      if (B.overlord === a) return { ok: false, why: 'They sit at our own council fire.' };
      if (A.overlord && state.pol[A.overlord] && peekRel(state, a, A.overlord).op < COVENANT.war) return { ok: false, why: `A member nation goes to war only when the council is of one mind with it: opinion ${COVENANT.war} or more with ${polityName(state, state.pol[A.overlord])} (now ${Math.round(peekRel(state, a, A.overlord).op)}).` };
      return { ok: true };
    default:
      if (war) return { ok: false, why: 'At war.' };
  }
  if (act === 'call') { const c = callableWar(state, a, b); return c.w ? { ok: true } : { ok: false, why: c.why }; }
  if ((act === 'gift' || act === 'irongift') && r.giftY === state.y) return { ok: false, why: `One gift a year to one people: they were given one in ${state.y}.` };
  if (act === 'condolence') return r.feud ? { ok: true } : { ok: false, why: 'There is no blood to mourn between you.' };
  if (act === 'ally' && r.ally) return { ok: false, why: 'Already allied.' };
  if (act === 'trade' && !r.trade && r.op < 5) return { ok: false, why: `They see no profit in it yet: needs opinion 5 or more (now ${Math.round(r.op)}). A gift would help.` };
  if (act === 'ally' && r.feud) return { ok: false, why: 'Unmourned blood lies between you. Offer condolence first.' };
  if (act === 'ally' && r.op < 40) return { ok: false, why: `Needs opinion 40 or more (now ${Math.round(r.op)}).` };
  if (act === 'marriage' && r.op < -20) return { ok: false, why: `They will not hear of it below opinion −20 (now ${Math.round(r.op)}).` };
  if (act === 'covenant' && !A.overlord && isLeagueHead(B) && r.op < 55) return { ok: false, why: `The council wants opinion 55 or more (now ${Math.round(r.op)}).` };
  if (act === 'marriage' && r.marY && state.y - r.marY < 20) return { ok: false, why: `The houses were joined in ${r.marY}; wait for the next generation (${r.marY + 20}).` };
  if (act === 'tribute_demand' && r.tribute && r.tribute.to === a) return { ok: false, why: 'They already pay you tribute.' };
  if (act === 'trade' && r.trade) return { ok: false, why: 'Already trading.' };
  if (act === 'trade' && r.tradeNo != null && state.y - r.tradeNo < TRADE.again) return { ok: false, why: `They refused in ${r.tradeNo}; they will hear of it again in ${r.tradeNo + TRADE.again}.` };
  if (act === 'trade') { const t = tradeRoom(world, state, a); if (t.have >= t.cap) return { ok: false, why: `We keep ${t.have} agreement${t.have === 1 ? '' : 's'} and can keep ${t.cap}: one, and one more for each province on a coast or river (${t.cap - 1}).` }; }
  if (act === 'tribute_demand') {
    const l = lordOf(state, b);
    if (l && l !== a) return { ok: false, why: `They pay tribute to ${polityName(state, state.pol[l])}, who defends them. A beaten lord’s tributaries go free: whoever wants them must beat ${polityName(state, state.pol[l])} first.` };
    if (lordOf(state, a) === b) return { ok: false, why: 'We pay them tribute ourselves.' };
    if (sameLeague(state, a, b)) return { ok: false, why: 'They sit at the same council fire as we do.' };
  }
  if (act === 'tribute_offer') {
    const l = lordOf(state, a);
    if (l && l !== b) return { ok: false, why: `We already pay tribute to ${polityName(state, state.pol[l])}: a people has one lord.` };
    if (r.tribute && r.tribute.to === a) return { ok: false, why: 'They pay us tribute.' };
  }
  if (act === 'covenant_leave') return A.overlord === b ? { ok: true } : { ok: false, why: 'We sit at no council fire of theirs.' };
  if (act === 'tribute_stop') return r.tribute && r.tribute.from === a && !r.tribute.until ? { ok: true } : { ok: false, why: r.tribute && r.tribute.from === a ? `This tribute was sworn in a peace and runs until ${r.tribute.until}.` : 'You pay them no tribute.' };
  if (act === 'covenant') {
    if (!isLeagueHead(B)) return { ok: false, why: 'Only a confederacy can admit member nations.' };
    if (A.overlord) return { ok: false, why: 'Already a member nation.' };
    if (!nearPolities(world, state, a, 2).has(b)) return { ok: false, why: 'Their council fires are too far from your lands.' };
  }
  return { ok: true };
}

// Tribute demanded of a weaker people: a tenth of their yearly income (never less than 5), if we are DEMAND.edge times as strong.
export const DEMAND = { edge: TIES.lordEdge, share: 0.1, min: 5 }; // one threshold for every people, ours included (ties.js)
export const demandAmount = (B) => Math.max(DEMAND.min, Math.round(DEMAND.share * 12 * Math.max(0, B.income || 0)));
export const strengthOf = (state, pid) => strength(state, pid);
// A member nation of a confederacy sends a tenth of its yearly income to the council fire, and may begin a war of its
// own only when the council is of one mind with it (opinion COVENANT.war or more).
export const COVENANT = { dues: 0.1, war: 60 };

// Trade: how many agreements a people keeps and may keep (one, and one more for each province on a coast or river).
export const TRADE = { again: 3, opinion: 15 };
export function tradeRoom(world, state, a) {
  let have = 0, cap = 1;
  for (const k in state.rel) { if (!state.rel[k].trade) continue; const [x, y] = k.split('|'); if (x === a || y === a) have++; }
  for (let i = 0; i < state.prov.length; i++) if (state.prov[i].o === a && (world.P[i].coastal || world.P[i].river > 30)) cap++;
  return { have, cap };
}

// Call to arms: which war that A leads could B be asked into? Returns { w } or { why }.
export const CALL = { base: 0.2, busy: 0.2, op: 5, again: 3 }; // the roll's base, the penalty if they already fight a war, the opinion spent, years before they answer again
export function callableWar(state, a, b) {
  const B = state.pol[b];
  if (!peekRel(state, a, b).ally) return { why: 'Only a sworn ally can be called to arms.' };
  const led = state.wars.filter((w) => w.a[0] === a || w.d[0] === a);
  if (!led.length) return { why: 'You lead no war to call them to.' };
  let why = 'They are already in it.';
  for (const w of led) {
    const mine = w.a[0] === a ? w.a : w.d, foes = w.a[0] === a ? w.d : w.a;
    if (mine.includes(b) || foes.includes(b)) continue;
    if (w.called && w.called[b] != null && state.y - w.called[b] < CALL.again) { why = `They gave their answer in ${w.called[b]}; ask again in ${w.called[b] + CALL.again}.`; continue; }
    if (foes.some((f) => { const rf = peekRel(state, b, f), F = state.pol[f]; return rf.ally || (rf.mar || 0) >= 1 || rf.truce > state.y || (F && (F.parent === b || B.parent === f || (B.overlord && (B.overlord === f || B.overlord === F.overlord)))); })) { why = 'They are bound to your enemy by oath, marriage, truce or the Great Law.'; continue; }
    return { w };
  }
  return { why };
}
// What is taken off the roll: their own war-weariness, and a war of their own already on their hands.
const callDrag = (state, B) => (B.exhaustion || 0) / 100 + (warsOf(state, B.id).length ? CALL.busy : 0);

// Returns {ok, msg}
export function doAction(world, state, a, b, act) {
  const chk = canDo(world, state, a, b, act);
  if (!chk.ok) return { ok: false, msg: chk.why };
  const A = state.pol[a], B = state.pol[b];
  const r = getRel(state, a, b);
  r.contact = true;
  const c = ACTIONS[act].cost || {};
  const paid = c.goods ? goodsPrice(state, A, c.goods) : 0; // for the seat, prices in goods grow with the realm
  const pay = () => { if (c.goods) A.goods -= paid; if (c.iron) A.iron -= c.iron; if (c.prestige) A.prestige -= c.prestige; };
  const nameB = polityName(state, B);
  const accept = (base, kind) => {
    const sb = strength(state, b), sa = strength(state, a);
    const v = base + r.op / 100 + (sa > sb ? 0.1 : -0.05) + (rand(state) - 0.5) * 0.3 + (kind ? faithAccept(state, A, B, kind) : 0); // a shared or kindred faith eases the match
    return B.ai === false ? true : v > 0.5;
  };
  switch (act) {
    case 'marriage': {
      if (r.op < -20) return { ok: false, msg: `${nameB} will not hear of it.` };
      if (!accept(0.55, 'marriage')) { r.op -= 3; return { ok: false, msg: `${nameB} decline the match.` }; }
      pay(); r.mar = (r.mar || 0) + 1; r.marY = state.y; r.op = clamp(r.op + 22 - r.mar * 2, -100, 100);
      if (A.parent === b) A.bondMods.kin = (A.bondMods.kin || 0) + 1;
      if (B.parent === a) B.bondMods.kin = (B.bondMods.kin || 0) + 1;
      if (A.norse && !B.norse && chance(state, 0.03)) B.smiths += 1; // iron-dowry: a smith goes with the bride
      // household adoption: kin of the bride or groom come to live among the Norse steadings
      const pair = A.norse && !B.norse ? [A, B] : B.norse && !A.norse ? [B, A] : null;
      if (pair && pair[0].cap != null && pair[1].cap != null) {
        const src = state.prov[pair[1].cap], dst = state.prov[pair[0].cap], cu = pair[1].culture;
        const n = Math.min(120, (src.pop[cu] || 0) * 0.02);
        if (n > 1) { src.pop[cu] -= n; dst.pop[cu] = (dst.pop[cu] || 0) + n; }
      }
      log(state, `${polityName(state, A)} and ${nameB} are joined by marriage.`, 'diplo', a);
      return { ok: true, msg: `The marriage is made. ${nameB} count you as kin.` };
    }
    case 'gift': {
      pay(); r.giftY = state.y; const g = Math.max(4, 20 - (r.gifts || 0) * 4); r.gifts = (r.gifts || 0) + 1; r.op = clamp(r.op + g, -100, 100); B.goods += paid;
      if (B.parent === a) B.bondMods.gifts = (B.bondMods.gifts || 0) + 2;
      return { ok: true, msg: `${nameB} receive the gifts (+${g} opinion).` };
    }
    case 'irongift': {
      pay(); r.giftY = state.y; B.iron += c.iron; const gi = Math.max(6, 25 - Math.round(r.gifts || 0) * 6); r.gifts = (r.gifts || 0) + 1; r.op = clamp(r.op + gi, -100, 100);
      if (B.parent === a) B.bondMods.gifts = (B.bondMods.gifts || 0) + 6;
      if (!B.norse && chance(state, 0.08)) B.smiths += 1;
      return { ok: true, msg: `Iron changes hands (+${gi} opinion). ${nameB} will not forget it.` };
    }
    case 'trade': {
      if (r.op < 5) return { ok: false, msg: `${nameB} see no profit in it yet.` };
      pay(); // the envoys and what they carry are spent whether or not it is agreed
      if (!accept(0.45)) { r.tradeNo = state.y; return { ok: false, msg: `${nameB} see no profit in it yet. The envoys' ${paid} goods are spent; they will hear of it again in ${state.y + TRADE.again}.` }; }
      r.trade = true; r.op = clamp(r.op + 5, -100, 100);
      return { ok: true, msg: `Trade agreed with ${nameB}.` };
    }
    case 'ally': {
      if (r.feud) return { ok: false, msg: 'There is unmourned blood between you. Offer condolence first.' };
      if (r.op < 40 || !accept(0.6, 'ally')) return { ok: false, msg: `${nameB} are not ready to bind themselves to you.` };
      r.ally = true; r.op = clamp(r.op + 10, -100, 100);
      return { ok: true, msg: `Alliance sworn with ${nameB}.` };
    }
    case 'call': {
      const w = callableWar(state, a, b).w;
      pay(); r.op = clamp(r.op - CALL.op, -100, 100);
      (w.called = w.called || {})[b] = state.y;
      if (!accept(CALL.base - callDrag(state, B), 'ally')) return { ok: false, msg: `${nameB} will not march for this quarrel. (Opinion −${CALL.op}; they will hear you again in ${state.y + CALL.again}.)` };
      (w.a[0] === a ? w.a : w.d).push(b);
      (w.calledIn = w.calledIn || {})[b] = a; // they come for a share of what the peace brings (war.endWar)
      if (!armiesOf(B).length) raiseArmy(world, state, b);
      log(state, `${nameB} take up arms beside ${polityName(state, A)} in ${w.name}.`, 'war', a, null, b);
      return { ok: true, msg: `${nameB} answer the call and join ${w.name}. (Opinion −${CALL.op}.)` };
    }
    case 'tribute_offer': {
      if (r.tribute && r.tribute.from === a) return { ok: false, msg: `You already pay ${nameB} tribute.` };
      const amt = demandAmount(A);
      r.tribute = { from: a, to: b, amt }; r.op = clamp(r.op + 20, -100, 100);
      if (A.norse) { A.prestige -= TIES.payRenown; if (A.estates) A.estates.chiefs.loy = Math.max(0, A.estates.chiefs.loy - TIES.payChiefs); }
      return { ok: true, msg: `We will pay ${nameB} ${amt} goods a year. They are our lord now: they join our defence when we are attacked, and make no war on us. (Opinion +20${A.norse ? `; renown −${TIES.payRenown}; the chiefs’ loyalty −${TIES.payChiefs}` : ''}.)` };
    }
    case 'tribute_stop': {
      r.tribute = null; r.op = clamp(r.op - 15, -100, 100);
      return { ok: true, msg: `No more goes to ${nameB}. (Opinion −15.)` };
    }
    case 'tribute_demand': {
      const sa = strength(state, a), sb = strength(state, b);
      if (sa < sb * DEMAND.edge && B.ai !== false) { r.op -= 15; return { ok: false, msg: `${nameB} laugh at your envoys: our strength is ${Math.round(sa)} and must be ${DEMAND.edge} times theirs (${Math.round(sb)}). Opinion −15.` }; }
      const amt = demandAmount(B);
      r.tribute = { from: b, to: a, amt, forced: true }; r.op -= 25;
      if (B.parent === a) B.bondMods.demands = (B.bondMods.demands || 0) + 5;
      return { ok: true, msg: `${nameB} will pay ${amt} goods a year. (Opinion −25.) We are their lord now: we are called to their defence, their opinion settles ${TIES.yoke} lower, and they pay while our strength is at least ${TIES.hold} times theirs.` };
    }
    case 'condolence': {
      pay(); r.feud = false; r.op = Math.max(r.op, 10) + 15;
      log(state, `${polityName(state, A)} performed the condolence for the dead of ${nameB}. The feud is wiped away.`, 'diplo', a);
      return { ok: true, msg: 'The words of condolence are spoken. Their grief is lifted, and so is the feud.' };
    }
    case 'covenant': {
      const ok = r.op >= 55 && !r.feud && (B.ai === false || chance(state, 0.5 + (r.op - 55) / 100 + faithAccept(state, A, B, 'covenant')));
      if (!ok) { r.op -= 2; return { ok: false, msg: r.feud ? 'Blood lies between you. The council will not consider it.' : `The council of ${nameB} could not reach one mind. (Needs good relations; try again in time.)` }; }
      admitToCovenant(world, state, A, B);
      return { ok: true, msg: `${polityName(state, A)} is admitted as a member nation of ${nameB}.` };
    }
    case 'covenant_leave': {
      const mates = membersOf(state, b).filter((x) => x !== a);
      A.overlord = null; A.status = A.norse ? 'severed' : null;
      r.ally = false; r.op = clamp(r.op - TIES.leaveOp, -100, 100);
      for (const m of mates) { const rm = getRel(state, a, m); rm.op = clamp(rm.op - TIES.leaveMates, -100, 100); }
      A.prestige -= TIES.leaveRenown;
      A.history.push({ y: state.y, t: 'left_league', with: b });
      log(state, `${polityName(state, A)} takes its seat from the council fire of ${nameB}.`, 'major', a, A.cap);
      return { ok: true, msg: `We have left ${leagueName(state, b)}. Opinion −${TIES.leaveOp} with the council${mates.length ? ` and −${TIES.leaveMates} with its ${mates.length} other member${mates.length > 1 ? 's' : ''}` : ''}; renown −${TIES.leaveRenown}. No dues, and no one of the league defends us.` };
    }
    case 'war': {
      const kinWar = r.ally || (r.mar || 0) >= 1;
      declareWar(world, state, a, b);
      if (kinWar) { A.prestige -= 10; if (A.estates) A.estates.chiefs.loy = Math.max(0, A.estates.chiefs.loy - 8); r.mar = 0; r.marY = 0; }
      if (A.norse && B.type === 'confederacy') r.feud = true;
      if (B.parent === a) { B.bondMods.demands = (B.bondMods.demands || 0) + 20; }
      return { ok: true, msg: kinWar ? `War with ${nameB} — on kin and sworn friends. It will be remembered against you.` : `War with ${nameB}.` };
    }
    case 'peace_white': case 'peace_win': case 'peace_concede': {
      const w = isAtWar(state, a, b);
      if (w.a[0] !== a && w.d[0] !== a) { // only the leader of a side can make terms; a follower can only go home
        const mineA = w.a.includes(a);
        if (mineA) w.a = w.a.filter((x) => x !== a); else w.d = w.d.filter((x) => x !== a);
        for (const x of mineA ? w.d : w.a) { const rr = getRel(state, a, x); rr.truce = state.y + 5; }
        for (const pr of state.prov) if (pr.occ === a || (pr.o === a && pr.occ && (mineA ? w.d : w.a).includes(pr.occ))) { pr.occ = null; pr.siege = 0; }
        if (!warsOf(state, a).length) disbandArmy(state, a);
        log(state, `${polityName(state, A)} leave ${w.name}.`, 'war', a);
        // to walk away from a sworn ally's war is to break the oath
        const lead = (mineA ? w.a : w.d)[0], rl = lead ? getRel(state, a, lead) : null;
        if (rl && rl.ally) {
          rl.ally = false; rl.op = clamp(rl.op - 30, -100, 100); A.prestige -= 8;
          return { ok: true, msg: `We leave the war, and with it our oath to ${polityName(state, state.pol[lead])}: the alliance is ended, opinion −30, renown −8.` };
        }
        // to leave the defence of a people who pays us is to give up their tribute
        if (rl && rl.tribute && rl.tribute.to === a && rl.tribute.from === lead) {
          rl.tribute = null; A.prestige -= TIES.dropRenown;
          return { ok: true, msg: `We leave the war. ${polityName(state, state.pol[lead])} paid us to defend them and pay no longer; renown −${TIES.dropRenown}.` };
        }
        return { ok: true, msg: 'We leave the war; the others fight on.' };
      }
      const side = w.a.includes(a) ? 'attacker' : 'defender';
      const other = side === 'attacker' ? 'defender' : 'attacker';
      const terms = act === 'peace_white' ? 'white' : act === 'peace_win' ? side : other;
      const began = terms === 'white' && A.ai === false && w.a[0] === a; // a war we began, ended for nothing
      if (began) {
        const sc = Math.round(w.score), mo = w.months || 0;
        if (mo < 12 || sc < 0) return { ok: false, msg: `${nameB} will not let a war we began end for nothing yet: it must have run 12 months (now ${mo}) and stand at 0 or better for us (now ${sc}). We may concede.` };
      }
      if (B.ai !== false && !peaceAcceptable(state, w, a, terms)) return { ok: false, msg: `${nameB} refuse. (War score ${Math.round(side === 'attacker' ? w.score : -w.score)})` };
      endWar(world, state, w, terms);
      if (began) { A.prestige -= 5; if (A.estates) A.estates.chiefs.loy = Math.max(0, A.estates.chiefs.loy - 5); return { ok: true, msg: 'Peace is made, and nothing gained. Renown −5; the chiefs’ loyalty −5.' }; }
      return { ok: true, msg: peaceWords(state, a) };
    }
  }
  return { ok: false, msg: 'Unknown action.' };
}

// For the ledger and the diplomacy sheet: the chance that B takes A's offer as things stand (null where no dice are thrown).
// Mirrors accept() in doAction: base + opinion/100 + strength + faith + a throw of ±0.15 must pass 0.5.
export function acceptChance(world, state, a, b, act) {
  const A = state.pol[a], B = state.pol[b];
  if (!A || !B) return null;
  if (B.ai === false) return 1;
  const r = peekRel(state, a, b);
  const s = strength(state, a) > strength(state, b) ? 0.1 : -0.05;
  const roll = (base, kind) => clamp((base + r.op / 100 + s + (kind ? faithAccept(state, A, B, kind) : 0) - 0.5) / 0.3 + 0.5, 0, 1);
  switch (act) {
    case 'marriage': return r.op < -20 ? 0 : roll(0.55, 'marriage');
    case 'trade': return r.op < 5 ? 0 : roll(0.45);
    case 'ally': return r.feud || r.op < 40 ? 0 : roll(0.6, 'ally');
    case 'call': return callableWar(state, a, b).w ? roll(CALL.base - callDrag(state, B), 'ally') : 0;
    case 'covenant': return r.feud || r.op < 55 ? 0 : clamp(0.5 + (r.op - 55) / 100 + faithAccept(state, A, B, 'covenant'), 0, 1);
  }
  return null;
}

// What the peace just made cost or brought `pid`, in a sentence (reads state.lastPeace).
export function peaceWords(state, pid) {
  const lp = state.lastPeace, pay = lp && lp.pay;
  // a daughter brought back by force: no land changes hands between kin, and nothing is paid; she is bound again
  if (lp && lp.rebound && lp.rebound.length) {
    const L = state.pol[lp.rebound[0]];
    if (L && L.parent === pid) return `${polityName(state, L)} is brought back under our thing at Bond ${Math.round(L.bond)}. No land changes hands between kin. She cannot leave again before ${L.reboundUntil}; after that she stays only if she is tended.`;
    if (L && L.id === pid) return `We are forced back under the thing of ${polityName(state, state.pol[L.parent])}, at Bond ${Math.round(L.bond)}, until at least ${L.reboundUntil}.`;
  }
  // peoples ended by the peace, and chief seats that changed hands (war.DEFEAT)
  const ended = (lp && lp.ended) || [], took = (lp && lp.took) || [];
  const gone = ended.find((e) => e.id === pid);
  if (gone) return `${polityName(state, state.pol[gone.by])} keep our chief seat with the peace, and we hold no other land. Our people is no more.`;
  const ends = ended.filter((e) => e.by === pid).map((e) => ` The ${polityName(state, state.pol[e.id])} hold no land and are no more: their ${e.goods} goods are ours${e.dread ? `, and each of the ${e.dread} people${e.dread > 1 ? 's' : ''} that bordered them thinks ${DEFEAT.dread} worse of us` : ''}.`).join('');
  const seats = took.filter((t) => t.seat && !ended.some((e) => e.id === t.from)).map((t) => (t.from === pid ? ' Our chief seat is theirs: the thing gathers at our largest remaining land.' : t.to === pid ? ` The chief seat of ${polityName(state, state.pol[t.from])} is ours; they gather at their largest remaining land.` : '')).join('');
  const land = lp && lp.ceded ? ` ${lp.ceded} province${lp.ceded > 1 ? 's' : ''} change${lp.ceded > 1 ? '' : 's'} hands.${seats}${ends}` : '';
  if (!pay) return lp && lp.terms !== 'white' && !lp.ceded ? 'Peace is made. No land was held, so none changes hands.' : `Peace is made.${land}`;
  if (pay.from === pid) return `We yield.${land} We hand over ${pay.goods} goods and will pay ${pay.tribute} goods a year for ${pay.years} years. The chiefs will remember it.`;
  const freed = lp.freed && lp.freed.length ? ` ${lp.freed.map((x) => polityName(state, state.pol[x])).join(', ')} pay${lp.freed.length === 1 ? 's' : ''} them tribute no longer, and think${lp.freed.length === 1 ? 's' : ''} ${TIES.freedOp} better of us.` : '';
  if (pay.to === pid) return `They yield.${land} They hand over ${pay.goods} goods and will pay us ${pay.tribute} goods a year for ${pay.years} years.${freed}`;
  return 'Peace is made.';
}

export function admitToCovenant(world, state, A, B) {
  A.overlord = B.id;
  if (B.type !== 'confederacy' && !B.league) B.league = { y: state.y };
  if (B.id === 'hau') { A.gov = 'council'; if (A.faith >= 3) A.fusion = 'fusion_haud'; }
  const was = A.parent;
  if (A.parent) { A.parent = null; A.bond = null; }
  A.status = 'member';
  A.history.push({ y: state.y, t: 'covenant', with: B.id, from: was });
  const r = getRel(state, A.id, B.id); r.ally = true; r.feud = false; r.op = Math.max(r.op, 60);
  for (const w of [...state.wars]) if ((w.a.includes(A.id) && w.d.includes(B.id)) || (w.d.includes(A.id) && w.a.includes(B.id))) endWar(world, state, w, 'white');
  log(state, `By treaty, ${polityName(state, A)} is admitted as a member nation of ${polityName(state, B)}. It keeps its speech and its lineages, and ${B.id === 'hau' ? 'enters the Great Peace' : 'lives under the league’s law'}.`, 'major', A.id, A.cap);
  if (was && state.pol[was] && !state.pol[was].ai) fireEvent(state, 'news', was, { title: `${polityName(state, A)} enters the Great Peace`, text: `Word comes that ${polityName(state, A)} has been admitted as a member nation of ${polityName(state, B)}. It sends no more to our thing: its law is ${lawName(state, B.id)} now.` });
  r.tribute = null;
  state.flags.covenant = state.flags.covenant || [];
  state.flags.covenant.push({ y: state.y, pid: A.id, with: B.id });
}

// The level the opinion between two peoples drifts toward, part by part. Pure: the yearly tick and the ledger both read it.
// A and B in the order of the relation's key; nbA: the neighbours of A (a Set of ids), or nothing if A has none.
export const OPINION_DRIFT = 0.05; // each year opinion closes a twentieth of the gap to that level
export function opinionParts(state, A, B, r, nbA, web) {
  const aggrOf = (P) => (PTYPE[P.type] || PTYPE.chiefdom).aggr;
  let t = 0;
  const parts = {};
  const add = (k, v) => { parts[k] = (parts[k] || 0) + v; t += v; };
  if (r.trade) add('trade', 15);
  if (r.ally) add('ally', 25);
  add('marriage', Math.min(30, (r.mar || 0) * 8));
  if (r.kin) add('kin', 20);
  if (r.feud) add('feud', -30);
  if (A.culture === B.culture) add('culture', 15);
  // neighbours quarrel over hunting grounds and fishing places unless something binds them (brief §6.8)
  if (!r.trade && !r.ally && !(r.mar > 0) && !r.kin && A.culture !== B.culture && nbA && nbA.has(B.id) && A.type !== 'european' && B.type !== 'european') {
    add('friction', -(A.norse || B.norse ? 9 : 16) * (aggrOf(A) + aggrOf(B)));
  }
  // an open or closed door is noticed by the neighbours (brief §6.1)
  if (A.norse && !B.norse && A.policy && A.type !== 'lifeline') add('door', (A.policy.marriage - 1) * 10);
  if (B.norse && !A.norse && B.policy && B.type !== 'lifeline') add('door', (B.policy.marriage - 1) * 10);
  if (A.overlord && A.overlord === B.id) add('peace', 40);
  if (B.overlord && B.overlord === A.id) add('peace', 40);
  if (r.tribute && !r.tribute.until) { if (r.tribute.forced && TIES.enabled) add('yoke', -TIES.yoke); else add('tribute', 12); } // tribute freely given buys standing for as long as it is paid; tribute taken by threat is resented
  if (TIES.enabled) {
    if (A.overlord && A.overlord === B.overlord) add('league', TIES.leagueMates); // two members of one league
    // the web of marriages: kin we share draw us together; to be at war with the other's kin sets us apart (ties.js)
    if (web) { const wp = webParts(web, A.id, B.id); if (wp.kinweb) add('kinweb', wp.kinweb); if (wp.foekin) add('foekin', wp.foekin); }
  }
  add('faith', faithOpinion(state, A, B)); // one faith, kindred faiths, or strangers (docs/FAITH_SCHEMA.md §5)
  parts.total = t; // summed in the order above, exactly as the yearly tick always did
  return parts;
}
// The same, for any two peoples in any order (the ledger and the diplomacy sheet). Never changes anything.
export function opinionExplain(world, state, x, y) {
  const [a, b] = x < y ? [x, y] : [y, x];
  const A = state.pol[a], B = state.pol[b];
  if (!A || !B) return null;
  const r = peekRel(state, a, b);
  const nbA = A.alive && A.type !== 'lifeline' ? neighborsOfPolity(world, state, a) : null;
  const web = TIES.enabled ? webOf(state) : null;
  const parts = opinionParts(state, A, B, r, nbA, web);
  return { parts, op: r.op, next: r.op + (parts.total - r.op) * OPINION_DRIFT, web: web ? webParts(web, a, b) : null };
}

// Yearly opinion drift, tribute, trade income, AI diplomacy with the player and each other.
export function diploYear(world, state) {
  const nbOf = {};
  const web = TIES.enabled ? webOf(state) : null;
  for (const p of Object.values(state.pol)) {
    if (!p.alive || p.type === 'lifeline') continue;
    nbOf[p.id] = neighborsOfPolity(world, state, p.id);
    for (const q of nbOf[p.id]) if (state.pol[q] && state.pol[q].type !== 'lifeline') getRel(state, p.id, q);
    // the council fire is fed by its member nations
    const O = p.overlord ? state.pol[p.overlord] : null;
    if (O && O.alive) { const due = Math.min(Math.max(0, p.goods), COVENANT.dues * 12 * Math.max(0, p.income || 0)); p.goods -= due; O.goods += due; p.lastDues = due; }
  }
  for (const k in state.rel) {
    const r = state.rel[k];
    const [a, b] = k.split('|');
    const A = state.pol[a], B = state.pol[b];
    if (!A || !B || !A.alive || !B.alive) continue;
    const target = opinionParts(state, A, B, r, nbOf[a], web).total;
    if (r.mar > 0 && state.y - (r.marY || 0) > 40) { r.mar -= 1; r.marY = state.y; } // kin ties fade unless renewed
    if (r.feud && A.ai && B.ai && !isAtWar(state, a, b) && (r.truce || 0) < state.y - 20 && chance(state, 0.04)) r.feud = false; // the dead are mourned at last
    r.op += (target - r.op) * OPINION_DRIFT;
    r.op = clamp(r.op, -100, 100);
    r.gifts = Math.max(0, (r.gifts || 0) - 0.5);
    if (r.trade) { const g = 2 + Math.min(4, Math.sqrt((polityPopCached(state, a) + polityPopCached(state, b)) / 5000)); A.goods += g; B.goods += g; }
    if (r.tribute) {
      const F = state.pol[r.tribute.from], T = state.pol[r.tribute.to];
      if (r.tribute.until && state.y > r.tribute.until) r.tribute = null; // the years named in the peace are paid out
      else if (F && T && F.goods > r.tribute.amt) { F.goods -= r.tribute.amt; T.goods += r.tribute.amt; } else { r.tribute = null; r.op -= 20; }
    }
  }
  // Norse–native marriages hasten intermarriage in shared border provinces & leak iron know-how
  for (const k in state.rel) {
    const r = state.rel[k];
    if (!r.mar) continue;
    const [a, b] = k.split('|');
    const A = state.pol[a], B = state.pol[b];
    if (!A || !B) continue;
    const nat = A.norse && !B.norse ? B : B.norse && !A.norse ? A : null;
    if (nat && chance(state, 0.003 * r.mar)) nat.smiths += 1;
  }
}

export function relationsList(world, state, pid) {
  const set = nearPolities(world, state, pid, 2);
  for (const k in state.rel) {
    const r = state.rel[k];
    const [a, b] = k.split('|');
    if ((a === pid || b === pid) && (r.contact || r.mar || r.trade || r.ally || r.feud)) set.add(a === pid ? b : a);
  }
  for (const p of Object.values(state.pol)) if (p.alive && (p.parent === pid || p.severedFrom === pid || state.pol[pid]?.parent === p.id || state.pol[pid]?.severedFrom === p.id)) set.add(p.id);
  for (const w of state.wars) if (w.a.includes(pid) || w.d.includes(pid)) [...w.a, ...w.d].forEach((x) => x !== pid && set.add(x));
  set.delete(pid);
  return [...set].filter((x) => state.pol[x] && state.pol[x].alive);
}
