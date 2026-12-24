'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';

/* 1.6 x 2 inch @300dpi = 480 x 600 px; A4 @300dpi = 2480 x 3508 px */
const PW = 480, PH = 600, AR = PH / PW;
const A4W = 2480, A4H = 3508, PER_PAGE = 20, MAX_PEOPLE = 20, MAXSIDE = 2400;
const TJS_URL = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1';
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const hexToRgb = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

/* ---------- file / image helpers ---------- */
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
  const w0 = src.width || src.naturalWidth, h0 = src.height || src.naturalHeight;
  const s = Math.min(1, MAXSIDE / Math.max(w0, h0));
  const c = document.createElement('canvas');
  c.width = Math.round(w0 * s);
  c.height = Math.round(h0 * s);
  const cx = c.getContext('2d');
  cx.fillStyle = '#ffffff'; // transparent PNG hole kalo na hoye sada dekhabe
  cx.fillRect(0, 0, c.width, c.height);
  cx.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

// bhalo quality-te boro/choto kora (choto korar shomoy dhape dhape)
function resizeHQ(src, W, H) {
  let cur = src;
  while (cur.width / 2 >= W && cur.height / 2 >= H) {
    const t = document.createElement('canvas');
    t.width = Math.round(cur.width / 2);
    t.height = Math.round(cur.height / 2);
    const x = t.getContext('2d');
    x.imageSmoothingEnabled = true;
    x.imageSmoothingQuality = 'high';
    x.drawImage(cur, 0, 0, t.width, t.height);
    cur = t;
  }
  const o = document.createElement('canvas');
  o.width = W;
  o.height = H;
  const x = o.getContext('2d');
  x.imageSmoothingEnabled = true;
  x.imageSmoothingQuality = 'high';
  x.drawImage(cur, 0, 0, W, H);
  return o;
}

// Auto enhance: auto-levels + halka gamma + rong + sharpen (kono AI lage na, mukh bodlay na)
function enhanceCanvas(c) {
  const w = c.width, h = c.height, N = w * h, x = c.getContext('2d');
  const img = x.getImageData(0, 0, w, h), d = img.data;
  const hist = new Uint32Array(256);
  let sum = 0;
  for (let i = 0; i < N; i++) {
    const l = Math.round(0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]);
    hist[l]++;
    sum += l;
  }
  const pct = (p) => { let acc = 0; const t = p * N; for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc >= t) return i; } return 255; };
  let lo = pct(0.01), hi = pct(0.995);
  if (hi - lo < 60) { lo = 0; hi = 255; }
  const scale = clamp(255 / (hi - lo), 1, 1.35);
  const meanN = clamp(((sum / N - lo) * scale) / 255, 0.08, 0.92);
  const gamma = clamp(Math.log(0.48) / Math.log(meanN), 0.82, 1.2);
  const lut = new Uint8Array(256);
  for (let v = 0; v < 256; v++) lut[v] = Math.round(Math.pow(clamp(((v - lo) * scale) / 255, 0, 1), gamma) * 255);
  for (let i = 0; i < N; i++) {
    let r = lut[d[i * 4]], g = lut[d[i * 4 + 1]], b = lut[d[i * 4 + 2]];
    const l = 0.299 * r + 0.587 * g + 0.114 * b;
    r = l + (r - l) * 1.08; g = l + (g - l) * 1.08; b = l + (b - l) * 1.08;
    d[i * 4] = clamp(r, 0, 255); d[i * 4 + 1] = clamp(g, 0, 255); d[i * 4 + 2] = clamp(b, 0, 255);
  }
  // unsharp mask (3x3 box blur)
  const src = new Uint8ClampedArray(d);
  const amt = 0.6;
  for (let y = 1; y < h - 1; y++) for (let xx = 1; xx < w - 1; xx++) {
    const i = (y * w + xx) * 4;
    for (let k = 0; k < 3; k++) {
      let s = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += src[((y + dy) * w + xx + dx) * 4 + k];
      const blur = s / 9;
      d[i + k] = clamp(src[i + k] + amt * (src[i + k] - blur), 0, 255);
    }
  }
  x.putImageData(img, 0, 0);
}

