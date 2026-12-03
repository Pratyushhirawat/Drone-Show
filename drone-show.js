/* Drone Show Portrait: plain JS on one <canvas>. No libraries, no network. */
(() => {
'use strict';
const TAU = Math.PI * 2, LOOP = 27;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = x => { x = clamp(x, 0, 1); return x * x * x * (x * (6 * x - 15) + 10); }; // smootherstep
const smooth = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const rnd = (a, b) => a + Math.random() * (b - a);
const $ = id => document.getElementById(id);
const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };
const cv = $('stage'), ctx = cv.getContext('2d');
const qs = new URLSearchParams(location.search);
// CHANGED: the name is no longer read from photo.js (DRONE_NAME) or localStorage.
// It only appears when the user types it (welcome box, Name button / N key) or passes ?name=... in the URL.
let name = (qs.get('name') ?? '').toUpperCase().slice(0, 24);
let W = 0, H = 0, DPR = 1, HOR = 0, skyline = null;
let A = null;        // analysis of the photo (see analyze)
let S = null;        // the built show: drones, layout
let fw = { rockets: [], sparks: [], flashes: [] };   // live fireworks
let t0 = performance.now();

/* ---------- single-stroke drone font (4x6 box, y down) ---------- */
const O_ = [[1,0],[3,0],[4,1],[4,5],[3,6],[1,6],[0,5],[0,1],[1,0]];
const P_ = [[0,6],[0,0],[3,0],[4,1],[4,2],[3,3],[0,3]];
const GL = {
A:[[[0,6],[2,0],[4,6]],[[.7,4],[3.3,4]]], B:[P_,[[3,3],[4,4],[4,5],[3,6],[0,6]]],
C:[[[4,1],[3,0],[1,0],[0,1],[0,5],[1,6],[3,6],[4,5]]], D:[[[0,0],[0,6],[2.5,6],[4,4.5],[4,1.5],[2.5,0],[0,0]]],
E:[[[4,0],[0,0],[0,6],[4,6]],[[0,3],[3,3]]], F:[[[4,0],[0,0],[0,6]],[[0,3],[3,3]]],
G:[[[4,1],[3,0],[1,0],[0,1],[0,5],[1,6],[3,6],[4,5],[4,3.5],[2.5,3.5]]], H:[[[0,0],[0,6]],[[4,0],[4,6]],[[0,3],[4,3]]],
I:[[[1,0],[3,0]],[[2,0],[2,6]],[[1,6],[3,6]]], J:[[[4,0],[4,5],[3,6],[1,6],[0,5]]],
K:[[[0,0],[0,6]],[[4,0],[0,3.5]],[[1.3,2.6],[4,6]]], L:[[[0,0],[0,6],[4,6]]], M:[[[0,6],[0,0],[2,3],[4,0],[4,6]]],
N:[[[0,6],[0,0],[4,6],[4,0]]], O:[O_], P:[P_], Q:[O_,[[2.5,4.5],[4,6]]], R:[P_,[[2,3],[4,6]]],
S:[[[4,1],[3,0],[1,0],[0,1],[0,2],[1,3],[3,3],[4,4],[4,5],[3,6],[1,6],[0,5]]], T:[[[0,0],[4,0]],[[2,0],[2,6]]],
U:[[[0,0],[0,5],[1,6],[3,6],[4,5],[4,0]]], V:[[[0,0],[2,6],[4,0]]], W:[[[0,0],[1,6],[2,3],[3,6],[4,0]]],
X:[[[0,0],[4,6]],[[4,0],[0,6]]], Y:[[[0,0],[2,3],[4,0]],[[2,3],[2,6]]], Z:[[[0,0],[4,0],[0,6],[4,6]]],
'0':[O_], '1':[[[1,1],[2,0],[2,6]],[[1,6],[3,6]]], '2':[[[0,1],[1,0],[3,0],[4,1],[4,2],[0,6],[4,6]]],
'3':[[[0,1],[1,0],[3,0],[4,1],[4,2],[3,3],[1.5,3]],[[3,3],[4,4],[4,5],[3,6],[1,6],[0,5]]], '4':[[[3,6],[3,0],[0,4],[4,4]]],
'5':[[[4,0],[0,0],[0,3],[3,3],[4,4],[4,5],[3,6],[0,6]]], '6':[[[4,.5],[3,0],[1,0],[0,1],[0,5],[1,6],[3,6],[4,5],[4,4],[3,3],[0,3]]],
'7':[[[0,0],[4,0],[1.5,6]]], '8':[[[1,3],[0,2],[0,1],[1,0],[3,0],[4,1],[4,2],[3,3],[1,3],[0,4],[0,5],[1,6],[3,6],[4,5],[4,4],[3,3]]],
'9':[[[4,3],[1,3],[0,2],[0,1],[1,0],[3,0],[4,1],[4,5],[3,6],[1,6]]], '-':[[[1,3],[3,3]]], '!':[[[2,0],[2,4.2]],[[2,6],[2,6]]],
'.':[[[2,6],[2,6]]], '♥':[[[2,6],[0,3],[0,1],[1,0],[2,1],[3,0],[4,1],[4,3],[2,6]]], ' ':[]
};

/* ---------- small helpers ---------- */
function pct(arr, p) { if (!arr.length) return 0; const s = Float32Array.from(arr).sort(); return s[clamp(Math.floor(p * (s.length - 1)), 0, s.length - 1)]; }
// connected pieces (4-neighbour) of a 0/1 mask, only pieces with at least minSize pixels
function components(mask, AW, AH, minSize) {
  const seen = new Uint8Array(mask.length), out = [];
  for (let s = 0; s < mask.length; s++) {
    if (!mask[s] || seen[s]) continue;
    const pix = [], st = [s]; seen[s] = 1;
    while (st.length) {
      const i = st.pop(); pix.push(i); const x = i % AW, y = (i / AW) | 0;
      if (x > 0 && mask[i - 1] && !seen[i - 1]) { seen[i - 1] = 1; st.push(i - 1); }
      if (x < AW - 1 && mask[i + 1] && !seen[i + 1]) { seen[i + 1] = 1; st.push(i + 1); }
      if (y > 0 && mask[i - AW] && !seen[i - AW]) { seen[i - AW] = 1; st.push(i - AW); }
      if (y < AH - 1 && mask[i + AW] && !seen[i + AW]) { seen[i + AW] = 1; st.push(i + AW); }
    }
    if (pix.length >= minSize) out.push(pix);
  }
  return out;
}

/* ---------- 2. reading any photo ---------- */
function analyze(img, sx, sy, sw, sh, depth) {
  const AW = 360, AH = Math.max(8, Math.round(AW * sh / sw)), n = AW * AH;
  const c = document.createElement('canvas'); c.width = AW; c.height = AH;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, sx, sy, sw, sh, 0, 0, AW, AH);
  const px = g.getImageData(0, 0, AW, AH).data;           // throws if the image is tainted
  const R = new Float32Array(n), G = new Float32Array(n), B = new Float32Array(n), Y = new Float32Array(n), AL = new Uint8Array(n);
  for (let i = 0; i < n; i++) { R[i] = px[i*4]; G[i] = px[i*4+1]; B[i] = px[i*4+2]; AL[i] = px[i*4+3]; Y[i] = .299*R[i] + .587*G[i] + .114*B[i]; }

  // a) background colours: top 3 rows + outer 3 columns of the upper 62%, k-means k=4
  const samp = [], rows = Math.floor(AH * .62);
  for (let x = 0; x < AW; x++) for (let y = 0; y < 3; y++) samp.push(y * AW + x);
  for (let y = 3; y < rows; y++) for (let k = 0; k < 3; k++) samp.push(y * AW + k, y * AW + AW - 1 - k);
  samp.sort((a, b) => Y[a] - Y[b]);
  let cen = [0, 1, 2, 3].map(k => { const s = samp[Math.floor((k + .5) / 4 * samp.length)]; return [R[s], G[s], B[s]]; });
  const lab = new Uint8Array(samp.length);
  for (let it = 0; it < 10; it++) {
    const sum = cen.map(() => [0, 0, 0, 0]);
    samp.forEach((s, j) => {
      let best = 0, bd = 1e9;
      cen.forEach((m, k) => { const d = (R[s]-m[0])**2 + (G[s]-m[1])**2 + (B[s]-m[2])**2; if (d < bd) { bd = d; best = k; } });
      lab[j] = best; const a = sum[best]; a[0] += R[s]; a[1] += G[s]; a[2] += B[s]; a[3]++;
    });
    cen = cen.map((m, k) => sum[k][3] ? [sum[k][0]/sum[k][3], sum[k][1]/sum[k][3], sum[k][2]/sum[k][3]] : m);
  }
  const cnt = [0, 0, 0, 0]; lab.forEach(l => cnt[l]++);
  let bgc = cen.filter((m, k) => cnt[k] >= .1 * samp.length); if (!bgc.length) bgc = [cen[0]];
  const bd = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    if (AL[i] < 128) { bd[i] = 0; continue; }
    let m = 1e9; for (const b of bgc) m = Math.min(m, Math.hypot(R[i]-b[0], G[i]-b[1], B[i]-b[2])); bd[i] = m;
  }
  const spread = pct(samp.map(s => bd[s]), .85), tol = clamp(spread * 1.6 + 16, 24, 72);

  // flood fill the background from the borders; returns the subject mask or null ("can't separate")
  function separate(prot) {
    const bg = new Uint8Array(n), st = [];
    const push = i => { if (bg[i] || bd[i] >= tol) return; if (prot && prot(i % AW, (i / AW) | 0)) return; bg[i] = 1; st.push(i); };
    for (let x = 0; x < AW; x++) { push(x); push((AH-1)*AW + x); }
    for (let y = 0; y < AH; y++) { push(y*AW); push(y*AW + AW-1); }
    while (st.length) { const i = st.pop(), x = i % AW, y = (i / AW) | 0;
      if (x > 0) push(i-1); if (x < AW-1) push(i+1); if (y > 0) push(i-AW); if (y < AH-1) push(i+AW); }
    const m = new Uint8Array(n); for (let i = 0; i < n; i++) m[i] = bg[i] ? 0 : 1;
    const comps = components(m, AW, AH, 1); if (!comps.length) return null;
    comps.sort((a, b) => b.length - a.length);
    const f = comps[0].length / n; if (f < .05 || f > .92) return null;
    const out = new Uint8Array(n); comps[0].forEach(i => out[i] = 1); return out;
  }

  // b) face finding with a YCbCr skin test
  function findFace(sub) {
    let top = AH, bot = 0, sumCh = 0, cnt = 0;
    for (let i = 0; i < n; i++) if (sub[i]) { const y = (i / AW) | 0; top = Math.min(top, y); bot = Math.max(bot, y); sumCh += Math.max(R[i],G[i],B[i]) - Math.min(R[i],G[i],B[i]); cnt++; }
    if (!cnt) return null;
    const sk = new Uint8Array(n), gray = sumCh / cnt < 16;
    if (!gray) {
      const ys = [];
      for (let i = 0; i < n; i++) if (sub[i]) {
        const cb = 128 - .1687*R[i] - .3313*G[i] + .5*B[i], cr = 128 + .5*R[i] - .4187*G[i] - .0813*B[i];
        if (Y[i] > 30 && cr > 136 && cr < 178 && cb > 80 && cb < 132 && R[i] > B[i]) { sk[i] = 1; ys.push(Y[i]); }
      }
      const thr = .55 * pct(ys, .9); for (let i = 0; i < n; i++) if (sk[i] && Y[i] <= thr) sk[i] = 0;
    } else {
      const lim = top + .7 * (bot - top), ys = [];
      for (let i = 0; i < n; i++) if (sub[i] && (i / AW) < lim) ys.push(Y[i]);
      const thr = pct(ys, .62); for (let i = 0; i < n; i++) if (sub[i] && (i / AW) < lim && Y[i] > thr) sk[i] = 1;
    }
    let best = null, bs = 0;
    for (const pix of components(sk, AW, AH, Math.max(30, .0004 * n))) {
      let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1;
      for (const i of pix) { const x = i % AW, y = (i / AW) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      const bw = x1 - x0 + 1, bh = y1 - y0 + 1, asp = bh / bw, fill = pix.length / (bw * bh);
      const shape = (asp >= .7 && asp <= 3 ? 1 : .35) * (fill > .4 ? 1 : fill > .25 ? .6 : .3);
      const edge = x0 === 0 || y0 === 0 || x1 === AW-1 || y1 === AH-1;
      const central = 1 - .6 * Math.abs((x0 + x1) / 2 - AW / 2) / (AW / 2), topc = 1 - .5 * (y0 - top) / Math.max(1, bot - top);
      const sc = Math.sqrt(pix.length) * shape * (edge ? .12 : 1) * (pix.length > .25 * n ? .1 : 1) * central * topc;
      if (sc > bs) { bs = sc; best = { pix, y0, y1 }; }
    }
    if (!best) return null;
    // size the face from the top 45% of the blob's rows (before neck / shoulders)
    const lim = best.y0 + .6 * (best.y1 - best.y0 + 1), rw = {};
    for (const i of best.pix) { const y = (i / AW) | 0; if (y > lim) continue; const x = i % AW; const r = rw[y] || (rw[y] = { c: 0, a: 1e9, b: -1 }); r.c++; r.a = Math.min(r.a, x); r.b = Math.max(r.b, x); }
    const rr = Object.values(rw); if (!rr.length) return null;
    const fwid = pct(rr.map(r => r.c), .95), cx = rr.reduce((s, r) => s + (r.a + r.b) / 2, 0) / rr.length;
    const fh = 1.32 * fwid, ftop = best.y0 - .08 * fwid;
    return { cx, cy: ftop + fh / 2, fw: fwid, fh, found: true };
  }

  let sub = separate(((x, y) => { const dx = (x - .5*AW) / (.13*AW), dy = (y - .42*AH) / (.18*AH); return dx*dx + dy*dy < 1; }));
  // The first pass only has to locate the person; if the guess at the subject is small (busy background), look at the whole frame
  const subFrac = sub ? sub.reduce((s, v) => s + v, 0) / n : 0;
  let face = findFace(subFrac < .3 ? new Uint8Array(n).fill(1) : (sub || new Uint8Array(n).fill(1))) || { cx: .5*AW, cy: .38*AH, fw: .28*AW, fh: .37*AW, found: false };

  // c) small person (full body / group): crop the original around the face and redo once
  if (depth === 0 && face.found && face.fh < .24*AH && face.fw < .26*AW) {
    const k = sw / AW, x0 = clamp(face.cx - 1.8*face.fw, 0, AW-8), y0 = clamp(face.cy - face.fh/2 - .75*face.fh, 0, AH-8);
    const w = Math.min(3.6*face.fw, AW - x0), h = Math.min(3.3*face.fh, AH - y0);
    return analyze(img, sx + x0*k, sy + y0*k, w*k, h*k, 1);
  }
  face.rx = face.fw / 2 * 1.06; face.ry = face.fh / 2 * 1.06;
  const inFace = (x, y) => { const dx = (x - face.cx) / face.rx, dy = (y - face.cy) / face.ry; return dx*dx + dy*dy < 1; };
  sub = separate((x, y) => { const dx = (x - face.cx) / (face.rx*1.2), dy = (y - face.cy) / (face.ry*1.2); return dx*dx + dy*dy < 1; });
  // a subject that misses the face or is tiny means the background removal leaked: treat as "can't separate"
  if (sub) { const fi = clamp(Math.round(face.cy), 0, AH-1) * AW + clamp(Math.round(face.cx), 0, AW-1);
    if (!sub[fi] || sub.reduce((s, v) => s + v, 0) / n < .15) sub = null; }
  let fallback = false;
  if (!sub) { fallback = true; // can't separate: soft head-and-shoulders oval
    sub = new Uint8Array(n);
    for (let y = 0; y < AH; y++) for (let x = 0; x < AW; x++) { const dx = (x - face.cx) / (face.fw*1.6), dy = (y - (face.cy + face.fh*.9)) / (face.fh*1.9); if (dx*dx + dy*dy < 1) sub[y*AW + x] = 1; }
  }

  // d) exposure: stretch 2%..98.5% to 0..1, then gamma so the face's 60th percentile = 0.66
  const ys = []; for (let i = 0; i < n; i++) if (sub[i]) ys.push(Y[i] / 255);
  const lo = pct(ys, .02), hi = Math.max(lo + .05, pct(ys, .985));
  const st = i => clamp((Y[i] / 255 - lo) / (hi - lo), 0, 1);
  const fy = []; for (let i = 0; i < n; i++) if (sub[i] && inFace(i % AW, (i / AW) | 0)) fy.push(st(i));
  const m60 = pct(fy, .6), gam = m60 > .01 && m60 < .99 ? Math.log(.66) / Math.log(m60) : 1;
  const L = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    if (sub[i]) { const f = Math.min(8, Math.pow(st(i), gam) / Math.max(Y[i] / 255, .004)); R[i] = Math.min(255, R[i]*f); G[i] = Math.min(255, G[i]*f); B[i] = Math.min(255, B[i]*f); }
    L[i] = (.299*R[i] + .587*G[i] + .114*B[i]) / 255;
  }
  // e) skin map from the face's average colour (centre half of the oval)
  let ar = 0, ag = 0, ab = 0, al = 0, ac = 0;
  for (let y = 0; y < AH; y++) for (let x = 0; x < AW; x++) { const i = y*AW + x;
    if (sub[i] && Math.abs(x - face.cx) < face.rx/2 && Math.abs(y - face.cy) < face.ry/2) { ar += R[i]; ag += G[i]; ab += B[i]; al += L[i]; ac++; } }
  ac = Math.max(ac, 1); ar /= ac; ag /= ac; ab /= ac; al /= ac;
  const faceL = Math.max(.3, al), skin = new Uint8Array(n);
  for (let i = 0; i < n; i++) { const x = i % AW, y = (i / AW) | 0, ex = (x - face.cx) / (face.rx*1.7), ey = (y - (face.cy + face.ry*.5)) / (face.ry*2);   // skin only near the face, not on look-alike walls
    if (sub[i] && ex*ex + ey*ey < 1 && Math.hypot(R[i]-ar, G[i]-ag, B[i]-ab) < 62 && L[i] > .6 * al) skin[i] = 1; }
  // f) bust: straight photo bottom becomes a gentle curve with rounded shoulders
  const bust = new Uint8Array(n);
  for (let y = 0; y < AH; y++) for (let x = 0; x < AW; x++) { const i = y*AW + x, dx = (x - face.cx) / (AW / 2);
    if (sub[i] && y < AH*.985 - AH*.06*dx*dx) bust[i] = 1; }
  return { fallback, AW, AH, n, R, G, B, L, sub, skin, bust, face, inFace, faceL, skinCol: [ar, ag, ab] };
}

