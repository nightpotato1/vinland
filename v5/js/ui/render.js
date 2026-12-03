// Atlas-style Canvas 2D map renderer with touch pan / pinch / tap / long-press.
const SEA = '#cfdcd6', LAND = '#e9dfc6', INK = '#3a3226', PARCH = '#f2ead7';

export class MapView {
  constructor(canvas, world) {
    this.cv = canvas; this.ctx = canvas.getContext('2d');
    this.world = world;
    this.colorOf = () => null; this.patternOf = () => null;
    this.overlay = null; // fn(ctx, view) drawn in world coords
    this.labels = []; this.provLabels = true;
    this.sel = -1; this.highlight = null;
    this.dirty = true;
    this.build();
    const b = world.bounds;
    this.cam = { x: 900, y: -700, s: 0.3 };
    this.minS = 0.05; this.maxS = 6;
    this.resize();
    this.bindInput();
    window.addEventListener('resize', () => this.resize());
    const loop = () => { if (this.dirty) { this.dirty = false; this.draw(); } requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }

  build() {
    const w = this.world;
    const mk = (polys) => { const p = new Path2D(); for (const poly of polys) for (const ring of poly) { ring.forEach(([x, y], k) => (k ? p.lineTo(x, y) : p.moveTo(x, y))); p.closePath(); } return p; };
    this.landPath = mk(w.map.land);
    this.lakePath = mk(w.map.lakes);
    this.rivers = w.map.rivers.map((r) => { const p = new Path2D(); r.c.forEach(([x, y], k) => (k ? p.lineTo(x, y) : p.moveTo(x, y))); return { p, r: r.r }; });
    this.provPaths = w.P.map((P) => mk(P.poly));
    this.hit = document.createElement('canvas').getContext('2d');
    // graticule (Lambert conformal conic, same parameters as the build script)
    const pr = w.map.proj, R = pr.R, rad = Math.PI / 180;
    const f1 = pr.lat1 * rad, f2 = pr.lat2 * rad, f0 = pr.lat0 * rad;
    const n = Math.log(Math.cos(f1) / Math.cos(f2)) / Math.log(Math.tan(Math.PI / 4 + f2 / 2) / Math.tan(Math.PI / 4 + f1 / 2));
    const F = Math.cos(f1) * Math.pow(Math.tan(Math.PI / 4 + f1 / 2), n) / n;
    const rho0 = R * F / Math.pow(Math.tan(Math.PI / 4 + f0 / 2), n);
    this.project = (lon, lat) => { const rho = R * F / Math.pow(Math.tan(Math.PI / 4 + lat * rad / 2), n); const th = n * (lon - pr.lon0) * rad; return [rho * Math.sin(th), -(rho0 - rho * Math.cos(th))]; };
    const g = new Path2D();
    for (let lon = -120; lon <= -40; lon += 10) { for (let lat = 5; lat <= 78; lat += 1) { const [x, y] = this.project(lon, lat); lat === 5 ? g.moveTo(x, y) : g.lineTo(x, y); } }
    for (let lat = 10; lat <= 75; lat += 10) { for (let lon = -125; lon <= -35; lon += 1) { const [x, y] = this.project(lon, lat); lon === -125 ? g.moveTo(x, y) : g.lineTo(x, y); } }
    this.grat = g;
    // hatch patterns
    this.patterns = {};
    const mkPat = (draw) => { const c = document.createElement('canvas'); c.width = c.height = 10; const x = c.getContext('2d'); draw(x); return this.ctx.createPattern(c, 'repeat'); };
    this.patterns.hatch = mkPat((x) => { x.strokeStyle = 'rgba(58,50,38,0.45)'; x.lineWidth = 1; x.beginPath(); x.moveTo(0, 10); x.lineTo(10, 0); x.moveTo(-5, 5); x.lineTo(5, -5); x.moveTo(5, 15); x.lineTo(15, 5); x.stroke(); });
    this.patterns.stipple = mkPat((x) => { x.fillStyle = 'rgba(58,50,38,0.35)'; x.fillRect(2, 2, 1.4, 1.4); x.fillRect(7, 7, 1.4, 1.4); });
    this.patterns.occupied = mkPat((x) => { x.strokeStyle = 'rgba(140,40,30,0.55)'; x.lineWidth = 2; x.beginPath(); x.moveTo(0, 0); x.lineTo(10, 10); x.stroke(); });
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.dpr = dpr;
    this.W = this.cv.clientWidth; this.H = this.cv.clientHeight;
    this.cv.width = Math.round(this.W * dpr); this.cv.height = Math.round(this.H * dpr);
    const b = this.world.bounds;
    this.minS = 0.85 * Math.min(this.W / (b[2] - b[0]), this.H / (b[3] - b[1])); // never smaller than the whole map
    if (this.cam && this.cam.s < this.minS) this.cam.s = this.minS;
    this.dirty = true;
  }

  toWorld(sx, sy) { return [(sx - this.W / 2) / this.cam.s + this.cam.x, (sy - this.H / 2) / this.cam.s + this.cam.y]; }
  toScreen(wx, wy) { return [(wx - this.cam.x) * this.cam.s + this.W / 2, (wy - this.cam.y) * this.cam.s + this.H / 2]; }

  // Centre a province in the visible part of the map (offX/offY: screen px the centre is shifted by open panels).
  centerOn(i, s, offX = 0, offY = 0) {
    const P = this.world.P[i];
    if (s) this.cam.s = s;
    this.cam.x = P.cx - offX / this.cam.s; this.cam.y = P.cy - offY / this.cam.s;
    this.clamp(); this.dirty = true;
  }

  clamp() {
    const b = this.world.bounds;
    this.cam.s = Math.max(this.minS, Math.min(this.maxS, this.cam.s));
    this.cam.x = Math.max(b[0], Math.min(b[2], this.cam.x));
    this.cam.y = Math.max(b[1], Math.min(b[3], this.cam.y));
  }

  pick(sx, sy) {
    const [wx, wy] = this.toWorld(sx, sy);
    const P = this.world.P;
    for (let i = 0; i < P.length; i++) {
      const bb = P[i].bbox;
      if (wx < bb[0] || wx > bb[2] || wy < bb[1] || wy > bb[3]) continue;
      if (this.hit.isPointInPath(this.provPaths[i], wx, wy, 'evenodd')) return i;
    }
    // small islands: nearest centre within 25 px
    let best = -1, bd = 25 / this.cam.s;
    for (let i = 0; i < P.length; i++) { const d = Math.hypot(P[i].cx - wx, P[i].cy - wy); if (d < bd && P[i].area < 3000) { bd = d; best = i; } }
    return best;
  }

  draw() {
    const { ctx, cam, dpr, W, H } = this;
    const s = cam.s;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = SEA; ctx.fillRect(0, 0, W, H);
    ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * (W / 2 - cam.x * s), dpr * (H / 2 - cam.y * s));
    const px = 1 / s;
    const [vx0, vy0] = this.toWorld(0, 0), [vx1, vy1] = this.toWorld(W, H);
    // graticule
    ctx.strokeStyle = 'rgba(90,110,110,0.22)'; ctx.lineWidth = 0.8 * px; ctx.setLineDash([3 * px, 4 * px]); ctx.stroke(this.grat); ctx.setLineDash([]);
    // water-lining along the coasts, as on an engraved atlas (two rings; skipped far zoomed out where they would smear)
    if (s > 0.16 && !this.noWaterLines) {
      ctx.lineJoin = 'round';
      for (const [d, a] of [[8, 0.2], [3.5, 0.32]]) {
        ctx.strokeStyle = `rgba(70,100,105,${a})`; ctx.lineWidth = (2 * d + 0.9) * px; ctx.stroke(this.landPath);
        ctx.strokeStyle = SEA; ctx.lineWidth = (2 * d - 0.9) * px; ctx.stroke(this.landPath);
      }
    }
    ctx.fillStyle = LAND; ctx.fill(this.landPath, 'evenodd');
    // provinces
    const P = this.world.P;
    const m = ctx.getTransform();
    const inv = new DOMMatrix([1 / (dpr * s), 0, 0, 1 / (dpr * s), 0, 0]);
    for (const k in this.patterns) { try { this.patterns[k].setTransform(m.inverse().multiply(new DOMMatrix([dpr, 0, 0, dpr, 0, 0]))); } catch (e) { /* older browsers */ } }
    for (let i = 0; i < P.length; i++) {
      const bb = P[i].bbox;
      if (bb[2] < vx0 || bb[0] > vx1 || bb[3] < vy0 || bb[1] > vy1) continue;
      const col = this.colorOf(i);
      if (col) { ctx.fillStyle = col; ctx.fill(this.provPaths[i], 'evenodd'); }
      const pat = this.patternOf(i);
      if (pat && this.patterns[pat]) { ctx.fillStyle = this.patterns[pat]; ctx.fill(this.provPaths[i], 'evenodd'); }
    }
    // lakes & rivers
    ctx.fillStyle = SEA; ctx.fill(this.lakePath, 'evenodd');
    ctx.strokeStyle = 'rgba(80,100,105,0.45)'; ctx.lineWidth = 0.6 * px; ctx.stroke(this.lakePath);
    ctx.strokeStyle = 'rgba(105,140,150,0.55)';
    const maxRank = s > 1.2 ? 7 : s > 0.5 ? 5 : 3;
    for (const r of this.rivers) { if (r.r > maxRank) continue; ctx.lineWidth = (r.r <= 2 ? 1.1 : 0.7) * px; ctx.stroke(r.p); }
    // province borders
    ctx.strokeStyle = 'rgba(58,50,38,0.28)'; ctx.lineWidth = 0.55 * px;
    for (let i = 0; i < P.length; i++) { const bb = P[i].bbox; if (bb[2] < vx0 || bb[0] > vx1 || bb[3] < vy0 || bb[1] > vy1) continue; ctx.stroke(this.provPaths[i]); }
    // coastline
    ctx.strokeStyle = 'rgba(58,50,38,0.75)'; ctx.lineWidth = 0.75 * px; ctx.stroke(this.landPath);
    // highlight set (e.g. reachable provinces)
    if (this.highlight) {
      ctx.fillStyle = 'rgba(140,60,40,0.18)'; for (const i of this.highlight) ctx.fill(this.provPaths[i], 'evenodd');
      ctx.strokeStyle = 'rgba(140,60,40,0.9)'; ctx.lineWidth = 2 * px; ctx.setLineDash([4 * px, 3 * px]);
      for (const i of this.highlight) ctx.stroke(this.provPaths[i]);
      ctx.setLineDash([]);
    }
    if (this.sel >= 0) {
      const sp = this.provPaths[this.sel];
      ctx.fillStyle = 'rgba(255,250,235,0.30)'; ctx.fill(sp, 'evenodd');
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(255,250,235,0.95)'; ctx.lineWidth = 5 * px; ctx.stroke(sp);
      ctx.strokeStyle = '#5a1f1c'; ctx.lineWidth = 2 * px; ctx.stroke(sp);
    }
    if (this.overlay) this.overlay(ctx, this, px);
    // labels in screen space
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.drawLabels();
    if (this.overlayScreen) this.overlayScreen(ctx, this);
  }

