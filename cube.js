// Cube model. Facelets are in U R F D L B order, 9 each. x=right, y=up, z=toward the viewer.
(function (g) {
  const FACES = 'URFDLB';
  const NORMAL = { U: [0, 1, 0], R: [1, 0, 0], F: [0, 0, 1], D: [0, -1, 0], L: [-1, 0, 0], B: [0, 0, -1] };
  const POS = {
    U: (r, c) => [c - 1, 1, r - 1], R: (r, c) => [1, 1 - r, 1 - c], F: (r, c) => [c - 1, 1 - r, 1],
    D: (r, c) => [c - 1, -1, 1 - r], L: (r, c) => [-1, 1 - r, c - 1], B: (r, c) => [1 - c, 1 - r, -1]
  };
  const stickers = [];
  for (const f of FACES) for (let i = 0; i < 9; i++) stickers.push({ p: POS[f]((i / 3) | 0, i % 3), n: NORMAL[f] });
  const key = (p, n) => p.join() + '|' + n.join();
  const index = new Map(stickers.map((s, i) => [key(s.p, s.n), i]));
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const turn = (v, n) => { const d = dot(n, v), c = cross(n, v); return [n[0] * d - c[0], n[1] * d - c[1], n[2] * d - c[2]].map(x => x + 0); };

  const PERM = {};
  for (const f of FACES) {
    const n = NORMAL[f];
    const quarter = stickers.map((_, i) => i);
    stickers.forEach((s, i) => { if (dot(s.p, n) === 1) quarter[index.get(key(turn(s.p, n), turn(s.n, n)))] = i; });
    let p = quarter;
    for (const suffix of ['', '2', "'"]) { PERM[f + suffix] = p; p = p.map(i => quarter[i]); }
  }
  const MOVES = Object.keys(PERM);
  const SOLVED = [...FACES].map(f => f.repeat(9)).join('');
  const apply = (state, move) => PERM[move].map(i => state[i]).join('');
  const applyAll = (state, moves) => moves.reduce(apply, state);
  const invert = m => m.endsWith("'") ? m[0] : m.endsWith('2') ? m : m + "'";
  const inverse = moves => moves.slice().reverse().map(invert);

  // The 24 ways of holding the cube. m maps cube coordinates to view coordinates.
  const mul = (m, v) => [dot(m[0], v), dot(m[1], v), dot(m[2], v)];
  const ORIENT = [];
  const axes = Object.values(NORMAL);
  for (const right of axes) for (const up of axes) {
    if (dot(right, up) !== 0) continue;
    const m = [right, up, cross(right, up)];          // rows: which cube axis is seen as x, y, z
    const inv = [0, 1, 2].map(i => [m[0][i], m[1][i], m[2][i]]);
    const front = [];
    for (let i = 0; i < 9; i++) front.push(index.get(key(mul(inv, POS.F((i / 3) | 0, i % 3)), mul(inv, [0, 0, 1]))));
    ORIENT.push({ m, front });
  }
  const IDENTITY = ORIENT.findIndex(o => o.m[0][0] === 1 && o.m[1][1] === 1);
  const seen = (state, o) => ORIENT[o].front.map(i => state[i]);
  // Which side of the cube, as the camera sees it, does a move turn?
  const viewFace = (face, o) => { const v = mul(ORIENT[o].m, NORMAL[face]).join(); return [...FACES].find(f => NORMAL[f].join() === v); };

  function randomScramble(n = 22) {
    const out = [];
    while (out.length < n) {
      const m = MOVES[(Math.random() * 18) | 0];
      const a = out[out.length - 1], b = out[out.length - 2];
      const axis = x => FACES.indexOf(x[0]) % 3;
      if (a && (a[0] === m[0] || (b && axis(a) === axis(m) && axis(b) === axis(m)))) continue;
      out.push(m);
    }
    return out;
  }
  g.Cube = { FACES, NORMAL, stickers, PERM, MOVES, SOLVED, apply, applyAll, invert, inverse, ORIENT, IDENTITY, seen, viewFace, randomScramble };
})(typeof self !== 'undefined' ? self : globalThis);