/* ---------- crop frame math (aspect 4:5 lock) ---------- */
function cornerResize(mode, c0, fx, fy, SW, SH) {
  const k = (AR * SW) / SH; // cw -> ch (fraction)
  const ch0 = c0.cw * k;
  const anchors = {
    br: { ax: c0.cx, ay: c0.cy }, tl: { ax: c0.cx + c0.cw, ay: c0.cy + ch0 },
    bl: { ax: c0.cx + c0.cw, ay: c0.cy }, tr: { ax: c0.cx, ay: c0.cy + ch0 },
  };
  const { ax, ay } = anchors[mode];
  const right = mode === 'br' || mode === 'tr', down = mode === 'br' || mode === 'bl';
  const maxX = right ? 1 - ax : ax, maxY = (down ? 1 - ay : ay) / k;
  let cw = Math.max(Math.abs(fx - ax), Math.abs(fy - ay) / k);
  cw = clamp(cw, 0.08, Math.max(0.08, Math.min(maxX, maxY, 1)));
  const ch = cw * k;
  return { cx: right ? ax : ax - cw, cy: down ? ay : ay - ch, cw };
}

async function initialCrop(src) {
  const SW = src.width, SH = src.height;
  const maxCw = Math.min(1, SH / (AR * SW));
  let cw = maxCw * 0.92, cx = (1 - cw) / 2, cy = 0.03;
  try {
    if ('FaceDetector' in window) {
      const f = await new window.FaceDetector({ fastMode: true, maxDetectedFaces: 1 }).detect(src);
      if (f && f[0]) {
        const b = f[0].boundingBox;
        const wpx = clamp(b.width * 2.2, SW * 0.1, Math.min(SW, SH / AR)), hpx = wpx * AR;
        cw = wpx / SW;
        cx = clamp(b.x + b.width / 2 - wpx / 2, 0, SW - wpx) / SW;
        cy = clamp(b.y + b.height / 2 - hpx * 0.42, 0, SH - hpx) / SH;
      }
    }
  } catch (e) { /* browser-e FaceDetector nai */ }
  return { cx, cy, cw };
}

/* ---------- A4 page ---------- */
function buildPages(persons, outs, separate) {
  const pages = [];
  let cur = [];
  const flush = () => { if (cur.length) { while (cur.length < PER_PAGE) cur.push(null); pages.push(cur); cur = []; } };
  persons.forEach((p) => {
    const o = outs[p.id];
    if (!o) return;
    for (let i = 0; i < p.copies; i++) {
      if (cur.length === PER_PAGE) flush();
      cur.push(o);
    }
    if (separate) flush();
  });
  flush();
  return pages;
}

function drawPage(items, border) {
  const c = document.createElement('canvas');
  c.width = A4W;
  c.height = A4H;
  const x = c.getContext('2d');
  x.fillStyle = '#FFFFFF';
  x.fillRect(0, 0, A4W, A4H);
  const bw = border ? 20 : 0, blockW = PW + 2 * bw, blockH = PH + 2 * bw;
  const cols = 4, rows = 5, gapX = 30, gapY = 30;
  const gridW = cols * blockW + (cols - 1) * gapX, gridH = rows * blockH + (rows - 1) * gapY;
  const sx = (A4W - gridW) / 2, sy = (A4H - gridH) / 2;
  items.forEach((it, i) => {
    if (!it) return;
    const px = sx + (i % cols) * (blockW + gapX), py = sy + Math.floor(i / cols) * (blockH + gapY);
    if (border) {
      x.strokeStyle = '#E0E0E0';
      x.lineWidth = 2;
      x.strokeRect(px, py, blockW, blockH);
    }
    x.drawImage(it, px + bw, py + bw, PW, PH);
  });
  return c;
}

