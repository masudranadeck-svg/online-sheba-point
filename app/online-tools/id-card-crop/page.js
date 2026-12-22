'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';

const MAXSIDE = 2400;
const FALLBACK = { t: 0.03, b: 0.97, l: 0.03, r: 0.97 };

/* ---------- helpers ---------- */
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

// Auto detect (v2): kinara (edge) + background-rong + card-er onupat, tin-ta mile card-er chaar kinara khuje
function detect(canvas) {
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

function cropOut(side) {
  const c = side.src;
  const sx = Math.round(side.l * c.width), sy = Math.round(side.t * c.height);
  const sw = Math.max(10, Math.round((side.r - side.l) * c.width));
  const sh = Math.max(10, Math.round((side.b - side.t) * c.height));
  let o = document.createElement('canvas');
  o.width = sw; o.height = sh;
  o.getContext('2d').drawImage(c, sx, sy, sw, sh, 0, 0, sw, sh);
  if (o.height > o.width) o = rotate90(o); // card-ke landscape-e rakhi
  return o;
}

// target maap-er aspect-e center theke fit kore (chobi chepte jay na)
function fitCover(c, aspect) {
  const ca = c.width / c.height;
  let sx = 0, sy = 0, sw = c.width, sh = c.height;
  if (ca > aspect) { sw = Math.round(c.height * aspect); sx = Math.round((c.width - sw) / 2); }
  else if (ca < aspect) { sh = Math.round(c.width / aspect); sy = Math.round((c.height - sh) / 2); }
  const o = document.createElement('canvas');
  o.width = sw; o.height = sh;
  o.getContext('2d').drawImage(c, sx, sy, sw, sh, 0, 0, sw, sh);
  return o;
}

/* ---------- one side (front/back) ---------- */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const LOUPE = 150;

function SideBox({ title, side, setSide }) {
  const cv = useRef(null);
  const lp = useRef(null);
  const wrap = useRef(null);
  const dragMode = useRef(null);
  const sideRef = useRef(side);
  sideRef.current = side;
  const [drag, setDrag] = useState(null); // { x, y, fx, fy } -> magnifier

  // preview + overlay + handles
  useEffect(() => {
    if (!side || !cv.current) return;
    const c = cv.current;
    const k = Math.min(1, 380 / side.src.width);
    c.width = Math.round(side.src.width * k);
    c.height = Math.round(side.src.height * k);
    const x = c.getContext('2d');
    x.drawImage(side.src, 0, 0, c.width, c.height);
    const L = side.l * c.width, R = side.r * c.width, T = side.t * c.height, Bm = side.b * c.height;
    x.fillStyle = 'rgba(5,8,14,.62)';
    x.fillRect(0, 0, c.width, T);
    x.fillRect(0, Bm, c.width, c.height - Bm);
    x.fillRect(0, T, L, Bm - T);
    x.fillRect(R, T, c.width - R, Bm - T);
    x.strokeStyle = '#2de2a0';
    x.lineWidth = 2;
    x.strokeRect(L, T, R - L, Bm - T);
    // handles
    x.fillStyle = '#2de2a0';
    const hs = 6;
    [[L, T], [R, T], [L, Bm], [R, Bm]].forEach(([hx, hy]) => { x.beginPath(); x.arc(hx, hy, hs + 1, 0, 6.2832); x.fill(); });
    x.fillStyle = '#04140d';
    x.strokeStyle = '#2de2a0';
    [[(L + R) / 2, T], [(L + R) / 2, Bm], [L, (T + Bm) / 2], [R, (T + Bm) / 2]].forEach(([hx, hy]) => {
      x.beginPath(); x.arc(hx, hy, hs, 0, 6.2832); x.fill(); x.stroke();
    });
  }, [side]);

  // magnifier
  useEffect(() => {
    if (!drag || !lp.current || !side) return;
    const c = lp.current;
    c.width = LOUPE;
    c.height = LOUPE;
    const x = c.getContext('2d');
    const rect = cv.current.getBoundingClientRect();
    const rs = 40 * (side.src.width / rect.width); // 40 screen-px er jayga boro kore dekhai
    const cx = drag.fx * side.src.width, cy = drag.fy * side.src.height;
    const sx0 = cx - rs / 2, sy0 = cy - rs / 2;
    x.fillStyle = '#000';
    x.fillRect(0, 0, LOUPE, LOUPE);
    x.imageSmoothingEnabled = true;
    x.drawImage(side.src, sx0, sy0, rs, rs, 0, 0, LOUPE, LOUPE);
    const m = (fx, isX) => ((isX ? fx * side.src.width - sx0 : fx * side.src.height - sy0) * LOUPE) / rs;
    x.strokeStyle = '#2de2a0';
    x.lineWidth = 2;
    x.strokeRect(m(side.l, true), m(side.t, false), m(side.r, true) - m(side.l, true), m(side.b, false) - m(side.t, false));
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
    const Lx = s0.l * rect.width, Rx = s0.r * rect.width, Ty = s0.t * rect.height, By = s0.b * rect.height;
    const px = fx * rect.width, py = fy * rect.height;
    const cands = [
      ['tl', Lx, Ty], ['tr', Rx, Ty], ['bl', Lx, By], ['br', Rx, By],
      ['t', clamp(px, Lx, Rx), Ty], ['b', clamp(px, Lx, Rx), By],
      ['l', Lx, clamp(py, Ty, By)], ['r', Rx, clamp(py, Ty, By)],
    ];
    let best = null, bd = Infinity;
    for (const [mode, cx, cy] of cands) {
      const dd = Math.hypot(px - cx, py - cy);
      if (dd < bd) { bd = dd; best = mode; }
    }
    const thr = e.pointerType === 'touch' ? 30 : 16;
    return bd <= thr ? best : null;
  };

  const onDown = (e) => {
    const mode = hit(e);
    if (!mode) return;
    e.preventDefault();
    cv.current.setPointerCapture(e.pointerId);
    dragMode.current = mode;
    onMove(e);
  };

  const onMove = (e) => {
    const mode = dragMode.current;
    if (!mode) {
      if (cv.current) {
        const hm = hit(e);
        cv.current.style.cursor = !hm ? 'default' : hm === 't' || hm === 'b' ? 'ns-resize' : hm === 'l' || hm === 'r' ? 'ew-resize' : hm === 'tl' || hm === 'br' ? 'nwse-resize' : 'nesw-resize';
      }
      return;
    }
    const cur = sideRef.current;
    const { fx, fy } = point(e);
    const MIN = 0.05;
    let { t, b, l, r } = cur;
    if (mode.includes('t')) t = clamp(fy, 0, b - MIN);
    if (mode.includes('b')) b = clamp(fy, t + MIN, 1);
    if (mode.includes('l')) l = clamp(fx, 0, r - MIN);
    if (mode.includes('r')) r = clamp(fx, l + MIN, 1);
    setSide({ ...cur, t, b, l, r });
    const focusX = mode.includes('l') ? l : mode.includes('r') ? r : fx;
    const focusY = mode.includes('t') ? t : mode.includes('b') ? b : fy;
    const wr = wrap.current.getBoundingClientRect();
    let lx = e.clientX - wr.left - LOUPE / 2;
    let ly = e.clientY - wr.top - LOUPE - 28;
    if (ly < 0) ly = e.clientY - wr.top + 36; // upore jayga na thakle niche
    lx = clamp(lx, 0, Math.max(0, wr.width - LOUPE));
    setDrag({ x: lx, y: ly, fx: focusX, fy: focusY });
  };

  const onUp = () => {
    dragMode.current = null;
    setDrag(null);
  };

  const onPick = async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const src = await loadFile(f);
    setSide({ src, ...detect(src) });
  };
  const upd = (k, v) => setSide({ ...side, [k]: v });
  const rot = () => {
    const src = rotate90(side.src);
    setSide({ src, ...detect(src) });
  };
  const redo = () => setSide({ ...side, ...detect(side.src) });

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
            <canvas
              ref={cv}
              className="idp-prev"
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
            />
            {drag && <canvas ref={lp} className="idp-loupe" style={{ left: drag.x, top: drag.y }} />}
          </div>
          <p className="idp-hint">সবুজ কোণা বা কিনারার বিন্দু ধরে টানুন। টানার সময় ম্যাগনিফাই গ্লাসে কার্ডের কিনারা বড় করে দেখা যাবে।</p>
          <div className="idp-row">
            <button className="idp-mini" onClick={redo}>অটো ক্রপ আবার</button>
            <button className="idp-mini" onClick={rot}>ঘোরান 90°</button>
            <label className="idp-mini">ছবি বদলান<input type="file" accept="image/*" onChange={onPick} hidden /></label>
          </div>
          <details className="idp-adj">
            <summary>সূক্ষ্ম সমন্বয় (স্লাইডার)</summary>
            {[['t', 'উপর', 0, 0.45], ['b', 'নিচ', 0.55, 1], ['l', 'বাম', 0, 0.45], ['r', 'ডান', 0.55, 1]].map(([k, n, mn, mx]) => (
              <label key={k} className="idp-sl">
                <span>{n}</span>
                <input type="range" min={mn} max={mx} step="0.001" value={side[k]} onChange={(e) => upd(k, parseFloat(e.target.value))} />
              </label>
            ))}
          </details>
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
    const c0 = (ref.r - ref.l) * ref.src.width;
    const c1 = (ref.b - ref.t) * ref.src.height;
    const aspect = c1 > c0 ? c0 / c1 : c1 / c0;
    const W = Number(width) || 85.6;
    setHeight(Math.round(W * aspect * 10) / 10);
  };

  async function build() {
    if (!layout) return null;
    setBusy(true); setErr('');
    try {
      const { jsPDF } = await import('jspdf');
      const doc = new jsPDF({ unit: 'mm', format: 'a4' });
      const imgs = [front, back].filter(Boolean).map((s) => fitCover(cropOut(s), layout.W / layout.H).toDataURL('image/jpeg', 0.95));
      const list = [];
      for (let i = 0; i < layout.n; i++) imgs.forEach((im) => list.push(im));
      const { W, H, gap, margin, cols, perPage } = layout;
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
        <p className="idp-lead">NID, ড্রাইভিং লাইসেন্স, স্টুডেন্ট কার্ড বা যেকোনো আইডি কার্ডের সামনে ও পেছনের ছবি দিন। কার্ড নিজে নিজে ক্রপ হবে, কয়টা কপি লাগবে লিখুন, A4 PDF রেডি হবে।</p>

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
          ছবি আপনার ব্রাউজারেই থাকে, কোনো সার্ভারে যায় না। প্রিন্টে &quot;Actual size / 100%&quot; বেছে নিন, নইলে কার্ডের মাপ বদলে যাবে। শুধু নিজের বা অনুমতিপ্রাপ্ত কার্ডের কপি করুন। অটো ক্রপ ঠিক না হলে &quot;হাতে ঠিক করুন&quot; ব্যবহার করুন।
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