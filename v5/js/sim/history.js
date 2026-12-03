// Scripted history: native power transitions (proposals, canon §12) and the European Return (canon §8).
import { CULTURES } from './content.js';
import { chance, pick, rand } from './rng.js';
import { total, log, polityName, ownedProvinces, isAtWar, getRel } from './util.js';
import { makePolity } from './setup.js';
import { infect, homeland, invalidatePopCache } from './core.js';
import { declareWar, raiseArmy, orderMarch, endWar, mainArmy } from './war.js';
import { fire } from './events.js';

const FIVE = ['moh', 'oni', 'ono', 'cay', 'sen'];

// Castile's conquests run on rails (canon §8): [year, province, note]
const RAILS = [
  [1493, 'magua'], [1495, 'maguana'], [1497, 'higuey'], [1503, 'xaragua'], [1508, 'boriken'], [1509, 'jamaica'],
  [1510, 'darien'], [1511, 'cubaeast'], [1512, 'cubacentral'], [1514, 'cubawest'], [1513, 'lucayannorth'], [1513, 'lucayansouth'], [1514, 'turks'],
  [1515, 'virgins'], [1519, 'panama'], [1519, 'veracruz'], [1521, 'mexicovalley'], [1521, 'tula'], [1521, 'puebla'],
  [1522, 'michoacan'], [1522, 'oaxaca'], [1522, 'guerrero'], [1522, 'tehuantepec'], [1523, 'huasteca'], [1523, 'colima'],
  [1524, 'guatemala'], [1524, 'nicaragua'], [1525, 'salvador'], [1525, 'tabasco'], [1526, 'honduras'], [1528, 'chiapas'],
  [1530, 'jalisco'], [1535, 'leewards'], [1540, 'campeche'], [1542, 'merida'], [1543, 'chichen'],
  [1545, 'cozumel'], [1546, 'zacatecas'], [1548, 'belize'], [1544, 'costarica'], [1537, 'sinu'],
];
// Beyond the silver country the conquest does not go in this window: canon §8, "here the northern frontier will stall".
const FRONTIER = new Set(['sinaloa', 'tamaulipas', 'durango', 'monterrey', 'coahuila']);
const RAID_COASTS = ['cozumel', 'belize', 'merida', 'campeche', 'tabasco', 'veracruz', 'huasteca', 'missdelta', 'mobile', 'tampa', 'calusa'];

export function historyYear(world, state) {
  const y = state.y;
  // 1142: the Great Law of Peace (proposal 12.1)
  if (y === 1142 && !state.pol.hau) {
    const live = FIVE.filter((id) => state.pol[id] && state.pol[id].alive && ownedProvinces(state, id).length);
    if (live.length >= 3) {
      const hau = makePolity(state, { id: 'hau', names: [[1000, 'Haudenosaunee Confederacy']], type: 'confederacy', culture: 'haudenosaunee', color: '#a69dae', capIdx: world.idx.onondaga });
      state.pol.hau = hau;
      for (const id of live) {
        const p = state.pol[id];
        for (const i of ownedProvinces(state, id)) state.prov[i].o = 'hau';
        hau.goods += p.goods; hau.iron += p.iron; hau.smiths += p.smiths;
        p.alive = false; p.mergedInto = 'hau';
      }
      // the Great Law ends the wars among the Five; their other wars become the Confederacy's
      const toHau = (x) => (live.includes(x) ? 'hau' : x);
      for (const w of [...state.wars]) {
        w.a = [...new Set(w.a.map(toHau))]; w.d = [...new Set(w.d.map(toHau))];
        if (w.a.includes('hau') && w.d.includes('hau')) { w.a = w.a.filter((x) => x !== 'hau'); w.d = w.d.filter((x) => x !== 'hau'); }
        if (!w.a.length || !w.d.length) endWar(world, state, w, 'white');
      }
      for (const pr of state.prov) if (live.includes(pr.occ)) pr.occ = pr.o === 'hau' ? null : 'hau';
      for (const k of Object.keys(state.rel)) {
        const [a, b] = k.split('|');
        if (FIVE.includes(a) || FIVE.includes(b)) {
          const other = FIVE.includes(a) ? b : a;
          if (FIVE.includes(other)) continue;
          const r = getRel(state, 'hau', other); const old = state.rel[k];
          r.op = Math.max(r.op, old.op); r.mar = Math.max(r.mar || 0, old.mar || 0); r.trade = r.trade || old.trade;
        }
      }
      if (!state.pol.hau.cap || state.prov[state.pol.hau.cap].o !== 'hau') state.pol.hau.cap = ownedProvinces(state, 'hau')[0];
      invalidatePopCache();
      log(state, 'The Peacemaker’s Great Law: the Five Nations are bound into one Confederacy.', 'major', 'hau', world.idx.onondaga);
      fire(world, state, 'peacemaker', state.player);
    }
  }
  // 1450: the League of Mayapán has fallen; the Maya provinces go their own ways
  if (y === 1450 && state.pol.may && state.pol.may.alive && !state.flags.mayaSplit) {
    state.flags.mayaSplit = true;
    const may = state.pol.may;
    for (const i of ownedProvinces(state, 'may')) {
      if (i === may.cap) continue;
      const id = 'my' + state.nextId++;
      const q = makePolity(state, { id, names: [[1000, `Maya of ${world.P[i].name}`]], type: 'chiefdom', culture: 'maya', color: pick(state, ['#b8956b', '#bd9a70', '#b39069', '#c09f77']), capIdx: i });
      state.pol[id] = q; state.prov[i].o = id;
    }
    log(state, 'Mayapán is abandoned. The Maya lands divide among rival lords.', 'info', null, may.cap);
  }
  // Triple Alliance expansion (1428–1519) on rails, real-history baseline
  const tol = state.pol.tol;
  if (tol && tol.alive) {
    const tr = { 1435: 'guerrero', 1458: 'huasteca', 1466: 'veracruz', 1486: 'oaxaca', 1497: 'tehuantepec' };
    const id = tr[y];
    if (id) { const i = world.idx[id]; const o = state.prov[i].o; if (o !== 'tol' && (!o || state.pol[o].ai)) { state.prov[i].o = 'tol'; invalidatePopCache(); log(state, `The Triple Alliance has made ${world.P[i].name} tributary.`, 'info', 'tol', i); } }
  }
  europeYear(world, state);
}

