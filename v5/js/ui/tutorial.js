// "Learn the game": a guided first saga. A coach box names one thing to do; when it is done the next lesson comes.
// The lessons use the real game — nothing is faked — with a few scripted nudges (sim/tutorial.js) so each can be done at once.
// A lesson never names a cost or an effect without its number. The figures are the sim's: imported constants (BUILD, ACTIONS,
// UPKEEP, SEAT, SURRENDER, CARD_NUM) or its own read-only reckonings (settleCost, goodsPrice, acceptChance, bondDelta, siegeRate, voyageNums).
// Four rules have no exported form and are repeated here, each marked "as in": the gift's worth, the marriage's worth,
// the opinion a people wants before it gives land, and what a járnhof smelts. This file only reads the game.
import { h } from './panels.js';
import { polityName, peekRel, ownedProvinces, total, norseIn } from '../sim/util.js';
import { canSettle, BUILD, ACTIONS } from '../sim/commands.js';
import { settleCost } from '../sim/colonies.js';
import { acceptChance } from '../sim/diplo.js';
import { UPKEEP, bondDelta, SEAT, goodsPrice } from '../sim/core.js';
import { tutorFriend, tutorColonySite } from '../sim/tutorial.js';
import { armiesOf, fieldMen, siegeRate, SURRENDER } from '../sim/war.js';
import { CARD_NUM as N, voyageNums } from '../sim/events.js';

const $ = (id) => document.getElementById(id);

