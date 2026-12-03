// Scenario creation. Only the 1000 start is authored; later scenario starts are produced by
// running the same rules forward with every polity under AI (see sim.fastForward).
import { POLITIES, CULTURES, HOUSE_NAMES, MALE_NAMES } from './content.js';
import { pick, randInt } from './rng.js';

const SHIPS_BY_CULTURE = (c) => {
  const s = { ocean: 0, coastal: 0, river: 10, canoe: 0, kayak: 0, dugout: 0, raiding: 0, bullboat: 0 };
  const info = CULTURES[c] || {};
  if (info.boat) s[info.boat] = 60;
  if (info.econ === 'sea') s.kayak = Math.max(s.kayak, 50);
  return s;
};

export function makePolity(state, def, extra = {}) {
  const p = {
    id: def.id, names: def.names || [[1000, def.name || def.id]], nameOverride: def.nameOverride || null,
    type: def.type, culture: def.culture, color: def.color, cap: def.capIdx ?? null, alive: true,
    parent: null, bond: null, status: null, overlord: null, founded: state.y, colonyKey: null,
    goods: 20, prestige: 10, iron: 0, saga: 0, lang: 100, faith: 0, faithP: 0, fusion: null,
    ships: SHIPS_BY_CULTURE(def.culture), smiths: 0, adapt: 0, mounted: false, horseYears: 0,
    manpower: 0, armies: [], exhaustion: 0, settlers: 0, tools: 0, swords: [], mail: 0,
    estates: null, houses: null, lawspeaker: null, feuds: [], gov: null,
    policy: { marriage: 1, bog: 1, knarr: false, quarantine: false },
    bondMods: { voyages: false, seat: false, keepers: 0, kin: 0, demands: 0, gifts: 0 },
    norse: false, ai: true, history: [],
    ...extra,
  };
  return p;
}

export function initNorseInstitutions(state, p) {
  p.norse = true;
  p.estates = {
    chiefs: { loy: 55, inf: 40 }, keepers: { loy: 60, inf: 20 },
    smiths: { loy: 55, inf: 15 }, farmers: { loy: 60, inf: 25 },
  };
  const houses = [];
  const names = [...HOUSE_NAMES];
  for (let k = 0; k < 5; k++) houses.push({ name: names.splice(randInt(state, 0, names.length - 1), 1)[0], prest: randInt(state, 5, 20) });
  p.houses = houses;
  p.lawspeaker = { name: pick(state, MALE_NAMES), house: houses[0].name, skill: randInt(state, 2, 4), until: state.y + 15 };
  p.gov = 'thing';
}

export function newGame(world, seed = 12345, player = 'vin') {
  const state = {
    v: 1, seed, rng: seed | 0, y: 1000, m: 4, player, scenario: 1000,
    prov: [], pol: {}, rel: {}, wars: [], log: [], inbox: [], epid: [], flags: {}, nextId: 1,
    lifeline: { str: 1, lastShip: 1000, noticed: false },
    vinImmunity: 1, snapshots: [], pause: false, over: false, goals: {},
  };
  for (const P of world.P) {
    const pop = {}; if (P.pop0 > 0) pop[P.culture0] = P.pop0;
    state.prov.push({
      o: P.owner0 || null, pop, bog: 1, jarn: false, cop: false, pal: false, h: 0, f: 0,
      occ: null, siege: 0, inf: 0, imm: 0, dev: 0,
    });
  }
  for (const def of POLITIES) {
    const capIdx = world.idx[def.cap];
    const p = makePolity(state, { ...def, capIdx });
    state.pol[p.id] = p;
  }
  // Vínland proper: the founding generation (canon §2, §6.3)
  const vin = state.pol.vin;
  vin.homeland = true;
  initNorseInstitutions(state, vin);
  vin.goods = 30; vin.iron = 150; vin.prestige = 20; vin.saga = 35; vin.settlers = 0;
  vin.ships = { ocean: 85, coastal: 70, river: 15, canoe: 0, kayak: 0, dugout: 0, raiding: 0, bullboat: 0 };
  vin.policy.marriage = 1;
  state.prov[world.idx.leifsbudir].h = 14; // a small number of Icelandic-stock horses
  state.prov[world.idx.leifsbudir].pop.beothuk = 150; // the people of the shore: mixed households from the first winters
  vin.mail = 3; // heirloom mail fragments from the ships (canon §6.2: regalia, never made anew)
  state.prov[world.idx.leifsbudir].pal = true;
  const grl = state.pol.grl; grl.norse = true; grl.iron = 300;
  // capitals get palisades where towns existed
  for (const id of ['cahokia', 'stadacona', 'hochelaga', 'onondaga', 'mohawk', 'seneca', 'wendake', 'moundville', 'coosa', 'chichen', 'mexicovalley', 'tula', 'calusa', 'spiro', 'natchez', 'cofitachequi', 'chaco', 'maguana']) {
    if (world.idx[id] !== undefined) state.prov[world.idx[id]].pal = true;
  }
  // native polities' base stocks
  for (const p of Object.values(state.pol)) {
    if (p.id === 'vin' || p.id === 'grl') continue;
    p.goods = 15; p.prestige = 10;
  }
  state.pol.vin.ai = player !== 'vin';
  if (state.pol[player]) state.pol[player].ai = false;
  return state;
}
