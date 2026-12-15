const SIZE_CONFIG = {
  sm: {
    iconSize: 36,
    iconClass: 'w-9 h-9',
    textClass: 'text-title-md sm:text-title-lg',
    gapClass: 'gap-2',
  },
  md: {
    iconSize: 40,
    iconClass: 'w-10 h-10',
    textClass: 'text-title-lg',
    gapClass: 'gap-gutter-sm',
  },
  lg: {
    iconSize: 48,
    iconClass: 'w-12 h-12',
    textClass: 'text-headline-md',
    gapClass: 'gap-2.5',
  },
  xl: {
    iconSize: 64,
    iconClass: 'w-16 h-16',
    textClass: 'text-headline-lg-mobile sm:text-headline-md',
    gapClass: 'gap-3',
  },
};

/**
 * Reusable SmartQueue brand logo component.
 * Uses the SVG icon from /logo-icon.svg (public/) so it resolves cleanly across all routes and Render deployments.
 */
export default function Logo({ size = 'md', showText = true, className = '' }) {
  const isNumeric = typeof size === 'number' && Number.isFinite(size) && size > 0;
  const preset = SIZE_CONFIG[size] || SIZE_CONFIG.md;

  return (
    <span className={`inline-flex items-center shrink-0 ${preset.gapClass} ${className}`}>
      <img
        src="/logo-icon.svg"
        alt="SmartQueue logo"
        width={isNumeric ? size : preset.iconSize}
        height={isNumeric ? size : preset.iconSize}
        style={isNumeric ? { width: `${size}px`, height: `${size}px` } : undefined}
        className={`${isNumeric ? '' : preset.iconClass} shrink-0 select-none`}
      />
      {showText && (
        <span
          className={`font-headline font-bold tracking-tight text-[#134E4A] leading-none whitespace-nowrap select-none ${
            isNumeric ? 'text-title-lg' : preset.textClass
          }`}
        >
          SmartQueue
        </span>
      )}
    </span>
  );
}
