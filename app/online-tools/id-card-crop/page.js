'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';

const MAXSIDE = 2400;
const FALLBACK = { t: 0.03, b: 0.97, l: 0.03, r: 0.97 };
const CV_URL = 'https://docs.opencv.org/4.8.0/opencv.js';
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/* ---------- file / canvas helpers ---------- */
async function loadFile(file) {
  let src;
  try {
    src = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    src = await new Promise((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = URL.createObjectURL(file);
    });
  }
  const w0 = src.width || src.naturalWidth;
  const h0 = src.height || src.naturalHeight;
  const s = Math.min(1, MAXSIDE / Math.max(w0, h0));
  const c = document.createElement('canvas');
  c.width = Math.round(w0 * s);
  c.height = Math.round(h0 * s);
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  return c;
}

function rotate90(c) {
  const o = document.createElement('canvas');
  o.width = c.height;
  o.height = c.width;
  const x = o.getContext('2d');
  x.translate(o.width, 0);
  x.rotate(Math.PI / 2);
  x.drawImage(c, 0, 0);
  return o;
}

/* ---------- card-er kona khuja: OpenCV, alada Web Worker-e (page jate atke na jay) ---------- */
function quadMetrics(q) {
  const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const w = (d(q[0], q[1]) + d(q[3], q[2])) / 2, h = (d(q[0], q[3]) + d(q[1], q[2])) / 2;
  return { w, h, a: Math.max(w, h) / Math.max(1e-6, Math.min(w, h)) };
}
function quadArea(q) {
  let s = 0;
  for (let i = 0; i < 4; i++) { const a = q[i], b = q[(i + 1) % 4]; s += a.x * b.y - b.x * a.y; }
  return Math.abs(s) / 2;
}

const WORKER_CODE = `
var CV_URL = '${CV_URL}';
var ready = null;
function loadCV() {
  if (ready) return ready;
  ready = new Promise(function (resolve, reject) {
    try { importScripts(CV_URL); } catch (e) { reject(e); return; }
    var c = self.cv;
    if (c instanceof Promise) { c.then(function (r) { self.cv = r; resolve({ cv: r }); }).catch(reject); return; }
    var t = setInterval(function () { if (self.cv && self.cv.Mat) { clearInterval(t); clearTimeout(to); resolve({ cv: self.cv }); } }, 100);
    var to = setTimeout(function () { clearInterval(t); reject(new Error('timeout')); }, 90000);
  });
  return ready;
}
function orderPts(p) {
  var sum = p.map(function (q) { return q.x + q.y; }), diff = p.map(function (q) { return q.y - q.x; });
  var tl = p[sum.indexOf(Math.min.apply(null, sum))], br = p[sum.indexOf(Math.max.apply(null, sum))];
  var tr = p[diff.indexOf(Math.min.apply(null, diff))], bl = p[diff.indexOf(Math.max.apply(null, diff))];
  return [tl, tr, br, bl];
}
function qMetrics(q) {
  var d = function (a, b) { return Math.hypot(a.x - b.x, a.y - b.y); };
  var w = (d(q[0], q[1]) + d(q[3], q[2])) / 2, h = (d(q[0], q[3]) + d(q[1], q[2])) / 2;
  return { a: Math.max(w, h) / Math.max(1e-6, Math.min(w, h)) };
}
function qArea(q) {
  var s = 0;
  for (var i = 0; i < 4; i++) { var a = q[i], b = q[(i + 1) % 4]; s += a.x * b.y - b.x * a.y; }
  return Math.abs(s) / 2;
}
function detectCV(cv, w, h, rgba) {
  var N = w * h, cands = [];
  var src = cv.matFromImageData({ data: rgba, width: w, height: h });
  var gray = new cv.Mat(), blur = new cv.Mat();
  cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);
  cv.GaussianBlur(gray, blur, new cv.Size(5, 5), 0);
  var K = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(3, 3));
  var passes = [[50, 150], [25, 75], [80, 200]];
  for (var pi = 0; pi < passes.length; pi++) {
    var edges = new cv.Mat(), dil = new cv.Mat();
    cv.Canny(blur, edges, passes[pi][0], passes[pi][1]);
    cv.dilate(edges, dil, K, new cv.Point(-1, -1), 2);
    var contours = new cv.MatVector(), hier = new cv.Mat();
    cv.findContours(dil, contours, hier, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE);
    for (var i = 0; i < contours.size(); i++) {
      var cnt = contours.get(i);
      var area = cv.contourArea(cnt);
      if (area >= 0.04 * N) {
        var peri = cv.arcLength(cnt, true);
        var approx = new cv.Mat();
        cv.approxPolyDP(cnt, approx, 0.025 * peri, true);
        var pts, kind;
        if (approx.rows === 4 && cv.isContourConvex(approx)) {
          pts = [];
          for (var k = 0; k < 4; k++) pts.push({ x: approx.data32S[k * 2], y: approx.data32S[k * 2 + 1] });
          kind = 1;
        } else {
          var r = cv.minAreaRect(cnt);
          pts = cv.RotatedRect.points(r).map(function (v) { return { x: v.x, y: v.y }; });
          kind = 0.7;
        }
        approx.delete();
        var q = orderPts(pts);
        var af = qArea(q) / N, a = qMetrics(q).a;
        if (af > 0.04 && af < 0.96 && a < 2.4) {
          var prior = Math.exp(-Math.pow((a - 1.586) / 0.5, 2));
          cands.push({ q: q, score: Math.pow(af, 0.5) * (0.2 + prior) * kind });
        }
      }
      cnt.delete();
    }
    contours.delete(); hier.delete(); edges.delete(); dil.delete();
    if (cands.length && Math.max.apply(null, cands.map(function (c) { return c.score; })) > 0.35) break;
  }
  src.delete(); gray.delete(); blur.delete(); K.delete();
  if (!cands.length) return null;
  cands.sort(function (p, q) { return q.score - p.score; });
  return { pts: cands[0].q.map(function (p) { return { x: p.x / w, y: p.y / h }; }), score: cands[0].score };
}
self.onmessage = function (e) {
  var m = e.data;
  if (m.warm) { loadCV().catch(function () {}); return; }
  loadCV().then(function (holder) {
    var res = detectCV(holder.cv, m.w, m.h, new Uint8ClampedArray(m.data));
    self.postMessage({ id: m.id, result: res });
  }).catch(function (err) {
    self.postMessage({ id: m.id, result: null, error: String(err) });
  });
};
`;

