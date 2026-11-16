import fintaxLogo from './fintax-logo.png';
import type { PortalLanguage } from './portalLanguage';

export default function LocalizedFinTaxLogo({
  language,
  className = '',
  markOnly = false,
}: {
  language: PortalLanguage;
  className?: string;
  markOnly?: boolean;
}) {
  const consulting = language === 'de' ? 'Beratung' : language === 'ar' ? 'استشارات' : 'Consulting';

  if (markOnly) {
    return (
      <span
        role="img"
        aria-label="FinTax"
        className={`fintax-localized-logo-mark-only ${className}`}
        dir="ltr"
        suppressHydrationWarning
      >
        <img
          src={(fintaxLogo as any)?.src || fintaxLogo}
          alt="FinTax"
        />
      </span>
    );
  }

  return (
    <span
      role="img"
      aria-label={`FinTax ${consulting}`}
      className={`fintax-localized-logo ${className}`}
      dir="ltr"
      suppressHydrationWarning
    >
      <span className="fintax-localized-logo-mark" aria-hidden="true">
        <img src={(fintaxLogo as any)?.src || fintaxLogo} alt="" />
      </span>
      <span className="fintax-localized-logo-name" aria-hidden="true">
        <span>FinTax</span>
        <span dir={language === 'ar' ? 'rtl' : 'ltr'} suppressHydrationWarning>{consulting}</span>
      </span>
    </span>
  );
}
