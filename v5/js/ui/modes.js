// Map modes (brief §9): political, culture, religion, terrain, horses, iron, Bond, trade.
import { TERRAIN, RELIGIONS, isNorseDescended } from '../sim/content.js';
import { total, norseIn, majorityCulture, cultureInfo, polityName, mix } from '../sim/util.js';
import { faithReligion } from '../sim/core.js';
import { faithLegend } from '../sim/faith.js';

export const MODES = [
  { id: 'political', name: 'Political' }, { id: 'culture', name: 'Culture' }, { id: 'religion', name: 'Religion' },
  { id: 'terrain', name: 'Terrain' }, { id: 'horses', name: 'Horses' }, { id: 'iron', name: 'Iron' },
  { id: 'bond', name: 'Bond' }, { id: 'trade', name: 'Trade & people' },
];

const ramp = (t, a, b) => mix(a, b, Math.max(0, Math.min(1, t)));

export function provinceReligion(state, i) {
  const pr = state.prov[i];
  const o = pr.o ? state.pol[pr.o] : null;
  const T = total(pr.pop);
  if (o && o.norse && T > 0 && norseIn(pr.pop) / T > 0.4) return faithReligion(o);
  const c = majorityCulture(pr.pop);
  if (!c) return null;
  if (isNorseDescended(c)) return o && o.norse ? faithReligion(o) : c.startsWith('h_') ? cultureInfo(state, c).rel : 'old_gods';
  return cultureInfo(state, c).rel || 'northern';
}

export function makeColorer(world, state, mode) {
  const P = world.P;
  switch (mode) {
    case 'political': return (i) => { const o = state.prov[i].o; const p = o && state.pol[o]; return p ? p.color : null; };
    case 'culture': return (i) => { const c = majorityCulture(state.prov[i].pop); return c ? cultureInfo(state, c).color : null; };
    case 'religion': return (i) => { const r = provinceReligion(state, i); return r && RELIGIONS[r] ? RELIGIONS[r].color : null; };
    case 'terrain': return (i) => TERRAIN[P[i].terrain].color;
    case 'horses': return (i) => { const pr = state.prov[i]; if (pr.h > 0) return ramp(Math.log10(pr.h + 1) / 2.3, '#e4d9bd', '#8b5a3c'); if (pr.f > 0.02) return ramp(pr.f, '#e3dfbf', '#7d8f55'); return null; };
    case 'iron': return (i) => { const b = P[i].bog + (state.prov[i].bogx || 0); if (!b) return null; const h = state.prov[i].bog; return ramp(b / 3 * (0.3 + 0.7 * h), '#e6d6c0', '#9c4f33'); };
    case 'bond': return (i) => {
      const o = state.prov[i].o; const p = o && state.pol[o]; if (!p || !p.norse) return null;
      if (p.homeland) return '#c9a46a';
      if (p.parent) return ramp(p.bond / 100, '#d9c2b8', '#a3483b');
      if (p.overlord) return '#aea5af';
      return '#d8cfc4';
    };
    case 'trade': return (i) => { const pr = state.prov[i]; const T = total(pr.pop); if (!T) return null; return ramp(Math.log10(T) / 6 * (0.6 + P[i].tradeValue * 0.12), '#ebe2c8', '#8c6a3e'); };
  }
  return () => null;
}

export function makePatterner(world, state, mode) {
  return (i) => {
    const pr = state.prov[i];
    if (pr.occ) return 'occupied';
    if (mode !== 'political') return null;
    const p = pr.o && state.pol[pr.o];
    if (!p) return null;
    if (p.overlord) return 'hatch';           // member nation of the Great Peace (Plate I hatching)
    if (p.colonyKey === 'nordrsetr') return 'hatch';
    if (p.mounted && !p.norse && p.type !== 'european') return 'stipple';
    return null;
  };
}

