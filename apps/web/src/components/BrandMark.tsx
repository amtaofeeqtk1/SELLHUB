import { ArrowUpRight } from 'lucide-react';

export function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`brand-lockup${compact ? ' brand-lockup--compact' : ''}`}>
      <span className="brand-symbol" aria-hidden="true">
        <span className="brand-symbol__bar brand-symbol__bar--one" />
        <span className="brand-symbol__bar brand-symbol__bar--two" />
        <span className="brand-symbol__bar brand-symbol__bar--three" />
        <ArrowUpRight size={13} strokeWidth={2.8} className="brand-symbol__arrow" />
      </span>
      {!compact && <span className="brand-name">sellhub</span>}
    </div>
  );
}