/* ---------- 1. the scene: sky + skyline ---------- */
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function buildSkyline() {
  const c = document.createElement('canvas'); c.width = W * DPR; c.height = H * DPR;
  const g = c.getContext('2d'); g.scale(DPR, DPR);
  const r = mulberry(7), k = clamp(W / 1100, .45, 1);
  const gl = g.createLinearGradient(0, H*.8, 0, HOR); gl.addColorStop(0, 'rgba(70,35,90,0)'); gl.addColorStop(1, 'rgba(90,45,80,0.45)');
  g.fillStyle = gl; g.fillRect(0, H*.8, W, HOR - H*.8);
  for (let x = 0; x < W;) {
    const w = (18 + r()*55) * k, h = H * (.03 + r()*r() * (W > H ? .10 : .07));
    g.fillStyle = '#030306'; g.fillRect(x, HOR - h, w + .5, h);
    if (r() < .12) g.fillRect(x + w/2 - 1, HOR - h - H*.025, 2, H*.025);
    for (let wx = x + 2; wx < x + w - 4; wx += 6) for (let wy = HOR - h + 3; wy < HOR - 4; wy += 7)
      if (r() < .06) { g.fillStyle = `rgba(255,${190 + r()*50 | 0},120,${.25 + r()*.35})`; g.fillRect(wx, wy, 2, 2); }
    x += w;
  }
  g.fillStyle = '#000'; g.fillRect(0, HOR, W, H - HOR);
  return c;
}
function drawSky(c) {
  const g = c.createLinearGradient(0, 0, 0, HOR); g.addColorStop(0, '#010207'); g.addColorStop(1, '#0a0b1a');
  c.fillStyle = g; c.fillRect(0, 0, W, H);
}