function europeYear(world, state) {
  const y = state.y;
  const home = homeland(state);
  const sun = Object.values(state.pol).find((q) => q.alive && q.colonyKey === 'sunnureyjar');
  // The Sunnureyjar become a raiding society and reach the Maya and Gulf coasts (canon §2: c. 1490s–1500s)
  if (sun) {
    if (y >= 1470 && sun.type === 'norse') sun.type = 'raiders';
    if (y === 1495) log(state, 'Raiders of the Sunnureyjar reach the coasts of the Maya, and hear of great tribute-cities beyond.', 'major', sun.id, sun.cap);
    if (y >= 1496 && y <= 1538 && chance(state, 0.45)) sunRaid(world, state, sun);
  }
  if (y < 1492) return;
  let cas = state.pol.cas;
  if (y === 1492 && !cas) {
    cas = makePolity(state, { id: 'cas', names: [[1000, 'Castile']], type: 'european', culture: 'castilian', color: '#d9c48e', capIdx: world.idx.marien });
    cas.iron = 5000; cas.goods = 300; cas.mounted = true; cas.ai = true;
    cas.ships = { ocean: 100, coastal: 100, river: 40, canoe: 0, kayak: 0, dugout: 0, raiding: 0, bullboat: 0 };
    state.pol.cas = cas;
    const i = world.idx.marien;
    const prevOwner = state.prov[i].o;
    if (!prevOwner || state.pol[prevOwner].ai) {
      state.prov[i].o = 'cas'; state.prov[i].pop.castilian = 60;
    }
    log(state, 'Castilian ships reach the southern isles.', 'major', 'cas', i);
    // only the southern isles know (canon §2: the others did not know Europe had returned)
    if (sun && sun.id === state.player) fire(world, state, 'columbus', state.player, { sun: sun.id });
  }
  if (!cas) return;
  if (y === 1493) infect(world, state, world.idx.marien, { sev: 0.14, months: 8, gen: 0, origin: 'influenza' });
  if (y === 1518) infect(world, state, world.idx.higuey, { sev: 0.45, months: 9, gen: 0, origin: 'smallpox' });
  if (y === 1520) infect(world, state, world.idx.veracruz, { sev: 0.42, months: 9, gen: 0, origin: 'smallpox' });
  if (y === 1529) infect(world, state, world.idx.cubacentral, { sev: 0.25, months: 8, gen: 0, origin: 'measles' });
  if (y === 1545) infect(world, state, world.idx.mexicovalley, { sev: 0.4, months: 10, gen: 0, origin: 'cocoliztli' });
  // conquest rails (the Sunnureyjar's own islands follow their own schedule below)
  for (const [ry, id] of RAILS) {
    if (ry > y) continue;
    const i = world.idx[id];
    if (i === undefined || (sun && state.prov[i].o === sun.id) || state.prov[i].o === 'cas') continue;
    const tries = state.flags.railTry || (state.flags.railTry = {});
    if (ry !== y && (y - (tries[id] || ry)) < 5) continue; // beaten off once, Castile comes back in a few years
    tries[id] = y;
    conquer(world, state, cas, i);
  }
  // a province Castile has held against a player for a year is lost
  for (let i = 0; i < state.prov.length; i++) {
    const pr = state.prov[i];
    if (pr.occ === 'cas' && pr.o && pr.o !== 'cas' && state.pol[pr.o] && !state.pol[pr.o].ai && pr.occM != null && y * 12 + state.m - pr.occM >= 12) conquer(world, state, cas, i);
  }
  // under Castile: forced labour, hunger and flight (real-history baseline)
  for (const pr of state.prov) {
    if (pr.o !== 'cas') continue;
    for (const c in pr.pop) if (c !== 'castilian') pr.pop[c] *= (CULTURES[c] && CULTURES[c].group === 'arawak') || c.startsWith('h_') || c === 'vinlandic' ? 0.95 : 0.985;
  }
  // the Sunnureyjar, destroyed c. 1500–1540: outlying islands first, the last hold in the 1530s (canon §2, §11.2)
  if (sun && y >= 1500) {
    if (y === 1518 && !state.flags.sunInfected) { state.flags.sunInfected = true; const c = ownedProvinces(state, sun.id); if (c.length) infect(world, state, c[0], { sev: 0.4, months: 9, gen: 0, origin: 'smallpox' }); }
    for (const i of ownedProvinces(state, sun.id)) {
      const last = ownedProvinces(state, sun.id).length <= 1;
      const pc = y >= 1541 ? 1 : last ? (y < 1527 ? 0 : 0.12) : 0.06;
      if (chance(state, pc)) { conquer(world, state, cas, i); if (state.prov[i].o === 'cas') state.flags.sunLoss = state.flags.sunLoss || y; }
    }
  }
  // "a remnant fled north with the first warning"
  if ((state.flags.sunLoss || (state.flags.sunAlive && !sun)) && !state.flags.remnant) {
    state.flags.remnant = y;
    if (home) fire(world, state, 'remnant', home.id);
  }
  state.flags.sunAlive = !!sun;
  // Castile's army is replenished from across the sea
  { const ca = mainArmy(cas); if (ca && ca.men < 500) ca.men += 250; }
  if (y === 1547 && !state.flags.frontierStalled) {
    const riders = Object.values(state.pol).filter((q) => q.alive && q.mounted && q.type !== 'european');
    if (riders.length && state.prov[world.idx.zacatecas].o === 'cas') {
      state.flags.frontierStalled = y;
      log(state, 'New Spain has reached the silver country at Zacatecas. Beyond it ride horsed, iron-trading peoples: here its northern frontier will stall.', 'major', 'cas', world.idx.zacatecas);
    }
  }
  // northern contact (non-conquering)
  const other = home && state.player !== home.id && state.pol[state.player] && state.pol[state.player].alive; // the player leads a daughter: news comes late and second-hand
  const tell = (title, text) => { if (other) fire(world, state, 'news', state.player, { title, text }); };
  if (home) {
    if (y === 1497) { log(state, 'A ship sailing for the English king reaches Newfoundland and Cape Breton.', 'major', home.id); fire(world, state, 'cabot', home.id); state.flags.europeNorth = y; tell('Ships from the east', 'Word comes from the old homeland, passed from mouth to mouth: a strangers\u2019 ship has coasted Vínland and raised a cross on the shore. The eastern water has opened again.'); }
    if (y === 1500) log(state, 'Strange ships coast the north and carry off captives.', 'info', home.id);
    if (y === 1504) { fire(world, state, 'grand_banks', home.id); tell('The fishing fleets', 'Traders say that fleets of strangers now fish the great banks off the old homeland every summer, and that sickness walks ashore with them.'); }
    if (y >= 1504) {
      if (state.flags.fleetTrade) home.goods += 6;
      const quarM = home.quarM || 0; home.quarM = 0;
      const p = 0.15 * (state.flags.fleetTrade ? 1.5 : 1) * (1 - 0.6 * Math.min(1, quarM / 12)) * (state.flags.warned && home.policy && home.policy.quarantine ? 0.7 : 1); // the remnant's warning tells only while the landings are quarantined
      // the north is not spared (canon §8): at least one landing sickness by 1515 and another by 1535
      const force = (y === 1515 && !state.flags.fleetOutbreaks) || (y === 1535 && (state.flags.fleetOutbreaks || 0) < 2) || (y === 1546 && (state.flags.fleetOutbreaks || 0) < 3);
      if (force || chance(state, p)) {
        const coast = ownedProvinces(state, home.id).filter((i) => world.P[i].coastal && state.prov[i].inf <= 0 && state.prov[i].imm <= 0.6);
        if (coast.length) {
          const i = pick(state, coast);
          if (infect(world, state, i, { sev: 0.28, months: 8, gen: 0, origin: 'fleet' })) { state.flags.fleetOutbreaks = (state.flags.fleetOutbreaks || 0) + 1; fire(world, state, 'epidemic_north', home.id, { i }); }
        }
      }
    }
    if (y >= 1515 && y <= 1530 && !state.flags.recognitionDone && (chance(state, 0.15) || y === 1530)) { state.flags.recognitionDone = y; fire(world, state, 'recognition', home.id); tell('Lost kin', 'It is said that a sailor among the strangers knew the speech of the old homeland for his own grandfathers\u2019 tongue, and that the strangers now call the Vínlanders lost kin.'); }
    if (y === 1534) { fire(world, state, 'cartier', home.id); tell('A captain on the great river', 'A foreign captain has sailed into the great river, the old inland road, asking the names of everything.'); }
  }
  if (y === 1521 && state.flags.remnant) fire(world, state, 'cortes', state.player);
  if (y === 1524) { const s = Object.values(state.pol).find((q) => q.alive && q.colonyKey === 'straumsholmr'); if (s && s.id === state.player) fire(world, state, 'verrazzano', s.id); }
  if (y === 1539) { fire(world, state, 'desoto', state.player); for (const id of ['apalachee', 'coosa', 'cofitachequi', 'moundville']) { const i = world.idx[id]; if (chance(state, 0.5)) infect(world, state, i, { sev: 0.2, months: 7, gen: 0, origin: 'entrada' }); } }
}

