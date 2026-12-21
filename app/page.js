'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';

const Hero3D = dynamic(() => import('./_components/Hero3D'), { ssr: false });

function Counter({ to, suffix = '' }) {
  const ref = useRef(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      const start = performance.now();
      const step = (now) => {
        const p = Math.min((now - start) / 1400, 1);
        setN(Math.round(to * (1 - Math.pow(1 - p, 3))));
        if (p < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [to]);
  return <span ref={ref}>{n}{suffix}</span>;
}

const services = [
  { name: 'ডিজিটাল শপ', desc: 'সফটওয়্যার কী ও সাবস্ক্রিপশন', link: '/shop', icon: 'fa-solid fa-bag-shopping' },
  { name: 'অনলাইন টুলস', desc: '৩০+ প্রফেশনাল টুল, ফ্রি', link: '/online-tools', icon: 'fa-solid fa-screwdriver-wrench' },
  { name: 'রিয়েল এস্টেট', desc: 'কেনা, বেচা ও ভাড়া', link: '/properties', icon: 'fa-solid fa-house' },
  { name: 'মার্কেটপ্লেস', desc: 'সার্ভিস ও পণ্য কেনাবেচা', link: '/marketplace', icon: 'fa-solid fa-store' },
  { name: 'রিসেল', desc: 'পুরোনো পণ্য বিক্রি', link: '/resell', icon: 'fa-solid fa-recycle' },
  { name: 'রিমোট জবস', desc: 'ঘরে বসে কাজ খুঁজুন', link: '/remote-jobs', icon: 'fa-solid fa-briefcase' },
  { name: 'ডেভ সার্ভিস', desc: 'ওয়েবসাইট ও অ্যাপ ডেভেলপমেন্ট', link: '/dev-services', icon: 'fa-solid fa-code' },
  { name: 'অনলাইন সেবা', desc: 'ডিজিটাল সলিউশন', link: '/online-sheba', icon: 'fa-solid fa-headset' },
  { name: 'ডলার এক্সচেঞ্জ', desc: 'নিরাপদ ট্রান্সফার', link: '/dollar-exchange', icon: 'fa-solid fa-dollar-sign' },
  { name: 'কার্ডস', desc: 'ভার্চুয়াল ও ফিজিক্যাল', link: '/cards', icon: 'fa-solid fa-credit-card' },
  { name: 'অ্যাকাউন্টস', desc: 'অ্যাকাউন্ট সার্ভিস', link: '/accounts', icon: 'fa-solid fa-user-shield' },
  { name: 'কোম্পানি', desc: 'ব্যবসা নিবন্ধনে সহায়তা', link: '/company-formation', icon: 'fa-solid fa-building' },
  { name: 'পিসি সলিউশন', desc: 'কম্পিউটার রিপেয়ার', link: '/pc-solution', icon: 'fa-solid fa-desktop' },
  { name: 'সাবস্ক্রিপশন', desc: 'স্ট্রিমিং ও সফটওয়্যার', link: '/subscription', icon: 'fa-solid fa-tv' },
  { name: 'রিমোট সার্ভিস', desc: 'ফোন আনলক ও সাপোর্ট', link: '/remote', icon: 'fa-solid fa-satellite-dish' },
];

const tools = [
  ['সিভি বিল্ডার', '/online-tools/cv-builder', 'fa-solid fa-file-lines'],
  ['পিডিএফ সাইজ রিডিউসার', '/online-tools/pdf-size-reducer', 'fa-solid fa-file-pdf'],
  ['ইমেজ কম্প্রেসার', '/online-tools/image-compressor', 'fa-solid fa-image'],
  ['পাসপোর্ট ফটো মেকার', '/online-tools/ai-passport-photo-maker', 'fa-solid fa-id-badge'],
  ['বিজয় ↔ অভ্র কনভার্টার', '/online-tools/bijoy-avro-converter', 'fa-solid fa-language'],
  ['বয়স ক্যালকুলেটর', '/online-tools/age-calculator', 'fa-solid fa-calculator'],
  ['QR জেনারেটর', '/online-tools/qr-generator', 'fa-solid fa-qrcode'],
  ['ডক স্ক্যানার', '/online-tools/doc-scanner', 'fa-solid fa-camera'],
];

const steps = [
  ['পণ্য বাছাই করুন', 'শপ থেকে আপনার দরকারি সার্ভিস বা কী নির্বাচন করুন।'],
  ['bKash/Nagad-এ পেমেন্ট', 'নিরাপদ পেমেন্টের পর অর্ডার কনফার্ম হবে।'],
  ['দ্রুত ডেলিভারি', 'কী বা সার্ভিস আপনার ড্যাশবোর্ডে ও WhatsApp-এ পৌঁছে যাবে।'],
];

const faqs = [
  ['কীভাবে অর্ডার করব?', 'শপ থেকে পণ্য বেছে নিন, checkout-এ গিয়ে bKash বা Nagad দিয়ে পেমেন্ট করুন। অর্ডার কনফার্ম হলে আপনার ড্যাশবোর্ডে দেখতে পাবেন।'],
  ['কোন কোন পেমেন্ট মাধ্যম আছে?', 'বর্তমানে bKash ও Nagad-এর মাধ্যমে পেমেন্ট নেওয়া হয়।'],
  ['অর্ডারে সমস্যা হলে কী করব?', 'WhatsApp বা ইমেইলে আমাদের জানান। অর্ডার নম্বরসহ সমস্যার বিবরণ দিলে দ্রুত সাহায্য করা যাবে।'],
  ['ফ্রি টুলস ব্যবহার করতে কি লগইন লাগবে?', 'টুল অনুযায়ী ভিন্ন হতে পারে। বেশিরভাগ টুল সরাসরি ব্যবহার করা যায়।'],
];

const css = `
.osp{--o-neon:#2de2a0;--o-text:#f1f5f9;--o-mute:#9aa7b8;--o-line:#26303a;--o-card:rgba(18,22,30,.78);font-family:inherit;line-height:1.65;overflow-x:hidden;color:var(--o-text);margin-top:-80px}
.osp *{box-sizing:border-box}
.osp-wrap{max-width:1160px;margin:0 auto;padding:0 20px;position:relative}

/* hero */
.osp-hero{position:relative;min-height:88vh;display:flex;align-items:center;padding:176px 0 64px;background:radial-gradient(ellipse at 78% 45%,#0f3a33 0%,#0a0b14 62%);color:#fff;overflow:hidden}
.osp-copy{position:relative;z-index:2;width:100%}
.osp-text{max-width:560px}
.osp-hero h1{font-size:clamp(2rem,4.2vw,3.2rem);line-height:1.3;margin:0 0 18px;color:#fff;animation:ospRise .9s ease both}
.osp-hero p{font-size:1.08rem;color:#c3d1de;margin:0 0 28px;animation:ospRise .9s .15s ease both}
.osp-cta{display:flex;gap:14px;flex-wrap:wrap;animation:ospRise .9s .3s ease both}
.osp-btn{display:inline-block;padding:13px 26px;border-radius:10px;font-weight:600;text-decoration:none;transition:transform .2s,box-shadow .2s}
.osp-btn:hover{transform:translateY(-2px)}
.osp-btn.p{background:var(--o-neon);color:#04140d;box-shadow:0 0 22px rgba(45,226,160,.45)}
.osp-btn.g{border:1.5px solid rgba(45,226,160,.55);color:#fff}
.osp-btn.g:hover{box-shadow:0 0 18px rgba(45,226,160,.4)}
.osp-chips{display:flex;gap:10px;flex-wrap:wrap;margin-top:26px;animation:ospRise .9s .45s ease both}
.osp-chips span{font-size:.85rem;padding:6px 14px;border-radius:999px;background:rgba(45,226,160,.08);border:1px solid rgba(45,226,160,.3);color:#d6fff0}
@keyframes ospRise{from{opacity:0;transform:translateY(24px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.osp-hero h1,.osp-hero p,.osp-cta,.osp-chips{animation:none}}

/* stats */
.osp-stats{background:rgba(255,255,255,.04);border-top:1px solid var(--o-line);border-bottom:1px solid var(--o-line)}
.osp-stats .osp-wrap{display:grid;grid-template-columns:repeat(4,1fr);gap:20px;padding-top:32px;padding-bottom:32px}
.osp-stats strong{display:block;font-size:1.8rem;line-height:1.2;color:var(--o-neon);text-shadow:0 0 18px rgba(45,226,160,.45)}
.osp-stats .lbl{display:block;color:var(--o-mute);font-size:.92rem}

/* sections (dark, same as site background) */
.osp-sec{padding:84px 0;background:transparent;color:var(--o-text);position:relative;overflow:hidden}
.osp-sec.alt{background:rgba(255,255,255,.025)}
.osp-sec h2{font-size:clamp(1.6rem,3vw,2.2rem);margin:0 0 10px;color:#fff}
.osp-lead{color:var(--o-mute);max-width:38em;margin:0 0 40px}
.osp-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:18px}
.osp-card{display:block;padding:24px;border:1px solid var(--o-line);border-radius:14px;background:var(--o-card);text-decoration:none;color:#fff;transition:transform .25s,box-shadow .25s,border-color .25s}
.osp-card:hover{transform:perspective(700px) rotateX(3deg) translateY(-6px)}
.osp-ic{width:46px;height:46px;border-radius:12px;background:rgba(45,226,160,.12);color:var(--o-neon);display:grid;place-items:center;font-size:20px;margin-bottom:14px}
.osp-card h3{font-size:1.05rem;margin:0 0 4px;color:#fff}
.osp-card p{color:var(--o-mute);font-size:.92rem;margin:0}

/* neon shape (decor) */
.osp-neonshape{position:absolute;right:-60px;top:-30px;width:340px;height:300px;pointer-events:none;opacity:.9}

/* tools */
.osp-tools{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:14px}
.osp-tool{display:flex;align-items:center;gap:14px;padding:16px 18px;border:1px solid var(--o-line);border-radius:12px;background:var(--o-card);text-decoration:none;color:#fff;transition:border-color .2s,transform .2s,box-shadow .2s}
.osp-tool:hover{transform:translateX(4px)}
.osp-tool i{color:var(--o-neon);font-size:1.2rem;width:24px;text-align:center}
.osp-more{display:inline-block;margin-top:26px;color:var(--o-neon);font-weight:600;text-decoration:none}

/* steps */
.osp-steps{list-style:none;padding:0;margin:30px 0 0;display:grid;grid-template-columns:repeat(3,1fr);gap:28px}
.osp-steps li{display:flex;gap:16px}
.osp-steps li>span{flex:none;width:42px;height:42px;border-radius:50%;background:var(--o-neon);color:#04140d;display:grid;place-items:center;font-weight:700;box-shadow:0 0 16px rgba(45,226,160,.5)}
.osp-steps h3{font-size:1.1rem;margin:0;color:#fff}
.osp-steps p{color:var(--o-mute);font-size:.95rem;margin:0}

/* faq */
.osp-faq{max-width:780px}
.osp-faq details{border-bottom:1px solid var(--o-line);padding:16px 0}
.osp-faq summary{cursor:pointer;font-weight:600;list-style:none;display:flex;justify-content:space-between;gap:16px;color:#fff}
.osp-faq summary::after{content:'+';color:var(--o-neon);font-size:1.3rem;line-height:1}
.osp-faq details[open] summary::after{content:'\\2212'}
.osp-faq p{color:var(--o-mute);margin:10px 0 0}

/* cta band */
.osp-band{background:radial-gradient(ellipse at 50% 0%,rgba(45,226,160,.2),rgba(10,11,20,0) 70%);border-top:1px solid var(--o-line);border-bottom:1px solid var(--o-line);color:#fff;padding:64px 0;text-align:center}
.osp-band h2{color:#fff;margin:0 0 10px}
.osp-band p{color:#c3d1de;margin:0 0 26px}

/* trust */
.osp-trust ul{list-style:none;padding:0;display:flex;gap:14px;flex-wrap:wrap;margin:22px 0}
.osp-trust a{display:block;padding:10px 20px;border:1px solid var(--o-line);border-radius:999px;text-decoration:none;color:#fff;background:var(--o-card);transition:border-color .2s,box-shadow .2s}
.osp-trust a:hover{border-color:var(--o-neon);box-shadow:0 0 14px rgba(45,226,160,.4)}
.osp-note{color:var(--o-mute);font-size:.92rem;max-width:40em}

@media (max-width:860px){
  .osp-stats .osp-wrap{grid-template-columns:repeat(2,1fr)}
  .osp-steps{grid-template-columns:1fr}
  .osp-sec{padding:56px 0}
  .osp-hero{min-height:auto;padding:150px 0 48px}
  .osp-neonshape{display:none}
}
`;

export default function Home() {
  return (
    <div className="osp">
      <style dangerouslySetInnerHTML={{ __html: css }} />

      {/* HERO */}
      <section className="osp-hero">
        <Hero3D />
        <div className="osp-wrap osp-copy">
          <div className="osp-text">
            <h1>আপনার সব ডিজিটাল সার্ভিস, এক জায়গায়।</h1>
            <p>সফটওয়্যার কী, প্রিমিয়াম সাবস্ক্রিপশন, রিমোট আনলক এবং ৩০+ ফ্রি অনলাইন টুলস। bKash ও Nagad-এ পেমেন্ট করুন, দ্রুত ডেলিভারি নিন।</p>
            <div className="osp-cta">
              <Link href="/shop" className="osp-btn p">শপ দেখুন</Link>
              <Link href="/online-tools" className="osp-btn g">ফ্রি টুলস ব্যবহার করুন</Link>
            </div>
            <div className="osp-chips">
              <span>bKash</span>
              <span>Nagad</span>
              <span>WhatsApp সাপোর্ট</span>
              <span>দ্রুত ডেলিভারি</span>
            </div>
          </div>
        </div>
      </section>

      {/* STATS */}
      <section className="osp-stats">
        <div className="osp-wrap">
          <div><strong><Counter to={30} suffix="+" /></strong><span className="lbl">ফ্রি অনলাইন টুলস</span></div>
          <div><strong><Counter to={15} suffix="+" /></strong><span className="lbl">সার্ভিস ক্যাটাগরি</span></div>
          <div><strong>24/7</strong><span className="lbl">WhatsApp সাপোর্ট</span></div>
          <div><strong>bKash · Nagad</strong><span className="lbl">নিরাপদ পেমেন্ট</span></div>
        </div>
      </section>

      {/* SERVICES */}
      <section className="osp-sec">
        <svg className="osp-neonshape" viewBox="0 0 340 300" fill="none" aria-hidden="true">
          <g stroke="#2de2a0" strokeWidth="3" strokeLinejoin="round" style={{ filter: 'drop-shadow(0 0 8px #2de2a0)' }}>
            <path d="M40 40 Q20 40 30 60 L150 260 Q160 280 180 270 L320 190 Q340 180 325 160 L90 50 Q70 40 40 40Z" />
          </g>
          <path d="M80 60 Q62 62 70 80 L165 235 Q172 248 188 241 L300 180" stroke="#2de2a0" strokeOpacity=".35" strokeWidth="2" strokeLinecap="round" />
          <path d="M120 80 L190 205" stroke="#2de2a0" strokeOpacity=".18" strokeWidth="2" strokeLinecap="round" />
        </svg>
        <div className="osp-wrap">
          <h2>আমাদের সার্ভিস</h2>
          <p className="osp-lead">জন্ম নিবন্ধন থেকে ব্যবসা, শিক্ষা ও ক্যারিয়ার, দরকারি অনলাইন সেবা এক ঠিকানায়।</p>
          <div className="osp-grid">
            {services.map((s) => (
              <Link key={s.link} href={s.link} className="osp-card">
                <div className="osp-ic"><i className={s.icon}></i></div>
                <h3>{s.name}</h3>
                <p>{s.desc}</p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* FREE TOOLS */}
      <section className="osp-sec alt">
        <div className="osp-wrap">
          <h2>জনপ্রিয় ফ্রি টুলস</h2>
          <p className="osp-lead">প্রতিদিনের কাজের জন্য দরকারি টুলগুলো সরাসরি ব্রাউজারেই ব্যবহার করুন।</p>
          <div className="osp-tools">
            {tools.map(([name, href, icon]) => (
              <Link key={href} href={href} className="osp-tool">
                <i className={icon}></i>
                <span>{name}</span>
              </Link>
            ))}
          </div>
          <Link href="/online-tools" className="osp-more">সব টুলস দেখুন →</Link>
        </div>
      </section>

      {/* HOW TO ORDER */}
      <section className="osp-sec">
        <div className="osp-wrap">
          <h2>অর্ডার করা খুব সহজ</h2>
          <ol className="osp-steps">
            {steps.map(([t, d], i) => (
              <li key={t}><span>{i + 1}</span><div><h3>{t}</h3><p>{d}</p></div></li>
            ))}
          </ol>
        </div>
      </section>

      {/* FAQ */}
      <section className="osp-sec alt">
        <div className="osp-wrap">
          <h2>সাধারণ প্রশ্ন</h2>
          <div className="osp-faq">
            {faqs.map(([q, a]) => (
              <details key={q}>
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* CTA BAND */}
      <section className="osp-band">
        <div className="osp-wrap">
          <h2>কোন সার্ভিস লাগবে? আমাদের জানান।</h2>
          <p>WhatsApp-এ মেসেজ করলেই আমরা সাহায্য করব।</p>
          <a className="osp-btn p" href="https://wa.me/8801610205062" target="_blank" rel="noopener noreferrer">WhatsApp-এ মেসেজ করুন</a>
        </div>
      </section>

      {/* TRUST */}
      <section className="osp-sec">
        <div className="osp-wrap osp-trust">
          <h2>আপনার ভরসার জন্য</h2>
          <ul>
            <li><Link href="/refund-policy">রিফান্ড পলিসি</Link></li>
            <li><Link href="/privacy-policy">প্রাইভেসি পলিসি</Link></li>
            <li><Link href="/terms">শর্তাবলি</Link></li>
            <li><Link href="/about">আমাদের সম্পর্কে</Link></li>
          </ul>
          <p className="osp-note">জুয়া, অর্থ পাচার ও হারাম উৎসের লেনদেন সম্পূর্ণ নিষিদ্ধ। আমরা দেশের আইন মেনে চলি।</p>
        </div>
      </section>
    </div>
  );
}