/* ---------- AI (free): alada Web Worker-e chole, tai page atke na. timeout + cancel ache ---------- */
const AI_WORKER = `
var T = null, models = {};
function lib() { if (!T) T = import('${TJS_URL}'); return T; }
async function mk(make) {
  var devices = (typeof navigator !== 'undefined' && navigator.gpu) ? ['webgpu', 'wasm'] : ['wasm'];
  var err;
  for (var i = 0; i < devices.length; i++) { try { return await make(devices[i]); } catch (e) { err = e; } }
  throw err;
}
function toRGB(data, w, h) {
  var o = new Uint8ClampedArray(w * h * 3), j = 0;
  for (var i = 0; i < w * h; i++) { o[j++] = data[i * 4]; o[j++] = data[i * 4 + 1]; o[j++] = data[i * 4 + 2]; }
  return o;
}
self.onmessage = async function (e) {
  var m = e.data, id = m.id;
  function prog(p) { if (p && p.status === 'progress') self.postMessage({ id: id, progress: Math.round(p.progress || 0) }); }
  try {
    var t = await lib();
    var image = new t.RawImage(toRGB(new Uint8ClampedArray(m.data), m.w, m.h), m.w, m.h, 3);
    if (m.type === 'up') {
      if (!models.up) models.up = mk(function (device) {
        return t.pipeline('image-to-image', 'Xenova/swin2SR-lightweight-x2-64', { dtype: 'fp32', device: device, progress_callback: prog });
      });
      var up = await models.up;
      self.postMessage({ id: id, stage: 'infer' });
      var out = await up(image);
      if (Array.isArray(out)) out = out[0];
      var copy = new Uint8ClampedArray(out.data);
      self.postMessage({ id: id, result: { w: out.width, h: out.height, ch: out.channels, data: copy.buffer } }, [copy.buffer]);
    } else {
      if (!models.bg) models.bg = (async function () {
        var model = await mk(function (device) { return t.AutoModel.from_pretrained('Xenova/modnet', { dtype: 'fp32', device: device, progress_callback: prog }); });
        var processor = await t.AutoProcessor.from_pretrained('Xenova/modnet');
        return { model: model, processor: processor };
      })();
      var b = await models.bg;
      self.postMessage({ id: id, stage: 'infer' });
      var px = await b.processor(image);
      var res = await b.model({ input: px.pixel_values });
      var mask = await t.RawImage.fromTensor(res.output[0].mul(255).to('uint8')).resize(m.w, m.h);
      var ch = mask.channels || 1, alpha = new Uint8Array(m.w * m.h);
      for (var i = 0; i < alpha.length; i++) alpha[i] = mask.data[i * ch];
      self.postMessage({ id: id, result: { alpha: alpha.buffer } }, [alpha.buffer]);
    }
  } catch (err) {
    self.postMessage({ id: id, error: String(err && err.message ? err.message : err) });
  }
};
`;

let aiWorker = null, aiSeq = 0, aiJob = null, aiDead = false;
function killAI() {
  aiDead = true; // ei session-e ar AI chalabo na (jate bar bar atke na)
  if (aiWorker) { aiWorker.terminate(); aiWorker = null; }
  if (aiJob) { const j = aiJob; aiJob = null; clearTimeout(j.timer); j.reject(new Error('stopped')); }
}
function aiCall(msg, transfer, report, label) {
  return new Promise((resolve, reject) => {
    if (aiDead) { reject(new Error('ai-off')); return; }
    try {
      if (!aiWorker) {
        aiWorker = new Worker(URL.createObjectURL(new Blob([AI_WORKER], { type: 'text/javascript' })), { type: 'module' });
        aiWorker.onmessage = (e) => {
          const m = e.data;
          if (!aiJob || m.id !== aiJob.id) return;
          const j = aiJob;
          if (m.error) { aiJob = null; clearTimeout(j.timer); j.reject(new Error(m.error)); }
          else if (m.result) { aiJob = null; clearTimeout(j.timer); j.resolve(m.result); }
          else if (m.stage === 'infer') { j.arm(100000); j.report(`${label} হচ্ছে...`); }
          else if (typeof m.progress === 'number') { j.arm(120000); j.report(`${label}: মডেল ডাউনলোড ${m.progress}% (প্রথমবার শুধু)`); }
        };
        aiWorker.onerror = () => killAI();
      }
    } catch (e) { aiDead = true; reject(e); return; }
    const job = { id: ++aiSeq, report, resolve, reject, timer: null };
    job.arm = (ms) => { clearTimeout(job.timer); job.timer = setTimeout(() => killAI(), ms); };
    aiJob = job;
    job.arm(120000);
    report(`${label}: AI প্রস্তুত হচ্ছে...`);
    aiWorker.postMessage({ ...msg, id: job.id }, transfer);
  });
}

async function aiUpscale(canvas, report) {
  const w = canvas.width, h = canvas.height;
  const rgba = canvas.getContext('2d').getImageData(0, 0, w, h).data;
  const r = await aiCall({ type: 'up', w, h, data: rgba.buffer }, [rgba.buffer], report, 'AI আপস্কেল');
  const o = document.createElement('canvas');
  o.width = r.w;
  o.height = r.h;
  const id = new ImageData(r.w, r.h), d = new Uint8ClampedArray(r.data);
  for (let i = 0; i < r.w * r.h; i++) {
    id.data[i * 4] = d[i * r.ch];
    id.data[i * 4 + 1] = d[i * r.ch + 1];
    id.data[i * 4 + 2] = d[i * r.ch + 2];
    id.data[i * 4 + 3] = 255;
  }
  o.getContext('2d').putImageData(id, 0, 0);
  return o;
}