  drawLabels() {
    const { ctx } = this;
    const s = this.cam.s, k = this.labelScale || 1;
    const safe = this.safeRect ? this.safeRect() : { x0: 4, y0: 4, x1: this.W - 4, y1: this.H - 4 };
    // boxes already taken: UI chrome first, then every label drawn (strict: nothing may overlap)
    const boxes = this.chromeBoxes ? this.chromeBoxes().map((b) => b.slice()) : [];
    const hits = (x, y, w, h) => { for (const b of boxes) if (x < b[0] + b[2] && x + w > b[0] && y < b[1] + b[3] && y + h > b[1]) return true; return false; };
    const FONT = '"Cormorant Garamond", Georgia, serif';
    const SP = 0.14; // letter-spacing in em for the small-caps polity names
    this._lw = this._lw || new Map();
    const unitW = (text) => { // width of spaced text per px of font size
      let u = this._lw.get(text);
      if (u === undefined) { ctx.font = `600 100px ${FONT}`; u = (ctx.measureText(text).width + 100 * SP * (text.length - 1)) / 100; this._lw.set(text, u); }
      return u;
    };
    ctx.textBaseline = 'middle';
    for (const L of this.labels) {
      const [ax, ay] = this.toScreen(L.x, L.y);
      const tw = L.w * s, th = L.h * s; // the territory, as an equivalent rectangle on screen
      // only the part of it inside the visible map counts, so names are never cut off at an edge or hidden by the UI
      const vx0 = Math.max(ax - tw / 2, safe.x0), vx1 = Math.min(ax + tw / 2, safe.x1);
      const vy0 = Math.max(ay - th / 2, safe.y0), vy1 = Math.min(ay + th / 2, safe.y1);
      const own = L.pri >= 2 && ax > safe.x0 && ax < safe.x1 && ay > safe.y0 && ay < safe.y1; // Norse polities are always named when on screen
      if (!own && (vx1 - vx0 < 36 * k || vy1 - vy0 < 13 * k)) continue;
      const availW = (vx1 - vx0) * 0.92, availH = (vy1 - vy0) * 0.85;
      let best = null;
      for (const lines of L.layouts) {
        const u = Math.max(...lines.map(unitW));
        const size = Math.min((L.max || 24) * k, availW / u, availH / (lines.length * 1.12));
        if (size >= 12.5 * k) { best = { lines, size }; break; } // the fullest form that is comfortably readable
        if (size >= 10 * k && (!best || size > best.size)) best = { lines, size };
      }
      if (!best && own) best = { lines: L.layouts[L.layouts.length > 2 ? 2 : 0], size: 12 * k };
      if (!best) continue; // too small for its territory at this zoom: it appears when you zoom in
      const { lines, size } = best;
      const w = Math.max(...lines.map(unitW)) * size, h = lines.length * size * 1.12;
      const small = vx1 - vx0 < w; // a forced name on a tiny territory sits just under its seat
      const cx = Math.max(safe.x0 + w / 2, Math.min(safe.x1 - w / 2, small ? ax : (vx0 + vx1) / 2));
      let cy = null;
      for (const dy of small ? [0, 1, -1] : [0, -0.22, 0.22, -0.4, 0.4]) {
        const y = Math.max(safe.y0 + h / 2, Math.min(safe.y1 - h / 2, small ? ay + 14 + dy * (h + 4) : (vy0 + vy1) / 2 + dy * (vy1 - vy0)));
        if (!hits(cx - w / 2 - 3, y - h / 2 - 2, w + 6, h + 4)) { cy = y; break; }
      }
      if (cy === null) continue;
      boxes.push([cx - w / 2 - 3, cy - h / 2 - 2, w + 6, h + 4]);
      ctx.font = `600 ${size}px ${FONT}`;
      lines.forEach((t, n) => spaced(ctx, t, cx, cy + (n - (lines.length - 1) / 2) * size * 1.12, size * SP, L.color || 'rgba(58,50,38,0.86)', size));
      if (L.sub && size >= 14 * k) {
        const ss = Math.max(11.5 * k, size * 0.56);
        ctx.font = `italic ${ss}px ${FONT}`;
        const sw = ctx.measureText(L.sub).width, sy = cy + h / 2 + ss * 0.62;
        if (sw < (vx1 - vx0) * 1.1 && cx - sw / 2 > safe.x0 && cx + sw / 2 < safe.x1 && sy + ss / 2 < safe.y1 && !hits(cx - sw / 2, sy - ss / 2, sw, ss)) {
          boxes.push([cx - sw / 2, sy - ss / 2, sw, ss]);
          ctx.textAlign = 'center'; halo(ctx, L.sub, cx, sy, 'rgba(58,50,38,0.85)', ss);
        }
      }
    }
    // province names, in the atlas italic, only when zoomed in and only where there is room
    if (s > 1.0 && this.provLabels) {
      const P = this.world.P;
      const fs = Math.min(15, 11 + s * 1.3) * k;
      ctx.font = `italic ${fs}px ${FONT}`; ctx.textAlign = 'center';
      for (let i = 0; i < P.length; i++) {
        let [x, y] = this.toScreen(P[i].cx, P[i].cy);
        if (x < safe.x0 || x > safe.x1 || y < safe.y0 || y > safe.y1) continue;
        if (this.capitals && this.capitals.has(i)) y += 8 + fs / 2 + 3; // keep clear of the capital's diamond
        const name = this.nameOf ? this.nameOf(i) : P[i].name;
        const w = ctx.measureText(name).width;
        if (x - w / 2 < safe.x0 || x + w / 2 > safe.x1 || hits(x - w / 2 - 2, y - fs / 2 - 1, w + 4, fs + 2)) continue;
        boxes.push([x - w / 2 - 2, y - fs / 2 - 1, w + 4, fs + 2]);
        halo(ctx, name, x, y, 'rgba(58,50,38,0.82)', fs);
      }
    }
  }

