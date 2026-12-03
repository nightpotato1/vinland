// Static world built from map.json. Never serialised; rebuilt on load.
import { TERRAIN, RES, CULTURES } from './content.js';

export function buildWorld(map) {
  const P = map.provinces.map((p, i) => ({
    i, id: p.id, name: p.name, terrain: p.terrain, res: new Set(p.res), cx: p.cx, cy: p.cy,
    area: p.area, coast: p.coast, lake: p.lake, river: p.river, lat: p.lat, lon: p.lon,
    culture0: p.culture, owner0: p.owner, pop0: p.pop, poly: p.poly, nbIds: p.nb, seaIds: p.sea,
  }));
  const idx = Object.fromEntries(P.map((p) => [p.id, p.i]));
  for (const p of P) {
    p.nb = p.nbIds.map((id) => idx[id]).filter((x) => x !== undefined);
    p.sea = p.seaIds.map(([id, d]) => [idx[id], d]).filter(([x]) => x !== undefined);
    p.coastal = p.coast > 5;
    p.bog = p.res.has('bog3') ? 3 : p.res.has('bog2') ? 2 : p.res.has('bog1') ? 1 : 0;
    p.grass = TERRAIN[p.terrain].grass;
    p.tradeValue = [...p.res].reduce((s, r) => s + (RES[r] ? RES[r].value : 0), 0);
    p.foodBonus = [...p.res].reduce((s, r) => s + (RES[r] ? RES[r].food : 0), 0);
    // carrying capacity (people): area * density, boosted by food resources and coast
    const t = TERRAIN[p.terrain];
    let k = p.area * t.dens * (1 + p.foodBonus) + p.coast * 1.5 + p.river * 0.5;
    // DERIVED, NOT CANON: the seed file was authored at roughly a quarter of the canon anchor (~7 M indigenous
    // "interior and east" c. 1500, packet §10). Peoples north of Mesoamerica are scaled up here by way of life.
    const info = CULTURES[p.culture0] || {};
    const north = p.lat >= 26.5 && !['mesoamerica', 'arawak', 'norse'].includes(info.group);
    const scale = !north ? 1 : info.group === 'southwest' ? 3 : info.econ === 'farm' ? 5 : info.econ === 'sea' ? 1.5 : 2.5;
    p.pop0 = Math.round(p.pop0 * scale);
    k *= scale;
    p.baseCap = Math.max(k, p.pop0 * 1.35, 150);
    let minx = 1e9, miny = 1e9, maxx = -1e9, maxy = -1e9;
    for (const poly of p.poly) for (const [x, y] of poly[0]) {
      if (x < minx) minx = x; if (y < miny) miny = y; if (x > maxx) maxx = x; if (y > maxy) maxy = y;
    }
    p.bbox = [minx, miny, maxx, maxy];
  }
  const world = { P, idx, map, bounds: map.bounds };
  world.dist = (a, b) => Math.hypot(P[a].cx - P[b].cx, P[a].cy - P[b].cy);
  return world;
}

// Dijkstra over the province graph. costFn(from, to, kind, seaDist) -> cost or Infinity.
export function shortestPaths(world, sources, costFn, maxCost = Infinity) {
  const n = world.P.length;
  const dist = new Float64Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const heap = [];
  const push = (d, i) => { heap.push([d, i]); let k = heap.length - 1; while (k > 0) { const pk = (k - 1) >> 1; if (heap[pk][0] <= heap[k][0]) break; [heap[pk], heap[k]] = [heap[k], heap[pk]]; k = pk; } };
  const pop = () => { const top = heap[0]; const last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
  for (const s of sources) { dist[s] = 0; push(0, s); }
  while (heap.length) {
    const [d, i] = pop();
    if (d > dist[i] || d > maxCost) continue;
    const p = world.P[i];
    for (const j of p.nb) {
      const c = costFn(i, j, 'land', 0);
      if (c === Infinity) continue;
      const nd = d + c;
      if (nd < dist[j]) { dist[j] = nd; prev[j] = i; push(nd, j); }
    }
    for (const [j, sd] of p.sea) {
      const c = costFn(i, j, 'sea', sd);
      if (c === Infinity) continue;
      const nd = d + c;
      if (nd < dist[j]) { dist[j] = nd; prev[j] = i; push(nd, j); }
    }
  }
  return { dist, prev };
}

export function pathTo(prev, target) {
  const out = [];
  for (let i = target; i !== -1; i = prev[i]) out.push(i);
  return out.reverse();
}
