import { useState } from 'react';
import HOSPITAL from '../config/hospital';

const SIZE_CONFIG = {
  sm: {
    iconSize: 36,
    iconClass: 'h-9 w-auto max-w-[36px]',
    textClass: 'text-title-md sm:text-title-lg',
    captionClass: 'text-[11px] leading-tight',
    gapClass: 'gap-2',
  },
  md: {
    iconSize: 40,
    iconClass: 'h-10 w-auto max-w-[44px]',
    textClass: 'text-title-md sm:text-title-lg',
    captionClass: 'text-[11px] leading-tight',
    gapClass: 'gap-2.5',
  },
  lg: {
    iconSize: 52,
    iconClass: 'h-13 w-auto max-w-[56px]',
    textClass: 'text-headline-md',
    captionClass: 'text-label-sm leading-tight',
    gapClass: 'gap-3',
  },
  xl: {
    iconSize: 64,
    iconClass: 'h-16 w-auto max-w-[68px]',
    textClass: 'text-headline-lg-mobile sm:text-headline-md',
    captionClass: 'text-label-md leading-tight',
    gapClass: 'gap-3.5',
  },
};

/**
 * Reusable Sugam Hospital logo component.
 * Renders the official image at HOSPITAL.logoPath (/sugam-logo.png) plus title and caption.
 * If the logo file is missing, logs a console warning and renders styled hospital name text cleanly.
 */
export default function HospitalLogo({ size = 'md', showText = true, className = '' }) {
  const [logoMissing, setLogoMissing] = useState(false);

  const isNumeric = typeof size === 'number' && Number.isFinite(size) && size > 0;
  const preset = SIZE_CONFIG[size] || SIZE_CONFIG.md;

  const handleLogoError = () => {
    if (!logoMissing) {
      console.warn(
        `[HospitalLogo] Logo image not found at "${HOSPITAL.logoPath}". Rendering "${HOSPITAL.name}" text fallback.`
      );
      setLogoMissing(true);
    }
  };

  const shouldRenderText = showText || logoMissing;

  return (
    <span className={`inline-flex items-center shrink-0 min-w-0 ${preset.gapClass} ${className}`}>
      {!logoMissing && (
        <img
          src={HOSPITAL.logoPath}
          alt={`${HOSPITAL.name} logo`}
          width={isNumeric ? size : preset.iconSize}
          height={isNumeric ? size : preset.iconSize}
          onError={handleLogoError}
          style={isNumeric ? { height: `${size}px`, width: 'auto' } : undefined}
          className={`${isNumeric ? '' : preset.iconClass} object-contain shrink-0 select-none`}
        />
      )}

      {shouldRenderText && (
        <span className="flex flex-col min-w-0">
          <span
            className={`font-headline font-bold tracking-tight text-primary-dark leading-none whitespace-nowrap select-none ${
              isNumeric ? 'text-title-lg' : preset.textClass
            }`}
          >
            {HOSPITAL.name}
          </span>
          {showText && HOSPITAL.caption && (
            <span
              className={`font-body text-on-surface-variant whitespace-nowrap select-none mt-0.5 ${
                isNumeric ? 'text-[11px] leading-tight' : preset.captionClass
              }`}
            >
              {HOSPITAL.caption}
            </span>
          )}
        </span>
      )}
    </span>
  );
}