async function removeBg(canvas, bgColor, report) {
  const w = canvas.width, h = canvas.height, ctx = canvas.getContext('2d');
  const id = ctx.getImageData(0, 0, w, h);
  const copy = new Uint8ClampedArray(id.data); // worker-e pathanor jonno
  const r = await aiCall({ type: 'bg', w, h, data: copy.buffer }, [copy.buffer], report, 'ব্যাকগ্রাউন্ড');
  const alpha = new Uint8Array(r.alpha), d = id.data;
  const [br, bg, bb] = hexToRgb(bgColor);
  for (let i = 0; i < w * h; i++) {
    const a = alpha[i] / 255;
    d[i * 4] = d[i * 4] * a + br * (1 - a);
    d[i * 4 + 1] = d[i * 4 + 1] * a + bg * (1 - a);
    d[i * 4 + 2] = d[i * 4 + 2] * a + bb * (1 - a);
  }
  ctx.putImageData(id, 0, 0);
}

async function processPerson(p, s, report) {
  const SW = p.src.width, SH = p.src.height;
  const cw = Math.max(10, Math.round(p.crop.cw * SW)), ch = Math.round(cw * AR);
  const sx = clamp(Math.round(p.crop.cx * SW), 0, Math.max(0, SW - cw)), sy = clamp(Math.round(p.crop.cy * SH), 0, Math.max(0, SH - ch));
  let c = document.createElement('canvas');
  c.width = cw;
  c.height = ch;
  c.getContext('2d').drawImage(p.src, sx, sy, cw, ch, 0, 0, cw, ch);
  const warns = [];
  if (s.aiUp && cw < PW) {
    try {
      c = await aiUpscale(c, report);
      if (c.width < PW * 0.9) c = await aiUpscale(c, report);
    } catch (e) { warns.push('AI আপস্কেল চালু হয়নি, সাধারণ আপস্কেল হয়েছে'); }
  }
  if (cw < 200) warns.push('ছবিটা খুব ছোট, মান ভালো নাও হতে পারে');
  c = resizeHQ(c, PW, PH);
  if (s.enh) enhanceCanvas(c);
  if (s.bg) {
    try { await removeBg(c, s.bgColor, report); } catch (e) { warns.push('ব্যাকগ্রাউন্ড সরানো যায়নি'); }
  }
  return { canvas: c, warns };
}