/* ---------- 3-4. layout and the drones ---------- */
function nameDrones(text, cx, y0, textH) {
  const out = []; if (!text || !textH) return out;
  const chars = [...text].filter(ch => GL[ch]), n = chars.length; if (!n) return out;
  let u = textH / 6; const total = n * 4 + (n - 1) * 1.6; if (total * u > .82 * W) u = .82 * W / total;
  const step = .78 * u, x0 = cx - total * u / 2, yy = y0 + (textH - 6 * u) / 2;
  chars.forEach((ch, ci) => {
    const ox = x0 + ci * 5.6 * u;
    for (const line of GL[ch]) {
      const pts = line.map(p => [ox + p[0]*u, yy + p[1]*u]);
      const put = (x, y) => { if (!out.some(o => Math.hypot(o.x - x, o.y - y) < .7*step)) out.push({ x, y, name: true }); };
      put(pts[0][0], pts[0][1]); let carry = 0;
      for (let i = 1; i < pts.length; i++) {
        const [ax, ay] = pts[i-1], [bx, by] = pts[i], len = Math.hypot(bx-ax, by-ay);
        let d = step - carry; while (d <= len) { put(lerp(ax, bx, d/len), lerp(ay, by, d/len)); d += step; } carry = len - (d - step);
      }
      const e = pts[pts.length-1]; if (carry > .35*step) put(e[0], e[1]);
    }
  });
  return out;
}
const tint = (r, g, b) => { let c = [r*1.35+30, g*1.35+20, b*1.35+25]; const m = (c[0]+c[1]+c[2]) / 3;
  c = c.map(v => Math.max(0, m + (v - m) * 1.45)); const mx = Math.max(...c, 1); return c.map(v => v * 255 / mx); };