  bindInput() {
    const cv = this.cv;
    const pts = new Map();
    let start = null, pinch = null, longT = null, moved = false;
    cv.addEventListener('pointerdown', (e) => {
      cv.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, [e.offsetX, e.offsetY]);
      if (pts.size === 1) {
        start = { x: e.offsetX, y: e.offsetY, t: performance.now(), cx: this.cam.x, cy: this.cam.y };
        moved = false;
        clearTimeout(longT);
        longT = setTimeout(() => { if (!moved && pts.size === 1 && this.onLongPress) { moved = true; this.onLongPress(this.pick(start.x, start.y), start.x, start.y); } }, 520);
      } else if (pts.size === 2) {
        clearTimeout(longT); moved = true;
        const [a, b] = [...pts.values()];
        pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), s: this.cam.s, mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], world: this.toWorld((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) };
      }
    });
    cv.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, [e.offsetX, e.offsetY]);
      if (pts.size === 1 && start) {
        const dx = e.offsetX - start.x, dy = e.offsetY - start.y;
        if (!moved && Math.hypot(dx, dy) > 8) { moved = true; clearTimeout(longT); }
        if (moved && !pinch) { this.cam.x = start.cx - dx / this.cam.s; this.cam.y = start.cy - dy / this.cam.s; this.clamp(); this.dirty = true; }
      } else if (pts.size === 2 && pinch) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        this.cam.s = Math.max(this.minS, Math.min(this.maxS, pinch.s * d / pinch.d));
        this.cam.x = pinch.world[0] - (mid[0] - this.W / 2) / this.cam.s;
        this.cam.y = pinch.world[1] - (mid[1] - this.H / 2) / this.cam.s;
        this.clamp(); this.dirty = true;
      }
    });
    const up = (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.delete(e.pointerId);
      clearTimeout(longT);
      if (pts.size === 0) {
        if (!moved && start && performance.now() - start.t < 500 && this.onTap) this.onTap(this.pick(start.x, start.y), start.x, start.y);
        start = null; pinch = null;
      } else if (pts.size === 1) {
        const [p] = [...pts.values()];
        start = { x: p[0], y: p[1], t: 0, cx: this.cam.x, cy: this.cam.y }; pinch = null; moved = true;
      }
    };
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', (e) => {
      e.preventDefault();
      const before = this.toWorld(e.offsetX, e.offsetY);
      this.cam.s = Math.max(this.minS, Math.min(this.maxS, this.cam.s * Math.exp(-e.deltaY * 0.0015)));
      this.cam.x = before[0] - (e.offsetX - this.W / 2) / this.cam.s;
      this.cam.y = before[1] - (e.offsetY - this.H / 2) / this.cam.s;
      this.clamp(); this.dirty = true;
    }, { passive: false });
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // Render a framed snapshot (for the Legacy comparison) to a new canvas.
  snapshot(width, height, frame, labelScale = 1) {
    const c = document.createElement('canvas'); c.width = width; c.height = height;
    const save = { cv: this.cv, ctx: this.ctx, W: this.W, H: this.H, dpr: this.dpr, cam: { ...this.cam }, sel: this.sel, highlight: this.highlight, provLabels: this.provLabels, chromeBoxes: this.chromeBoxes, safeRect: this.safeRect, overlayScreen: this.overlayScreen, labelScale: this.labelScale };
    Object.assign(this, { cv: c, ctx: c.getContext('2d'), W: width, H: height, dpr: 1, sel: -1, highlight: null, provLabels: false, chromeBoxes: null, safeRect: null, labelScale });
    this.cam = { x: (frame[0] + frame[2]) / 2, y: (frame[1] + frame[3]) / 2, s: Math.min(width / (frame[2] - frame[0]), height / (frame[3] - frame[1])) };
    this.draw();
    Object.assign(this, save);
    this.dirty = true;
    return c;
  }
}

function halo(ctx, text, x, y, color, size = 13) {
  ctx.lineWidth = Math.max(3, size * 0.3); ctx.strokeStyle = 'rgba(244,237,220,0.9)'; ctx.lineJoin = 'round';
  ctx.strokeText(text, x, y); ctx.fillStyle = color; ctx.fillText(text, x, y);
}

function spaced(ctx, text, x, y, sp, color, size) {
  const chars = [...text];
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const totalW = widths.reduce((a, b) => a + b, 0) + sp * (chars.length - 1);
  ctx.textAlign = 'left';
  ctx.lineWidth = Math.max(3.5, size * 0.3); ctx.strokeStyle = 'rgba(244,237,220,0.9)'; ctx.lineJoin = 'round';
  let cx = x - totalW / 2;
  chars.forEach((ch, n) => { ctx.strokeText(ch, cx, y); cx += widths[n] + sp; });
  cx = x - totalW / 2; ctx.fillStyle = color;
  chars.forEach((ch, n) => { ctx.fillText(ch, cx, y); cx += widths[n] + sp; });
  ctx.textAlign = 'center';
}

export const COLORS = { SEA, LAND, INK, PARCH };