let cvWorker = null;
let cvSeq = 0;
const cvPending = new Map();
function getWorker() {
  if (cvWorker) return cvWorker;
  const blob = new Blob([WORKER_CODE], { type: 'text/javascript' });
  const w = new Worker(URL.createObjectURL(blob));
  w.onmessage = (e) => {
    const p = cvPending.get(e.data.id);
    if (p) { cvPending.delete(e.data.id); p(e.data.result || null); }
  };
  w.onerror = () => {
    cvPending.forEach((p) => p(null));
    cvPending.clear();
    cvWorker = null;
  };
  cvWorker = w;
  return w;
}
function warmCV() {
  try { getWorker().postMessage({ warm: true }); } catch (e) { /* ignore */ }
}
function cvDetect(smallCanvas) {
  return new Promise((resolve) => {
    let w;
    try { w = getWorker(); } catch (e) { resolve(null); return; }
    const id = ++cvSeq;
    const timer = setTimeout(() => { cvPending.delete(id); resolve(null); }, 45000);
    cvPending.set(id, (r) => { clearTimeout(timer); resolve(r); });
    const img = smallCanvas.getContext('2d').getImageData(0, 0, smallCanvas.width, smallCanvas.height);
    w.postMessage({ id, w: smallCanvas.width, h: smallCanvas.height, data: img.data.buffer }, [img.data.buffer]);
  });
}