function build() {
  S = { drones: [], sp: 6, R: 1.4 };
  const c = [];
  if (A) {
    const { AW, AH, n, R, G, B, L, sub, skin, bust, face, inFace, faceL } = A;
    const textH = name ? Math.min(H*.06, W*.1) : 0, gap = name ? H*.02 : 0;
    const room = HOR - H * (W > H ? .14 : .11), sc = Math.min(W*.9 / AW, (room - textH - gap) / AH);
    const pw = AW * sc, ph = AH * sc, spare = room - ph - gap - textH;
    const oy = Math.max(H*.025, W > H ? spare - H*.04 : spare * .45), ox = (W - pw) / 2;
    // integral images for fast patch averages
    const IW = AW + 1, mk = f => { const I = new Float64Array(IW * (AH+1)); for (let y = 0; y < AH; y++) { let row = 0; for (let x = 0; x < AW; x++) { row += f(y*AW + x); I[(y+1)*IW + x+1] = I[y*IW + x+1] + row; } } return I; };
    const dark = i => bust[i] && L[i] < faceL*.38 ? 1 : 0;
    const white = i => L[i] > A.faceL*1.0 && Math.max(R[i],G[i],B[i]) - Math.min(R[i],G[i],B[i]) < 50 ? 1 : 0;
    const IR = mk(i => R[i]), IG = mk(i => G[i]), IB = mk(i => B[i]), IL = mk(i => L[i]), IS = mk(i => skin[i]), ID = mk(dark), IWh = mk(white);
    const box = (I, x, y, r) => { const x0 = clamp(Math.round(x - r), 0, AW-1), x1 = clamp(Math.round(x + r) + 1, 1, AW), y0 = clamp(Math.round(y - r), 0, AH-1), y1 = clamp(Math.round(y + r) + 1, 1, AH);
      return [I[y1*IW + x1] - I[y0*IW + x1] - I[y1*IW + x0] + I[y0*IW + x0], (x1-x0)*(y1-y0)]; };
    let skinArea = 0; for (let i = 0; i < n; i++) if (bust[i] && (skin[i] || inFace(i % AW, (i / AW) | 0))) skinArea++;
    const sp = Math.max(5, Math.sqrt(skinArea * sc*sc / (2400 * .62 * clamp(pw / 900, .6, 1))));
    const rad = Math.max(1, Math.round(sp / sc * .4)), Rd = Math.max(1.4, sp * .2);
    S.sp = sp; S.R = Rd;
    const hash = new Map(), key = (i, j) => i * 100003 + j;
    const near = (x, y, md) => { const i = Math.floor(x / sp), j = Math.floor(y / sp);
      for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) { const l = hash.get(key(i+a, j+b)); if (l) for (const q of l) if ((q.x-x)**2 + (q.y-y)**2 < md*md) return true; } return false; };
    const D = [];
    const add = o => { D.push(o); const k = key(Math.floor(o.x / sp), Math.floor(o.y / sp)); (hash.get(k) || hash.set(k, []).get(k)).push(o); };
    const patch = (x, y) => { const [r, a] = box(IR, x, y, rad), [g] = box(IG, x, y, rad), [b] = box(IB, x, y, rad), [l] = box(IL, x, y, rad), [s] = box(IS, x, y, rad), [d] = box(ID, x, y, rad), [w] = box(IWh, x, y, rad);
      return { r: r/a, g: g/a, b: b/a, L: l/a, skinF: s/a, darkF: d/a, whiteF: w/a }; };
    const inBust = (x, y) => { const xi = Math.round(x), yi = Math.round(y); return xi >= 0 && yi >= 0 && xi < AW && yi < AH && bust[yi*AW + xi]; };
    const fTop = face.cy - face.fh/2, fBot = face.cy + face.fh/2;
    const faceCol = (p, lineStyle) => { let q = tint(p.r, p.g, p.b);
      if (lineStyle) return q.map(v => v*.62 + 255*.3);
      const v = Math.min(1, .5 + .7 * Math.pow(p.L, .9)); return q.map(x => x * v); };
    const mkDrone = (x, y, p, kind) => { const col = faceCol(p, kind === 'line'); return { x: x*sc, y: y*sc, col, kind, ry: y, hair: false, eye: false, lid: false }; };
    // 1) silhouette along the real edge against the background
    const edge = []; let mx = 0, my = 0, mc = 0;
    for (let y = 0; y < AH; y++) for (let x = 0; x < AW; x++) { const i = y*AW + x; if (!sub[i]) continue; mx += x; my += y; mc++;
      if (bust[i] && ((x > 0 && !sub[i-1]) || (x < AW-1 && !sub[i+1]) || (y > 0 && !sub[i-AW]) || (y < AH-1 && !sub[i+AW]))) edge.push([x, y]); }
    mx /= Math.max(mc, 1); my /= Math.max(mc, 1);
    edge.sort((a, b) => Math.atan2(a[1]-my, a[0]-mx) - Math.atan2(b[1]-my, b[0]-mx));
    for (const [x, y] of (A.fallback ? [] : edge)) { if (near(x*sc, y*sc, .92*sp)) continue;
      const dx = mx - x, dy = my - y, dl = Math.hypot(dx, dy) || 1, ix = x + dx/dl*2.2*rad, iy = y + dy/dl*2.2*rad;
      const p = patch(ix, iy); add(mkDrone(x, y, p, p.skinF > .5 ? 'skin' : 'line')); }
    // 2) skin fill on a clean hex grid, with gaps drawing eyes, brows, nostrils, smile
    const rs = sp * .866 / sc, cs = sp / sc, eyeTop = fTop + .12*face.fh, eyeBot = fTop + .5*face.fh;
    for (let row = 0, y = 0; y < AH*.985; row++, y = row * rs) for (let x = (row & 1) ? cs/2 : 0; x < AW; x += cs) {
      if (!inBust(x, y)) continue;
      const fc = inFace(x, y), p = patch(x, y);
      if (!(fc || p.skinF > .5)) continue;
      if (fc) {
        const mxc = Math.max(p.r, p.g, p.b), mnc = Math.min(p.r, p.g, p.b), sat = mxc ? (mxc - mnc) / mxc : 0;
        let h = 0; if (mxc > mnc) { const dl = mxc - mnc; h = mxc === p.r ? ((p.g - p.b) / dl + 6) % 6 : mxc === p.g ? (p.b - p.r) / dl + 2 : (p.r - p.g) / dl + 4; h *= 60; }
        const lips = (h < 15 || h > 335) && sat > .3;
        const [ls, la] = box(IL, x, y, 8), isDark = p.darkF > .3 || (p.L < .8 * ls / la && !lips) || p.L < faceL * .6;
        if (isDark) { if (y > eyeTop && y < eyeBot && p.darkF > .3 && !near(x*sc, y*sc, .62*sp)) { const o = mkDrone(x, y, { r: A.skinCol[0], g: A.skinCol[1], b: A.skinCol[2], L: faceL }, 'skin'); o.lid = true; add(o); } continue; }
      }
      if (near(x*sc, y*sc, .62*sp)) continue;
      const o = mkDrone(x, y, p, 'skin'); if (fc && y > eyeTop && y < eyeBot && p.darkF > .08 && p.whiteF > .1) o.eye = true; add(o);
    }
    // 3) hair and clothes as lines: strongest brightness gradients, strongest first
    const bl = new Float32Array(n);
    for (let y = 1; y < AH-1; y++) for (let x = 1; x < AW-1; x++) { let s = 0; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) s += L[(y+a)*AW + x+b]; bl[y*AW + x] = s / 9; }
    const cand = []; 
    for (let y = 2; y < AH-2; y++) for (let x = 2; x < AW-2; x++) { const i = y*AW + x; if (!bust[i] || skin[i] || inFace(x, y) || !bust[i-2] || !bust[i+2] || !bust[i-2*AW] || !bust[i+2*AW]) continue;   // skip the mask's own border: no ring
      cand.push([i, Math.hypot(bl[i+1] - bl[i-1], bl[i+AW] - bl[i-AW])]); }
    const thr = pct(cand.map(c => c[1]), .62); const strong = cand.filter(c => c[1] >= thr).sort((a, b) => b[1] - a[1]);
    for (const [i] of strong) { const x = i % AW, y = (i / AW) | 0; if (near(x*sc, y*sc, .98*sp)) continue;
      const p = patch(x, y), o = mkDrone(x, y, p, 'line');
      if (p.L < .55) { const dx = (x - face.cx) / face.rx, dy = (y - face.cy) / face.ry, out = Math.hypot(dx, dy);
        o.hair = clamp((y - 0) / (face.cy + face.fh), 0, 1) * smooth((out - 1) / .5); }
      add(o); }
    for (const o of D) { o.fa = .12 + .88 * smooth((AH*.985 - o.ry) / (AH*.2)); o.x += ox; o.y += oy; o.side = o.x < ox + face.cx*sc ? -1 : 1; o.ry = 0; c.push(o); }
    S.ox = ox; S.oy = oy; S.pw = pw; S.ph = ph; S.sc = sc;
    S.piv = [ox + face.cx*sc, oy + fBot*sc];
    S.faceC = [ox + face.cx*sc, oy + face.cy*sc]; S.faceR = [face.rx*sc, face.ry*sc];
    S.skinCol = A.skinCol.map(v => v * 1);
    for (const o of nameDrones(name, W/2, oy + ph + gap, textH)) { o.col = [255, 196, 140]; o.fa = 1; o.kind = 'name'; c.push(o); }
    S.blockH = ph + gap + textH; S.blockC = [W/2, oy + .47 * S.blockH];
  }
  const N = c.length; S.drones = c;
  for (const o of c) { o.css = `rgb(${o.col.map(v => v | 0)})`; o.css2 = `rgb(${o.col.map(v => (v*.3 + 255*.7) | 0)})`; o.d = Math.random() * .22; }
  if (!N) return;
  // launch spots behind the skyline, sorted left to right by target x (10 rows)
  const byX = [...c].sort((a, b) => a.x - b.x), cols = Math.ceil(N / 10);
  byX.forEach((o, i) => { o.lx = .06*W + Math.floor(i / 10) / cols * .88*W; o.ly = .975*H + (i % 10) * .0016*H; });
  // Fibonacci globe: pair drones and sphere points by where they sit in the picture
  const sph = []; for (let i = 0; i < N; i++) { const y = -1 + 2*(i + .5) / N, r = Math.sqrt(1 - y*y), ph = i * 2.399963; sph.push({ gx: r*Math.cos(ph), gy: y, gz: r*Math.sin(ph) }); }
  const dy = [...c].sort((a, b) => a.y - b.y), bands = Math.max(1, Math.round(Math.sqrt(N) / 1.4)), bs = Math.ceil(N / bands);
  for (let b = 0; b < bands; b++) { const da = dy.slice(b*bs, (b+1)*bs).sort((p, q) => p.x - q.x), sa = sph.slice(b*bs, (b+1)*bs).sort((p, q) => p.gx - q.gx);
    da.forEach((o, i) => Object.assign(o, sa[i])); }
  S.gR = .4 * Math.min(S.pw, S.blockH);
}