/* ---------- crop box (drag / resize, 4:5 lock) ---------- */
function Cropper({ src, crop, onChange }) {
  const cv = useRef(null);
  const drag = useRef(null);
  const SW = src.width, SH = src.height, k = (AR * SW) / SH;

  useEffect(() => {
    const c = cv.current;
    if (!c) return;
    const s = Math.min(1, 240 / SW);
    c.width = Math.round(SW * s);
    c.height = Math.round(SH * s);
    const x = c.getContext('2d');
    x.drawImage(src, 0, 0, c.width, c.height);
    const L = crop.cx * c.width, T = crop.cy * c.height, W = crop.cw * c.width, H = crop.cw * k * c.height;
    x.fillStyle = 'rgba(5,8,14,.62)';
    x.beginPath();
    x.rect(0, 0, c.width, c.height);
    x.rect(L, T, W, H);
    x.fill('evenodd');
    x.strokeStyle = '#2de2a0';
    x.lineWidth = 2;
    x.strokeRect(L, T, W, H);
    x.strokeStyle = 'rgba(45,226,160,.55)';
    x.setLineDash([4, 4]);
    x.beginPath();
    x.ellipse(L + W / 2, T + H * 0.44, W * 0.3, H * 0.34, 0, 0, 6.2832);
    x.stroke();
    x.setLineDash([]);
    x.fillStyle = '#2de2a0';
    [[L, T], [L + W, T], [L, T + H], [L + W, T + H]].forEach(([hx, hy]) => { x.beginPath(); x.arc(hx, hy, 6, 0, 6.2832); x.fill(); });
  }, [src, crop, SW, SH, k]);

  const pt = (e) => {
    const r = cv.current.getBoundingClientRect();
    return { r, fx: clamp((e.clientX - r.left) / r.width, 0, 1), fy: clamp((e.clientY - r.top) / r.height, 0, 1) };
  };
  const hit = (e) => {
    const { r, fx, fy } = pt(e);
    const ch = crop.cw * k;
    const corners = [['tl', crop.cx, crop.cy], ['tr', crop.cx + crop.cw, crop.cy], ['bl', crop.cx, crop.cy + ch], ['br', crop.cx + crop.cw, crop.cy + ch]];
    const thr = e.pointerType === 'touch' ? 30 : 16;
    let best = null, bd = Infinity;
    corners.forEach(([m, x, y]) => { const dd = Math.hypot((fx - x) * r.width, (fy - y) * r.height); if (dd < bd) { bd = dd; best = m; } });
    if (bd <= thr) return best;
    return fx >= crop.cx && fx <= crop.cx + crop.cw && fy >= crop.cy && fy <= crop.cy + ch ? 'move' : null;
  };
  const down = (e) => {
    const mode = hit(e);
    if (!mode) return;
    e.preventDefault();
    cv.current.setPointerCapture(e.pointerId);
    const { fx, fy } = pt(e);
    drag.current = { mode, sx: fx, sy: fy, c0: { ...crop } };
  };
  const move = (e) => {
    const dg = drag.current;
    if (!dg) {
      const m = hit(e);
      cv.current.style.cursor = !m ? 'default' : m === 'move' ? 'move' : 'nwse-resize';
      return;
    }
    const { fx, fy } = pt(e);
    if (dg.mode === 'move') {
      const ch = dg.c0.cw * k;
      onChange({ ...dg.c0, cx: clamp(dg.c0.cx + fx - dg.sx, 0, 1 - dg.c0.cw), cy: clamp(dg.c0.cy + fy - dg.sy, 0, 1 - ch) });
    } else onChange(cornerResize(dg.mode, dg.c0, fx, fy, SW, SH));
  };
  const up = () => { drag.current = null; };
  return <canvas ref={cv} className="pp-crop" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />;
}