// Auto detect (v2): kinara (edge) + background-rong + card-er onupat, tin-ta mile card-er chaar kinara khuje
function detectRect(canvas) {
  const s = Math.min(1, 400 / Math.max(canvas.width, canvas.height));
  const w = Math.max(30, Math.round(canvas.width * s));
  const h = Math.max(30, Math.round(canvas.height * s));
  const sm = document.createElement('canvas');
  sm.width = w;
  sm.height = h;
  const ctx = sm.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(canvas, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  const N = w * h;

  // gray + halka blur
  const g0 = new Float32Array(N);
  for (let i = 0; i < N; i++) g0[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
  const g = new Float32Array(N);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    g[i] = (g0[i - w - 1] + g0[i - w] + g0[i - w + 1] + g0[i - 1] + g0[i] + g0[i + 1] + g0[i + w - 1] + g0[i + w] + g0[i + w + 1]) / 9;
  }
  const gx = new Float32Array(N), gy = new Float32Array(N);
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
    const i = y * w + x;
    gx[i] = Math.abs(g[i + 1] - g[i - 1]);
    gy[i] = Math.abs(g[i + w] - g[i - w]);
  }
  // prefix sums
  const W1 = w + 1, H1 = h + 1;
  const rowPref = new Float32Array(h * W1);
  const colPref = new Float32Array(w * H1);
  let totalEdge = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    rowPref[y * W1 + x + 1] = rowPref[y * W1 + x] + gy[y * w + x];
    colPref[x * H1 + y + 1] = colPref[x * H1 + y] + gx[y * w + x];
    totalEdge += gx[y * w + x] + gy[y * w + x];
  }
  const meanEdge = totalEdge / N / 2 + 1e-6;

  // background rong (kinara theke) -> foreground mask
  const m = Math.max(2, Math.round(0.03 * Math.min(w, h)));
  const R = [], G = [], B = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (x < m || x >= w - m || y < m || y >= h - m) {
      const i = (y * w + x) * 4;
      R.push(d[i]); G.push(d[i + 1]); B.push(d[i + 2]);
    }
  }
  const med = (a) => a.sort((p, q) => p - q)[a.length >> 1];
  const br = med(R), bg = med(G), bb = med(B);
  const dist = new Uint16Array(N);
  const hist = new Array(256).fill(0);
  for (let i = 0; i < N; i++) {
    const v = Math.abs(d[i * 4] - br) + Math.abs(d[i * 4 + 1] - bg) + Math.abs(d[i * 4 + 2] - bb);
    dist[i] = v;
    hist[Math.min(255, Math.round(v / 3))]++;
  }
  let sumAll = 0;
  for (let i = 0; i < 256; i++) sumAll += i * hist[i];
  let wB = 0, sumB = 0, best0 = 0, bin = 10;
  for (let i = 0; i < 256; i++) {
    wB += hist[i];
    if (!wB) continue;
    const wF = N - wB;
    if (!wF) break;
    sumB += i * hist[i];
    const mB = sumB / wB, mF = (sumAll - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > best0) { best0 = between; bin = i; }
  }
  const thr = Math.min(Math.max(bin * 3, 26), 46);
  const I = new Int32Array((w + 1) * (h + 1));
  const rows = new Array(h).fill(0), cols = new Array(w).fill(0);
  for (let y = 0; y < h; y++) {
    let run = 0;
    for (let x = 0; x < w; x++) {
      const f = dist[y * w + x] > thr ? 1 : 0;
      run += f;
      if (f) { rows[y]++; cols[x]++; }
      I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + run;
    }
  }
  const fgSum = (x1, y1, x2, y2) =>
    I[y2 * (w + 1) + x2] - I[y1 * (w + 1) + x2] - I[y2 * (w + 1) + x1] + I[y1 * (w + 1) + x1];

  // ager (projection) onuman, fallback + extra candidate
  const maxR = Math.max(...rows), maxC = Math.max(...cols);
  const first = (arr, mx, rev) => {
    const lim = 0.35 * mx;
    if (!rev) { for (let i = 0; i < arr.length; i++) if (arr[i] >= lim) return i; return 0; }
    for (let i = arr.length - 1; i >= 0; i--) if (arr[i] >= lim) return i;
    return arr.length - 1;
  };
  let proj = null;
  if (maxR && maxC) {
    proj = { t: first(rows, maxR, false), b: first(rows, maxR, true), l: first(cols, maxC, false), r: first(cols, maxC, true) };
  }

  // candidate rekha (edge-er shobcheye shokto row/column)
  const rowStr = [], colStr = [];
  for (let y = 0; y < h; y++) rowStr.push(rowPref[y * W1 + w]);
  for (let x = 0; x < w; x++) colStr.push(colPref[x * H1 + h]);
  const peaks = (arr, lo, hi, n, sep) => {
    const idx = [];
    for (let i = lo; i < hi; i++) idx.push(i);
    idx.sort((p, q) => arr[q] - arr[p]);
    const out = [];
    for (const i of idx) {
      if (out.length >= n) break;
      if (out.every((j) => Math.abs(j - i) >= sep)) out.push(i);
    }
    return out;
  };
  const rowC = peaks(rowStr, 3, h - 3, 14, 5);
  const colC = peaks(colStr, 3, w - 3, 14, 5);
  if (proj) {
    rowC.push(proj.t, proj.b);
    colC.push(proj.l, proj.r);
  }

  const hmean = (y, x1, x2) => {
    let best = 0;
    for (let dy = -1; dy <= 1; dy++) {
      const yy = y + dy;
      if (yy < 1 || yy > h - 2) continue;
      const v = (rowPref[yy * W1 + x2] - rowPref[yy * W1 + x1]) / (x2 - x1);
      if (v > best) best = v;
    }
    return best;
  };
  const vmean = (x, y1, y2) => {
    let best = 0;
    for (let dx = -1; dx <= 1; dx++) {
      const xx = x + dx;
      if (xx < 1 || xx > w - 2) continue;
      const v = (colPref[xx * H1 + y2] - colPref[xx * H1 + y1]) / (y2 - y1);
      if (v > best) best = v;
    }
    return best;
  };

  let bestScore = 0, bestRect = null;
  for (const y1 of rowC) for (const y2 of rowC) {
    if (y2 - y1 < 0.15 * h) continue;
    for (const x1 of colC) for (const x2 of colC) {
      if (x2 - x1 < 0.15 * w) continue;
      const rw = x2 - x1, rh = y2 - y1;
      const area = (rw * rh) / N;
      const a = Math.max(rw, rh) / Math.min(rw, rh);
      if (a > 2.3) continue;
      const sides = [hmean(y1, x1, x2), hmean(y2, x1, x2), vmean(x1, y1, y2), vmean(x2, y1, y2)];
      const avg = (sides[0] + sides[1] + sides[2] + sides[3]) / 4 / meanEdge;
      const mn = Math.min(...sides), mx = Math.max(...sides) + 1e-6;
      const edgeScore = avg * (0.4 + 0.6 * (mn / mx));
      // card-er bhitore foreground beshi, baire kom hole valo
      const inside = fgSum(x1, y1, x2, y2) / (rw * rh);
      const ex = Math.round(0.06 * w), ey = Math.round(0.06 * h);
      const X1 = Math.max(0, x1 - ex), Y1 = Math.max(0, y1 - ey), X2 = Math.min(w, x2 + ex), Y2 = Math.min(h, y2 + ey);
      const ringArea = (X2 - X1) * (Y2 - Y1) - rw * rh;
      const outside = ringArea > 0.02 * N ? (fgSum(X1, Y1, X2, Y2) - fgSum(x1, y1, x2, y2)) / ringArea : 0;
      const contrast = Math.max(0, inside - outside);
      const prior = Math.exp(-Math.pow((a - 1.586) / 0.45, 2));
      const score = edgeScore * (0.25 + contrast) * (0.15 + prior) * Math.pow(area, 0.6);
      if (score > bestScore) { bestScore = score; bestRect = { x1, y1, x2, y2, area }; }
    }
  }

  const pad = 0.004;
  if (bestRect && bestRect.area > 0.06 && bestRect.area < 0.99) {
    return {
      t: Math.max(0, bestRect.y1 / h - pad),
      b: Math.min(1, (bestRect.y2 + 1) / h + pad),
      l: Math.max(0, bestRect.x1 / w - pad),
      r: Math.min(1, (bestRect.x2 + 1) / w + pad),
    };
  }
  if (proj) {
    const t = Math.max(0, proj.t / h - pad), bb2 = Math.min(1, (proj.b + 1) / h + pad);
    const l = Math.max(0, proj.l / w - pad), r = Math.min(1, (proj.r + 1) / w + pad);
    const area = (bb2 - t) * (r - l);
    if (bb2 > t && r > l && area > 0.08 && area < 0.985) return { t, b: bb2, l, r };
  }
  return FALLBACK;
}