/* ---------- 5. the show ---------- */
function blinkAmount(t) { const T = t % 15.5; let b = 0;
  for (const s of [1.2, 5.1, 5.45, 9.6, 13.4]) { const u = (T - s) / .26; if (u > 0 && u < 1) b = Math.max(b, Math.pow(Math.sin(Math.PI * u), .7)); } return b; }
function drawDrones(c, t) {
  if (!S || !S.drones.length) return;
  const rot = TAU * (sstep((t - 1.5) / 6.5) + sstep((t - 19.6) / 6.5)), cr = Math.cos(rot), sr = Math.sin(rot);
  const bl = blinkAmount(t), br = 1 + .007 * Math.sin(TAU * t / 4.8), lift = -.003 * S.ph * Math.sin(TAU * t / 4.8);
  const fade = t > 26 ? 1 - smooth(t - 26) : 1;
  for (const o of S.drones) {
    const Q = (a, b) => sstep(((t - a) / (b - a) - o.d) / (1 - o.d));
    // globe position at this time
    const x3 = o.gx*cr + o.gz*sr, z3 = -o.gx*sr + o.gz*cr, pr = 1 / (1.6 - z3*.5);
    const gx = S.blockC[0] + x3 * S.gR * pr * 1.25, gy = S.blockC[1] + o.gy * S.gR * pr * 1.25, gb = .35 + .65 * (z3 + 1) / 2;
    // portrait position, alive: breathing + hair sway
    let px = S.piv[0] + (o.x - S.piv[0]) * br, py = S.piv[1] + (o.y - S.piv[1]) * br + lift, pa = o.fa;
    if (o.hair) { const w = o.hair, yy = o.y;
      px += w * (3.4 * Math.sin(1.1*t - yy*.011) + Math.sin(2.3*t + yy*.03)) + w * o.side * 1.1 * Math.sin(.55*t - yy*.0055);
      py += w * .6 * Math.sin(1.1*t - yy*.011 + 1.3); }
    let x, y, a;
    if (t < 1.2) { x = o.lx; y = o.ly; a = .5 * sstep((t - o.d*2.5) / .5); }
    else if (t < 4) { const q = Q(1.2, 4); x = lerp(o.lx, gx, q); y = lerp(o.ly, gy, q); a = lerp(.5, gb, q); }
    else if (t < 4.8) { x = gx; y = gy; a = gb; }
    else if (t < 8.3) { const q = Q(4.8, 8.3); x = lerp(gx, px, q); y = lerp(gy, py, q); a = lerp(gb, pa, q); }
    else if (t < 19.3) { x = px; y = py; a = pa; }
    else if (t < 22.8) { const q = Q(19.3, 22.8); x = lerp(px, gx, q); y = lerp(py, gy, q); a = lerp(pa, gb, q); }
    else if (t < 26.2) { const q = Q(22.8, 26.2); x = lerp(gx, o.lx, q); y = lerp(gy, o.ly, q); a = lerp(gb, .5, q); }
    else { x = o.lx; y = o.ly; a = .5; }
    a *= fade;
    let css = o.css, css2 = o.css2;
    if (bl > 0 && t >= 8.3 && t < 19.3) {
      if (o.lid) a *= bl; else if (o.eye) { const s = S.skinCol, k = bl, m = (v, w) => (lerp(v, w, k) | 0);
        css = `rgb(${m(o.col[0], s[0])},${m(o.col[1], s[1])},${m(o.col[2], s[2])})`; css2 = css; }
    } else if (o.lid) a = 0;
    if (a < .01) continue;
    c.globalAlpha = Math.min(1, a);
    c.fillStyle = css; c.beginPath(); c.arc(x, y, S.R, 0, TAU); c.fill();
    c.fillStyle = css2; c.beginPath(); c.arc(x, y, S.R * .58, 0, TAU); c.fill();
  }
  c.globalAlpha = 1;
}