// Polity labels: one per polity at the area-weighted centre of its largest connected block.
export function computeLabels(world, state) {
  const P = world.P;
  const byOwner = {};
  for (let i = 0; i < state.prov.length; i++) { const o = state.prov[i].o; if (o) (byOwner[o] = byOwner[o] || []).push(i); }
  const out = [];
  for (const o in byOwner) {
    const p = state.pol[o];
    if (!p) continue;
    const set = new Set(byOwner[o]);
    const seen = new Set();
    let best = null, bestA = 0;
    for (const s of byOwner[o]) {
      if (seen.has(s)) continue;
      const comp = []; const st = [s]; seen.add(s);
      while (st.length) { const i = st.pop(); comp.push(i); for (const j of P[i].nb) if (set.has(j) && !seen.has(j)) { seen.add(j); st.push(j); } }
      const a = comp.reduce((t, i) => t + P[i].area, 0);
      if (a > bestA) { bestA = a; best = comp; }
    }
    let x = 0, y = 0, x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const i of best) { x += P[i].cx * P[i].area; y += P[i].cy * P[i].area; const b = P[i].bbox; x0 = Math.min(x0, b[0]); y0 = Math.min(y0, b[1]); x1 = Math.max(x1, b[2]); y1 = Math.max(y1, b[3]); }
    x /= bestA; y /= bestA;
    // snap to the nearest province centre inside the block so the name sits on its own land
    let bi = best[0], bd = Infinity;
    for (const i of best) { const d = Math.hypot(P[i].cx - x, P[i].cy - y); if (d < bd) { bd = d; bi = i; } }
    if (bd > 120) { x = P[bi].cx; y = P[bi].cy; }
    // the territory as an equivalent rectangle: same area, same proportions as its bounding box
    const asp = Math.max(0.4, Math.min(3.5, (x1 - x0) / Math.max(1, y1 - y0)));
    const w = Math.sqrt(bestA * asp), h = Math.sqrt(bestA / asp);
    let sub = null;
    if (p.parent) sub = p.status === 'colony' ? 'a bound colony' : p.status;
    else if (p.overlord) sub = p.overlord === 'hau' ? 'member nation of the Great Peace' : `member of the league of the ${polityName(state, state.pol[p.overlord])}`;
    else if (p.homeland && state.y > 1200) sub = p.gov === 'oligarchy' ? 'the saga-keepers · rule of the thing' : 'the rule of the thing';
    const isNorse = p.norse;
    const full = polityName(state, p).replace(/\s*\(.*?\)/g, '').toUpperCase();
    const short = shortName(full);
    const two = (t) => { const ws = t.split(' '); if (ws.length < 2) return null; let bestK = 1, bestD = 1e9; for (let k = 1; k < ws.length; k++) { const d = Math.abs(ws.slice(0, k).join(' ').length - ws.slice(k).join(' ').length); if (d < bestD) { bestD = d; bestK = k; } } return [ws.slice(0, bestK).join(' '), ws.slice(bestK).join(' ')]; };
    const layouts = [[full], two(full), short !== full ? [short] : null, short !== full ? two(short) : null].filter(Boolean);
    out.push({ x, y, w, h, layouts, sub, max: isNorse ? 26 : 22, color: isNorse ? 'rgba(139,46,42,0.94)' : p.type === 'confederacy' ? 'rgba(70,55,90,0.92)' : 'rgba(58,50,38,0.86)', pri: o === state.player ? 3 : isNorse ? 2 : p.type === 'confederacy' || p.type === 'empire' ? 1 : 0, area: bestA });
  }
  out.sort((a, b) => b.pri - a.pri || b.area - a.area);
  return out;
}

// A shorter form for cramped territories: drop generic trailing words.
function shortName(t) {
  const drop = new Set(['CONFEDERACY', 'CHIEFDOMS', 'PEOPLES', 'VILLAGES', 'NATIONS', 'KINGDOMS', 'TOWNS', 'BANDS', 'LORDS', 'ALLIANCE', 'VALLEY', 'IROQUOIANS', 'ALGONQUIANS', 'SIOUANS', 'CITY-STATES']);
  let ws = t.split(' ').filter((w) => w !== '&' && w !== 'OF' && w !== 'THE');
  while (ws.length > 1 && drop.has(ws[ws.length - 1])) ws.pop();
  if (ws[0] === 'MEXICA') return 'MEXICA';
  if (ws.length > 2) ws = ws.slice(0, 2);
  return ws.join(' ');
}

// The faiths that colour at least one province now (ids), and how many provinces each colours.
export function faithsOnMap(state) {
  const n = {};
  for (let i = 0; i < state.prov.length; i++) { const r = provinceReligion(state, i); if (r && RELIGIONS[r]) n[r] = (n[r] || 0) + 1; }
  return n;
}
// The key of the religion map: every faith on the map now, grouped by family.
// -> [{ fam, name, rows: [[color, name, id, provinces]] }]
export function religionLegend(state) {
  const n = faithsOnMap(state);
  return faithLegend(new Set(Object.keys(n))).map((f) => ({ ...f, rows: f.rows.map((r) => [...r, n[r[2]] || 0]) }));
}

export function legendFor(world, state, mode) {
  switch (mode) {
    case 'political': return [['Hatched', 'member nation / Norse-Inuit bands'], ['Stippled', 'mounted nation'], ['Red stripes', 'occupied']];
    case 'horses': return [['Brown', 'domestic herds'], ['Green', 'feral herds on the grass']];
    case 'iron': return [['Red-brown', 'bog iron (richer = darker; spent bogs fade)']];
    case 'bond': return [['Gold', 'homeland'], ['Deep red → pale', 'Bond strong → weak'], ['Grey-violet', 'member nation']];
    case 'trade': return [['Darker', 'more people and trade goods']];
    case 'religion': return religionLegend(state).flatMap((f) => f.rows.map(([color, name]) => [color, name])); // every faith on the map now; the sheet groups them by family (religionLegend)
    case 'culture': { const n = {}; for (const pr of state.prov) { const c = majorityCulture(pr.pop); if (c) n[c] = (n[c] || 0) + 1; }
      return Object.entries(n).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([c]) => [cultureInfo(state, c).color, cultureInfo(state, c).name]); }
    case 'terrain': return Object.values(TERRAIN).filter((t) => t.color).map((t) => [t.color, t.name]);
  }
  return [];
}