const rectToQuad = ({ t, b, l, r }) => [{ x: l, y: t }, { x: r, y: t }, { x: r, y: b }, { x: l, y: b }];
const fullQuad = () => rectToQuad(FALLBACK);

// Auto: age OpenCV, na parle shadharon (edge + rong) poddhoti
async function autoQuad(canvas) {
  try {
    const s = Math.min(1, 500 / Math.max(canvas.width, canvas.height));
    const sm = document.createElement('canvas');
    sm.width = Math.round(canvas.width * s);
    sm.height = Math.round(canvas.height * s);
    sm.getContext('2d', { willReadFrequently: true }).drawImage(canvas, 0, 0, sm.width, sm.height);
    const r = await cvDetect(sm);
    if (r && r.score > 0.2) return { pts: r.pts, how: 'cv' };
  } catch (e) { /* worker na cholle niche-r poddhoti */ }
  const rect = detectRect(canvas);
  return { pts: rectToQuad(rect), how: 'js' };
}

/* ---------- perspective crop (kono tera card-o shoja hoye jabe) ---------- */
function orientPx(pts, W, H) {
  const px = pts.map((p) => ({ x: p.x * W, y: p.y * H }));
  const { w, h } = quadMetrics(px);
  return h > w ? [px[3], px[0], px[1], px[2]] : px; // lomba card-ke landscape kori
}

function warpCard(srcCanvas, pts, outW, outH) {
  const sw = srcCanvas.width, sh = srcCanvas.height;
  const q = orientPx(pts, sw, sh);
  const sd = srcCanvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, sw, sh).data;
  const out = document.createElement('canvas');
  out.width = outW;
  out.height = outH;
  const octx = out.getContext('2d');
  const od = octx.createImageData(outW, outH);
  const [p0, p1, p2, p3] = q;
  const dx1 = p1.x - p2.x, dx2 = p3.x - p2.x, dx3 = p0.x - p1.x + p2.x - p3.x;
  const dy1 = p1.y - p2.y, dy2 = p3.y - p2.y, dy3 = p0.y - p1.y + p2.y - p3.y;
  let g = 0, hh = 0;
  if (Math.abs(dx3) > 1e-9 || Math.abs(dy3) > 1e-9) {
    const den = dx1 * dy2 - dy1 * dx2;
    g = (dx3 * dy2 - dy3 * dx2) / den;
    hh = (dx1 * dy3 - dy1 * dx3) / den;
  }
  const a = p1.x - p0.x + g * p1.x, b = p3.x - p0.x + hh * p3.x, c = p0.x;
  const d = p1.y - p0.y + g * p1.y, e = p3.y - p0.y + hh * p3.y, f = p0.y;
  for (let j = 0; j < outH; j++) {
    const v = (j + 0.5) / outH;
    for (let i = 0; i < outW; i++) {
      const u = (i + 0.5) / outW;
      const den = g * u + hh * v + 1;
      const x = (a * u + b * v + c) / den - 0.5, y = (d * u + e * v + f) / den - 0.5;
      const x0 = Math.floor(x), y0 = Math.floor(y);
      const fx = x - x0, fy = y - y0;
      const o = (j * outW + i) * 4;
      const xa = clamp(x0, 0, sw - 1), xb = clamp(x0 + 1, 0, sw - 1);
      const ya = clamp(y0, 0, sh - 1), yb = clamp(y0 + 1, 0, sh - 1);
      for (let k = 0; k < 3; k++) {
        const v00 = sd[(ya * sw + xa) * 4 + k], v10 = sd[(ya * sw + xb) * 4 + k];
        const v01 = sd[(yb * sw + xa) * 4 + k], v11 = sd[(yb * sw + xb) * 4 + k];
        od.data[o + k] = (v00 * (1 - fx) + v10 * fx) * (1 - fy) + (v01 * (1 - fx) + v11 * fx) * fy;
      }
      od.data[o + 3] = 255;
    }
  }
  octx.putImageData(od, 0, 0);
  return out;
}

