// Finds the 3x3 sticker grid in a small camera frame and reads its colours.
(function (g) {
  function blobs(img, thr) {
    const { data: d, width: w, height: h } = img, n = w * h;
    const ok = new Uint8Array(n);
    const diff = (a, b) => Math.abs(d[a] - d[b]) + Math.abs(d[a + 1] - d[b + 1]) + Math.abs(d[a + 2] - d[b + 2]);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x, p = i * 4;
      if (Math.max(d[p], d[p + 1], d[p + 2]) < 55) continue;            // black plastic / gaps
      if (diff(p - 4, p + 4) > thr || diff(p - w * 4, p + w * 4) > thr) continue;
      ok[i] = 1;
    }
    const out = [], stack = new Int32Array(n);
    for (let s = 0; s < n; s++) {
      if (!ok[s]) continue;
      let top = 0, a = 0, sx = 0, sy = 0, xx = 0, yy = 0, xy = 0;
      stack[top++] = s; ok[s] = 0;
      while (top) {
        const i = stack[--top], x = i % w, y = (i / w) | 0;
        a++; sx += x; sy += y; xx += x * x; yy += y * y; xy += x * y;
        for (const j of [i - 1, i + 1, i - w, i + w]) if (ok[j]) { ok[j] = 0; stack[top++] = j; }
      }
      if (a < 60 || a > w * w * 0.08) continue;
      const cx = sx / a, cy = sy / a;
      const mxx = xx / a - cx * cx, myy = yy / a - cy * cy, mxy = xy / a - cx * cy;
      const t = (mxx + myy) / 2, q = Math.hypot((mxx - myy) / 2, mxy), l1 = t + q, l2 = t - q;
      if (l2 <= 0 || l1 / l2 > 2.4) continue;                            // not roughly square
      const fill = a / (12 * Math.sqrt(l1 * l2));
      if (fill < 0.75 || fill > 1.25) continue;
      out.push({ x: cx, y: cy, a, side: Math.sqrt(a) });
    }
    return out;
  }

  function lattice(bs) {
    let best = null;
    for (const c of bs) {
      const near = bs.filter(b => b !== c && b.a > c.a * 0.5 && b.a < c.a * 2)
        .map(b => ({ x: b.x - c.x, y: b.y - c.y }))
        .filter(v => { const l = Math.hypot(v.x, v.y); return l > c.side * 0.9 && l < c.side * 1.9; });
      for (const u of near) for (const v of near) {
        const lu = Math.hypot(u.x, u.y), lv = Math.hypot(v.x, v.y);
        const cos = (u.x * v.x + u.y * v.y) / (lu * lv);
        if (Math.abs(cos) > 0.35 || lu / lv > 1.4 || lv / lu > 1.4) continue;
        const hits = [];
        for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
          const px = c.x + i * u.x + j * v.x, py = c.y + i * u.y + j * v.y;
          let hit = null, err = lu * 0.3;
          for (const b of bs) { const e = Math.hypot(b.x - px, b.y - py); if (e < err && b.a > c.a * 0.4 && b.a < c.a * 2.5) { err = e; hit = b; } }
          if (hit) hits.push({ i, j, b: hit, err: err / lu });
        }
        const score = hits.length - hits.reduce((s, h) => s + h.err, 0);
        if (hits.length >= 5 && (!best || score > best.score)) best = { score, hits };
      }
    }
    if (!best) return null;
    // least-squares fit: point = centre + i*u + j*v
    const fit = key => {
      const m = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], r = [0, 0, 0];
      for (const h of best.hits) { const v = [1, h.i, h.j]; for (let a = 0; a < 3; a++) { r[a] += v[a] * h.b[key]; for (let b = 0; b < 3; b++) m[a][b] += v[a] * v[b]; } }
      for (let a = 0; a < 3; a++) for (let b = a + 1; b < 3; b++) { const f = m[b][a] / m[a][a]; for (let k = a; k < 3; k++) m[b][k] -= f * m[a][k]; r[b] -= f * r[a]; }
      const s = [0, 0, 0];
      for (let a = 2; a >= 0; a--) { let t = r[a]; for (let k = a + 1; k < 3; k++) t -= m[a][k] * s[k]; s[a] = t / m[a][a]; }
      return s;
    };
    const X = fit('x'), Y = fit('y');
    return canonical({ cx: X[0], cy: Y[0], ux: X[1], uy: Y[1], vx: X[2], vy: Y[2] });
  }

  // make u point "right" and v point "down" on screen
  function canonical(q) {
    const c = [[q.ux, q.uy], [q.vx, q.vy], [-q.ux, -q.uy], [-q.vx, -q.vy]];
    const u = c.reduce((a, b) => b[0] / Math.hypot(...b) > a[0] / Math.hypot(...a) ? b : a);
    const other = Math.abs(u[0] * q.ux + u[1] * q.uy) > Math.abs(u[0] * q.vx + u[1] * q.vy) ? [q.vx, q.vy] : [q.ux, q.uy];
    const s = other[1] >= 0 ? 1 : -1;
    return { cx: q.cx, cy: q.cy, ux: u[0], uy: u[1], vx: other[0] * s, vy: other[1] * s };
  }

  const find = img => lattice(blobs(img, 38)) || lattice(blobs(img, 70));
  const point = (q, col, row) => [q.cx + col * q.ux + row * q.vx, q.cy + col * q.uy + row * q.vy];

  function sample(img, q) {
    const out = [];
    for (let r = -1; r <= 1; r++) for (let c = -1; c <= 1; c++) {
      const ch = [[], [], []];
      for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) {
        const [x, y] = point(q, c + a * 0.07, r + b * 0.07);
        const xi = Math.max(0, Math.min(img.width - 1, Math.round(x))), yi = Math.max(0, Math.min(img.height - 1, Math.round(y)));
        const p = (yi * img.width + xi) * 4;
        for (let k = 0; k < 3; k++) ch[k].push(img.data[p + k]);
      }
      out.push(ch.map(v => v.sort((x, y) => x - y)[v.length >> 1]));
    }
    return out;
  }

  function lab([r, g2, b]) {
    const l = v => { v /= 255; return v > 0.04045 ? Math.pow((v + 0.055) / 1.055, 2.4) : v / 12.92; };
    const R = l(r), G = l(g2), B = l(b);
    const f = t => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
    const x = f((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047), y = f(0.2126 * R + 0.7152 * G + 0.0722 * B), z = f((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  }
  const dist = (a, b) => { const p = lab(a), q = lab(b); return Math.hypot((p[0] - q[0]) * 0.55, p[1] - q[1], p[2] - q[2]); };

  const NAMES = ['white', 'yellow', 'red', 'orange', 'green', 'blue'];
  const HEX = { white: '#f4f4f4', yellow: '#ffd500', red: '#d01f2e', orange: '#ff7a00', green: '#00a651', blue: '#0057d8' };
  function nameCost(rgb, name) {
    const [r, g2, b] = rgb.map(v => v / 255), mx = Math.max(r, g2, b), mn = Math.min(r, g2, b), d = mx - mn;
    const s = mx ? d / mx : 0;
    let h = !d ? 0 : mx === r ? ((g2 - b) / d + 6) % 6 : mx === g2 ? (b - r) / d + 2 : (r - g2) / d + 4;
    h *= 60;
    if (name === 'white') return s * 4;
    const target = { red: 355, orange: 22, yellow: 55, green: 135, blue: 218 }[name];
    return Math.min(Math.abs(h - target), 360 - Math.abs(h - target)) / 40 + Math.max(0, 0.45 - s) * 5;
  }
  const guessName = rgb => NAMES.reduce((a, b) => nameCost(rgb, b) < nameCost(rgb, a) ? b : a);
  // give the six centres six different colour names
  function nameCentres(centres) {
    let best = null, cost = Infinity;
    (function go(i, used, sum) {
      if (sum >= cost) return;
      if (i === 6) { cost = sum; best = used; return; }
      for (const n of NAMES) if (!used.includes(n)) go(i + 1, [...used, n], sum + nameCost(centres[i], n));
    })(0, [], 0);
    return best;
  }

  // 6 faces of 9 samples each -> facelet string with exactly nine of every colour
  function calibrate(faces) {
    const F = 'URFDLB', centres = [...F].map(f => faces[f][4]);
    const cells = [];
    [...F].forEach(f => faces[f].forEach((rgb, i) => { if (i !== 4) cells.push({ rgb, d: centres.map(c => dist(rgb, c)) }); }));
    const count = [0, 0, 0, 0, 0, 0];
    const pairs = [];
    cells.forEach((c, i) => c.d.forEach((d, k) => pairs.push([d, i, k])));
    pairs.sort((a, b) => a[0] - b[0]);
    for (const [, i, k] of pairs) if (cells[i].k === undefined && count[k] < 8) { cells[i].k = k; count[k]++; }
    for (let pass = 0, again = true; again && pass < 20; pass++) {
      again = false;
      for (const a of cells) for (const b of cells)
        if (a.k !== b.k && a.d[b.k] + b.d[a.k] < a.d[a.k] + b.d[b.k] - 0.01) { [a.k, b.k] = [b.k, a.k]; again = true; }
    }
    let n = 0, s = '';
    for (let f = 0; f < 6; f++) for (let i = 0; i < 9; i++) s += i === 4 ? F[f] : F[cells[n++].k];
    return s;
  }

  g.Vision = { blobs, lattice, find, point, sample, dist, guessName, nameCentres, calibrate, canonical, HEX, NAMES };
})(typeof self !== 'undefined' ? self : globalThis);
