import { useState } from 'react';

/**
 * Password input with a reliable inline-SVG show/hide visibility toggle.
 */
export default function PasswordInput({
  id,
  name,
  label,
  value,
  onChange,
  placeholder = 'Enter password',
  autoComplete = 'current-password',
  error = '',
  hint = null,
  compact = false,
}) {
  const [visible, setVisible] = useState(false);

  const borderClass = error
    ? 'border-error focus:border-error focus:ring-2 focus:ring-error/20'
    : 'border-outline-variant focus:border-primary focus:ring-2 focus:ring-primary/20';

  return (
    <div className={`flex flex-col ${compact ? 'gap-gutter-xs' : 'gap-gutter-sm'} w-full`}>
      <label htmlFor={id} className="font-label text-label-lg text-on-surface">
        {label}
      </label>
      <div className="relative flex items-center">
        <input
          id={id}
          name={name || id}
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          autoComplete={autoComplete}
          aria-invalid={Boolean(error)}
          className={`w-full min-h-[52px] pl-gutter-md pr-12 py-gutter-sm rounded bg-surface-container-lowest border text-body-lg text-on-surface placeholder:text-outline select-text focus:outline-none transition-colors duration-state-change ease-state-change ${borderClass}`}
        />
        <button
          type="button"
          onClick={() => setVisible((prev) => !prev)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          aria-pressed={visible}
          title={visible ? 'Hide password' : 'Show password'}
          className="absolute right-1 z-10 inline-flex items-center justify-center min-w-[40px] min-h-[40px] w-10 h-10 rounded text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary transition-colors"
        >
          {visible ? (
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="w-5 h-5"
              aria-hidden="true"
            >
              <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
              <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
              <path d="m14.12 14.12a3 3 0 1 1-4.24-4.24" />
              <line x1="1" y1="1" x2="23" y2="23" />
            </svg>
          ) : (
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="w-5 h-5"
              aria-hidden="true"
            >
              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
          )}
        </button>
      </div>
      {error ? (
        <span className="text-label-md text-error">{error}</span>
      ) : (
        hint && (
          <span
            className={`text-label-sm ${
              hint.tone === 'success' ? 'text-success' : 'text-error'
            }`}
          >
            {hint.text}
          </span>
        )
      )}
    </div>
  );
}
