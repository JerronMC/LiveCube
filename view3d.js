// Small canvas renderer for the 3D cube copy, with turn animation and smooth rotation.
(function (g) {
  const C = g.Cube;
  const quat = m => {
    const [a, b, c] = m[0], [d, e, f] = m[1], [h, i, j] = m[2];
    const t = a + e + j;
    let q;
    if (t > 0) { const s = Math.sqrt(t + 1) * 2; q = [s / 4, (i - f) / s, (c - h) / s, (d - b) / s]; }
    else if (a > e && a > j) { const s = Math.sqrt(1 + a - e - j) * 2; q = [(i - f) / s, s / 4, (b + d) / s, (c + h) / s]; }
    else if (e > j) { const s = Math.sqrt(1 + e - a - j) * 2; q = [(c - h) / s, (b + d) / s, s / 4, (f + i) / s]; }
    else { const s = Math.sqrt(1 + j - a - e) * 2; q = [(d - b) / s, (c + h) / s, (f + i) / s, s / 4]; }
    return q;
  };
  const rotate = ([w, x, y, z], v) => {
    const tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
    return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
  };
  const about = (axis, a, v) => rotate([Math.cos(a / 2), ...axis.map(k => k * Math.sin(a / 2))], v);

  function View(canvas) {
    let target = [1, 0, 0, 0], cur = [1, 0, 0, 0], roll = 0, anim = null;
    const queue = [];
    this.colors = {};
    this.state = C.SOLVED;
    this.orient = (o, r = 0) => { target = quat(C.ORIENT[o].m); roll = r; };
    this.turn = (from, move, to) => queue.push({ from, move, to });
    this.set = s => { queue.length = 0; anim = null; this.state = s; };
    this.draw = now => {
      const dpr = g.devicePixelRatio || 1, W = canvas.clientWidth, H = canvas.clientHeight;
      if (canvas.width !== Math.round(W * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
      const x = canvas.getContext('2d');
      x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, W, H);
      if (!anim && queue.length) anim = { ...queue.shift(), t0: now };
      let t = 0;
      if (anim) { t = (now - anim.t0) / (anim.move.endsWith('2') ? 650 : 420); this.state = anim.from; if (t >= 1) { this.state = anim.to; anim = null; } }
      const sign = cur.reduce((s, v, i) => s + v * target[i], 0) < 0 ? -1 : 1;
      cur = cur.map((v, i) => v + (sign * target[i] - v) * 0.18);
      const len = Math.hypot(...cur); cur = cur.map(v => v / len);
      const view = v => about([1, 0, 0], 0.5, about([0, 1, 0], -0.6, about([0, 0, 1], roll, rotate(cur, v))));
      const scale = Math.min(W, H) / 5.3, quads = [];
      C.stickers.forEach((s, i) => {
        let angle = 0, axis = null;
        if (anim) {
          axis = C.NORMAL[anim.move[0]];
          if (s.p[0] * axis[0] + s.p[1] * axis[1] + s.p[2] * axis[2] === 1) {
            const e = t * t * (3 - 2 * t);
            angle = e * (anim.move.endsWith('2') ? -Math.PI : anim.move.endsWith("'") ? Math.PI / 2 : -Math.PI / 2);
          }
        }
        const tr = v => view(angle ? about(axis, angle, v) : v);
        const n = tr(s.n);
        if (n[2] <= 0.02) return;
        const k = s.n.findIndex(v => v), a = (k + 1) % 3, b = (k + 2) % 3;
        const corners = size => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => {
          const p = s.p.slice(); p[k] += s.n[k] * 0.5; p[a] += u * size; p[b] += v * size; return tr(p);
        });
        const outer = corners(0.5);
        quads.push({ z: outer.reduce((q, p) => q + p[2], 0), outer, inner: corners(0.43), color: this.colors[this.state[i]] || '#777' });
      });
      quads.sort((a, b) => a.z - b.z);
      const poly = (pts, fill) => { x.beginPath(); pts.forEach((p, i) => x[i ? 'lineTo' : 'moveTo'](W / 2 + p[0] * scale, H / 2 - p[1] * scale)); x.closePath(); x.fillStyle = fill; x.fill(); };
      for (const q of quads) { poly(q.outer, '#0b0b0d'); poly(q.inner, q.color); }
    };
  }
  g.View3D = View;
})(self);