export function startTutorial(G) {
  const st = () => G.state;
  const me = () => st().pol[st().player];
  const friend = () => tutorFriend(G.world, st());
  const nm = (pid) => (pid && st().pol[pid] ? polityName(st(), st().pol[pid]) : 'our neighbours');
  const prov = (i) => (i == null ? '' : G.world.P[i].name);
  const settleSite = () => { const c = me().cap; if (c == null) return null; return G.world.P[c].nb.find((j) => !st().prov[j].o && canSettle(G.world, st(), me().id, j).ok) ?? G.world.P[c].nb.find((j) => !st().prov[j].o) ?? null; };
  const T = { step: -1, data: {} };
  const sg = (v, d = 1) => (v < 0 ? '−' : '+') + Math.abs(v).toFixed(d);
  // months 100 besiegers need to take the seat, with and without a palisade (the sim's own siege rate, asked of a copy)
  const siegeMonths = (pal) => { const i = me().cap; return Math.ceil(1 / siegeRate({ prov: { [i]: { ...st().prov[i], pal } } }, i, 100)); };
  // kg of iron a járnhof at the seat would smelt next autumn, as things stand (as in core.js ironYear)
  const smeltHere = () => {
    try {
      const i = me().cap, W = G.world.P[i], pr = st().prov[i], p = me();
      const work = [0, 0.6, 1.0, 1.7][(p.policy.bog ?? 0) + 1] ?? 0.6, loy = p.estates ? p.estates.smiths.loy : 25;
      const edge = !p.estates ? 1 : loy < SEAT.low ? SEAT.smiths[0] : loy > SEAT.high ? SEAT.smiths[1] : 1; // the seat's smiths, under or over the line
      return Math.round(100 * (W.bog + (pr.bogx || 0)) * pr.bog * work * (N.smelt[0] + N.smelt[1] * loy / 100) * edge * Math.min(1, 0.1 + norseIn(pr.pop) / 4000));
    } catch (e) { return 0; }
  };
  const buildWords = () => {
    const b = T.data.build;
    if (b === 'jarn') { const kg = smeltHere(); return `Iron is the scarce thing in this saga. Tap “Raise a járnhof”, an iron-smelting hall${kg ? `: about ${kg} kg of iron each autumn here` : ''}.`; }
    if (b === 'cop') return `Iron is the scarce thing in this saga, and your seat already has a járnhof, an iron-smelting hall. Tap “Plant a charcoal coppice” to feed it: +${N.coppice}% iron from that hall.`;
    if (b === 'pal') return `Tap “Raise a palisade”: 100 besiegers would then need ${siegeMonths(true)} months to take the seat, not ${siegeMonths(false)}.`;
    return 'Everything that can be built at the seat is built.';
  };
  const colony = () => (T.data.colony && T.data.colony !== 'pending' ? st().pol[T.data.colony] : null);

  const STEPS = [
    {
      title: 'The map',
      text: () => 'This is Vínland in the year 1000: one shore and a few hundred people — the red land. Drag to move the map; pinch or spread two fingers to zoom. Now tap your own land.',
      enter: () => { G.close(); G.focus(me().cap, 0.75); },
      target: () => me().cap,
      done: () => G.sheet && G.sheet.kind === 'prov' && G.sheet.arg === me().cap,
    },
    {
      title: 'Building',
      text: () => `A land’s panel starts with what can be done there, then describes it. ${buildWords()}${T.data.build ? ` It costs ${goodsPrice(st(), me(), BUILD[T.data.build].goods)} goods; you have ${Math.floor(me().goods)}, shown in the bar along the top.` : ''}`,
      enter: () => {
        const pr = st().prov[me().cap];
        T.data.build = !pr.jarn && (G.world.P[me().cap].bog || pr.bogx) ? 'jarn' : pr.jarn && !pr.cop ? 'cop' : !pr.pal ? 'pal' : null;
        if (!(G.sheet && G.sheet.kind === 'prov' && G.sheet.arg === me().cap)) { G.select(me().cap); G.open('prov', me().cap); }
      },
      done: () => !T.data.build || !!st().prov[me().cap][T.data.build],
    },
    {
      title: 'Time',
      text: () => 'Nothing happens until time runs. Tap the round ▶ button (bottom right) and let a year pass. The small button beside it changes the pace; ▶ again pauses.',
      enter: () => { G.close(); T.data.t0 = st().y * 12 + st().m; },
      glow: () => ['playBtn'],
      done: () => st().y * 12 + st().m >= T.data.t0 + 12,
      leave: () => G.setRunning(false),
    },
    {
      title: 'Cards',
      text: () => `Matters come before you as cards. Great ones stop the clock. Small ones wait under Events (top right); left ${N.unanswered / 12} years, the thing settles them without you. Every choice says in numbers what it costs and brings. One is waiting now: tap Events and choose.`,
      enter: () => { G.exec({ type: 'tut', what: 'card' }); T.data.had = st().inbox.some((e) => e.eid === 'skraeling_trade'); },
      glow: () => ['inboxBtn'],
      done: () => !T.data.had || !st().inbox.some((e) => e.eid === 'skraeling_trade'),
    },
    {
      title: 'Kin among the peoples',
      text: () => {
        const f = friend(), r = f ? peekRel(st(), me().id, f) : null;
        const gift = Math.max(4, 20 - ((r && r.gifts) || 0) * 4); // as in diplo.js doAction: each gift counts 4 less, never under 4
        const wed = 22 - 2 * (((r && r.mar) || 0) + 1); // as in diplo.js doAction: 22, less 2 for every tie
        const ch = f ? acceptChance(G.world, st(), me().id, f, 'marriage') : null;
        return `You are few; the peoples of the land are many. Tap Peoples, then the ${nm(f)}. “Exchange gifts” costs ${goodsPrice(st(), me(), ACTIONS.gift.cost.goods)} goods and raises their opinion by ${gift}${r ? ` (now ${Math.round(r.op)})` : ''}. Then make a “Marriage alliance”: ${ACTIONS.marriage.cost.prestige} renown, +${wed} opinion${ch != null ? `; as things stand they agree ${Math.round(ch * 100)} times in 100` : ''}. Kin do not make war on kin, and kin give land.`;
      },
      enter: () => { G.exec({ type: 'tut', what: 'warm' }); },
      glow: () => (G.sheet && (G.sheet.kind === 'diplo' || G.sheet.kind === 'polity') ? [] : ['dock-diplo']),
      done: () => !friend() || (peekRel(st(), me().id, friend()).mar || 0) >= 1,
    },
    {
      title: 'New land',
      text: () => {
        const need = Math.min(100, 50 + 2 * Math.max(0, ownedProvinces(st(), me().id).length - 6)); // as in colonies.js grantable
        const kin = `they give it only to kin — a marriage tie — whose opinion of you is ${need} or more`;
        if (T.data.site == null) return `Young households gather as Settlers (top bar; you have ${Math.floor(me().settlers)}). Empty land beside your own can be settled from its panel; land that belongs to a people must be asked of them, and ${kin}.`;
        const c = settleCost(G.world, st(), me().id, T.data.site);
        return `Young households gather as Settlers (top bar; you have ${Math.floor(me().settlers)}). Tap ${prov(T.data.site)}, the shaded land beside yours, and choose “Settle”: ${c.settlers} settlers and ${c.goods} goods. A people’s land must be asked of them instead: ${kin}.`;
      },
      enter: () => { G.exec({ type: 'tut', what: 'settlers' }); T.data.site = settleSite(); T.data.n0 = ownedProvinces(st(), me().id).length; G.close(); if (T.data.site != null) G.focus(T.data.site, 0.75); },
      target: () => T.data.site,
      done: () => T.data.site == null || ownedProvinces(st(), me().id).length > T.data.n0,
    },
    {
      title: 'The realm',
      text: () => {
        // an estate under SEAT.low loyalty, or over SEAT.high, gives less or more; the farmers' share of the yield reaches income through the curve
        const sn = (v) => (v < 0 ? '−' : '+') + Math.abs(v), pc = (x) => sn(Math.round((x - 1) * 100)) + '%';
        const [f0, f1] = SEAT.farmers.map((x) => pc(Math.pow(x, N.curve))), [s0, s1] = SEAT.smiths.map(pc), [c0, c1] = SEAT.chiefs.map(pc), [k0, k1] = SEAT.keepers;
        return `Tap Realm. “Thing” shows the four estates. Under ${SEAT.low} loyalty: farmers goods income ${f0}, smiths the smelt ${s0}, chiefs the host ${c0}, keepers saga ${sn(k0)} a year. Over ${SEAT.high}: ${f1}, ${s1}, ${c1}, ${sn(k1)}. Now open “Policy”: an open door has ${N.marry[2]}% a year marry in, not ${N.marry[1]}%, and lifts neighbours’ opinion ${N.door} — but ${N.speech} more speech is lost a year.`;
      },
      enter: () => { G.close(); },
      glow: () => (G.sheet && G.sheet.kind === 'realm' ? [] : ['dock-realm']),
      done: () => G.sheet && G.sheet.kind === 'realm' && G.sheet.tab === 'policy',
    },
    {
      title: 'War',
      text: () => `A war-band has landed at ${prov(T.data.raidAt)}. Your levy mustered at the chief seat: the red banner with a number is your host. Tap the banner, then tap ${prov(T.data.raidAt)} to march on them. Then let time run (▶) until the hosts meet.`,
      enter: () => { G.close(); const r = G.exec({ type: 'tut', what: 'raid' }); T.data.raidAt = r && r.ok ? r.i : me().cap; T.data.b0 = (st().battles || []).length; G.focus(T.data.raidAt, 0.75); G.pokeNews(); },
      target: () => T.data.raidAt,
      glow: () => (armiesOf(me()).some((a) => a.path.length || a.loc === T.data.raidAt) ? ['playBtn'] : []),
      // the moment the hosts have met, the beaten side sends envoys: the peace card follows the battle card
      watch: () => { if (!T.data.sued && (st().battles || []).length > T.data.b0) { T.data.sued = true; G.exec({ type: 'tut', what: 'sue' }); G.resumeAfter = false; } },
      done: () => (st().battles || []).length > T.data.b0 || !st().wars.some((w) => w.a.includes(me().id) || w.d.includes(me().id)),
    },
    {
      title: 'Peace',
      text: () => {
        const men = fieldMen(me());
        return `Wars end by treaty: a beaten enemy sends envoys (a card), or you offer terms from their page under Peoples. The side that yields hands over ${Math.round(SURRENDER.share * 100)}% of its goods and pays ${SURRENDER.tribute} goods a year for ${SURRENDER.years} years. A host costs ${Math.round(UPKEEP * 1000) / 10} goods a month for every 100 men${men ? ` (yours, ${men} men: ${(men * UPKEEP).toFixed(2)})` : ''} and goes home at the peace. Make peace now.`;
      },
      enter: () => { G.exec({ type: 'tut', what: 'sue' }); if ($('modal').classList.contains('hidden')) G.pokeNews(); },
      done: () => !st().wars.some((w) => w.a.includes(me().id) || w.d.includes(me().id)),
    },
    {
      title: 'Daughters and drift',
      text: () => {
        const q = colony();
        if (!q || !q.bondMods) return `Land-hunger sends the young away to found daughter colonies. Each begins bound to you, at Bond ${N.bond0} of 100, and drifts; below ${N.sever} it breaks free. The Colonies panel shows each one’s Bond and what holds it.`;
        const v = voyageNums(G.world, st(), me(), q), d = bondDelta(G.world, st(), q, me(), false).total;
        return `${nm(q.id)} is founded, a daughter colony. Its Bond stands at ${Math.round(q.bond)} of 100 and moves ${sg(d)} a year as distance, marriage, faith and speech pull it away; below ${N.sever} it breaks free. Tap Colonies, open it and “Send a voyage every summer”: ${v.month.toFixed(2)} goods a month${v.bond != null ? `, Bond ${sg(v.bond)} a year` : ''}. If one breaks free, you may lead it instead.`;
      },
      enter: () => {
        G.close();
        const i = tutorColonySite(G.world, st());
        if (i == null) { T.data.colony = null; return; }
        G.showCard({
          art: '⛵', img: 'loading', title: 'A house would sail', when: 'before the thing',
          text: `Land-hungry younger sons have built boats and gathered families. They mean to found a settlement at ${prov(i)}. They ask the thing’s blessing.\n\nIn the full game such proposals come in the Age of Voyages, and you may also found colonies yourself from a distant shore’s panel.`,
          opts: [['Give them our blessing', `A daughter colony is founded at Bond ${N.bond0} of 100, and will drift. ${Math.round(Math.min(200, total(st().prov[me().cap].pop) * 0.2))} people leave ${prov(me().cap)} to found it.`, () => { const r = G.exec({ type: 'tut', what: 'colony' }); T.data.colony = r && r.ok ? r.id : null; if (r && r.ok) G.focus(r.i, 0.5); }]],
        });
        T.data.colony = 'pending';
      },
      glow: () => (T.data.colony && T.data.colony !== 'pending' && !(G.sheet && G.sheet.kind === 'colonies') ? ['dock-colonies'] : []),
      done: () => T.data.colony === null || (T.data.colony !== 'pending' && Object.values(st().pol).some((q) => q.parent === me().id && q.bondMods && q.bondMods.voyages)),
    },
    {
      title: 'Reading the world',
      text: () => 'Tap Map and choose another view — Culture shows who lives where, Bond how firmly each daughter is held. Saga keeps the chronicle; its Aims tab lists what to attempt in each age.',
      enter: () => { G.close(); },
      glow: () => (G.sheet && G.sheet.kind === 'modes' ? [] : ['dock-modes']),
      done: () => G.mode !== 'political',
    },
    {
      title: 'The saga is yours',
      text: () => 'That is the whole of it. Grow by kinship; keep iron and memory; choose which daughters to hold and which to follow. The ships from Greenland stop by 1200; Europe returns in 1492. There is no winning: in 1550 the Legacy sets your world beside the canonical one. Menu saves the game.',
      enter: () => { G.close(); },
      last: true,
      done: () => false,
    },
  ];

  const box = $('tut');
  const glowIds = (ids) => {
    for (const el of document.querySelectorAll('.tut-glow')) el.classList.remove('tut-glow');
    for (const id of ids || []) {
      const el = id.startsWith('dock-') ? document.querySelector(`.dbtn[data-p="${id.slice(5)}"]`) : $(id);
      if (el) el.classList.add('tut-glow');
    }
  };
  function render() {
    const s = STEPS[T.step];
    box.innerHTML = '';
    box.append(
      h('div', { class: 'tk' }, `Lesson ${T.step + 1} of ${STEPS.length}`, h('button', { class: 'tx', 'aria-label': 'End the lessons', onclick: () => stop(true) }, '×')),
      h('b', {}, s.title),
      h('div', { class: 'tt' }, s.text()),
      s.last
        ? h('div', { class: 'tb' }, h('button', { onclick: () => stop(false) }, 'Keep playing this saga'), h('button', { onclick: () => { stop(false); G.toTitle(); } }, 'To the title'))
        : h('div', { class: 'tb' }, h('button', { onclick: () => next() }, 'Skip this lesson')));
    box.classList.remove('hidden');
  }
  function next() {
    const cur = STEPS[T.step];
    if (cur && cur.leave) { try { cur.leave(); } catch (e) { console.error(e); } }
    T.step++;
    if (T.step >= STEPS.length) return stop(false);
    const s = STEPS[T.step];
    try { if (s.enter) s.enter(); } catch (e) { console.error(e); }
    T.lastText = '';
    tick();
  }
  function tick() {
    if (!G.state || !G.state.tutorial || T.step < 0) return;
    const s = STEPS[T.step];
    // wait for the first card (Landfall) and any card in hand before judging or showing the lesson
    const modalUp = !$('modal').classList.contains('hidden');
    box.classList.toggle('behind', modalUp);
    let done = false;
    try { if (s.watch) s.watch(); done = !!s.done(); } catch (e) { console.error(e); }
    if (done && !modalUp) return next();
    const text = s.text();
    if (text !== T.lastText) { T.lastText = text; render(); }
    glowIds(modalUp ? [] : s.glow ? s.glow() : []);
    const tg = s.target ? s.target() : null;
    if (tg != null && !modalUp) { if (!G.view.highlight || G.view.highlight[0] !== tg) { G.view.highlight = [tg]; G.view.dirty = true; } T.hl = true; }
    else if (T.hl) { T.hl = false; G.view.highlight = null; G.view.dirty = true; }
  }
  function stop(asked) {
    clearInterval(T.timer);
    glowIds([]);
    box.classList.add('hidden');
    document.body.classList.remove('tut-on');
    if (G.view) { G.view.highlight = null; G.view.dirty = true; }
    G.tutStop = null;
    if (asked && G.state) G.toast('The lessons are over; the saga goes on. Saga → Aims lists what to try.', 4500);
  }
  G.tutStop = () => stop(false);
  document.body.classList.add('tut-on');
  T.timer = setInterval(tick, 300);
  next();
}
