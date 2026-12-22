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

// Auto detect: kinara theke background rong dhore card-er bounding box khuje
function detect(canvas) {
  const s = Math.min(1, 500 / Math.max(canvas.width, canvas.height));
  const w = Math.max(10, Math.round(canvas.width * s));
  const h = Math.max(10, Math.round(canvas.height * s));
  const sm = document.createElement('canvas');
  sm.width = w;
  sm.height = h;
  const ctx = sm.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(canvas, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;

  const m = Math.max(2, Math.round(0.03 * Math.min(w, h)));
  const R = [], G = [], B = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (x < m || x >= w - m || y < m || y >= h - m) {
        const i = (y * w + x) * 4;
        R.push(d[i]); G.push(d[i + 1]); B.push(d[i + 2]);
      }
    }
  }
  const med = (a) => a.sort((p, q) => p - q)[a.length >> 1];
  const br = med(R), bg = med(G), bb = med(B);

  const dist = new Uint16Array(w * h);
  const hist = new Array(256).fill(0);
  for (let i = 0; i < w * h; i++) {
    const v = Math.abs(d[i * 4] - br) + Math.abs(d[i * 4 + 1] - bg) + Math.abs(d[i * 4 + 2] - bb);
    dist[i] = v;
    hist[Math.min(255, Math.round(v / 3))]++;
  }
  // Otsu
  const total = w * h;
  let sumAll = 0;
  for (let i = 0; i < 256; i++) sumAll += i * hist[i];
  let wB = 0, sumB = 0, best = 0, bin = 10;
  for (let i = 0; i < 256; i++) {
    wB += hist[i];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += i * hist[i];
    const mB = sumB / wB, mF = (sumAll - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > best) { best = between; bin = i; }
  }
  const thr = Math.max(bin * 3, 30);

  const rows = new Array(h).fill(0), cols = new Array(w).fill(0);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (dist[y * w + x] > thr) { rows[y]++; cols[x]++; }
  }
  const maxR = Math.max(...rows), maxC = Math.max(...cols);
  if (!maxR || !maxC) return FALLBACK;
  const find = (arr, mx, rev) => {
    const lim = 0.35 * mx;
    if (!rev) { for (let i = 0; i < arr.length; i++) if (arr[i] >= lim) return i; }
    else { for (let i = arr.length - 1; i >= 0; i--) if (arr[i] >= lim) return i; }
    return rev ? arr.length - 1 : 0;
  };
  const pad = 0.004;
  const t = Math.max(0, find(rows, maxR, false) / h - pad);
  const b = Math.min(1, (find(rows, maxR, true) + 1) / h + pad);
  const l = Math.max(0, find(cols, maxC, false) / w - pad);
  const r = Math.min(1, (find(cols, maxC, true) + 1) / w + pad);
  const area = (b - t) * (r - l);
  if (!(b > t) || !(r > l) || area < 0.08 || area > 0.985) return FALLBACK;
  return { t, b, l, r };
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
function SideBox({ title, side, setSide }) {
  const cv = useRef(null);

  useEffect(() => {
    if (!side || !cv.current) return;
    const c = cv.current;
    const maxW = 380;
    const k = Math.min(1, maxW / side.src.width);
    c.width = Math.round(side.src.width * k);
    c.height = Math.round(side.src.height * k);
    const x = c.getContext('2d');
    x.drawImage(side.src, 0, 0, c.width, c.height);
    x.fillStyle = 'rgba(5,8,14,.62)';
    const L = side.l * c.width, R = side.r * c.width, T = side.t * c.height, Bm = side.b * c.height;
    x.fillRect(0, 0, c.width, T);
    x.fillRect(0, Bm, c.width, c.height - Bm);
    x.fillRect(0, T, L, Bm - T);
    x.fillRect(R, T, c.width - R, Bm - T);
    x.strokeStyle = '#2de2a0';
    x.lineWidth = 2;
    x.strokeRect(L, T, R - L, Bm - T);
  }, [side]);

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
          <canvas ref={cv} className="idp-prev" />
          <div className="idp-row">
            <button className="idp-mini" onClick={redo}>অটো ক্রপ আবার</button>
            <button className="idp-mini" onClick={rot}>ঘোরান 90°</button>
            <label className="idp-mini">ছবি বদলান<input type="file" accept="image/*" onChange={onPick} hidden /></label>
          </div>
          <details className="idp-adj">
            <summary>হাতে ঠিক করুন</summary>
            {[['t', 'উপর', 0, 0.45], ['b', 'নিচ', 0.55, 1], ['l', 'বাম', 0, 0.45], ['r', 'ডান', 0.55, 1]].map(([k, n, mn, mx]) => (
              <label key={k} className="idp-sl">
                <span>{n}</span>
                <input type="range" min={mn} max={mx} step="0.002" value={side[k]} onChange={(e) => upd(k, parseFloat(e.target.value))} />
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
.idp-prev{width:100%;height:auto;border-radius:10px;display:block}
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