/* ---------- 6. fireworks ---------- */
const PAL = [[0,30],[45,55],[120,160],[190,210],[280,320],[330,350]];
function portraitBox() { if (!S || !S.pw) return null; const pad = .1 * Math.min(W, H); return [S.ox - pad, S.oy - pad, S.ox + S.pw + pad, S.oy + S.blockH + pad]; }
function launch(f, silent) {
  const box = portraitBox(); let x, y;
  for (let k = 0; k < 30; k++) { x = rnd(.04, .96) * W; y = rnd(.08, .8) * HOR; if (!box || x < box[0] || x > box[2] || y < box[1] || y > box[3]) break; }
  const T = rnd(.9, 1.5); f.rockets.push({ x0: x + rnd(-.1, .1)*W, y0: HOR, x1: x, y1: y, T, age: 0 });
  if (!silent) soundLaunch(x, T);
}
function burst(f, x, y, silent, willowChance) {
  const n = rnd(110, 190) | 0, base = Math.min(W, H) * rnd(.2, .32), pal = PAL[Math.random() * PAL.length | 0], hue = rnd(pal[0], pal[1]);
  const willowBurst = Math.random() < (willowChance ?? .18);
  for (let i = 0; i < n; i++) {
    const ring = Math.random() < .3, willow = willowBurst || Math.random() < .18 * (willowBurst ? 0 : 1), a = rnd(0, TAU), sp = ring ? base : base * rnd(.2, 1);
    f.sparks.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0, max: willow ? rnd(2.6, 3.6) : rnd(1.3, 2.2), drag: willow ? 1.6 : 1.1,
      col: willow ? 'rgb(255,200,120)' : `hsl(${hue + rnd(-8, 8)},100%,64%)` });
  }
  f.flashes.push({ x, y, age: 0, col: `hsl(${hue},100%,64%)` });
  if (!silent) soundBurst(x, y, willowBurst);
}
function stepFw(f, dt, t) {
  for (const r of f.rockets) { r.age += dt; if (r.age >= r.T) { r.done = true; burst(f, r.x1, r.y1, f.silent); } }
  f.rockets = f.rockets.filter(r => !r.done);
  for (const s of f.sparks) { s.life += dt; const k = Math.exp(-s.drag * dt); s.vx *= k; s.vy = s.vy * k + H * .09 * dt; s.x += s.vx * dt; s.y += s.vy * dt; }
  f.sparks = f.sparks.filter(s => s.life < s.max);
  for (const q of f.flashes) q.age += dt; f.flashes = f.flashes.filter(q => q.age < .6);
}
function drawFw(c, f, t, faceClip) {
  c.save();
  if (faceClip && S && S.faceC) { c.beginPath(); c.rect(0, 0, W, H); c.ellipse(S.faceC[0], S.faceC[1], S.faceR[0]*1.5, S.faceR[1]*1.4, 0, 0, TAU, true); c.clip('evenodd'); }
  c.globalCompositeOperation = 'lighter';
  for (const q of f.flashes) { const R = .32 * Math.min(W, H), g = c.createRadialGradient(q.x, q.y, 0, q.x, q.y, R);
    g.addColorStop(0, q.col); g.addColorStop(1, 'rgba(0,0,0,0)'); c.globalAlpha = .22 * (1 - q.age / .6); c.fillStyle = g; c.fillRect(q.x - R, q.y - R, 2*R, 2*R); }
  c.lineWidth = 1.8; c.lineCap = 'round'; c.strokeStyle = 'rgba(255,220,180,0.8)'; c.globalAlpha = 1;
  for (const r of f.rockets) { const e = u => 1 - (1 - u) ** 2, u = r.age / r.T, u2 = Math.max(0, u - .06);
    c.beginPath(); c.moveTo(lerp(r.x0, r.x1, e(u2)), lerp(r.y0, r.y1, e(u2))); c.lineTo(lerp(r.x0, r.x1, e(u)), lerp(r.y0, r.y1, e(u))); c.stroke(); }
  for (const s of f.sparks) { const k = s.life / s.max; let a = Math.pow(1 - k, 1.5); if (k > .6) a *= .6 + .4 * Math.sin(40 * s.life);
    c.globalAlpha = Math.max(0, a); c.strokeStyle = s.col; c.beginPath(); c.moveTo(s.x - s.vx * .07, s.y - s.vy * .07); c.lineTo(s.x, s.y); c.stroke(); }
  c.restore();
}

