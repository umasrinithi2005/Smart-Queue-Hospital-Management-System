import { useMemo } from 'react';
import {
  combine12PartsTo24,
  HOUR_OPTIONS_12,
  MINUTE_OPTIONS_12,
  PERIOD_OPTIONS_12,
  split24To12Parts,
} from '../utils/time';

/**
 * Custom 12-hour AM/PM time selector (Hour 1-12, Minute 00/15/30/45, AM/PM).
 * Stores and emits 24-hour "HH:mm" strings without relying on browser <input type="time">.
 */
export default function TimePicker12h({
  label,
  value,
  onChange,
  hasError = false,
  idPrefix = 'time-picker',
}) {
  const parts = useMemo(() => split24To12Parts(value), [value]);

  // Preserve non-15-minute values (e.g. legacy ":10") if loaded from existing data
  const minuteOptions = useMemo(() => {
    if (parts.minute && !MINUTE_OPTIONS_12.includes(parts.minute)) {
      return [...MINUTE_OPTIONS_12, parts.minute].sort();
    }
    return MINUTE_OPTIONS_12;
  }, [parts.minute]);

  const handlePartChange = (nextPart) => {
    const nextHour = nextPart.hour !== undefined ? nextPart.hour : parts.hour || '9';
    const nextMinute = nextPart.minute !== undefined ? nextPart.minute : parts.minute || '00';
    const nextPeriod = nextPart.period !== undefined ? nextPart.period : parts.period || 'AM';

    const next24 = combine12PartsTo24(nextHour, nextMinute, nextPeriod);
    onChange(next24);
  };

  const borderClass = hasError
    ? 'border-error focus:border-error focus:ring-2 focus:ring-error/20'
    : 'border-outline-variant focus:border-primary focus:ring-2 focus:ring-primary/20';

  const selectClasses = `w-full min-h-[48px] px-gutter-sm py-gutter-xs rounded bg-surface-container-lowest border text-body-md text-on-surface tabular-nums focus:outline-none transition-colors duration-state-change ease-state-change ${borderClass}`;

  return (
    <div className="flex flex-col gap-gutter-xs w-full">
      <span className="font-label text-label-md text-on-surface-variant">{label}</span>
      <div className="grid grid-cols-3 gap-gutter-xs">
        <select
          id={`${idPrefix}-hour`}
          aria-label={`${label} hour`}
          value={parts.hour}
          onChange={(e) => handlePartChange({ hour: e.target.value })}
          className={selectClasses}
        >
          <option value="" disabled>
            Hr
          </option>
          {HOUR_OPTIONS_12.map((hr) => (
            <option key={hr} value={hr}>
              {hr}
            </option>
          ))}
        </select>

        <select
          id={`${idPrefix}-minute`}
          aria-label={`${label} minute`}
          value={parts.minute}
          onChange={(e) => handlePartChange({ minute: e.target.value })}
          className={selectClasses}
        >
          <option value="" disabled>
            Min
          </option>
          {minuteOptions.map((min) => (
            <option key={min} value={min}>
              {min}
            </option>
          ))}
        </select>

        <select
          id={`${idPrefix}-period`}
          aria-label={`${label} AM or PM`}
          value={parts.hour ? parts.period : ''}
          onChange={(e) => handlePartChange({ period: e.target.value })}
          className={selectClasses}
        >
          <option value="" disabled>
            AM/PM
          </option>
          {PERIOD_OPTIONS_12.map((period) => (
            <option key={period} value={period}>
              {period}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
