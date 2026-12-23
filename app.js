(function () {
  const C = Cube, V = Vision, $ = id => document.getElementById(id);
  const video = $('video'), overlay = $('overlay'), ox = overlay.getContext('2d');
  const proc = document.createElement('canvas'), px = proc.getContext('2d', { willReadFrequently: true });
  const view = new View3D($('cube'));

  const STEPS = [
    { face: 'F', say: 'Show the FRONT side' },
    { face: 'R', say: 'Turn the cube LEFT ← (shows the right side)' },
    { face: 'B', say: 'Turn LEFT ← again (back side)' },
    { face: 'L', say: 'Turn LEFT ← again (left side)' },
    { face: null, want: 'F', say: 'Turn LEFT ← once more, back to the front' },
    { face: 'U', say: 'Tip the TOP toward the camera ↓' },
    { face: 'D', say: 'Tip it the other way 2× ↑↑ to show the BOTTOM' }
  ];

  let mode = 'start', step = 0, faces = {}, last = null, stable = 0, quad = null, lost = 0, samples = null, isGuide = true;
  let state = C.SOLVED, orient = C.IDENTITY, names = {}, solution = null, at = 0, history = [], flash = null;
  let facing = 'environment', stream = null, obsKey = '', obsCount = 0, ignoreUntil = 0, rollMove = null, scanOrder = [];

  // ---------- camera ----------
  async function startCamera() {
    try {
      if (stream) stream.getTracks().forEach(t => t.stop());
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } } });
      video.srcObject = stream;
      await video.play();
      document.body.classList.toggle('mirror', facing === 'user');
      return true;
    } catch (e) {
      say('Camera not available', 'Allow the camera permission, then tap Start again. (' + e.name + ')');
      return false;
    }
  }

  // ---------- UI helpers ----------
  const say = (title, sub = '') => { $('say').textContent = facing === 'user' ? title.replace(/LEFT ←/g, 'RIGHT →') : title; $('sub').textContent = sub; };
  function buttons(list) {
    const bar = $('buttons'); bar.textContent = '';
    for (const [label, fn, main] of list) {
      const b = document.createElement('button');
      b.textContent = label; b.onclick = fn; if (main) b.className = 'main';
      bar.appendChild(b);
    }
  }
  const palette = () => { view.colors = {}; for (const f of C.FACES) view.colors[f] = V.HEX[names[f]] || '#666'; };
  function buzz() { if (navigator.vibrate) navigator.vibrate(40); }

  // ---------- scanning ----------
  function startScan() {
    mode = 'scan'; step = 0; faces = {}; names = {}; scanOrder = []; solution = null; history = []; quad = null; stable = 0; last = null;
    state = C.SOLVED; orient = C.IDENTITY; view.set(state); view.orient(orient);
    $('editor').hidden = true; $('info').textContent = '';
    showStep();
  }
  function showStep() {
    const s = STEPS[step];
    say(s.say, `Step ${step + 1} of ${STEPS.length} · hold steady, it captures by itself`);
    buttons([[s.face ? 'Capture' : 'Next', () => capture(true), true], ['Undo', undo], ['Flip camera', flip], ['Restart', startScan]]);
    document.querySelectorAll('#dots i').forEach((d, i) => d.classList.toggle('on', !!faces['FRBLUD'[i]]));
  }
  function undo() {
    if (!step) return;
    step--;
    while (step && !STEPS[step].face) step--;
    delete faces[STEPS[step].face]; scanOrder.pop(); stable = 0; showStep();
  }
  function capture(manual) {
    const s = STEPS[step];
    if (!samples) return;
    if (!s.face) { if (manual || V.dist(samples[4], faces[s.want][4]) < 16) { step++; stable = 0; buzz(); showStep(); } return; }
    const twin = Object.keys(faces).find(f => V.dist(faces[f][4], samples[4]) < (manual ? 7 : 16));
    if (twin) { if (manual) $('sub').textContent = 'That centre colour is already scanned. Turn the cube.'; return; }
    faces[s.face] = samples.map(a => a.slice());
    scanOrder.push(s.face);
    const n = V.guessName(samples[4]); names[s.face] = n; palette();
    // paint the captured face on the 3D copy and turn it into view
    const f = C.FACES.indexOf(s.face), cur = [...view.state];
    for (let i = 0; i < 9; i++) cur[f * 9 + i] = scanOrder.reduce((a, k) => V.dist(samples[i], faces[k][4]) < V.dist(samples[i], faces[a][4]) ? k : a, s.face);
    for (const k of C.FACES) if (!faces[k]) for (let i = 0; i < 9; i++) cur[C.FACES.indexOf(k) * 9 + i] = '-';
    view.set(cur.join(''));
    view.orient(C.ORIENT.findIndex(o => o.front[4] === f * 9 + 4 && o.front[0] === f * 9));
    buzz(); step++; stable = 0;
    if (step === STEPS.length) finishScan(); else showStep();
  }

  const turnFace = (s, f, k) => {
    const a = C.FACES.indexOf(f) * 9; let g = s.slice(a, a + 9);
    for (let n = 0; n < k; n++) g = [6, 3, 0, 7, 4, 1, 8, 5, 2].map(i => g[i]).join('');
    return s.slice(0, a) + g + s.slice(a + 9);
  };
  function finishScan() {
    const order = [...C.FACES];
    const named = V.nameCentres(order.map(f => faces[f][4]));
    order.forEach((f, i) => names[f] = named[i]); palette();
    let s = V.calibrate(faces);
    if (Solver.validate(s)) {                       // a face may have been held rotated: try all rotations
      const found = new Set();
      for (let n = 1; n < 4096 && found.size < 2; n++) {
        const t = order.reduce((acc, f, i) => turnFace(acc, f, n >> (i * 2) & 3), s);
        if (!Solver.validate(t)) found.add(t);
      }
      if (found.size === 1) s = [...found][0];
    }
    state = s;
    const err = Solver.validate(s);
    if (err) edit(err); else goLive();
  }

  // ---------- manual colour fix ----------
  function edit(err) {
    mode = 'edit';
    const box = $('editor'), net = $('net'); box.hidden = false; net.textContent = '';
    $('err').textContent = err || 'Tap a sticker to change its colour.';
    const title = { U: 'Top', R: 'Right', F: 'Front', D: 'Bottom', L: 'Left', B: 'Back' };
    for (const f of C.FACES) {
      const d = document.createElement('div'); d.className = 'face ' + f; d.title = title[f];
      for (let i = 0; i < 9; i++) {
        const k = C.FACES.indexOf(f) * 9 + i, b = document.createElement('button');
        b.style.background = view.colors[state[k]];
        if (i === 4) b.textContent = title[f].slice(0, 2);
        else b.onclick = () => {
          const next = C.FACES[(C.FACES.indexOf(state[k]) + 1) % 6];
          state = state.slice(0, k) + next + state.slice(k + 1);
          b.style.background = view.colors[next];
          $('err').textContent = Solver.validate(state) || 'Looks good. Tap "Use this cube".';
        };
        d.appendChild(b);
      }
      net.appendChild(d);
    }
    say('Check the colours');
    buttons([['Use this cube', () => { const e = Solver.validate(state); if (e) $('err').textContent = e; else goLive(); }, true], ['Scan again', startScan]]);
  }

  // ---------- live mode ----------
  function goLive() {
    mode = 'live'; $('editor').hidden = true;
    document.querySelectorAll('#dots i').forEach(d => d.classList.add('on'));
    view.set(state); orient = C.IDENTITY; view.orient(orient);
    solution = null; history = []; rollMove = null; obsKey = '';
    say('Synced! Turn or rotate your cube', 'Tap Solve for the steps');
    liveButtons(); info();
    solveAsync(state).then(m => info(C.inverse(m))).catch(() => {});
  }
  function liveButtons() {
    const list = solution
      ? [['Done ✓', () => at < solution.length && commit(solution[at]), true], ['Stop', () => { solution = null; say('Free mode'); liveButtons(); info(); }]]
      : [['Solve', solveNow, true]];
    if (rollMove) list.push([`That was ${rollMove}`, () => { const m = rollMove; rollMove = null; orient = preRoll; view.orient(orient); commit(m); }]);
    list.push(['Undo', () => { const m = history.pop(); if (m) { commit(C.invert(m), true); } }], ['Edit', () => edit()], ['Flip camera', flip], ['Rescan', startScan]);
    buttons(list);
  }
  let scramble = [];
  function info(s) {
    if (s) scramble = s;
    const el = $('info'); el.textContent = '';
    const row = (label, moves, current) => {
      const d = document.createElement('div'), b = document.createElement('b'); b.textContent = label + ' '; d.appendChild(b);
      moves.forEach((m, i) => { const sp = document.createElement('span'); sp.textContent = m + ' '; if (i === current) sp.className = 'now'; else if (i < current) sp.className = 'past'; d.appendChild(sp); });
      el.appendChild(d);
    };
    if (scramble.length) row('Scramble:', scramble, -1);
    if (solution) row('Solve:', solution, at);
    if (history.length) row('Your turns:', history.slice(-12), -1);
  }

  let worker = null, jobs = {}, jobId = 0;
  try {
    worker = new Worker('solver.js');
    worker.onmessage = e => { const j = jobs[e.data.id]; delete jobs[e.data.id]; if (j) e.data.error ? j[1](new Error(e.data.error)) : j[0](e.data.moves); };
    worker.onerror = () => { worker = null; Object.values(jobs).forEach(j => j[1](new Error('Solver stopped. Tap Solve again.'))); jobs = {}; };
  } catch (e) { worker = null; }
  const solveAsync = s => new Promise((res, rej) => {
    if (!worker) return setTimeout(() => { try { res(Solver.solve(s)); } catch (e) { rej(e); } }, 30);
    jobs[++jobId] = [res, rej]; worker.postMessage({ id: jobId, state: s });
  });

  async function solveNow() {
    if (state === C.SOLVED) return say('Already solved! 🎉');
    say('Thinking…');
    const from = state;
    try {
      const m = await solveAsync(from);
      if (from !== state || mode !== 'live') return;
      solution = m; at = 0; liveButtons(); info(); instruct();
    } catch (e) { say(e.message); }
  }
  const WHERE = { F: 'the side facing the camera', B: 'the far side', U: 'the top', D: 'the bottom', R: 'the right side', L: 'the left side' };
  function instruct() {
    if (!solution) return;
    if (at >= solution.length) { solution = null; say(state === C.SOLVED ? 'Solved! 🎉' : 'Done', 'Made by Ron'); liveButtons(); return; }
    const m = solution[at], f = C.viewFace(m[0], orient);
    const how = m.endsWith('2') ? 'twice' : m.endsWith("'") ? 'anticlockwise' : 'clockwise';
    say(`${m}: turn ${WHERE[f]} ${how}`, f === 'B' ? 'After turning, tap Done ✓' : 'Follow the arrow');
  }

  function commit(move, undoing) {
    const from = state;
    state = C.apply(state, move);
    view.turn(from, move, state);
    if (!undoing) history.push(move);
    flash = { move, until: performance.now() + 1300 };
    ignoreUntil = performance.now() + 500;
    buzz(); rollMove = null;
    if (solution) {
      if (!undoing && move === solution[at]) { at++; instruct(); }
      else { solution = null; solveNow(); }
    } else say(`${undoing ? 'Undid' : 'Turned'} ${C.invert(undoing ? move : C.invert(move))}`, state === C.SOLVED ? 'Solved! 🎉' : '');
    liveButtons(); info();
  }

  const near = (a, b) => a.reduce((n, v, i) => n + (v !== b[i]), 0);
  const matches = (s, o, obs) => near(C.seen(s, o), obs) <= 0;
  const angleBetween = (a, b) => C.ORIENT[a].m.flat().reduce((s, v, i) => s + v * C.ORIENT[b].m.flat()[i], 0); // bigger = closer
  let preRoll = C.IDENTITY;
  function setOrient(o) { orient = o; view.orient(o); if (solution) instruct(); }

  // obs: the nine colours currently facing the camera
  function observe(obs) {
    const expected = solution && solution[at];
    if (expected) {
      const after = C.apply(state, expected);
      const fronts = C.ORIENT.map((o, i) => i).filter(i => C.seen(state, i)[4] === obs[4]);
      if (fronts.includes(orient) && matches(after, orient, obs) && !matches(state, orient, obs)) return commit(expected);
      if (expected.endsWith('2') && [expected[0], expected[0] + "'"].some(m => matches(C.apply(state, m), orient, obs))) return; // half way
    }
    const sameFront = C.seen(state, orient)[4] === obs[4];
    if (matches(state, orient, obs)) return;
    if (sameFront) {
      const one = C.MOVES.filter(m => !'FB'.includes(C.viewFace(m[0], orient)) && matches(C.apply(state, m), orient, obs));
      if (one.length === 1) return commit(one[0]);
    }
    const holds = C.ORIENT.map((o, i) => i).filter(i => C.seen(state, i)[4] === obs[4]);
    const rotated = holds.filter(i => matches(state, i, obs)).sort((a, b) => angleBetween(b, orient) - angleBetween(a, orient));
    if (rotated.length) {
      if (sameFront) {   // same side, rolled: either the cube was tilted or the front layer was turned
        const front = [...C.FACES][(C.ORIENT[orient].front[4] / 9) | 0];
        const m = [front, front + "'", front + '2'].find(k => matches(C.apply(state, k), orient, obs));
        rollMove = m || null; preRoll = orient;
      } else rollMove = null;
      setOrient(rotated[0]); liveButtons(); return;
    }
    // turns made out of sight (for example the back layer): look for one or two moves that explain the view
    for (const depth of [1, 2]) {
      const found = new Map();
      for (const a of C.MOVES) {
        const s1 = C.apply(state, a);
        for (const b of depth === 1 ? [null] : C.MOVES) {
          if (b && b[0] === a[0]) continue;
          const s2 = b ? C.apply(s1, b) : s1;
          for (const o of holds) if (matches(s2, o, obs)) found.set(s2, { moves: b ? [a, b] : [a], o });
        }
      }
      if (found.size === 1) { const { moves, o } = [...found.values()][0]; orient = o; view.orient(o); moves.forEach(m => commit(m)); return; }
      if (found.size > 1) break;
    }
    $('sub').textContent = 'Not sure what changed. Show another side, or tap Rescan.';
  }

  // ---------- drawing ----------
  function arrows(q, move, k) {
    const f = C.viewFace(move[0], orient), ccw = move.endsWith("'"), twice = move.endsWith('2');
    const P = (c, r) => { const p = V.point(q, c, r); return [p[0] * k, p[1] * k]; };
    const size = Math.hypot(q.ux, q.uy) * k;
    const draw = pts => {
      ox.lineCap = ox.lineJoin = 'round';
      const [a, b] = pts.slice(-2), ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
      for (const [w, col] of [[size * 0.34, '#000a'], [size * 0.2, '#19f0ff']]) {
        ox.lineWidth = w; ox.strokeStyle = col; ox.beginPath();
        pts.forEach((p, i) => ox[i ? 'lineTo' : 'moveTo'](...p));
        for (const d of [2.5, -2.5]) { ox.moveTo(...b); ox.lineTo(b[0] + Math.cos(ang + d) * size * 0.5, b[1] + Math.sin(ang + d) * size * 0.5); }
        ox.stroke();
      }
    };
    const line = (a, b) => { draw([a, b]); if (twice) { const m = [(a[0] * 0.35 + b[0] * 0.65), (a[1] * 0.35 + b[1] * 0.65)]; draw([a, m]); } };
    // direction of a clockwise turn, as seen by the camera
    const L = { R: [[1, 1.3], [1, -1.3]], L: [[-1, -1.3], [-1, 1.3]], U: [[1.3, -1], [-1.3, -1]], D: [[-1.3, 1], [1.3, 1]] };
    if (L[f]) { const [a, b] = ccw ? [L[f][1], L[f][0]] : L[f]; line(P(...a), P(...b)); return; }
    let cw = !ccw; if (f === 'B') cw = !cw;               // back layer looks reversed from the front
    const pts = [], r = f === 'B' ? 1.65 : 1.05, sweep = twice ? 1.75 : 1.4;
    for (let i = 0; i <= 30; i++) { const t = -Math.PI / 2 + (cw ? 1 : -1) * sweep * Math.PI * i / 30; pts.push(P(Math.cos(t) * r, Math.sin(t) * r)); }
    ox.setLineDash(f === 'B' ? [size * 0.3, size * 0.3] : []);
    draw(pts); ox.setLineDash([]);
  }

  function drawOverlay(q, colors, now) {
    const k = overlay.width / proc.width;
    ox.clearRect(0, 0, overlay.width, overlay.height);
    const P = (c, r) => { const p = V.point(q, c, r); return [p[0] * k, p[1] * k]; };
    if (mode === 'scan' || mode === 'live') {
      for (let r = -1; r <= 1; r++) for (let c = -1; c <= 1; c++) {
        const i = (r + 1) * 3 + c + 1;
        ox.beginPath();
        [[-.43, -.43], [.43, -.43], [.43, .43], [-.43, .43]].forEach(([a, b], n) => ox[n ? 'lineTo' : 'moveTo'](...P(c + a, r + b)));
        ox.closePath();
        ox.lineWidth = overlay.width / 130;
        ox.strokeStyle = isGuide ? '#ffffffaa' : colors[i];
        ox.stroke();
        if (!isGuide) { ox.globalAlpha = mode === 'scan' ? Math.min(0.75, stable / 10 * 0.75) : 0.25; ox.fillStyle = colors[i]; ox.fill(); ox.globalAlpha = 1; }
      }
    }
    if (mode !== 'live') return;
    if (solution && at < solution.length) arrows(q, solution[at], k);      // next move to make
    else if (flash && now < flash.until) arrows(q, flash.move, k);          // the turn just seen
  }

  let lastRun = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    view.draw(now);
    if (mode === 'start' || mode === 'edit' || !video.videoWidth || now - lastRun < 90) { if (mode === 'edit') ox.clearRect(0, 0, overlay.width, overlay.height); return; }
    lastRun = now;
    const W = overlay.clientWidth, H = overlay.clientHeight, pw = 260, ph = Math.round(pw * H / W);
    if (overlay.width !== W || overlay.height !== H) { overlay.width = W; overlay.height = H; }
    proc.width = pw; proc.height = ph;
    const s = Math.max(pw / video.videoWidth, ph / video.videoHeight);       // same crop as object-fit: cover
    px.drawImage(video, (pw - video.videoWidth * s) / 2, (ph - video.videoHeight * s) / 2, video.videoWidth * s, video.videoHeight * s);
    const img = px.getImageData(0, 0, pw, ph);
    let q = V.find(img);
    if (q) {
      if (quad && Math.hypot(q.cx - quad.cx, q.cy - quad.cy) < 30) for (const key in q) q[key] = quad[key] * 0.35 + q[key] * 0.65;
      quad = q; lost = 0;
    } else if (++lost > 5) quad = null;
    isGuide = !quad;
    const u = pw * 0.19;
    const use = quad || { cx: pw / 2, cy: ph * 0.42, ux: u, uy: 0, vx: 0, vy: u };
    samples = V.sample(img, use);
    let colors, obs = null;
    if (mode === 'live') {
      obs = samples.map(c => [...C.FACES].reduce((a, f) => V.dist(c, faces[f] ? faces[f][4] : hexRgb(V.HEX[names[f]])) < V.dist(c, faces[a] ? faces[a][4] : hexRgb(V.HEX[names[a]])) ? f : a, 'U'));
      colors = obs.map(f => view.colors[f]);
      const roll = -Math.atan2(use.uy, use.ux);
      view.orient(orient, quad ? roll * (facing === 'user' ? -1 : 1) : 0);
      if (quad && !lost && now > ignoreUntil) {
        const key = obs.join('');
        obsCount = key === obsKey ? obsCount + 1 : 0; obsKey = key;
        if (obsCount === 3) observe(obs);
      }
    } else {
      colors = samples.map(c => V.HEX[V.guessName(c)]);
      const moved = !last || samples.some((c, i) => V.dist(c, last[i]) > 14);
      stable = quad && !lost && !moved ? stable + 1 : 0;
      last = samples;
      if (stable >= 10) { capture(false); stable = 0; }
    }
    drawOverlay(use, colors, now);
  }
  const hexRgb = h => [1, 3, 5].map(i => parseInt((h || '#000000').slice(i, i + 2), 16));

  async function flip() { facing = facing === 'user' ? 'environment' : 'user'; await startCamera(); if (mode === 'scan') showStep(); }

  function demo() {
    const sc = C.randomScramble(20);
    faces = {}; C.FACES.split('').forEach((f, i) => names[f] = ['white', 'red', 'green', 'yellow', 'orange', 'blue'][i]); palette();
    state = C.applyAll(C.SOLVED, sc); goLive();
  }

  const begin = async () => { if (await startCamera()) startScan(); };
  C.FACES.split('').forEach((f, i) => names[f] = ['white', 'red', 'green', 'yellow', 'orange', 'blue'][i]); palette();
  say('Live Cube', 'Made by Ron');
  buttons([['Start camera', begin, true], ['Demo', demo]]);
  requestAnimationFrame(frame);
  window.LC = { observe, demo, get: () => ({ mode, state, orient, solution, at, history }) };
})();