/* ---------- 7. firecracker sound (Web Audio, synthesized live) ---------- */
let AC = null, master = null, noiseBuf = null, soundOn = false;
function initAudio() {
  if (AC) { AC.resume(); return; }
  AC = new (window.AudioContext || window.webkitAudioContext)();
  const comp = AC.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 6;
  master = AC.createGain(); master.gain.value = .7; master.connect(comp); comp.connect(AC.destination);
  noiseBuf = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
function outNode(x) { const g = AC.createGain(); let end = g; if (AC.createStereoPanner) { const p = AC.createStereoPanner(); p.pan.value = clamp(x / W * 2 - 1, -1, 1); g.connect(p); end = p; } end.connect(master); return g; }
function tone(t, f0, f1, dur, gain, x) { const o = AC.createOscillator(), g = outNode(x); o.type = 'sine'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur); o.connect(g); o.start(t); o.stop(t + dur + .05); }
function noise(t, dur, type, f0, f1, gain, x) { const s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = outNode(x); s.buffer = noiseBuf; f.type = type;
  f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  s.connect(f); f.connect(g); s.start(t, rnd(0, .8), dur + .02); }
function soundLaunch(x, flight) { if (!soundOn || !AC) return; const t = AC.currentTime;
  if (Math.random() < .55) tone(t, rnd(700, 1000), rnd(1800, 2700), flight, .035, x);
  noise(t, flight, 'bandpass', 2500, 5000, .05, x); }
function soundBurst(x, y, willow) { if (!soundOn || !AC) return;
  const far = clamp(Math.hypot(x - W/2, y - HOR) / W, 0, 1), t = AC.currentTime + rnd(.04, .22) * (.6 + far), v = 1 - .45 * far;
  tone(t, 95, 38, .45, .5 * v, x); noise(t, rnd(1.2, 2), 'lowpass', 1200, 160, .35 * v, x); noise(t, .12, 'highpass', 2000, 2001, .3 * v, x);
  if (willow || Math.random() < .35) for (let i = 0, n = rnd(26, 56) | 0; i < n; i++) noise(t + (willow ? 1.4 : .8) + rnd(0, 1.1), rnd(.012, .032), 'highpass', 3500, 3501, .12 * v, x); }