const LOUPE = 150;
const inPoly = (pt, poly) => {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x, yi = poly[i].y, xj = poly[j].x, yj = poly[j].y;
    if (yi > pt.y !== yj > pt.y && pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};

/* ---------- one side (front/back) ---------- */
function SideBox({ title, side, setSide }) {
  const cv = useRef(null);
  const lp = useRef(null);
  const wrap = useRef(null);
  const dragRef = useRef(null);
  const sideRef = useRef(side);
  sideRef.current = side;
  const [drag, setDrag] = useState(null);
  const [status, setStatus] = useState('');

  useEffect(() => {
    if (!side || !cv.current) return;
    const c = cv.current;
    const k = Math.min(1, 380 / side.src.width);
    c.width = Math.round(side.src.width * k);
    c.height = Math.round(side.src.height * k);
    const x = c.getContext('2d');
    x.drawImage(side.src, 0, 0, c.width, c.height);
    const P = side.pts.map((p) => ({ x: p.x * c.width, y: p.y * c.height }));
    x.fillStyle = 'rgba(5,8,14,.62)';
    x.beginPath();
    x.rect(0, 0, c.width, c.height);
    x.moveTo(P[0].x, P[0].y);
    P.slice(1).forEach((p) => x.lineTo(p.x, p.y));
    x.closePath();
    x.fill('evenodd');
    x.strokeStyle = '#2de2a0';
    x.lineWidth = 2;
    x.beginPath();
    x.moveTo(P[0].x, P[0].y);
    P.slice(1).forEach((p) => x.lineTo(p.x, p.y));
    x.closePath();
    x.stroke();
    x.fillStyle = '#2de2a0';
    P.forEach((p) => { x.beginPath(); x.arc(p.x, p.y, 7, 0, 6.2832); x.fill(); });
    x.fillStyle = '#04140d';
    P.forEach((p, i) => {
      const n = P[(i + 1) % 4];
      x.beginPath(); x.arc((p.x + n.x) / 2, (p.y + n.y) / 2, 5.5, 0, 6.2832); x.fill(); x.stroke();
    });
  }, [side]);

  useEffect(() => {
    if (!drag || !lp.current || !side) return;
    const c = lp.current;
    c.width = LOUPE;
    c.height = LOUPE;
    const x = c.getContext('2d');
    const rect = cv.current.getBoundingClientRect();
    const rs = 40 * (side.src.width / rect.width);
    const cx = drag.fx * side.src.width, cy = drag.fy * side.src.height;
    const sx0 = cx - rs / 2, sy0 = cy - rs / 2;
    x.fillStyle = '#000';
    x.fillRect(0, 0, LOUPE, LOUPE);
    x.drawImage(side.src, sx0, sy0, rs, rs, 0, 0, LOUPE, LOUPE);
    const M = side.pts.map((p) => ({ x: ((p.x * side.src.width - sx0) * LOUPE) / rs, y: ((p.y * side.src.height - sy0) * LOUPE) / rs }));
    x.strokeStyle = '#2de2a0';
    x.lineWidth = 2;
    x.beginPath();
    x.moveTo(M[0].x, M[0].y);
    M.slice(1).forEach((p) => x.lineTo(p.x, p.y));
    x.closePath();
    x.stroke();
    x.strokeStyle = 'rgba(255,255,255,.75)';
    x.lineWidth = 1;
    x.beginPath();
    x.moveTo(LOUPE / 2, 0); x.lineTo(LOUPE / 2, LOUPE);
    x.moveTo(0, LOUPE / 2); x.lineTo(LOUPE, LOUPE / 2);
    x.stroke();
  }, [drag, side]);

  const point = (e) => {
    const rect = cv.current.getBoundingClientRect();
    return { rect, fx: clamp((e.clientX - rect.left) / rect.width, 0, 1), fy: clamp((e.clientY - rect.top) / rect.height, 0, 1) };
  };

  const hit = (e) => {
    const s0 = sideRef.current;
    if (!s0) return null;
    const { rect, fx, fy } = point(e);
    const P = s0.pts.map((p) => ({ x: p.x * rect.width, y: p.y * rect.height }));
    const px = fx * rect.width, py = fy * rect.height;
    const thr = e.pointerType === 'touch' ? 30 : 16;
    let best = null, bd = Infinity;
    P.forEach((p, i) => { const dd = Math.hypot(px - p.x, py - p.y); if (dd < bd) { bd = dd; best = 'c' + i; } });
    if (bd <= thr) return best;
    bd = Infinity;
    P.forEach((p, i) => {
      const n = P[(i + 1) % 4];
      const dd = Math.hypot(px - (p.x + n.x) / 2, py - (p.y + n.y) / 2);
      if (dd < bd) { bd = dd; best = 'e' + i; }
    });
    if (bd <= thr) return best;
    return inPoly({ x: px, y: py }, P) ? 'move' : null;
  };

  const onDown = (e) => {
    const mode = hit(e);
    if (!mode) return;
    e.preventDefault();
    cv.current.setPointerCapture(e.pointerId);
    const { fx, fy } = point(e);
    dragRef.current = { mode, sx: fx, sy: fy, pts0: sideRef.current.pts.map((p) => ({ ...p })) };
    onMove(e);
  };

  const onMove = (e) => {
    const dg = dragRef.current;
    if (!dg) {
      if (cv.current) {
        const hm = hit(e);
        cv.current.style.cursor = !hm ? 'default' : hm === 'move' ? 'move' : 'crosshair';
      }
      return;
    }
    const { fx, fy } = point(e);
    const cur = sideRef.current;
    const pts = dg.pts0.map((p) => ({ ...p }));
    let focus = { x: fx, y: fy };
    if (dg.mode[0] === 'c') {
      const i = +dg.mode[1];
      pts[i] = { x: fx, y: fy };
      focus = pts[i];
    } else {
      let dx = fx - dg.sx, dy = fy - dg.sy;
      const idx = dg.mode === 'move' ? [0, 1, 2, 3] : [+dg.mode[1], (+dg.mode[1] + 1) % 4];
      const xs = idx.map((i) => dg.pts0[i].x), ys = idx.map((i) => dg.pts0[i].y);
      dx = clamp(dx, -Math.min(...xs), 1 - Math.max(...xs));
      dy = clamp(dy, -Math.min(...ys), 1 - Math.max(...ys));
      idx.forEach((i) => { pts[i] = { x: dg.pts0[i].x + dx, y: dg.pts0[i].y + dy }; });
      if (dg.mode !== 'move') {
        const a = pts[idx[0]], b = pts[idx[1]];
        focus = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      }
    }
    setSide({ ...cur, pts });
    const wr = wrap.current.getBoundingClientRect();
    let lx = e.clientX - wr.left - LOUPE / 2;
    let ly = e.clientY - wr.top - LOUPE - 28;
    if (ly < 0) ly = e.clientY - wr.top + 36;
    lx = clamp(lx, 0, Math.max(0, wr.width - LOUPE));
    setDrag({ x: lx, y: ly, fx: focus.x, fy: focus.y });
  };

  const onUp = () => {
    dragRef.current = null;
    setDrag(null);
  };

  const runAuto = async (src) => {
    setStatus('অটো ক্রপ হচ্ছে... (প্রথমবার একটু সময় লাগতে পারে)');
    const r = await autoQuad(src);
    const full = quadArea(r.pts) > 0.9;
    setStatus(full ? 'warn' : r.how === 'cv' ? 'cv' : 'js');
    return r.pts;
  };

  const onPick = async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const src = await loadFile(f);
    setSide({ src, pts: fullQuad() });
    const pts = await runAuto(src);
    setSide({ src, pts });
  };
  const rot = async () => {
    const src = rotate90(side.src);
    setSide({ src, pts: fullQuad() });
    const pts = await runAuto(src);
    setSide({ src, pts });
  };
  const redo = async () => {
    const pts = await runAuto(side.src);
    setSide({ ...side, pts });
  };
  const reset = () => setSide({ ...side, pts: fullQuad() });

  return (
    <div className="idp-box">
      <h3>{title}</h3>
      {!side ? (
        <label className="idp-drop">
          <i className="fas fa-cloud-arrow-up"></i>
          <span>ছবি বেছে নিন (JPG/PNG)</span>
          <input type="file" accept="image/*" onChange={onPick} hidden />
        </label>
      ) : (
        <>
          <div className="idp-canv" ref={wrap}>
            <canvas ref={cv} className="idp-prev" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} />
            {drag && <canvas ref={lp} className="idp-loupe" style={{ left: drag.x, top: drag.y }} />}
          </div>
          {status === 'warn' ? (
            <p className="idp-warn">কার্ড ঠিকমতো ধরা যায়নি। চারটি কোণা টেনে কার্ডের কোণায় বসান।</p>
          ) : status === 'cv' || status === 'js' ? (
            <p className="idp-stat">অটো ক্রপ হয়েছে। ঠিক না হলে কোণা টেনে ঠিক করুন।</p>
          ) : status ? (
            <p className="idp-stat">{status}</p>
          ) : null}
          <p className="idp-hint">চারটি সবুজ কোণা আলাদা আলাদা টেনে নিন (যেকোনো দিকে)। কিনারার মাঝের বিন্দু টানলে পুরো কিনারা সরবে, ভেতরে ধরে টানলে পুরো ফ্রেম সরবে। টানার সময় ম্যাগনিফাই গ্লাসে কার্ডের কিনারা বড় করে দেখা যাবে।</p>
          <div className="idp-row">
            <button className="idp-mini" onClick={redo}>অটো ক্রপ আবার</button>
            <button className="idp-mini" onClick={reset}>ফ্রেম রিসেট</button>
            <button className="idp-mini" onClick={rot}>ঘোরান 90°</button>
            <label className="idp-mini">ছবি বদলান<input type="file" accept="image/*" onChange={onPick} hidden /></label>
          </div>
        </>
      )}
    </div>
  );
}

