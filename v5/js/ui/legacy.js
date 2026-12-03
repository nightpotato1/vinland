// The Legacy screen (brief §8): the player's 1550 beside Plate I, the canonical 1550.
import { total, norseIn, polityName, ownedProvinces, fmt } from '../sim/util.js';
import { h, govLabel } from './panels.js';
import { makeColorer, makePatterner } from './modes.js';

const CANON = {
  homeland: 'Intact. A saga-keeping oligarchy under a law-speaker; holds Newfoundland and the Gulf coasts.',
  straumsholmr: 'Member nation of the Iroquois Confederacy (1547).',
  nordrsetr: 'Norse-Inuit hunting bands on the northern Labrador / Ungava coasts and southern Baffin.',
  vatnabygd: 'Alive, deeply indigenised, on the western lakes — the inland plagues will find it within the century.',
  sunnureyjar: 'Destroyed 1500–1540: smallpox and Castile; a remnant fled north with the first warning.',
};

export function showLegacy(G) {
  const { state, world, view } = G;
  const el = document.getElementById('legacy');
  el.innerHTML = '';
  // always the political map, framed like Plate I but keeping Greenland and the Antilles in view
  const keep = { colorOf: view.colorOf, patternOf: view.patternOf };
  view.colorOf = makeColorer(world, state, 'political'); view.patternOf = makePatterner(world, state, 'political');
  const snap = view.snapshot(1000, 1050, [-3100, -2950, 2850, 3300], 2.3);
  view.colorOf = keep.colorOf; view.patternOf = keep.patternOf;
  const plate = h('img', { src: 'assets/img/plate1.jpg', alt: 'Plate I, The Colonial Divergence, c. 1550' });
  el.append(
    h('div', { style: 'text-align:center;font-size:12px;letter-spacing:.3em;text-transform:uppercase' }, 'The Vínland Timeline · Legacy'),
    h('h1', {}, `The world in ${state.y}`),
    h('div', { style: 'text-align:center;font-style:italic' }, 'There is no victory screen. Here is your counterfactual beside the historical answer.'),
    h('div', { class: 'cmp' }, h('figure', {}, snap, h('figcaption', {}, 'Your world, 1550')), h('figure', {}, plate, h('figcaption', {}, 'Plate I — The Colonial Divergence, c. 1550 (canon)'))),
  );
  // the Vínlandic polities
  const rows = [];
  const norse = Object.values(state.pol).filter((p) => p.norse && p.type !== 'lifeline');
  for (const p of norse) {
    const own = ownedProvinces(state, p.id);
    let t = 0, n = 0, v = 0; for (const i of own) { t += total(state.prov[i].pop); n += norseIn(state.prov[i].pop); v += state.prov[i].pop.vinlandic || 0; }
    let form = !p.alive ? 'Destroyed' : p.overlord ? `Member nation of ${polityName(state, state.pol[p.overlord])}` : p.parent ? `Colony (${p.status}, Bond ${Math.round(p.bond)})` : p.homeland ? govLabel(state, p) : p.severedYear ? `Independent since ${p.severedYear} · ${govLabel(state, p)}` : govLabel(state, p);
    if (p.id === state.player) form += ' · you';
    const key = p.homeland ? 'homeland' : p.colonyKey;
    rows.push(h('tr', {}, h('td', {}, h('b', {}, polityName(state, p))), h('td', {}, form, h('div', { style: 'font-size:13.5px;color:#6b5d48' }, p.alive ? `${fmt(t)} people · ${t ? Math.round(v / t * 100) : 0}% Vínlandic, ${t ? Math.round((n - v) / t * 100) : 0}% of mixed descent${t && v / t < 0.1 && n / t < 0.9 ? ' (indigenised)' : ''} · speech ${Math.round(p.lang)}% · ${['Norse Christian', 'folk Christian', 'old gods with Hvítakristr', 'fused rites'][p.faith]}` : '')), h('td', { style: 'font-style:italic;font-size:14px' }, CANON[key] || '—')));
  }
  el.append(h('h3', {}, 'The daughters of one Severance'), h('table', {}, h('tr', {}, h('th', {}, 'Polity'), h('th', {}, 'Your 1550'), h('th', {}, 'Plate I')), rows));
  // the wider world
  const hau = state.pol.hau, cas = state.pol.cas;
  const mounted = Object.values(state.pol).filter((p) => p.alive && p.mounted && p.type !== 'european');
  const feral = state.prov.filter((x) => x.f > 0.2).length;
  const world2 = [
    ['Iroquois Confederacy', hau && hau.alive ? `${ownedProvinces(state, 'hau').length} provinces; ${(state.flags.covenant || []).length ? 'admitted ' + state.flags.covenant.map((c) => polityName(state, state.pol[c.pid])).join(', ') : 'no Norse member nations'}` : 'never formed / gone', 'Strong; has absorbed Straumshólmr.'],
    ['The horse frontier', `${feral} provinces of feral herds; ${mounted.length} mounted peoples`, 'A two-century-old horse frontier across the interior.'],
    ['Castile', cas ? `${ownedProvinces(state, 'cas').length} provinces${state.flags.frontierStalled ? '; it has reached the silver country at Zacatecas, with horsed peoples beyond' : ''}` : 'never came', 'Holds the Antilles and Mexico; its northern frontier is about to stall.'],
    ['Europeans in the north', state.flags.recognized ? `Recognised you as lost kin (${state.flags.recognized})` : 'Did not recognise your tongue', 'Hold only the water’s edge; Icelanders heard their own dead tongue.'],
  ];
  el.append(h('h3', {}, 'The wider world'), h('table', {}, world2.map(([a, b, c]) => h('tr', {}, h('td', {}, h('b', {}, a)), h('td', {}, b), h('td', { style: 'font-style:italic;font-size:14px' }, c)))));
  // scored goals
  const home = Object.values(state.pol).find((p) => p.homeland);
  const me = state.pol[state.player];
  const goals = [
    ['Survive the Return with the homeland intact (1,000 people or more)', home && home.alive && home.cap != null && state.prov[home.cap].o === home.id && state.prov.reduce((n, pr) => n + (pr.o === home.id ? total(pr.pop) : 0), 0) >= 1000],
    ['Keep one colony bound', Object.values(state.pol).some((p) => p.alive && p.parent && p.status === 'colony')],
    ['Keep the sagas and the tongue (saga-memory 75+, speech 60+)', home && home.alive && home.saga >= 75 && home.lang >= 60],
    ['Lead a people into the Great Peace', (state.flags.covenant || []).some((c) => c.pid === state.player)],
    ['Followed the drift', (state.followedDrift || []).length > 0],
  ];
  el.append(h('h3', {}, 'Scored goals'), ...goals.map(([t, ok]) => h('div', { class: 'goal ' + (ok ? 'ok' : 'no') }, t)));
  let tp = 0, tn = 0, hs = 0; for (const pr of state.prov) { tp += total(pr.pop); tn += norseIn(pr.pop); hs += pr.h; }
  el.append(h('h3', {}, 'The count'), h('div', {}, `Norse-descended people: ${fmt(tn)} · everyone on the map: ${fmt(tp)} · horses in herds: ${fmt(hs)} · your iron: ${Math.round(me ? me.iron : 0)} kg · saga-memory: ${Math.round(home ? home.saga : 0)}`));
  el.append(h('div', { class: 'acts', style: 'display:flex;flex-direction:row;gap:8px;margin-top:14px' },
    h('button', { class: 'act', onclick: () => { el.classList.add('hidden'); } }, 'Back to the map', h('small', {}, 'Look around your 1550.')),
    h('button', { class: 'act', onclick: () => { el.classList.add('hidden'); G.toTitle(); } }, 'New game', h('small', {}, 'Begin again.'))));
  el.classList.remove('hidden');
  el.scrollTop = 0;
}