// Viking-style coastal raids: plunder and captives, never conquest (canon §2, §4.5).
function sunRaid(world, state, sun) {
  const targets = RAID_COASTS.map((id) => world.idx[id]).filter((i) => i !== undefined && state.prov[i].o && state.prov[i].o !== sun.id && state.prov[i].o !== 'cas' && state.pol[state.prov[i].o]);
  if (!targets.length || sun.cap == null) return;
  const i = pick(state, targets), pr = state.prov[i], q = state.pol[pr.o];
  const T = total(pr.pop);
  sun.goods += 6 + Math.min(14, Math.sqrt(T) / 30); sun.prestige += 1;
  const taken = Math.min(80, T * 0.002);
  for (const c in pr.pop) { const n = pr.pop[c] * (taken / T); pr.pop[c] -= n; state.prov[sun.cap].pop[c] = (state.prov[sun.cap].pop[c] || 0) + n; }
  const r = getRel(state, sun.id, q.id); r.op = Math.max(-100, r.op - 8); r.contact = true;
  state.flags.sunRaids = (state.flags.sunRaids || 0) + 1;
  if (state.flags.sunRaids <= 2 || chance(state, 0.2)) log(state, `Raiding canoes of the Sunnureyjar strike ${world.P[i].name} and are gone before the levies gather.`, 'war', sun.id, i);
}

