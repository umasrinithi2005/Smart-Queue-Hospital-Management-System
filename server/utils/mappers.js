const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const isValidUuid = (value) => UUID_REGEX.test(String(value || '').trim());

/**
 * Map a Supabase `users` row to the API user shape expected by the frontend.
 */
const mapUser = (row, { includePassword = false } = {}) => {
  if (!row) return null;
  const mapped = {
    _id: row.id,
    role: row.role,
    name: row.name,
    department: row.department || '',
    qualification: row.qualification || '',
    availableTimings: row.available_timings || '',
    isAvailable: row.is_available !== false,
    leaveNote: row.leave_note || '',
    approvalStatus:
      row.approval_status || (row.role === 'doctor' ? 'pending' : 'approved'),
    reviewedBy: row.reviewed_by || null,
    reviewedAt: row.reviewed_at || null,
    rejectionReason: row.rejection_reason || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };

  if (row.phone !== undefined) mapped.phone = row.phone || '';
  if (row.email !== undefined) mapped.email = row.email;
  if (row.age !== undefined) mapped.age = row.age ?? undefined;
  if (row.gender !== undefined) mapped.gender = row.gender || '';
  if (row.address !== undefined) mapped.address = row.address || '';

  if (includePassword && row.password !== undefined) {
    mapped.password = row.password;
  }

  return mapped;
};

/**
 * Map a Supabase `tokens` row (with optional joined `doctor` / `patient`) to the API token shape.
 */
const mapToken = (row) => {
  if (!row) return null;
  const resolvedDate = row.appointment_date || row.date;
  return {
    _id: row.id,
    patient: row.patient && typeof row.patient === 'object' ? mapUser(row.patient) : row.patient_id,
    doctor: row.doctor && typeof row.doctor === 'object' ? mapUser(row.doctor) : row.doctor_id,
    department: row.department,
    date: resolvedDate,
    appointmentDate: resolvedDate,
    tokenNumber: row.token_number,
    status: row.status,
    rescheduledFromDate: row.rescheduled_from_date || null,
    rescheduleCount: Number(row.reschedule_count || 0),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
};

/**
 * Map a Supabase `reports` row (with optional joined `doctor` / `patient` / `token`) to the API report shape.
 */
const mapReport = (row) => {
  if (!row) return null;
  return {
    _id: row.id,
    token: row.token && typeof row.token === 'object' ? mapToken(row.token) : row.token_id,
    patient: row.patient && typeof row.patient === 'object' ? mapUser(row.patient) : row.patient_id,
    doctor: row.doctor && typeof row.doctor === 'object' ? mapUser(row.doctor) : row.doctor_id,
    notes: row.notes || '',
    medicines: Array.isArray(row.medicines) ? row.medicines : [],
    advice: row.advice || '',
    createdAt: row.created_at,
  };
};

/**
 * Convert a Supabase error into an Error with an appropriate HTTP statusCode.
 */
const toHttpError = (supabaseError, fallbackMessage = 'Database error') => {
  const err = new Error(supabaseError?.message || fallbackMessage);
  if (supabaseError?.code === '23505') {
    err.statusCode = 409;
    err.message = 'Duplicate record error';
  } else if (supabaseError?.code === '22P02') {
    err.statusCode = 400;
    err.message = 'Invalid ID format';
  } else if (supabaseError?.code === 'PGRST205') {
    err.statusCode = 503;
    err.message =
      'Supabase tables are not created yet. Please run server/supabase/schema.sql in your Supabase SQL Editor.';
  } else if (supabaseError?.code === '42501') {
    err.statusCode = 503;
    err.message =
      'Supabase permissions missing for service_role. Run the GRANT statements in server/supabase/schema.sql.';
  } else {
    err.statusCode = 500;
  }
  return err;
};

module.exports = {
  isValidUuid,
  mapUser,
  mapToken,
  mapReport,
  toHttpError,
};