/* ---------- page ---------- */
export default function IdCardPrint() {
  const [front, setFront] = useState(null);
  const [back, setBack] = useState(null);
  const [pcs, setPcs] = useState(2);
  const [width, setWidth] = useState(85.6);
  const [height, setHeight] = useState(54);
  const [cut, setCut] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => { warmCV(); }, []); // worker-e agei load shuru (page atke na)

  const layout = useMemo(() => {
    const ref = front || back;
    if (!ref) return null;
    const W = Math.min(190, Math.max(20, Number(width) || 85.6));
    const H = Math.min(280, Math.max(20, Number(height) || 54));
    const gap = 6, margin = 10;
    let cols = Math.max(1, Math.floor((210 - 2 * margin + gap) / (W + gap)));
    if (front && back && cols > 1 && cols % 2) cols -= 1;
    const rows = Math.max(1, Math.floor((297 - 2 * margin + gap) / (H + gap)));
    const n = Math.max(1, Math.min(100, Math.floor(Number(pcs) || 1)));
    const items = front && back ? n * 2 : n;
    const perPage = rows * cols;
    return { W, H, gap, margin, rows, cols, n, items, pages: Math.ceil(items / perPage), perPage };
  }, [front, back, pcs, width, height]);

  const autoSize = () => {
    const ref = front || back;
    if (!ref) return;
    const q = orientPx(ref.pts, ref.src.width, ref.src.height);
    const { w, h } = quadMetrics(q);
    const W = Number(width) || 85.6;
    setHeight(Math.round(W * (h / w) * 10) / 10);
  };

  async function build() {
    if (!layout) return null;
    setBusy(true); setErr('');
    try {
      await new Promise((r) => setTimeout(r, 30)); // "তৈরি হচ্ছে" দেখানোর সুযোগ
      const { jsPDF } = await import('jspdf');
      const doc = new jsPDF({ unit: 'mm', format: 'a4' });
      const { W, H, gap, margin, cols, perPage } = layout;
      const outW = Math.min(1400, Math.round((W / 25.4) * 300));
      const outH = Math.round((outW * H) / W);
      const imgs = [front, back].filter(Boolean).map((s) => warpCard(s.src, s.pts, outW, outH).toDataURL('image/jpeg', 0.95));
      const list = [];
      for (let i = 0; i < layout.n; i++) imgs.forEach((im) => list.push(im));
      const x0 = (210 - (cols * W + (cols - 1) * gap)) / 2;
      list.forEach((im, i) => {
        if (i > 0 && i % perPage === 0) doc.addPage();
        const k = i % perPage;
        const col = k % cols, row = Math.floor(k / cols);
        const x = x0 + col * (W + gap), y = margin + row * (H + gap);
        doc.addImage(im, 'JPEG', x, y, W, H);
        if (cut) { doc.setDrawColor(170); doc.setLineWidth(0.15); doc.rect(x, y, W, H); }
      });
      return doc;
    } catch (e) {
      setErr('PDF বানাতে সমস্যা হয়েছে। আবার চেষ্টা করুন।');
      return null;
    } finally {
      setBusy(false);
    }
  }

  const download = async () => { const d = await build(); if (d) d.save('id-card-print.pdf'); };
  const preview = async () => { const d = await build(); if (d) window.open(d.output('bloburl'), '_blank'); };

  return (
    <div className="idp">
      <style dangerouslySetInnerHTML={{ __html: css }} />
      <div className="idp-wrap">
        <Link href="/online-tools" className="idp-back">← সব টুলস</Link>
        <h1>আইডি কার্ড প্রিন্ট রেডি</h1>
        <p className="idp-lead">NID, ড্রাইভিং লাইসেন্স, স্টুডেন্ট কার্ড বা যেকোনো আইডি কার্ডের সামনে ও পেছনের ছবি দিন। কার্ড নিজে নিজে ক্রপ হবে (তেরা করে তোলা হলেও সোজা হয়ে যাবে), কয়টা কপি লাগবে লিখুন, A4 PDF রেডি হবে।</p>

        <div className="idp-grid">
          <SideBox title="সামনের দিক" side={front} setSide={setFront} />
          <SideBox title="পেছনের দিক (ঐচ্ছিক)" side={back} setSide={setBack} />
        </div>

        <div className="idp-panel">
          <label className="idp-f">
            <span>কয় সেট প্রিন্ট হবে?</span>
            <input type="number" min="1" max="100" value={pcs} onChange={(e) => setPcs(e.target.value)} />
          </label>
          <label className="idp-f">
            <span>কার্ডের প্রস্থ (mm)</span>
            <input type="number" min="20" max="190" step="0.1" value={width} onChange={(e) => setWidth(e.target.value)} />
          </label>
          <label className="idp-f">
            <span>কার্ডের দৈর্ঘ্য (mm)</span>
            <input type="number" min="20" max="280" step="0.1" value={height} onChange={(e) => setHeight(e.target.value)} />
          </label>
          <button type="button" className="idp-mini" onClick={autoSize}>অটো মাপ (ক্রপ অনুযায়ী)</button>
          <label className="idp-chk">
            <input type="checkbox" checked={cut} onChange={(e) => setCut(e.target.checked)} />
            <span>কাটার জন্য হালকা বর্ডার</span>
          </label>
        </div>

        {layout && (
          <p className="idp-info">
            কার্ডের মাপ {layout.W.toFixed(1)} × {layout.H.toFixed(1)} mm (প্রস্থ × দৈর্ঘ্য)। এক পাতায় {layout.perPage}টি কার্ড বসবে, মোট {layout.items}টি কার্ড, {layout.pages} পাতা।
          </p>
        )}
        {err && <p className="idp-err">{err}</p>}

        <div className="idp-actions">
          <button className="idp-btn p" onClick={download} disabled={!layout || busy}>{busy ? 'তৈরি হচ্ছে...' : 'PDF ডাউনলোড'}</button>
          <button className="idp-btn g" onClick={preview} disabled={!layout || busy}>প্রিভিউ / প্রিন্ট</button>
        </div>

        <p className="idp-note">
          ছবি আপনার ব্রাউজারেই থাকে, কোনো সার্ভারে যায় না। প্রিন্টে &quot;Actual size / 100%&quot; বেছে নিন, নইলে কার্ডের মাপ বদলে যাবে। শুধু নিজের বা অনুমতিপ্রাপ্ত কার্ডের কপি করুন। অটো ক্রপ ঠিক না হলে চারটি কোণা টেনে ঠিক করুন।
        </p>
      </div>
    </div>
  );
}