function conquer(world, state, cas, i) {
  const pr = state.prov[i];
  if (pr.o === 'cas') return;
  const W = world.P[i];
  if (FRONTIER.has(W.id)) return;
  const owner = pr.o ? state.pol[pr.o] : null;
  if (owner && !owner.ai) {
    // a player must be beaten in the field: Castile lands, and a province held for a year is lost
    const held = pr.occ === 'cas' && pr.occM != null && state.y * 12 + state.m - pr.occM >= 12;
    if (!held) {
      if (!isAtWar(state, 'cas', owner.id)) declareWar(world, state, 'cas', owner.id, 'The Castilian conquest');
      let ca = mainArmy(cas);
      if (!ca) { cas.manpower = 900; ca = raiseArmy(world, state, 'cas', cas.cap != null ? cas.cap : i); }
      if (ca && !ca.path.length && ca.loc !== i) orderMarch(world, state, 'cas', i, ca.id);
      return;
    }
    const w = isAtWar(state, 'cas', owner.id);
    if (w) endWar(world, state, w, 'white');
  }
  for (const c in pr.pop) pr.pop[c] *= 0.8;
  pr.pop.castilian = (pr.pop.castilian || 0) + 40 + total(pr.pop) * 0.01;
  pr.o = 'cas'; pr.occ = null; pr.siege = 0;
  invalidatePopCache();
  if (owner && ownedProvinces(state, owner.id).length === 0) {
    owner.alive = false; owner.armies = []; owner.history.push({ y: state.y, t: 'destroyed', by: 'cas' });
    log(state, `${polityName(state, owner)} is destroyed by Castile.`, 'major', owner.id, i);
    if (owner.id === state.player) { state.playerDead = state.y; state.inbox = state.inbox.filter((e) => e.pid !== owner.id); }
  } else log(state, `Castile takes ${W.name}.`, 'war', 'cas', i);
}
