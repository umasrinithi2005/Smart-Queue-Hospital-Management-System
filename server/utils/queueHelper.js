const { getSupabase } = require('../config/supabase');
const { mapToken, toHttpError } = require('./mappers');

const WEEKDAY_NAMES = [
  { index: 0, pattern: /\b(?:sun|sunday)\b/i },
  { index: 1, pattern: /\b(?:mon|monday)\b/i },
  { index: 2, pattern: /\b(?:tue|tues|tuesday)\b/i },
  { index: 3, pattern: /\b(?:wed|weds|wednesday)\b/i },
  { index: 4, pattern: /\b(?:thu|thur|thurs|thursday)\b/i },
  { index: 5, pattern: /\b(?:fri|friday)\b/i },
  { index: 6, pattern: /\b(?:sat|saturday)\b/i },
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
 * Return today's local date formatted as YYYY-MM-DD.
 */
const getTodayDateString = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

/**
 * Validate and normalize a date string to YYYY-MM-DD.
 * Returns null if the provided date is invalid.
 */
const normalizeDateString = (input, fallback = getTodayDateString()) => {
  if (!input) return fallback;
  const str = String(input).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const [y, m, d] = str.split('-').map(Number);
    const parsed = new Date(y, m - 1, d);
    if (
      Number.isNaN(parsed.getTime()) ||
      parsed.getFullYear() !== y ||
      parsed.getMonth() !== m - 1 ||
      parsed.getDate() !== d
    ) {
      return null;
    }
    return str;
  }
  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) return null;
  const year = parsed.getFullYear();
  const month = String(parsed.getMonth() + 1).padStart(2, '0');
  const day = String(parsed.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

/**
 * Respect the caller's local today YYYY-MM-DD when within +/- 1 day of server time
 * so timezone differences near midnight never misclassify "today".
 */
const resolveClientToday = (clientToday) => {
  const serverToday = getTodayDateString();
  if (!clientToday) return serverToday;
  const normalized = normalizeDateString(clientToday, null);
  if (!normalized) return serverToday;

  const [sy, sm, sd] = serverToday.split('-').map(Number);
  const [cy, cm, cd] = normalized.split('-').map(Number);
  const diffDays = Math.abs(
    (Date.UTC(cy, cm - 1, cd) - Date.UTC(sy, sm - 1, sd)) / (1000 * 60 * 60 * 24)
  );
  return diffDays <= 1 ? normalized : serverToday;
};

/**
 * Parse doctor available_timings string into allowed weekday indices (0=Sun..6=Sat), or null if unrestricted.
 */
const parseDoctorAvailableDays = (availableTimings) => {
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

  WEEKDAY_NAMES.forEach((day) => {
    if (day.pattern.test(raw)) {
      allowed.add(day.index);
    }
  });

  return allowed.size > 0 ? allowed : null;
};

/**
 * Return true if the doctor works on the given YYYY-MM-DD local date (or has no day restriction).
 */
const isDoctorAvailableOnDate = (availableTimings, dateStr) => {
  const allowedDays = parseDoctorAvailableDays(availableTimings);
  if (!allowedDays) return true;
  const [y, m, d] = dateStr.split('-').map(Number);
  const localDate = new Date(y, m - 1, d);
  return allowedDays.has(localDate.getDay());
};

/**
 * Build live queue summary (now serving token + waiting/booked counts) for a doctor on a given date.
 */
const getQueueSummary = async (doctorId, date = getTodayDateString()) => {
  const supabase = getSupabase();

  const { data: rows, error } = await supabase
    .from('tokens')
    .select('*, patient:patient_id(id, name, phone, age, gender)')
    .eq('doctor_id', doctorId)
    .eq('date', date)
    .order('token_number', { ascending: true });

  if (error) {
    console.error('Supabase getQueueSummary error:', error);
    throw toHttpError(error, 'Failed to fetch queue summary');
  }

  const tokens = (rows || []).map(mapToken);
  const nowServing = tokens.find((t) => t.status === 'In Progress') || null;
  const waitingTokens = tokens.filter((t) => t.status === 'Waiting');
  const completedCount = tokens.filter((t) => t.status === 'Completed').length;
  const bookedCount = tokens.filter((t) => t.status !== 'Cancelled').length;

  return {
    doctorId: String(doctorId),
    date,
    nowServing,
    waitingCount: waitingTokens.length,
    waitingTokenNumbers: waitingTokens.map((t) => t.tokenNumber),
    completedCount,
    bookedCount,
    totalCount: tokens.length,
  };
};

/**
 * Emit real-time "queue:update" event scoped to (doctorId, date) and, for today's queue, to doctorId.
 */
const emitQueueUpdate = async (
  app,
  doctorId,
  date = getTodayDateString(),
  todayStr = getTodayDateString()
) => {
  const io = app.get('io');
  if (!io || !doctorId) return;

  try {
    const summary = await getQueueSummary(doctorId, date);
    io.to(`doctor:${doctorId}:${date}`).emit('queue:update', summary);
    if (date === todayStr) {
      io.to(String(doctorId)).emit('queue:update', summary);
    }
  } catch (error) {
    console.error(`Failed to emit queue:update: ${error.message}`);
  }
};

module.exports = {
  getTodayDateString,
  normalizeDateString,
  resolveClientToday,
  parseDoctorAvailableDays,
  isDoctorAvailableOnDate,
  getQueueSummary,
  emitQueueUpdate,
};