const css = `
.idp{color:#f1f5f9;padding:24px 0 80px;--n:#2de2a0}
.idp *{box-sizing:border-box}
.idp-wrap{max-width:980px;margin:0 auto;padding:0 20px}
.idp-back{color:#9aa7b8;text-decoration:none;font-size:.9rem}
.idp-back:hover{color:var(--n)}
.idp h1{font-size:clamp(1.6rem,3.4vw,2.4rem);margin:14px 0 8px;color:#fff}
.idp-lead{color:#9aa7b8;max-width:44em;margin-bottom:26px;line-height:1.7}
.idp-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:18px}
.idp-box{border:1px solid #26303a;background:rgba(18,22,30,.78);border-radius:14px;padding:18px;transition:border-color .25s,box-shadow .25s}
.idp-box:hover{border-color:var(--n);box-shadow:0 0 0 1px var(--n),0 0 22px rgba(45,226,160,.35)}
.idp-box h3{font-size:1.05rem;margin-bottom:12px;color:#fff}
.idp-drop{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;height:200px;border:1.5px dashed rgba(45,226,160,.5);border-radius:12px;cursor:pointer;color:#c3d1de;text-align:center}
.idp-drop i{font-size:1.8rem;color:var(--n)}
.idp-canv{position:relative}
.idp-prev{width:100%;height:auto;border-radius:10px;display:block;touch-action:none;user-select:none}
.idp-loupe{position:absolute;width:150px;height:150px;border:2px solid #2de2a0;border-radius:14px;pointer-events:none;box-shadow:0 0 22px rgba(45,226,160,.6);z-index:5;background:#000}
.idp-stat{margin-top:8px;color:#d6fff0;font-size:.82rem}
.idp-warn{margin-top:8px;color:#ffcf7a;font-size:.82rem}
.idp-hint{margin-top:10px;color:#8696a8;font-size:.82rem;line-height:1.6}
.idp-row{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}
.idp-mini{padding:7px 12px;border:1px solid #2f3b47;border-radius:8px;background:transparent;color:#e6edf5;font-size:.82rem;cursor:pointer}
.idp-mini:hover{border-color:var(--n);color:var(--n)}
.idp-adj{margin-top:12px;color:#c3d1de;font-size:.9rem}
.idp-adj summary{cursor:pointer}
.idp-sl{display:flex;align-items:center;gap:10px;margin-top:8px}
.idp-sl span{width:34px;color:#9aa7b8}
.idp-sl input{flex:1;accent-color:#2de2a0}
.idp-panel{display:flex;gap:18px;flex-wrap:wrap;align-items:flex-end;margin-top:22px;padding:18px;border:1px solid #26303a;border-radius:14px;background:rgba(18,22,30,.78)}
.idp-f{display:flex;flex-direction:column;gap:6px;font-size:.9rem;color:#c3d1de}
.idp-f input[type=number]{width:140px;padding:10px 12px;border-radius:8px;border:1px solid #2f3b47;background:#0d1118;color:#fff;font-size:1rem}
.idp-f input:focus{outline:none;border-color:var(--n);box-shadow:0 0 12px rgba(45,226,160,.35)}
.idp-chk{display:flex;align-items:center;gap:8px;color:#c3d1de;font-size:.9rem}
.idp-chk input{accent-color:#2de2a0;width:18px;height:18px}
.idp-info{margin-top:16px;color:#d6fff0;font-size:.95rem}
.idp-err{margin-top:10px;color:#ff8a7a}
.idp-actions{display:flex;gap:12px;flex-wrap:wrap;margin-top:18px}
.idp-btn{padding:13px 26px;border-radius:10px;font-weight:600;font-size:1rem;cursor:pointer;border:none;transition:transform .2s,box-shadow .2s}
.idp-btn:hover:not(:disabled){transform:translateY(-2px)}
.idp-btn:disabled{opacity:.5;cursor:not-allowed}
.idp-btn.p{background:var(--n);color:#04140d;box-shadow:0 0 22px rgba(45,226,160,.45)}
.idp-btn.g{background:transparent;color:#fff;border:1.5px solid rgba(45,226,160,.55)}
.idp-note{margin-top:22px;color:#8696a8;font-size:.85rem;line-height:1.7;max-width:50em}
@media (max-width:720px){.idp-grid{grid-template-columns:1fr}}
`;