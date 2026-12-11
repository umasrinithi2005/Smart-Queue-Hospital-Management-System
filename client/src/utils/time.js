export const HOUR_OPTIONS_12 = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'];
export const MINUTE_OPTIONS_12 = ['00', '15', '30', '45'];
export const PERIOD_OPTIONS_12 = ['AM', 'PM'];
export const DAYS_OF_WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/**
 * Parse a 24-hour ("14:30", "09:00") or 12-hour ("2:30 PM", "10.00 AM") string into 24-hour "HH:mm".
 * Returns "" if input is empty or invalid.
 */
export function parseTimeTo24(raw) {
  if (raw === null || raw === undefined) return '';
  const match = String(raw)
    .trim()
    .match(/^(\d{1,2})[:.](\d{2})(?:\s*(AM|PM))?$/i);
  if (!match) return '';

  let hour = Number(match[1]);
  const minute = Number(match[2]);
  const meridiem = match[3]?.toUpperCase();

  if (Number.isNaN(hour) || Number.isNaN(minute) || minute < 0 || minute > 59) {
    return '';
  }

  if (meridiem) {
    if (hour < 1 || hour > 12) return '';
    if (meridiem === 'PM' && hour < 12) hour += 12;
    if (meridiem === 'AM' && hour === 12) hour = 0;
  } else if (hour < 0 || hour > 23) {
    return '';
  }

  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/**
 * Convert a 24-hour "HH:mm" (or parseable time string) into 12-hour AM/PM format (e.g. "2:30 PM").
 * Handles null/empty/invalid safely by returning "Not set".
 */
export function formatTime12h(timeStr) {
  const time24 = parseTimeTo24(timeStr);
  if (!time24) return 'Not set';

  const [hStr, mStr] = time24.split(':');
  const hour24 = Number(hStr);
  const period = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 || 12;

  return `${hour12}:${mStr} ${period}`;
}

/**
 * Format start and end times as a 12-hour range, e.g. "9:00 AM - 1:00 PM".
 * Returns "Not set" if either value is missing or invalid.
 */
export function formatTimeRange(start, end) {
  const startFormatted = formatTime12h(start);
  const endFormatted = formatTime12h(end);
  if (startFormatted === 'Not set' || endFormatted === 'Not set') {
    return 'Not set';
  }
  return `${startFormatted} - ${endFormatted}`;
}

/**
 * Split 24-hour "HH:mm" into { hour: '1'..'12', minute: '00'..'59', period: 'AM'|'PM' }.
 */
export function split24To12Parts(time24) {
  const normalized = parseTimeTo24(time24);
  if (!normalized) {
    return { hour: '', minute: '', period: 'AM' };
  }
  const [hStr, mStr] = normalized.split(':');
  const hour24 = Number(hStr);
  return {
    hour: String(hour24 % 12 || 12),
    minute: mStr,
    period: hour24 >= 12 ? 'PM' : 'AM',
  };
}

/**
 * Combine 12-hour parts { hour, minute, period } into 24-hour "HH:mm".
 * Returns "" if incomplete.
 */
export function combine12PartsTo24(hour, minute, period) {
  const hNum = Number(hour);
  const mNum = Number(minute);
  if (!hour || !minute || !period || Number.isNaN(hNum) || Number.isNaN(mNum)) {
    return '';
  }
  if (hNum < 1 || hNum > 12 || mNum < 0 || mNum > 59) return '';

  const p = String(period).toUpperCase();
  let hour24 = hNum;
  if (p === 'AM' && hNum === 12) hour24 = 0;
  if (p === 'PM' && hNum < 12) hour24 = hNum + 12;

  return `${String(hour24).padStart(2, '0')}:${String(mNum).padStart(2, '0')}`;
}

const TIME_TOKEN_REGEX = /\b\d{1,2}[:.]\d{2}(?:\s*(?:AM|PM))?\b/gi;
const TIME_RANGE_REGEX =
  /\b(\d{1,2}[:.]\d{2}(?:\s*(?:AM|PM))?)\s*(?:-|–|—|\bto\b)\s*(\d{1,2}[:.]\d{2}(?:\s*(?:AM|PM))?)\b/gi;

/**
 * Safely parse a saved availableTimings string (e.g. "09:00 - 13:00",
 * "Mon, Thu, Fri • 09:00 - 13:00", "Thursday 10.00 AM to 1.00  PM",
 * or multi-line/semicolon schedule rows) and return 12-hour AM/PM display text.
 */
export function formatAvailableTimings12h(timingsStr) {
  const raw = String(timingsStr || '').trim();
  if (!raw) return 'Not set';

  const segments = raw
    .split(/\s*(?:\r?\n|;)\s*/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (segments.length === 0) return 'Not set';

  const formattedSegments = segments.map((segment) => {
    let didReplaceRange = false;
    let updated = segment.replace(TIME_RANGE_REGEX, (_full, startPart, endPart) => {
      const range = formatTimeRange(startPart, endPart);
      if (range !== 'Not set') {
        didReplaceRange = true;
        return range;
      }
      return _full;
    });

    if (!didReplaceRange) {
      updated = updated.replace(TIME_TOKEN_REGEX, (token) => {
        const converted = formatTime12h(token);
        return converted !== 'Not set' ? converted : token;
      });
    }

    return updated.replace(/\s{2,}/g, ' ').trim();
  });

  return formattedSegments.join(' • ');
}

/**
 * Parse a stored availableTimings string into editable schedule rows:
 * [{ days: ['Mon', ...], startTime: '09:00', endTime: '13:00' }]
 */
export function parseScheduleRows(timingsStr) {
  const raw = String(timingsStr || '').trim();
  if (!raw) {
    return [{ days: [], startTime: '', endTime: '' }];
  }

  const segments = raw
    .split(/\s*(?:\r?\n|;)\s*/)
    .map((s) => s.trim())
    .filter(Boolean);

  const rows = segments.map((segment) => {
    const matchedDays = DAYS_OF_WEEK.filter((day) => {
      const fullDayMap = {
        Mon: /\b(?:mon|monday)\b/i,
        Tue: /\b(?:tue|tues|tuesday)\b/i,
        Wed: /\b(?:wed|weds|wednesday)\b/i,
        Thu: /\b(?:thu|thur|thurs|thursday)\b/i,
        Fri: /\b(?:fri|friday)\b/i,
        Sat: /\b(?:sat|saturday)\b/i,
        Sun: /\b(?:sun|sunday)\b/i,
      };
      return fullDayMap[day].test(segment);
    });

    const timeMatches = segment.match(TIME_TOKEN_REGEX) || [];
    const parsedStart = timeMatches[0] ? parseTimeTo24(timeMatches[0]) : '';
    const parsedEnd = timeMatches[1] ? parseTimeTo24(timeMatches[1]) : '';

    return {
      days: matchedDays,
      startTime: parsedStart,
      endTime: parsedEnd,
    };
  });

  return rows.length > 0 ? rows : [{ days: [], startTime: '', endTime: '' }];
}

/**
 * Serialize schedule rows into 24-hour "HH:mm" storage string for Supabase `available_timings`.
 * Example: "Mon, Thu, Fri • 09:00 - 13:00"
 */
export function formatScheduleRowsForStorage(rows) {
  return (rows || [])
    .map((row) => {
      const start24 = parseTimeTo24(row.startTime);
      const end24 = parseTimeTo24(row.endTime);
      const timePart = start24 && end24 ? `${start24} - ${end24}` : '';
      if (!timePart) return '';
      if (row.days && row.days.length > 0) {
        return `${row.days.join(', ')} • ${timePart}`;
      }
      return timePart;
    })
    .filter(Boolean)
    .join('; ');
}

/**
 * Format an ISO timestamp (e.g. token createdAt) into short 12-hour time like "2:30 PM".
 */
export function formatDateTimeTo12h(isoDate) {
  if (!isoDate) return 'Not set';
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return 'Not set';
  return parsed.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}
