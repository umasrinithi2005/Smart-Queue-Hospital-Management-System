import { evaluatePasswordStrength } from '../utils/passwordStrength';

const BAR_COLORS = {
  1: 'bg-error',
  2: 'bg-warning',
  3: 'bg-primary',
  4: 'bg-success',
};

const TEXT_COLORS = {
  1: 'text-error',
  2: 'text-warning',
  3: 'text-primary',
  4: 'text-success',
};

/**
 * Live password strength meter and requirement checklist shown during registration.
 */
export default function PasswordStrengthMeter({ password = '' }) {
  if (!password) return null;

  const { level, label, checks } = evaluatePasswordStrength(password);

  return (
    <div
      className="rounded border border-outline-variant bg-surface-container-low p-gutter-sm flex flex-col gap-gutter-xs"
      aria-live="polite"
    >
      <div className="flex items-center justify-between gap-gutter-sm">
        <span className="font-label text-label-md text-on-surface-variant">
          Password strength
        </span>
        <span className={`font-label text-label-md font-semibold ${TEXT_COLORS[level]}`}>
          {label}
        </span>
      </div>

      <div className="grid grid-cols-4 gap-1" aria-hidden="true">
        {[1, 2, 3, 4].map((segment) => (
          <span
            key={segment}
            className={`h-1.5 rounded-full transition-colors duration-state-change ${
              segment <= level ? BAR_COLORS[level] : 'bg-outline-variant/40'
            }`}
          />
        ))}
      </div>

      <ul className="grid grid-cols-1 gap-1 pt-1">
        {checks.map((rule) => (
          <li
            key={rule.key}
            className={`flex items-center gap-1.5 text-label-md ${
              rule.passed ? 'text-success' : 'text-on-surface-variant'
            }`}
          >
            {rule.passed ? (
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 20 20"
                fill="currentColor"
                className="w-4 h-4 shrink-0"
                aria-hidden="true"
              >
                <path
                  fillRule="evenodd"
                  d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm3.857-9.809a.75.75 0 0 0-1.214-.882l-3.483 4.79-1.88-1.88a.75.75 0 1 0-1.06 1.061l2.5 2.5a.75.75 0 0 0 1.137-.089l4-5.5Z"
                  clipRule="evenodd"
                />
              </svg>
            ) : (
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                className="w-4 h-4 shrink-0 text-outline"
                aria-hidden="true"
              >
                <circle cx="10" cy="10" r="6.5" />
              </svg>
            )}
            <span>{rule.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
