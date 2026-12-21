import Link from 'next/link';

// Golden & Orange Logo (ager moto-i)
const Logo = () => (
  <svg width="32" height="32" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg" style={{ flexShrink: 0, filter: 'drop-shadow(0 0 5px rgba(255,91,20,0.5))' }}>
    <path d="M50 5L90 27.5V72.5L50 95L10 72.5V27.5L50 5Z" stroke="#ff5b14" strokeWidth="5" strokeLinejoin="round"/>
    <line x1="50" y1="50" x2="50" y2="20" stroke="#D4AF37" strokeWidth="4" strokeLinecap="round"/>
    <line x1="50" y1="50" x2="76" y2="65" stroke="#D4AF37" strokeWidth="4" strokeLinecap="round"/>
    <line x1="50" y1="50" x2="24" y2="65" stroke="#D4AF37" strokeWidth="4" strokeLinecap="round"/>
    <circle cx="50" cy="50" r="12" fill="#ff5b14"/>
    <circle cx="50" cy="50" r="5" fill="#0a0a0b"/>
    <circle cx="50" cy="20" r="7" fill="#D4AF37"/>
    <circle cx="76" cy="65" r="7" fill="#D4AF37"/>
    <circle cx="24" cy="65" r="7" fill="#D4AF37"/>
  </svg>
);

const quickLinks = [
  { href: '/shop', label: 'ডিজিটাল শপ' },
  { href: '/online-tools', label: 'ফ্রি টুলস' },
  { href: '/properties', label: 'রিয়েল এস্টেট' },
  { href: '/dashboard', label: 'ড্যাশবোর্ড' },
];

const policyLinks = [
  { href: '/about', label: 'আমাদের সম্পর্কে' },
  { href: '/refund-policy', label: 'রিফান্ড পলিসি' },
  { href: '/privacy-policy', label: 'প্রাইভেসি পলিসি' },
  { href: '/terms', label: 'শর্তাবলি' },
];

const linkStyle = 'text-sm text-[var(--fg-dim)] hover:text-[var(--neon)] transition';

export default function Footer() {
  const year = new Date().getFullYear();

  return (
    <footer className="relative border-t border-[var(--border)]" style={{ background: 'var(--bg-elev)' }}>

      {/* Top: choto, clean tagline */}
      <div className="max-w-[900px] mx-auto px-6 lg:px-10 pt-14 pb-10 text-center">
        <p className="font-display font-bold text-xl sm:text-2xl lg:text-3xl leading-snug tracking-tight">
          We engineer <span style={{ color: 'var(--neon)', textShadow: '0 0 18px rgba(45,226,160,.45)' }}>digital solutions</span> that outlast the decade.
        </p>
        <div className="mx-auto mt-6 h-px w-24" style={{ background: 'linear-gradient(90deg, transparent, var(--neon), transparent)' }}></div>
      </div>

      {/* Middle: brand + links + contact */}
      <div className="max-w-[1280px] mx-auto px-6 lg:px-10 grid gap-10 md:grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr_1.2fr] pb-12">

        <div className="text-center md:text-left">
          <Link href="/" className="flex items-center gap-3 justify-center md:justify-start mb-4">
            <Logo />
            <div className="flex flex-col">
              <span className="font-display font-bold text-lg tracking-tight text-[var(--fg)]">ONLINE SHEBA POINT</span>
              <span className="text-[9px] md:text-[10px] text-[var(--fg-muted)] tracking-[0.2em] uppercase font-mono mt-1">One Point. Infinite Solutions.</span>
            </div>
          </Link>
          <p className="text-sm text-[var(--fg-dim)] max-w-sm mx-auto md:mx-0 leading-relaxed">
            ই-কমার্স, ফ্রিল্যান্সিং ও মাইক্রোজব কাজে নিরাপদ ও নির্ভরযোগ্য সেবা দেওয়াই আমাদের লক্ষ্য। জুয়া, অর্থ পাচার ও হারাম উৎসের লেনদেন সম্পূর্ণ নিষিদ্ধ।
          </p>
        </div>

        <div className="text-center md:text-left">
          <h4 className="text-[11px] font-mono text-[var(--fg-muted)] uppercase tracking-widest mb-4">দ্রুত লিংক</h4>
          <ul className="flex flex-col gap-2.5">
            {quickLinks.map((l) => (
              <li key={l.href}><Link href={l.href} className={linkStyle}>{l.label}</Link></li>
            ))}
          </ul>
        </div>

        <div className="text-center md:text-left">
          <h4 className="text-[11px] font-mono text-[var(--fg-muted)] uppercase tracking-widest mb-4">তথ্য</h4>
          <ul className="flex flex-col gap-2.5">
            {policyLinks.map((l) => (
              <li key={l.href}><Link href={l.href} className={linkStyle}>{l.label}</Link></li>
            ))}
          </ul>
        </div>

        <div className="flex flex-col items-center md:items-start gap-3">
          <h4 className="text-[11px] font-mono text-[var(--fg-muted)] uppercase tracking-widest mb-1">যোগাযোগ</h4>
          <a href="tel:01610205062" className={`${linkStyle} flex items-center gap-2`}>
            <i className="fas fa-phone-alt" style={{ color: 'var(--neon)' }}></i> 01610205062
          </a>
          <a href="mailto:masudranadeck@gmail.com" className={`${linkStyle} flex items-center gap-2 break-all`}>
            <i className="fas fa-envelope" style={{ color: 'var(--neon)' }}></i> masudranadeck@gmail.com
          </a>
          <a href="https://wa.me/8801610205062" target="_blank" rel="noopener noreferrer" className="btn-primary !text-[11px] mt-2">
            <i className="fab fa-whatsapp"></i> WHATSAPP
          </a>
        </div>
      </div>

      {/* Bottom: copyright (year auto) */}
      <div className="w-full py-5 border-t border-[var(--border)]" style={{ background: 'var(--bg)' }}>
        <p className="text-center text-[11px] font-mono text-[var(--fg-dim)] uppercase tracking-[0.18em] px-4">
          © {year} Online Sheba Point · সমস্ত অধিকার সংরক্ষিত
        </p>
      </div>
    </footer>
  );
}