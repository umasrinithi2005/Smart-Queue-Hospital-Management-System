const { getSupabase } = require('../config/supabase');
const { mapToken, toHttpError } = require('./mappers');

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
const normalizeDateString = (input) => {
  if (!input) return getTodayDateString();
  const str = String(input).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const parsed = new Date(`${str}T00:00:00`);
    return Number.isNaN(parsed.getTime()) ? null : str;
  }
  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) return null;
  const year = parsed.getFullYear();
  const month = String(parsed.getMonth() + 1).padStart(2, '0');
  const day = String(parsed.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

/**
 * Build live queue summary (now serving token + waiting count) for a doctor on a given date.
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
    throw toHttpError(error, 'Failed to fetch queue summary');
  }

  const tokens = (rows || []).map(mapToken);
  const nowServing = tokens.find((t) => t.status === 'In Progress') || null;
  const waitingTokens = tokens.filter((t) => t.status === 'Waiting');
  const completedCount = tokens.filter((t) => t.status === 'Completed').length;

  return {
    doctorId: String(doctorId),
    date,
    nowServing,
    waitingCount: waitingTokens.length,
    waitingTokenNumbers: waitingTokens.map((t) => t.tokenNumber),
    completedCount,
    totalCount: tokens.length,
  };
};

/**
 * Emit real-time "queue:update" event to everyone subscribed to the doctor's room.
 */
const emitQueueUpdate = async (app, doctorId, date = getTodayDateString()) => {
  const io = app.get('io');
  if (!io || !doctorId) return;

  try {
    const summary = await getQueueSummary(doctorId, date);
    io.to(String(doctorId)).emit('queue:update', summary);
  } catch (error) {
    console.error(`Failed to emit queue:update: ${error.message}`);
  }
};

module.exports = {
  getTodayDateString,
  normalizeDateString,
  getQueueSummary,
  emitQueueUpdate,
};