/* ---------- 8. UI ---------- */
const ICON = {
  photo: 'M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z',
  name: 'M2.5 4v3h5v12h3V7h5V4h-13zm19 5h-9v3h3v7h3v-7h3V9z',
  replay: 'M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z',
  save: 'M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z',
  on: 'M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z',
  off: 'M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51C20.63 14.91 21 13.5 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06c1.38-.31 2.63-.95 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4L9.91 6.09 12 8.18V4z' };
const bar = $('bar'), btn = {};
[['photo', 'Choose photo (U)', pickPhoto], ['name', 'Set name (N)', askName], ['replay', 'Replay (R)', replay], ['save', 'Save image (S)', savePng], ['sound', 'Sound (M)', toggleSound]].forEach(([id, label, fn]) => {
  const b = document.createElement('button'); b.title = label; b.setAttribute('aria-label', label);
  b.innerHTML = '<svg viewBox="0 0 24 24"><path></path></svg>'; b.onclick = e => { e.stopPropagation(); fn(); }; bar.appendChild(b); btn[id] = b; });
const setIcon = (id, p) => btn[id].querySelector('path').setAttribute('d', p);
['photo', 'name', 'replay', 'save'].forEach(k => setIcon(k, ICON[k]));
const refreshSound = () => setIcon('sound', soundOn ? ICON.on : ICON.off);
refreshSound();
let idleTimer = 0; const wake = () => { bar.classList.remove('idle'); clearTimeout(idleTimer); idleTimer = setTimeout(() => bar.classList.add('idle'), 2800); };
['mousemove', 'pointerdown', 'touchstart', 'keydown'].forEach(e => addEventListener(e, wake, { passive: true })); wake();

const fileIn = $('file'); fileIn.onchange = () => { if (fileIn.files[0]) readFile(fileIn.files[0]); };
function pickPhoto() { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.onchange = () => i.files[0] && readFile(i.files[0]); i.click(); }
function readFile(f) { if (!f.type.startsWith('image/')) return; const r = new FileReader(); r.onload = () => loadPhoto(r.result); r.readAsDataURL(f); }
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) readFile(f); });
function askName() { const v = prompt('Name to write in drones (empty = none):', name); if (v === null) return; setName(v); }
// CHANGED: the name is no longer saved, so it never comes back on its own at the next visit.
function setName(v) { name = v.toUpperCase().slice(0, 24); if (A) { build(); replay(); } }
function replay() { t0 = performance.now(); }
function toggleSound() { if (soundOn) soundOn = false; else { initAudio(); soundOn = true; } store.set('drone-sound', soundOn ? '1' : '0'); refreshSound(); }
// a sound the person turned on last time resumes on their first click
addEventListener('pointerdown', () => { if (!AC && store.get('drone-sound') === '1') { initAudio(); soundOn = true; refreshSound(); } }, { once: true });
addEventListener('keydown', e => { if (e.ctrlKey || e.metaKey || e.altKey || e.target.tagName === 'INPUT') return;
  ({ u: pickPhoto, n: askName, r: replay, s: savePng, m: toggleSound })[e.key.toLowerCase()]?.(); });
cv.addEventListener('pointerdown', () => { t0 = performance.now() - 4800; });   // click the sky: jump to the reveal

// Save: renders one frame of the held portrait with a ring of 6 silent open bursts, leaves the live show alone
function savePng() {
  const c = document.createElement('canvas'); c.width = W * DPR; c.height = H * DPR; const g = c.getContext('2d'); g.scale(DPR, DPR);
  const f = { rockets: [], sparks: [], flashes: [], silent: true }, cx = W/2, cy = S && S.pw ? S.oy + S.blockH/2 : H*.4;
  const rx = Math.max(S && S.pw ? S.pw/2 + .12*W : .35*W, .3*W), ry = Math.max(S && S.pw ? S.blockH/2 + .06*H : .3*H, .25*H);
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + .4; burst(f, clamp(cx + Math.cos(a)*rx, .05*W, .95*W), clamp(cy + Math.sin(a)*ry, .08*H, HOR*.85), true, .18); }
  for (let k = 0; k < 11; k++) stepFw(f, .05, 14);
  drawSky(g); drawFw(g, f, 14, true); drawDrones(g, 14); g.drawImage(skyline, 0, 0, W, H);
  c.toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = (name ? name.toLowerCase().replace(/\s+/g, '-') + '-' : '') + 'drone-show.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); });
}

/* ---------- photo loading, resize, main loop ---------- */
function loadPhoto(src) {
  const img = new Image();
  img.onload = () => { try { A = analyze(img, 0, 0, img.naturalWidth, img.naturalHeight, 0); } catch (e) { console.warn('Cannot read this photo:', e); A = null; }
    // CHANGED: the name typed in the welcome box is used for this session only (not saved).
    $('welcome').hidden = !!A; if (A && $('welcomeName').value.trim()) { name = $('welcomeName').value.toUpperCase().slice(0, 24); }
    build(); replay(); };
  img.onerror = () => { $('welcome').hidden = false; };
  img.src = src;
}
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2); W = innerWidth; H = innerHeight; HOR = H * .965;
  cv.width = W * DPR; cv.height = H * DPR; ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  skyline = buildSkyline(); build();
}
addEventListener('resize', resize);
let last = performance.now(), nextLaunch = 1;
function frame(now) {
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  const t = ((now - t0) / 1000) % LOOP, hold = t > 8.3 && t < 19.3;
  nextLaunch -= dt;
  if (nextLaunch <= 0) { const busy = t > 6 && t < 20; launch(fw); if (busy && Math.random() < .3) launch(fw); nextLaunch = busy ? rnd(.3, .8) : rnd(.9, 2.2); }
  stepFw(fw, dt, t);
  drawSky(ctx); drawFw(ctx, fw, t, hold); drawDrones(ctx, t); ctx.drawImage(skyline, 0, 0, W, H);
  requestAnimationFrame(frame);
}
resize();
const initial = qs.get('photo') || window.PHOTO_SRC;
if (initial) loadPhoto(initial); else $('welcome').hidden = false;
requestAnimationFrame(frame);
})();