/* ---------- page ---------- */
export default function PassportPhotoMaker() {
  const [persons, setPersons] = useState([]);
  const [defCopies, setDefCopies] = useState(4);
  const [enh, setEnh] = useState(true);
  const [aiUp, setAiUp] = useState(true);
  const [bg, setBg] = useState(false);
  const [bgColor, setBgColor] = useState('#ffffff');
  const [border, setBorder] = useState(true);
  const [separate, setSeparate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [warns, setWarns] = useState([]);
  const [thumbs, setThumbs] = useState({});
  const outs = useRef({});
  const nextId = useRef(1);

  const total = useMemo(() => persons.reduce((a, p) => a + p.copies, 0), [persons]);
  const pageCount = useMemo(() => {
    if (!separate) return Math.ceil(total / PER_PAGE);
    return persons.reduce((a, p) => a + Math.ceil(p.copies / PER_PAGE), 0);
  }, [persons, total, separate]);

  const addFiles = async (e) => {
    const files = Array.from(e.target.files || []).slice(0, MAX_PEOPLE - persons.length);
    e.target.value = '';
    if (!files.length) return;
    setStatus('ছবি পড়া হচ্ছে...');
    const added = [];
    for (const f of files) {
      try {
        const src = await loadFile(f);
        added.push({ id: nextId.current++, name: f.name.replace(/\.[^.]+$/, ''), src, crop: await initialCrop(src), copies: clamp(Number(defCopies) || 4, 1, 20) });
      } catch (err) { /* ei file porha gelo na */ }
    }
    setPersons((cur) => [...cur, ...added].slice(0, MAX_PEOPLE));
    setStatus('');
  };

  const update = (id, patch) => {
    setPersons((cur) => cur.map((p) => (p.id === id ? { ...p, ...patch } : p)));
    if (patch.crop) delete outs.current[id];
  };
  const remove = (id) => {
    setPersons((cur) => cur.filter((p) => p.id !== id));
    delete outs.current[id];
    setThumbs((t) => { const n = { ...t }; delete n[id]; return n; });
  };

  const settingsKey = `${enh}|${aiUp}|${bg}|${bgColor}`;
  async function processAll() {
    const w = [];
    const list = persons;
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      const key = settingsKey + JSON.stringify(p.crop);
      if (outs.current[p.id] && outs.current[p.id].key === key) continue;
      const report = (m) => setStatus(`(${i + 1}/${list.length}) ${p.name}: ${m}`);
      report('প্রসেস হচ্ছে...');
      await new Promise((r) => setTimeout(r, 20));
      const r = await processPerson(p, { enh, aiUp, bg, bgColor }, report);
      outs.current[p.id] = { key, canvas: r.canvas };
      r.warns.forEach((m) => { if (!w.includes(m)) w.push(m); });
      setThumbs((t) => ({ ...t, [p.id]: r.canvas.toDataURL('image/jpeg', 0.8) }));
    }
    setWarns(w);
    const map = {};
    list.forEach((p) => { map[p.id] = outs.current[p.id].canvas; });
    return map;
  }

  async function exportAs(kind) {
    if (!persons.length || busy) return;
    setBusy(true);
    try {
      const map = await processAll();
      setStatus('A4 পাতা সাজানো হচ্ছে...');
      await new Promise((r) => setTimeout(r, 20));
      const pages = buildPages(persons, map, separate);
      if (kind === 'jpg') {
        for (let i = 0; i < pages.length; i++) {
          const c = drawPage(pages[i], border);
          const a = document.createElement('a');
          a.download = `passport-photo-a4-${i + 1}.jpg`;
          a.href = c.toDataURL('image/jpeg', 0.95);
          a.click();
          await new Promise((r) => setTimeout(r, 500));
        }
      } else {
        const { jsPDF } = await import('jspdf');
        const doc = new jsPDF('p', 'mm', 'a4');
        for (let i = 0; i < pages.length; i++) {
          if (i > 0) doc.addPage();
          doc.addImage(drawPage(pages[i], border).toDataURL('image/jpeg', 0.95), 'JPEG', 0, 0, 210, 297);
        }
        if (kind === 'print') window.open(doc.output('bloburl'), '_blank');
        else doc.save('passport-photo-a4.pdf');
      }
      setStatus('হয়ে গেছে।');
    } catch (err) {
      setStatus('কিছু একটা সমস্যা হয়েছে। আবার চেষ্টা করুন।');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="pp">
      <style dangerouslySetInnerHTML={{ __html: css }} />
      <div className="pp-wrap">
        <Link href="/online-tools" className="pp-back">← সব টুলস</Link>
        <h1>পাসপোর্ট ছবি মেকার</h1>
        <p className="pp-lead">১.৬ × ২ ইঞ্চি (৪০.৬ × ৫০.৮ মিমি)। সর্বোচ্চ ২০ জনের ছবি দিন, প্রত্যেকের কয়টা কপি লাগবে লিখুন। ছবি নিজে নিজে এনহ্যান্স ও আপস্কেল হয়ে A4 পাতায় (এক পাতায় ২০টি) সাজানো PDF হবে।</p>

        <div className="pp-panel">
          <label className="pp-add">
            <i className="fas fa-plus"></i> ছবি যোগ করুন ({persons.length}/{MAX_PEOPLE})
            <input type="file" accept="image/*" multiple hidden onChange={addFiles} disabled={persons.length >= MAX_PEOPLE} />
          </label>
          <label className="pp-f">
            <span>নতুন ছবিতে কপি</span>
            <input type="number" min="1" max="20" value={defCopies} onChange={(e) => setDefCopies(e.target.value)} />
          </label>
          <button type="button" className="pp-mini" onClick={() => setPersons((cur) => cur.map((p) => ({ ...p, copies: clamp(Number(defCopies) || 1, 1, 20) })))}>সবাইকে এই কপি দিন</button>
        </div>

        <div className="pp-opts">
          <label><input type="checkbox" checked={enh} onChange={(e) => setEnh(e.target.checked)} /> অটো এনহ্যান্স (আলো, রং, শার্প)</label>
          <label><input type="checkbox" checked={aiUp} onChange={(e) => setAiUp(e.target.checked)} /> AI আপস্কেল (ছোট ছবির জন্য)</label>
          <label><input type="checkbox" checked={bg} onChange={(e) => setBg(e.target.checked)} /> AI ব্যাকগ্রাউন্ড বদল</label>
          {bg && (
            <span className="pp-colors">
              {['#ffffff', '#2f6bff', '#9fc9ff'].map((c) => (
                <button key={c} type="button" className={`pp-sw ${bgColor === c ? 'on' : ''}`} style={{ background: c }} onClick={() => setBgColor(c)} aria-label={c} />
              ))}
              <input type="color" value={bgColor} onChange={(e) => setBgColor(e.target.value)} />
            </span>
          )}
          <label><input type="checkbox" checked={border} onChange={(e) => setBorder(e.target.checked)} /> সাদা বর্ডার ও কাটার লাইন</label>
          <label><input type="checkbox" checked={separate} onChange={(e) => setSeparate(e.target.checked)} /> প্রত্যেকের জন্য নতুন পাতা</label>
        </div>

        {persons.length === 0 ? (
          <label className="pp-drop">
            <i className="fas fa-cloud-arrow-up"></i>
            <span>এক বা একাধিক ছবি বেছে নিন (সর্বোচ্চ ২০টি)</span>
            <input type="file" accept="image/*" multiple hidden onChange={addFiles} />
          </label>
        ) : (
          <div className="pp-list">
            {persons.map((p, i) => (
              <div className="pp-row" key={p.id}>
                <Cropper src={p.src} crop={p.crop} onChange={(crop) => update(p.id, { crop })} />
                <div className="pp-side">
                  <div className="pp-name">{i + 1}. {p.name}</div>
                  <label className="pp-f">
                    <span>কয় কপি (১-২০)</span>
                    <input type="number" min="1" max="20" value={p.copies} onChange={(e) => update(p.id, { copies: clamp(Math.floor(Number(e.target.value) || 1), 1, 20) })} />
                  </label>
                  {thumbs[p.id] && outs.current[p.id] && <img className="pp-thumb" src={thumbs[p.id]} alt="ফলাফল" />}
                  <div className="pp-actions-mini">
                    <button type="button" className="pp-mini" onClick={async () => update(p.id, { crop: await initialCrop(p.src) })}>ফ্রেম রিসেট</button>
                    <button type="button" className="pp-mini del" onClick={() => remove(p.id)}>মুছুন</button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
        {persons.length > 0 && <p className="pp-hint">সবুজ ফ্রেমের ভেতরে ধরে টানলে ফ্রেম সরবে, কোণা টানলে ছোট-বড় হবে (অনুপাত ৪:৫ ঠিক থাকবে)। ডটেড ডিম্বাকৃতি মাথার জায়গার গাইড।</p>}

        {persons.length > 0 && (
          <p className="pp-info">মোট {total}টি ছবি, {pageCount} পাতা (A4)।</p>
        )}
        {status && <p className="pp-stat">{status}</p>}
        {warns.map((w) => <p className="pp-warn" key={w}>{w}</p>)}

        <div className="pp-actions">
          <button className="pp-btn p" onClick={() => exportAs('pdf')} disabled={!persons.length || busy}>{busy ? 'তৈরি হচ্ছে...' : 'A4 PDF ডাউনলোড'}</button>
          <button className="pp-btn g" onClick={() => exportAs('print')} disabled={!persons.length || busy}>প্রিভিউ / প্রিন্ট</button>
          <button className="pp-btn g" onClick={() => exportAs('jpg')} disabled={!persons.length || busy}>JPG (প্রতি পাতা)</button>
          {busy && (aiUp || bg) && (
            <button className="pp-btn g" onClick={() => { killAI(); setStatus('AI বাদ দেওয়া হয়েছে, সাধারণ পদ্ধতিতে চলছে...'); }}>AI বাদ দিন (সরাসরি তৈরি করুন)</button>
          )}
        </div>

        <p className="pp-note">
          ছবি আপনার ব্রাউজারেই থাকে, কোনো সার্ভারে যায় না। প্রিন্টে &quot;Actual size / 100%&quot; বেছে নিন, নইলে ১.৬×২ ইঞ্চি মাপ বদলে যাবে। AI আপস্কেল ও ব্যাকগ্রাউন্ড বদল প্রথমবার ব্যবহারে কিছু MB-র মডেল নামায়, তাই একটু সময় লাগবে। AI সুবিধা চালু না হলে সাধারণ এনহ্যান্স দিয়েই কাজ হবে। মুখ নতুন করে বানানো হয় না, তাই চেহারা বদলায় না।
        </p>
      </div>
    </div>
  );
}

const css = `
.pp{color:#f1f5f9;padding:24px 0 80px;--n:#2de2a0}
.pp *{box-sizing:border-box}
.pp-wrap{max-width:1000px;margin:0 auto;padding:0 20px}
.pp-back{color:#9aa7b8;text-decoration:none;font-size:.9rem}
.pp-back:hover{color:var(--n)}
.pp h1{font-size:clamp(1.6rem,3.4vw,2.4rem);margin:14px 0 8px;color:#fff}
.pp-lead{color:#9aa7b8;max-width:46em;margin-bottom:22px;line-height:1.7}
.pp-panel{display:flex;gap:16px;flex-wrap:wrap;align-items:flex-end;padding:16px;border:1px solid #26303a;border-radius:14px;background:rgba(18,22,30,.78)}
.pp-add{display:inline-flex;align-items:center;gap:8px;padding:12px 20px;border-radius:10px;background:var(--n);color:#04140d;font-weight:600;cursor:pointer;box-shadow:0 0 20px rgba(45,226,160,.4)}
.pp-f{display:flex;flex-direction:column;gap:6px;font-size:.88rem;color:#c3d1de}
.pp-f input[type=number]{width:110px;padding:9px 12px;border-radius:8px;border:1px solid #2f3b47;background:#0d1118;color:#fff;font-size:1rem}
.pp-f input:focus{outline:none;border-color:var(--n);box-shadow:0 0 12px rgba(45,226,160,.35)}
.pp-opts{display:flex;gap:10px 22px;flex-wrap:wrap;align-items:center;margin:14px 0;color:#c3d1de;font-size:.92rem}
.pp-opts label{display:flex;align-items:center;gap:8px}
.pp-opts input[type=checkbox]{accent-color:#2de2a0;width:17px;height:17px}
.pp-colors{display:inline-flex;gap:8px;align-items:center}
.pp-sw{width:26px;height:26px;border-radius:50%;border:2px solid #3a4756;cursor:pointer}
.pp-sw.on{border-color:var(--n);box-shadow:0 0 10px rgba(45,226,160,.6)}
.pp-colors input[type=color]{width:30px;height:28px;border:none;background:none;padding:0}
.pp-drop{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;height:200px;border:1.5px dashed rgba(45,226,160,.5);border-radius:14px;cursor:pointer;color:#c3d1de;text-align:center;margin-top:10px}
.pp-drop i{font-size:1.8rem;color:var(--n)}
.pp-list{display:grid;grid-template-columns:repeat(2,1fr);gap:14px;margin-top:10px}
.pp-row{display:flex;gap:14px;padding:14px;border:1px solid #26303a;border-radius:14px;background:rgba(18,22,30,.78);transition:border-color .25s,box-shadow .25s}
.pp-row:hover{border-color:var(--n);box-shadow:0 0 0 1px var(--n),0 0 20px rgba(45,226,160,.3)}
.pp-crop{width:150px;max-width:45%;height:auto;border-radius:10px;touch-action:none;user-select:none;flex:none;align-self:flex-start}
.pp-side{display:flex;flex-direction:column;gap:10px;min-width:0;flex:1}
.pp-name{font-weight:600;color:#fff;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pp-thumb{width:64px;height:80px;object-fit:cover;border-radius:6px;border:1px solid #2f3b47}
.pp-actions-mini{display:flex;gap:8px;flex-wrap:wrap}
.pp-mini{padding:7px 12px;border:1px solid #2f3b47;border-radius:8px;background:transparent;color:#e6edf5;font-size:.82rem;cursor:pointer}
.pp-mini:hover{border-color:var(--n);color:var(--n)}
.pp-mini.del:hover{border-color:#ff7a6a;color:#ff7a6a}
.pp-hint{margin-top:10px;color:#8696a8;font-size:.82rem;line-height:1.6}
.pp-info{margin-top:14px;color:#d6fff0}
.pp-stat{margin-top:8px;color:#d6fff0;font-size:.9rem}
.pp-warn{margin-top:6px;color:#ffcf7a;font-size:.85rem}
.pp-actions{display:flex;gap:12px;flex-wrap:wrap;margin-top:18px}
.pp-btn{padding:13px 26px;border-radius:10px;font-weight:600;font-size:1rem;cursor:pointer;border:none;transition:transform .2s,box-shadow .2s}
.pp-btn:hover:not(:disabled){transform:translateY(-2px)}
.pp-btn:disabled{opacity:.5;cursor:not-allowed}
.pp-btn.p{background:var(--n);color:#04140d;box-shadow:0 0 22px rgba(45,226,160,.45)}
.pp-btn.g{background:transparent;color:#fff;border:1.5px solid rgba(45,226,160,.55)}
.pp-note{margin-top:22px;color:#8696a8;font-size:.85rem;line-height:1.7;max-width:52em}
@media (max-width:760px){.pp-list{grid-template-columns:1fr}}
`;