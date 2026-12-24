'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';

/* 1.6 x 2 inch @300dpi = 480 x 600 px; A4 @300dpi = 2480 x 3508 px */
const PW = 480, PH = 600, AR = PH / PW;
const A4W = 2480, A4H = 3508, PER_PAGE = 20, MAX_PEOPLE = 20, MAXSIDE = 2400;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const hexToRgb = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

/* ---------- file / image helpers ---------- */
// chobi ke ekdom faka (ekrokom rong) dekhale true
function looksBlank(c) {
  const w = c.width, h = c.height;
  if (!w || !h) return true;
  const d = c.getContext('2d').getImageData(0, 0, w, h).data;
  const sx = Math.max(1, Math.floor(w / 24)), sy = Math.max(1, Math.floor(h / 24));
  let f = null;
  for (let y = 0; y < h; y += sy) for (let x = 0; x < w; x += sx) {
    const i = (y * w + x) * 4;
    if (!f) f = [d[i], d[i + 1], d[i + 2]];
    else if (Math.abs(d[i] - f[0]) + Math.abs(d[i + 1] - f[1]) + Math.abs(d[i + 2] - f[2]) > 12) return false;
  }
  return true;
}

function toCanvas(src) {
  const w0 = src.width || src.naturalWidth, h0 = src.height || src.naturalHeight;
  const s = Math.min(1, MAXSIDE / Math.max(w0, h0));
  const c = document.createElement('canvas');
  c.width = Math.round(w0 * s);
  c.height = Math.round(h0 * s);
  const cx = c.getContext('2d', { willReadFrequently: true });
  cx.fillStyle = '#ffffff'; // transparent PNG hole kalo na hoye sada dekhabe
  cx.fillRect(0, 0, c.width, c.height);
  cx.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

const decodeBitmap = (file) => createImageBitmap(file, { imageOrientation: 'from-image' });
const decodeImg = (file) => new Promise((res, rej) => {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => { res(img); setTimeout(() => URL.revokeObjectURL(url), 5000); };
  img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('img')); };
  img.src = url;
});

// ek poddhotite faka ashle onno poddhoti try kore
async function loadFile(file) {
  for (const method of [decodeBitmap, decodeImg]) {
    try {
      const s = await method(file);
      const c = toCanvas(s);
      if (s.close) s.close();
      if (!looksBlank(c)) return c;
    } catch (e) { /* porer poddhoti */ }
  }
  throw new Error('blank');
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

async function processPerson(p, s) {
  const SW = p.src.width, SH = p.src.height;
  const cw = Math.max(10, Math.round(p.crop.cw * SW)), ch = Math.round(cw * AR);
  const sx = clamp(Math.round(p.crop.cx * SW), 0, Math.max(0, SW - cw)), sy = clamp(Math.round(p.crop.cy * SH), 0, Math.max(0, SH - ch));
  let c = document.createElement('canvas');
  c.width = cw;
  c.height = ch;
  const cx = c.getContext('2d', { willReadFrequently: true });
  cx.fillStyle = '#ffffff';
  cx.fillRect(0, 0, cw, ch);
  cx.drawImage(p.src, sx, sy, cw, ch, 0, 0, cw, ch);
  const warns = [];
  if (cw < 200) warns.push('একটি ছবি খুব ছোট, মান ভালো নাও হতে পারে');
  c = resizeHQ(c, PW, PH);
  if (s.enh) enhanceCanvas(c);
  if (looksBlank(c)) warns.push('একটি ছবি ফাঁকা এসেছে, ফ্রেম ঠিক করে আবার চেষ্টা করুন');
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
    const added = [], failed = [];
    for (const f of files) {
      try {
        const src = await loadFile(f);
        added.push({ id: nextId.current++, name: f.name.replace(/\.[^.]+$/, ''), src, crop: await initialCrop(src), copies: clamp(Number(defCopies) || 4, 1, 20) });
      } catch (err) { failed.push(f.name); }
    }
    setPersons((cur) => [...cur, ...added].slice(0, MAX_PEOPLE));
    setStatus(failed.length ? `এই ছবি পড়া যায়নি (JPG বা PNG দিন): ${failed.join(', ')}` : '');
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

  const settingsKey = `${enh}`;
  async function processAll() {
    const w = [];
    const list = persons;
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      const key = settingsKey + JSON.stringify(p.crop);
      if (outs.current[p.id] && outs.current[p.id].key === key) continue;
      setStatus(`(${i + 1}/${list.length}) ${p.name}: প্রসেস হচ্ছে...`);
      await new Promise((r) => setTimeout(r, 20));
      const r = await processPerson(p, { enh });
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
        <p className="pp-lead">১.৬ × ২ ইঞ্চি (৪০.৬ × ৫০.৮ মিমি)। সর্বোচ্চ ২০ জনের ছবি দিন, প্রত্যেকের কয়টা কপি লাগবে লিখুন। ছবি নিজে নিজে এনহ্যান্স ও ৩০০ DPI মাপে বড়-ছোট হয়ে A4 পাতায় (এক পাতায় ২০টি) সাজানো PDF হবে।</p>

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
        </div>

        <p className="pp-note">
          ছবি আপনার ব্রাউজারেই থাকে, কোনো সার্ভারে যায় না। প্রিন্টে &quot;Actual size / 100%&quot; বেছে নিন, নইলে ১.৬×২ ইঞ্চি মাপ বদলে যাবে। মুখ নতুন করে বানানো হয় না, তাই চেহারা বদলায় না।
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