import { useEffect, useRef, useState } from 'react';

/**
 * Password input with a reliable inline-SVG show/hide visibility toggle
 * and visible-only Copy / Cut / Paste fallback actions for mobile browsers.
 */
export default function PasswordInput({
  id,
  name,
  label,
  value,
  onChange,
  placeholder = 'Enter password',
  autoComplete = 'current-password',
  disablePasswordManager = false,
  error = '',
  hint = null,
  compact = false,
}) {
  const [visible, setVisible] = useState(false);
  const [clipboardStatus, setClipboardStatus] = useState(null);
  const inputRef = useRef(null);
  const timerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  const showTimedStatus = (text, tone = 'success', durationMs = 2000) => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }
    setClipboardStatus({ text, tone });
    timerRef.current = setTimeout(() => {
      setClipboardStatus(null);
      timerRef.current = null;
    }, durationMs);
  };

  const emitChange = (nextValue) => {
    if (typeof onChange === 'function') {
      onChange({
        target: { value: nextValue },
        currentTarget: { value: nextValue },
      });
    }
  };

  const copyTextToClipboard = async (textToCopy) => {
    const str = String(textToCopy ?? '');
    if (!str) return false;

    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(str);
        return true;
      } catch {
        // Fall back to document.execCommand('copy') below
      }
    }

    try {
      const el = inputRef.current;
      if (!el) return false;
      el.focus();
      el.select();
      if (typeof el.setSelectionRange === 'function') {
        el.setSelectionRange(0, str.length);
      }
      return Boolean(document.execCommand && document.execCommand('copy'));
    } catch {
      return false;
    }
  };

  const handleToggleVisibility = () => {
    setVisible((prev) => {
      if (prev) {
        setClipboardStatus(null);
        if (timerRef.current) {
          clearTimeout(timerRef.current);
          timerRef.current = null;
        }
      }
      return !prev;
    });
  };

  const handleCopy = async () => {
    if (!value) return;
    const copied = await copyTextToClipboard(value);
    if (copied) {
      showTimedStatus('Copied', 'success', 2000);
    }
  };

  const handleCut = async () => {
    if (!value) return;
    const copied = await copyTextToClipboard(value);
    emitChange('');
    if (copied) {
      showTimedStatus('Copied', 'success', 2000);
    }
  };

  const handlePaste = async () => {
    if (!navigator.clipboard || typeof navigator.clipboard.readText !== 'function') {
      showTimedStatus('Long-press the field and choose Paste', 'hint', 4000);
      inputRef.current?.focus();
      return;
    }

    try {
      const pastedText = await navigator.clipboard.readText();
      emitChange(String(pastedText ?? ''));
      setClipboardStatus(null);
    } catch {
      showTimedStatus('Long-press the field and choose Paste', 'hint', 4000);
      inputRef.current?.focus();
    }
  };

  const borderClass = error
    ? 'border-error focus:border-error focus:ring-2 focus:ring-error/20'
    : 'border-outline-variant focus:border-primary focus:ring-2 focus:ring-primary/20';

  const useAntiPasswordAttrs = disablePasswordManager || autoComplete === 'off';
  const labelLower = String(label || 'password').toLowerCase();
  const actionBtnClass =
    'inline-flex items-center justify-center min-h-[40px] px-3 py-1.5 rounded border border-primary/40 bg-surface-container-lowest text-primary font-label text-label-sm hover:bg-primary-container/25 hover:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary transition-colors';

  return (
    <div className={`flex flex-col ${compact ? 'gap-gutter-xs' : 'gap-gutter-sm'} w-full`}>
      <label htmlFor={id} className="font-label text-label-lg text-on-surface">
        {label}
      </label>
      <div className="relative flex items-center">
        <input
          ref={inputRef}
          id={id}
          name={name || id}
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          autoComplete={autoComplete}
          autoCorrect={useAntiPasswordAttrs ? 'off' : undefined}
          autoCapitalize={useAntiPasswordAttrs ? 'off' : undefined}
          spellCheck={useAntiPasswordAttrs ? false : undefined}
          data-lpignore={useAntiPasswordAttrs ? 'true' : undefined}
          aria-invalid={Boolean(error)}
          className={`w-full min-h-[52px] pl-gutter-md pr-12 py-gutter-sm rounded bg-surface-container-lowest border text-body-lg text-on-surface placeholder:text-outline select-text focus:outline-none transition-colors duration-state-change ease-state-change ${borderClass}`}
        />
        <button
          type="button"
          onClick={handleToggleVisibility}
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

      {visible && (
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          <button
            type="button"
            onClick={handleCopy}
            aria-label={`Copy ${labelLower}`}
            className={actionBtnClass}
          >
            Copy
          </button>
          <button
            type="button"
            onClick={handleCut}
            aria-label={`Cut ${labelLower}`}
            className={actionBtnClass}
          >
            Cut
          </button>
          <button
            type="button"
            onClick={handlePaste}
            aria-label={`Paste ${labelLower}`}
            className={actionBtnClass}
          >
            Paste
          </button>
          {clipboardStatus && (
            <span
              role="status"
              className={`text-label-sm font-medium ${
                clipboardStatus.tone === 'success'
                  ? 'text-primary'
                  : 'text-on-surface-variant'
              }`}
            >
              {clipboardStatus.text}
            </span>
          )}
        </div>
      )}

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
