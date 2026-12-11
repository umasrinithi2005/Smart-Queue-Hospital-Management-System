const WEEKDAY_NAMES = [
  { index: 0, short: 'Sun', full: 'Sunday', pattern: /\b(?:sun|sunday)\b/i },
  { index: 1, short: 'Mon', full: 'Monday', pattern: /\b(?:mon|monday)\b/i },
  { index: 2, short: 'Tue', full: 'Tuesday', pattern: /\b(?:tue|tues|tuesday)\b/i },
  { index: 3, short: 'Wed', full: 'Wednesday', pattern: /\b(?:wed|weds|wednesday)\b/i },
  { index: 4, short: 'Thu', full: 'Thursday', pattern: /\b(?:thu|thur|thurs|thursday)\b/i },
  { index: 5, short: 'Fri', full: 'Friday', pattern: /\b(?:fri|friday)\b/i },
  { index: 6, short: 'Sat', full: 'Saturday', pattern: /\b(?:sat|saturday)\b/i },
];

const WEEKDAY_TOKEN_TO_INDEX = {
  sun: 0,
  sunday: 0,
  mon: 1,
  monday: 1,
  tue: 2,
  tues: 2,
  tuesday: 2,
  wed: 3,
  weds: 3,
  wednesday: 3,
  thu: 4,
  thur: 4,
  thurs: 4,
  thursday: 4,
  fri: 5,
  friday: 5,
  sat: 6,
  saturday: 6,
};

/**
 * Format a Date instance using the user's local calendar date (YYYY-MM-DD).
 * Avoids UTC shifts from toISOString().
 */
export function formatLocalDateYMD(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Return today's date in the user's local timezone as YYYY-MM-DD.
 */
export function getLocalTodayDateString() {
  return formatLocalDateYMD(new Date());
}

/**
 * Parse YYYY-MM-DD at local midnight. Returns null if invalid.
 */
export function parseLocalDateString(dateStr) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr).trim())) {
    return null;
  }
  const [y, m, d] = String(dateStr).trim().split('-').map(Number);
  const parsed = new Date(y, m - 1, d);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getFullYear() !== y ||
    parsed.getMonth() !== m - 1 ||
    parsed.getDate() !== d
  ) {
    return null;
  }
  return parsed;
}

/**
 * Format YYYY-MM-DD for display in local calendar context (e.g., "Fri, Dec 11, 2026").
 */
export function formatDisplayDate(dateStr) {
  const parsed = parseLocalDateString(dateStr);
  if (!parsed) return dateStr || '—';
  return parsed.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

/**
 * Return date options starting from local today through the next `daysAhead` days
 * (default: today + next 7 days = 8 options total).
 */
export function getUpcomingDateOptions(daysAhead = 7) {
  const now = new Date();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const options = [];

  for (let offset = 0; offset <= daysAhead; offset += 1) {
    const d = new Date(todayMidnight);
    d.setDate(todayMidnight.getDate() + offset);
    const dateStr = formatLocalDateYMD(d);

    options.push({
      dateStr,
      dayIndex: d.getDay(),
      weekdayShort: d.toLocaleDateString('en-US', { weekday: 'short' }),
      weekdayFull: d.toLocaleDateString('en-US', { weekday: 'long' }),
      dayNum: String(d.getDate()),
      monthShort: d.toLocaleDateString('en-US', { month: 'short' }),
      fullLabel: formatDisplayDate(dateStr),
      isToday: offset === 0,
    });
  }

  return options;
}

/**
 * Parse a doctor's `availableTimings` text into a Set of allowed weekday indices (0=Sun..6=Sat).
 * Returns null if no weekday restrictions are specified (meaning all days are allowed).
 */
export function parseDoctorAvailableDays(availableTimings) {
  const raw = String(availableTimings || '').trim();
  if (!raw) return null;

  if (/\b(?:daily|every\s*day|all\s*days|7\s*days)\b/i.test(raw)) {
    return new Set([0, 1, 2, 3, 4, 5, 6]);
  }

  const allowed = new Set();

  if (/\bweekdays?\b/i.test(raw)) {
    [1, 2, 3, 4, 5].forEach((idx) => allowed.add(idx));
  }
  if (/\bweekends?\b/i.test(raw)) {
    [0, 6].forEach((idx) => allowed.add(idx));
  }

  // Handle ranges like "Mon-Fri", "Mon – Sat", "Monday to Friday"
  const rangeRegex =
    /\b(sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:s|nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?)\s*(?:-|–|—|\bto\b)\s*(sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:s|nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?)\b/gi;

  let match;
  while ((match = rangeRegex.exec(raw)) !== null) {
    const startIdx = WEEKDAY_TOKEN_TO_INDEX[match[1].toLowerCase()];
    const endIdx = WEEKDAY_TOKEN_TO_INDEX[match[2].toLowerCase()];
    if (startIdx !== undefined && endIdx !== undefined) {
      let current = startIdx;
      for (let guard = 0; guard < 7; guard += 1) {
        allowed.add(current);
        if (current === endIdx) break;
        current = (current + 1) % 7;
      }
    }
  }

  // Handle individual weekday mentions like "Thursday", "Mon, Thu, Fri"
  WEEKDAY_NAMES.forEach((day) => {
    if (day.pattern.test(raw)) {
      allowed.add(day.index);
    }
  });

  // If no day names/keywords were stored (e.g., only hours like "09:00 AM - 01:00 PM"), allow all days
  return allowed.size > 0 ? allowed : null;
}

/**
 * Determine whether `dateStr` (YYYY-MM-DD) is valid (not in past) and within the doctor's available days.
 */
export function evaluateDateForDoctor(dateStr, availableTimings, todayStr = getLocalTodayDateString()) {
  const parsed = parseLocalDateString(dateStr);
  if (!parsed) {
    return { available: false, isPast: false, reason: 'Invalid appointment date.' };
  }

  if (dateStr < todayStr) {
    return { available: false, isPast: true, reason: 'Past dates cannot be selected.' };
  }

  const allowedDays = parseDoctorAvailableDays(availableTimings);
  if (allowedDays && !allowedDays.has(parsed.getDay())) {
    const weekdayName = parsed.toLocaleDateString('en-US', { weekday: 'long' });
    return {
      available: false,
      isPast: false,
      reason: `Doctor is not available on ${weekdayName}.`,
    };
  }

  return { available: true, isPast: false, reason: '' };
}
