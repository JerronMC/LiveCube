// Two-phase (Kociemba style) solver. Runs in a Web Worker so the camera stays smooth.
(function (g) {
  if (typeof importScripts === 'function') importScripts('cube.js');
  const C = g.Cube;
  const CF = [[8,9,20],[6,18,38],[0,36,47],[2,45,11],[29,26,15],[27,44,24],[33,53,42],[35,17,51]];
  const EF = [[5,10],[7,19],[3,37],[1,46],[32,16],[28,25],[30,43],[34,52],[23,12],[21,41],[50,39],[48,14]];
  const solvedName = list => list.map(f => f.map(i => C.SOLVED[i]));
  const CN = solvedName(CF), EN = solvedName(EF);

  function toCubie(s) {
    const cp = [], co = [], ep = [], eo = [];
    CF.forEach(f => {
      for (let o = 0; o < 3; o++) {
        const j = CN.findIndex(n => [0,1,2].every(k => s[f[(k + o) % 3]] === n[k]));
        if (j >= 0) { cp.push(j); co.push(o); return; }
      }
    });
    EF.forEach(f => {
      for (let o = 0; o < 2; o++) {
        const j = EN.findIndex(n => s[f[o]] === n[0] && s[f[1 - o]] === n[1]);
        if (j >= 0) { ep.push(j); eo.push(o); return; }
      }
    });
    return { cp, co, ep, eo };
  }
  const parity = p => { let n = 0; for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) if (p[i] > p[j]) n++; return n & 1; };
  function validate(s) {
    for (const f of C.FACES) if ([...s].filter(x => x === f).length !== 9) return 'Each colour must appear exactly 9 times.';
    if ([...C.FACES].some((f, i) => s[i * 9 + 4] !== f)) return 'The six centres must be six different colours.';
    const c = toCubie(s);
    if (c.cp.length !== 8 || new Set(c.cp).size !== 8 || c.ep.length !== 12 || new Set(c.ep).size !== 12)
      return 'A piece is impossible or repeated. Check the sticker colours.';
    if (c.co.reduce((a, b) => a + b) % 3) return 'One corner looks twisted. Check the sticker colours.';
    if (c.eo.reduce((a, b) => a + b) % 2) return 'One edge looks flipped. Check the sticker colours.';
    if (parity(c.cp) !== parity(c.ep)) return 'Two pieces look swapped. Check the sticker colours.';
    return null;
  }

  const MC = C.MOVES.map(m => toCubie(C.apply(C.SOLVED, m)));
  const P2 = C.MOVES.map((m, i) => ({ m, i })).filter(x => /^[UD]|2$/.test(x.m)).map(x => x.i);
  const ALL = C.MOVES.map((_, i) => i);

  // coordinates
  const permRank = p => { let r = 0; for (let i = 0; i < p.length; i++) { let n = 0; for (let j = i + 1; j < p.length; j++) if (p[j] < p[i]) n++; r = r * (p.length - i) + n; } return r; };
  const permUnrank = (r, n) => { const d = []; for (let i = 1; i <= n; i++) { d.unshift(r % i); r = (r / i) | 0; } const pool = [...Array(n).keys()]; return d.map(x => pool.splice(x, 1)[0]); };
  const combos = [], comboIndex = new Map();
  for (let m = 0; m < 4096; m++) { let n = 0; for (let i = 0; i < 12; i++) n += m >> i & 1; if (n === 4) { comboIndex.set(m, combos.length); combos.push(m); } }
  const SOLVED_SLICE = comboIndex.get(0xf00);
  const orient = (x, n, base) => { const o = []; let sum = 0; for (let i = n - 2; i >= 0; i--) { o[i] = x % base; x = (x / base) | 0; sum += o[i]; } o[n - 1] = (base - sum % base) % base; return o; };
  const orientRank = (o, base) => o.slice(0, -1).reduce((a, b) => a * base + b, 0);

  function table(size, moves, fn) {
    const t = new Uint16Array(size * 18);
    for (let x = 0; x < size; x++) { const f = fn(x); for (const m of moves) t[x * 18 + m] = f(MC[m]); }
    return t;
  }
  function prune(a, na, b, nb, goalA, goalB, moves) {
    const d = new Int8Array(na * nb).fill(-1), q = new Int32Array(na * nb);
    let head = 0, tail = 0;
    q[tail++] = goalA * nb + goalB; d[q[0]] = 0;
    while (head < tail) {
      const x = q[head++], i = (x / nb) | 0, j = x % nb;
      for (const m of moves) {
        const y = a[i * 18 + m] * nb + b[j * 18 + m];
        if (d[y] < 0) { d[y] = d[x] + 1; q[tail++] = y; }
      }
    }
    return d;
  }

  let T = null;
  function init() {
    if (T) return;
    const twist = table(2187, ALL, x => { const o = orient(x, 8, 3); return m => orientRank(m.cp.map((p, i) => (o[p] + m.co[i]) % 3), 3); });
    const flip = table(2048, ALL, x => { const o = orient(x, 12, 2); return m => orientRank(m.ep.map((p, i) => (o[p] + m.eo[i]) % 2), 2); });
    const slice = table(495, ALL, x => m => comboIndex.get(m.ep.reduce((a, p, i) => a | ((combos[x] >> p & 1) << i), 0)));
    const corner = table(40320, P2, x => { const p = permUnrank(x, 8); return m => permRank(m.cp.map(i => p[i])); });
    const edge8 = table(40320, P2, x => { const p = permUnrank(x, 8); return m => permRank(m.ep.slice(0, 8).map(i => p[i])); });
    const slice4 = table(24, P2, x => { const p = permUnrank(x, 4); return m => permRank(m.ep.slice(8).map(i => p[i - 8])); });
    T = {
      twist, flip, slice, corner, edge8, slice4,
      pTwist: prune(twist, 2187, slice, 495, 0, SOLVED_SLICE, ALL),
      pFlip: prune(flip, 2048, slice, 495, 0, SOLVED_SLICE, ALL),
      pCorner: prune(corner, 40320, slice4, 24, 0, 0, P2),
      pEdge: prune(edge8, 40320, slice4, 24, 0, 0, P2)
    };
  }

  const faceOf = m => (m / 3) | 0;
  const skip = (m, last) => last >= 0 && (faceOf(m) === faceOf(last) || faceOf(m) === faceOf(last) - 3);

  function solve(state, timeMs = 1500) {
    const err = validate(state);
    if (err) throw new Error(err);
    if (state === C.SOLVED) return [];
    init();
    const start = toCubie(state), t0 = Date.now(), path = [];
    let best = null;
    const done = () => best && (best.length <= 20 || Date.now() - t0 > timeMs);

    function phase2(c, e, s, left, last) {
      if (left === 0) return c === 0 && e === 0 && s === 0;
      for (const m of P2) {
        if (skip(m, last)) continue;
        const c2 = T.corner[c * 18 + m], e2 = T.edge8[e * 18 + m], s2 = T.slice4[s * 18 + m];
        if (T.pCorner[c2 * 24 + s2] >= left || T.pEdge[e2 * 24 + s2] >= left) continue;
        path.push(m);
        if (phase2(c2, e2, s2, left - 1, m)) return true;
        path.pop();
      }
      return false;
    }
    function startPhase2() {
      let cp = start.cp, ep = start.ep;
      for (const m of path) { cp = MC[m].cp.map(i => cp[i]); ep = MC[m].ep.map(i => ep[i]); }
      const c = permRank(cp), e = permRank(ep.slice(0, 8)), s = permRank(ep.slice(8).map(i => i - 8));
      const n1 = path.length;
      const limit = Math.min(best ? best.length - 1 - n1 : 30 - n1, best ? 12 : 18);
      for (let d = Math.max(T.pCorner[c * 24 + s], T.pEdge[e * 24 + s]); d <= limit; d++) {
        if (phase2(c, e, s, d, n1 ? path[n1 - 1] : -1)) { best = path.slice(); path.length = n1; return; }
      }
    }
    function phase1(t, f, s, left, last) {
      if (done()) return;
      if (left === 0) {
        if (t === 0 && f === 0 && s === SOLVED_SLICE && (last < 0 || !P2.includes(last))) startPhase2();
        return;
      }
      for (const m of ALL) {
        if (skip(m, last)) continue;
        const t2 = T.twist[t * 18 + m], f2 = T.flip[f * 18 + m], s2 = T.slice[s * 18 + m];
        if (T.pTwist[t2 * 495 + s2] >= left || T.pFlip[f2 * 495 + s2] >= left) continue;
        path.push(m);
        phase1(t2, f2, s2, left - 1, m);
        path.pop();
      }
    }
    const t = orientRank(start.co, 3), f = orientRank(start.eo, 2);
    const s = comboIndex.get(start.ep.reduce((a, p, i) => a | ((p >= 8) << i), 0));
    for (let d = 0; d <= 20 && !done(); d++) phase1(t, f, s, d, -1);
    if (!best) throw new Error('No solution found. Please scan again.');
    return best.map(i => C.MOVES[i]);
  }

  g.Solver = { solve, validate, init };
  if (typeof importScripts === 'function') {
    g.onmessage = e => {
      const { id, state } = e.data;
      try { g.postMessage({ id, moves: solve(state) }); }
      catch (x) { g.postMessage({ id, error: x.message }); }
    };
    init();
  }
})(typeof self !== 'undefined' ? self : globalThis);
