import { ArrowRight, ArrowUpRight, Check, CircleDollarSign, PackageCheck, Store, WalletCards } from 'lucide-react';

const milestones = [
  { label: 'Create your business profile', complete: false, icon: Store },
  { label: 'Add your first products', complete: false, icon: PackageCheck },
  { label: 'Set up payments', complete: false, icon: WalletCards },
  { label: 'Share your storefront', complete: false, icon: Check },
];

export function FoundationPage() {
  return (
    <div className="foundation-page">
      <div className="page-heading">
        <div>
          <div className="date-line"><span className="date-dot" /> SELLHUB <span className="date-line__rule" /> YOUR MERCHANT WORKSPACE</div>
          <h1>Your business,<br /><span>all in one place.</span></h1>
          <p className="page-intro">A calmer way to manage the work behind every sale.<br className="desktop-break" /> Let’s get your hub ready for business.</p>
        </div>
        <div className="heading-orbit" aria-hidden="true"><div className="orbit-ring orbit-ring--outer" /><div className="orbit-ring orbit-ring--inner" /><div className="orbit-core"><CircleDollarSign size={26} strokeWidth={1.4} /></div><span className="orbit-star orbit-star--one">✳</span><span className="orbit-star orbit-star--two">✳</span><span className="orbit-spark">·</span></div>
      </div>

      <section className="setup-panel" aria-labelledby="setup-title">
        <div className="setup-panel__top">
          <div>
            <span className="section-kicker">YOUR STARTING POINT</span>
            <h2 id="setup-title">A strong start, one step at a time.</h2>
            <p>Complete these essentials to shape your SellHub workspace.</p>
          </div>
          <div className="progress-ring" aria-label="4 setup steps"><svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="19" /><circle className="progress-ring__value" cx="24" cy="24" r="19" /></svg><strong>0<span>/4</span></strong></div>
        </div>
        <div className="setup-progress"><span /></div>
        <div className="milestone-list">
          {milestones.map(({ label, complete, icon: Icon }, index) => (
            <div className={`milestone${complete ? ' milestone--complete' : ''}`} key={label}>
              <span className="milestone__number">0{index + 1}</span>
              <span className="milestone__icon"><Icon size={16} strokeWidth={1.8} /></span>
              <span className="milestone__label">{label}</span>
              {complete ? <span className="milestone__done">Done</span> : <span className="milestone__pending">Next</span>}
            </div>
          ))}
        </div>
        <button className="primary-button" type="button" disabled title="Business setup is part of Phase 2">Continue setup <ArrowRight size={16} /></button>
      </section>

      <div className="below-grid">
        <section className="preview-card">
          <div className="preview-card__head"><div><span className="section-kicker">COMING INTO VIEW</span><h2>Your business at a glance.</h2></div><span className="preview-pill">Ready when you are</span></div>
          <p className="preview-card__text">Once your store is set up, this is where your daily sales, orders and payments will come together.</p>
          <div className="metric-preview">
            <div className="metric-preview__item"><span>SALES</span><strong>—</strong><i>Connect your store</i></div>
            <div className="metric-preview__item"><span>ORDERS</span><strong>—</strong><i>Your first order awaits</i></div>
            <div className="metric-preview__item"><span>PAYMENTS</span><strong>—</strong><i>Verified, in one view</i></div>
          </div>
          <div className="preview-card__foot"><span><i /> Live business data will appear here</span><ArrowUpRight size={15} /></div>
        </section>
        <aside className="note-card">
          <div className="note-card__top"><span className="note-icon">✳</span><span className="section-kicker">A NOTE FROM SELLHUB</span></div>
          <h2>Less chasing.<br />More growing.</h2>
          <p>Orders, payments and the little details in between, gathered into one clear view.</p>
          <div className="note-card__signature"><span className="signature-line" /><span>Your business. One hub.</span></div>
          <div className="note-card__watermark">S</div>
        </aside>
      </div>
      <footer className="page-footer"><span>SELLHUB <i>·</i> YOUR BUSINESS. ONE HUB.</span><span>MADE FOR THE WAY BUSINESS MOVES.</span></footer>
    </div>
  );
}
