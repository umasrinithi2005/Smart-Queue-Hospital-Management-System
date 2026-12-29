const { getSupabase } = require('../config/supabase');
const { DEPARTMENTS, isValidDepartment } = require('../constants/departments');
const { isValidUuid, mapToken, mapUser, toHttpError } = require('../utils/mappers');
const {
  getTodayDateString,
  normalizeDateString,
  resolveClientToday,
  isDoctorAvailableOnDate,
  getQueueSummary,
  emitQueueUpdate,
} = require('../utils/queueHelper');

const escapeIlikePattern = (value) =>
  String(value || '')
    .trim()
    .replace(/[\\%_]/g, (ch) => `\\${ch}`);

/**
 * Helper to add days to a YYYY-MM-DD string in UTC calendar space.
 */
const addDaysToDateStr = (ymd, offset) => {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + offset));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
};

/**
 * @desc    List doctors, optionally filtered by department and search term
 * @route   GET /api/doctors?department=&search=&includeUnavailable=
 * @access  Public
 */
const getDoctors = async (req, res, next) => {
  try {
    const supabase = getSupabase();
    const includeUnavailable = req.query.includeUnavailable === 'true';

    let query = supabase
      .from('users')
      .select(
        'id, role, name, department, qualification, available_timings, is_available, approval_status, leave_note, created_at, updated_at'
      )
      .eq('role', 'doctor')
      .eq('approval_status', 'approved')
      .in('department', DEPARTMENTS)
      .order('name', { ascending: true });

    if (!includeUnavailable) {
      query = query.eq('is_available', true);
    }

    if (req.query.department && req.query.department.trim()) {
      const exactDept = req.query.department.trim();
      if (!isValidDepartment(exactDept)) {
        return res.status(200).json({ doctors: [] });
      }
      query = query.eq('department', exactDept);
    }

    if (req.query.search && req.query.search.trim()) {
      const escaped = escapeIlikePattern(req.query.search);
      const safeTerm = escaped.replace(/"/g, '\\"');
      const termLower = req.query.search.trim().toLowerCase();
      const matchedDepts = DEPARTMENTS.filter((d) => d.toLowerCase().includes(termLower));
      if (matchedDepts.length > 0) {
        const quotedDepts = matchedDepts.map((d) => `"${d.replace(/"/g, '\\"')}"`).join(',');
        query = query.or(`name.ilike."%${safeTerm}%",department.in.(${quotedDepts})`);
      } else {
        query = query.ilike('name', `%${escaped}%`);
      }
    }

    const { data: rows, error } = await query;
    if (error) {
      console.error('Supabase getDoctors error:', error);
      throw toHttpError(error, 'Failed to load doctors');
    }

    res.status(200).json({ doctors: (rows || []).map((row) => mapUser(row)) });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Book a queue token (auto-increments per doctor per day)
 * @route   POST /api/tokens
 * @access  Private (Patient only)
 */
const bookToken = async (req, res, next) => {
  try {
    const supabase = getSupabase();
    const doctorId = req.body.doctorId || req.body.doctor;
    const rawDate = req.body.appointmentDate || req.body.date;
    const effectiveToday = resolveClientToday(req.body.today);

    if (!doctorId || !isValidUuid(doctorId)) {
      res.status(400);
      throw new Error('A valid doctorId is required');
    }

    const { data: doctorRow, error: docErr } = await supabase
      .from('users')
      .select(
        'id, role, name, department, qualification, available_timings, is_available, approval_status, phone, email'
      )
      .eq('id', doctorId)
      .eq('role', 'doctor')
      .maybeSingle();

    if (docErr) {
      console.error('Supabase verify doctor error:', docErr);
      throw toHttpError(docErr, 'Failed to verify doctor');
    }

    if (!doctorRow) {
      res.status(404);
      throw new Error('Doctor not found');
    }

    if (doctorRow.approval_status !== 'approved') {
      res.status(400);
      throw new Error('This doctor is not approved for appointments');
    }

    if (doctorRow.is_available === false) {
      res.status(400);
      throw new Error('This doctor is currently on leave and is not accepting new bookings');
    }

    const date = normalizeDateString(rawDate, effectiveToday);
    if (!date) {
      res.status(400);
      throw new Error('Invalid date format. Use YYYY-MM-DD');
    }

    if (date < effectiveToday) {
      res.status(400);
      throw new Error('Cannot book a token for a past date');
    }

    if (!isDoctorAvailableOnDate(doctorRow.available_timings, date)) {
      res.status(400);
      throw new Error('Doctor is not available on the selected appointment date');
    }

    // Prevent duplicate active booking for the same patient, doctor, and day
    const { data: existingActive, error: activeErr } = await supabase
      .from('tokens')
      .select('id')
      .eq('patient_id', req.user._id)
      .eq('doctor_id', doctorRow.id)
      .eq('date', date)
      .in('status', ['Waiting', 'In Progress'])
      .limit(1);

    if (activeErr) {
      console.error('Supabase active booking check error:', activeErr);
      throw toHttpError(activeErr, 'Failed to check existing bookings');
    }

    if (existingActive && existingActive.length > 0) {
      res.status(409);
      throw new Error('You already have an active token with this doctor for this date');
    }

    const department =
      (req.body.department && String(req.body.department).trim()) ||
      doctorRow.department ||
      '';

    if (!department || !isValidDepartment(department)) {
      res.status(400);
      throw new Error('Selected doctor does not belong to an active department');
    }

    let createdRow = null;

    // Preferred path: atomic RPC function assigning token numbers per (doctor_id, appointment_date)
    const { data: rpcRow, error: rpcErr } = await supabase.rpc('book_doctor_token', {
      p_patient_id: req.user._id,
      p_doctor_id: doctorRow.id,
      p_department: department,
      p_appointment_date: date,
    });

    if (!rpcErr && rpcRow) {
      const { data: joinedRow, error: joinErr } = await supabase
        .from('tokens')
        .select(
          '*, doctor:doctor_id(id, name, department, qualification, available_timings), patient:patient_id(id, name, phone, age, gender)'
        )
        .eq('id', rpcRow.id)
        .single();

      if (joinErr) {
        console.error('Supabase fetch booked token error:', joinErr);
        throw toHttpError(joinErr, 'Failed to load booked token details');
      }
      createdRow = joinedRow;
    } else if (rpcErr) {
      const rpcMissing =
        rpcErr.code === 'PGRST202' ||
        rpcErr.code === '42883' ||
        /book_doctor_token/i.test(rpcErr.message || '');

      if (!rpcMissing) {
        console.error('Supabase book_doctor_token RPC error:', rpcErr);
        if (
          rpcErr.code === '23505' ||
          /already have an active token/i.test(rpcErr.message || '')
        ) {
          res.status(409);
          throw new Error('You already have an active token with this doctor for this date');
        }
        if (/on leave|not available|not approved/i.test(rpcErr.message || '')) {
          res.status(400);
          throw new Error(rpcErr.message);
        }
        throw toHttpError(rpcErr, 'Failed to book token');
      }

      // Fallback when migration_part_ab.sql RPC is not yet created in Supabase
      console.warn(
        'book_doctor_token RPC not found; using fallback insert. Run server/supabase/migration_part_ab.sql in Supabase.'
      );
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const { data: lastRows, error: lastErr } = await supabase
          .from('tokens')
          .select('token_number')
          .eq('doctor_id', doctorRow.id)
          .eq('date', date)
          .order('token_number', { ascending: false })
          .limit(1);

        if (lastErr) {
          console.error('Supabase token sequence check error:', lastErr);
          throw toHttpError(lastErr, 'Failed to determine next token number');
        }

        const nextTokenNumber = lastRows?.[0] ? lastRows[0].token_number + 1 : 1;

        const { data: inserted, error: insertErr } = await supabase
          .from('tokens')
          .insert({
            patient_id: req.user._id,
            doctor_id: doctorRow.id,
            department,
            date,
            token_number: nextTokenNumber,
            status: 'Waiting',
          })
          .select(
            '*, doctor:doctor_id(id, name, department, qualification, available_timings), patient:patient_id(id, name, phone, age, gender)'
          )
          .single();

        if (!insertErr) {
          createdRow = inserted;
          break;
        }

        if (insertErr.code !== '23505' || attempt === 2) {
          console.error('Supabase token insert error:', insertErr);
          throw toHttpError(insertErr, 'Failed to book token');
        }
      }
    }

    await emitQueueUpdate(req.app, doctorRow.id, date, effectiveToday);

    res.status(201).json({ token: mapToken(createdRow) });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get logged-in patient's booked tokens
 * @route   GET /api/tokens/my
 * @access  Private (Patient only)
 */
const getMyTokens = async (req, res, next) => {
  try {
    const supabase = getSupabase();
    const { data: rows, error } = await supabase
      .from('tokens')
      .select(
        '*, doctor:doctor_id(id, name, department, qualification, available_timings, is_available, approval_status, leave_note, phone)'
      )
      .eq('patient_id', req.user._id)
      .order('appointment_date', { ascending: false })
      .order('token_number', { ascending: false });

    if (error) {
      throw toHttpError(error, 'Failed to fetch your tokens');
    }

    res.status(200).json({ tokens: (rows || []).map(mapToken) });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Cancel a waiting token owned by the logged-in patient
 * @route   PATCH /api/tokens/:id/cancel
 * @access  Private (Patient only)
 */
const cancelToken = async (req, res, next) => {
  try {
    const supabase = getSupabase();
    const { id } = req.params;

    if (!isValidUuid(id)) {
      res.status(400);
      throw new Error('Invalid token ID');
    }

    const { data: tokenRow, error: fetchErr } = await supabase
      .from('tokens')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (fetchErr) {
      throw toHttpError(fetchErr, 'Failed to find token');
    }

    if (!tokenRow) {
      res.status(404);
      throw new Error('Token not found');
    }

    if (String(tokenRow.patient_id) !== String(req.user._id)) {
      res.status(403);
      throw new Error('You can only cancel your own tokens');
    }

    if (tokenRow.status !== 'Waiting') {
      res.status(400);
      throw new Error(`Cannot cancel a token with status "${tokenRow.status}"`);
    }

    const { data: updatedRow, error: updateErr } = await supabase
      .from('tokens')
      .update({ status: 'Cancelled', updated_at: new Date().toISOString() })
      .eq('id', id)
      .select('*')
      .single();

    if (updateErr) {
      throw toHttpError(updateErr, 'Failed to cancel token');
    }

    const tokenDate = updatedRow.appointment_date || updatedRow.date;
    const effectiveToday = resolveClientToday(req.body?.today || req.query?.today);
    await emitQueueUpdate(req.app, updatedRow.doctor_id, tokenDate, effectiveToday);

    res.status(200).json({ token: mapToken(updatedRow) });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Reschedule a Waiting/Upcoming token atomically via reschedule_token RPC (max 2 reschedules)
 * @route   PATCH /api/tokens/:id/reschedule
 * @access  Private (Patient only)
 */
const rescheduleToken = async (req, res, next) => {
  try {
    const supabase = getSupabase();
    const { id } = req.params;
    const rawNewDate = req.body?.newDate || req.body?.date || req.body?.appointmentDate;
    const effectiveToday = resolveClientToday(req.body?.today || req.query?.today);

    if (!isValidUuid(id)) {
      res.status(400);
      throw new Error('Invalid token ID');
    }

    const newDate = normalizeDateString(rawNewDate, null);
    if (!newDate) {
      res.status(400);
      throw new Error('Invalid appointment date format. Use YYYY-MM-DD');
    }

    const maxDate = addDaysToDateStr(effectiveToday, 7);
    if (newDate < effectiveToday) {
      res.status(400);
      throw new Error('Cannot reschedule a token to a past date');
    }
    if (newDate > maxDate) {
      res.status(400);
      throw new Error(`Rescheduling is allowed only from ${effectiveToday} to ${maxDate}`);
    }

    const { data: existingRow, error: fetchErr } = await supabase
      .from('tokens')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (fetchErr) {
      throw toHttpError(fetchErr, 'Failed to find token');
    }
    if (!existingRow) {
      res.status(404);
      throw new Error('Token not found');
    }
    if (String(existingRow.patient_id) !== String(req.user._id)) {
      res.status(403);
      throw new Error('You can only reschedule your own tokens');
    }
    if (existingRow.status !== 'Waiting') {
      res.status(400);
      throw new Error(
        `Only Waiting or Upcoming tokens can be rescheduled (current status: "${existingRow.status}")`
      );
    }

    const oldDate = existingRow.appointment_date || existingRow.date;
    if (newDate === oldDate) {
      res.status(400);
      throw new Error('Please choose a different date from the current appointment date');
    }

    if (Number(existingRow.reschedule_count || 0) >= 2) {
      res.status(400);
      throw new Error('Reschedule limit reached: each token can only be rescheduled up to 2 times');
    }

    const { data: rpcRow, error: rpcErr } = await supabase.rpc('reschedule_token', {
      p_token_id: id,
      p_new_date: newDate,
      p_client_today: effectiveToday,
    });

    if (rpcErr) {
      if (rpcErr.code === 'PGRST202' || /Could not find the function/i.test(rpcErr.message || '')) {
        res.status(503);
        throw new Error(
          'Database RPC reschedule_token is missing. Run server/supabase/migration_four_features.sql in Supabase SQL Editor.'
        );
      }
      if (rpcErr.code === '23505' || /already have an active token/i.test(rpcErr.message || '')) {
        res.status(409);
        throw new Error('You already have an active token with this doctor on the selected date');
      }
      if (rpcErr.code === 'P0001' || rpcErr.code === 'P0002' || rpcErr.code === '42501') {
        res.status(rpcErr.code === 'P0002' ? 404 : rpcErr.code === '42501' ? 403 : 400);
        throw new Error(rpcErr.message);
      }
      throw toHttpError(rpcErr, 'Failed to reschedule token');
    }

    const updatedId = rpcRow?.id || id;
    const { data: joinedRow, error: joinErr } = await supabase
      .from('tokens')
      .select(
        '*, doctor:doctor_id(id, name, department, qualification, available_timings, is_available, approval_status, leave_note, phone)'
      )
      .eq('id', updatedId)
      .single();

    if (joinErr) {
      throw toHttpError(joinErr, 'Failed to load rescheduled token details');
    }

    // Emit live queue updates for both the old date's room and the new date's room
    await Promise.all([
      emitQueueUpdate(req.app, existingRow.doctor_id, oldDate, effectiveToday),
      emitQueueUpdate(req.app, existingRow.doctor_id, newDate, effectiveToday),
    ]);

    res.status(200).json({ token: mapToken(joinedRow) });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get live queue summary (now serving + waiting count) for a doctor
 * @route   GET /api/queue/:doctorId
 * @access  Public
 */
const getDoctorQueue = async (req, res, next) => {
  try {
    const supabase = getSupabase();
    const { doctorId } = req.params;

    if (!isValidUuid(doctorId)) {
      res.status(400);
      throw new Error('Invalid doctorId');
    }

    const { data: doctorRow, error: docErr } = await supabase
      .from('users')
      .select(
        'id, role, name, department, qualification, available_timings, is_available, approval_status, leave_note'
      )
      .eq('id', doctorId)
      .eq('role', 'doctor')
      .maybeSingle();

    if (docErr) {
      throw toHttpError(docErr, 'Failed to load doctor');
    }

    if (!doctorRow || doctorRow.approval_status !== 'approved') {
      res.status(404);
      throw new Error('Doctor not found');
    }

    const effectiveToday = resolveClientToday(req.query.today);
    const date = normalizeDateString(req.query.date, effectiveToday);
    if (!date) {
      res.status(400);
      throw new Error('Invalid date format. Use YYYY-MM-DD');
    }

    const summary = await getQueueSummary(doctorId, date);

    res.status(200).json({
      doctor: mapUser(doctorRow),
      ...summary,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get today's appointment tokens for the logged-in doctor
 * @route   GET /api/doctor/appointments
 * @access  Private (Doctor only)
 */
const getDoctorAppointments = async (req, res, next) => {
  try {
    const supabase = getSupabase();
    const effectiveToday = resolveClientToday(req.query.today);
    const date = normalizeDateString(req.query.date, effectiveToday);

    if (!date) {
      res.status(400);
      throw new Error('Invalid date format. Use YYYY-MM-DD');
    }

    const { data: rows, error } = await supabase
      .from('tokens')
      .select('*, patient:patient_id(id, name, phone, email, age, gender, address)')
      .eq('doctor_id', req.user._id)
      .eq('date', date)
      .order('token_number', { ascending: true });

    if (error) {
      console.error('Supabase getDoctorAppointments error:', error);
      throw toHttpError(error, 'Failed to load appointments');
    }

    res.status(200).json({ date, appointments: (rows || []).map(mapToken) });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Call the next waiting patient for today's queue
 * @route   PATCH /api/doctor/call-next
 * @access  Private (Doctor only)
 */
const callNextToken = async (req, res, next) => {
  try {
    const supabase = getSupabase();
    const today = resolveClientToday(req.body?.today || req.query?.today);
    const requestedDate = req.body?.date || req.query?.date;

    if (requestedDate) {
      const normalized = normalizeDateString(requestedDate, null);
      if (!normalized || normalized !== today) {
        res.status(400);
        throw new Error('Call next is only available for today’s appointments');
      }
    }

    const { data: activeRows, error: activeErr } = await supabase
      .from('tokens')
      .select('id')
      .eq('doctor_id', req.user._id)
      .eq('date', today)
      .eq('status', 'In Progress')
      .limit(1);

    if (activeErr) {
      throw toHttpError(activeErr, 'Failed to check active consultation');
    }

    if (activeRows && activeRows.length > 0) {
      res.status(400);
      throw new Error('Please complete the current in-progress token before calling the next patient');
    }

    const { data: waitingRows, error: waitErr } = await supabase
      .from('tokens')
      .select('*')
      .eq('doctor_id', req.user._id)
      .eq('date', today)
      .eq('status', 'Waiting')
      .order('token_number', { ascending: true })
      .limit(1);

    if (waitErr) {
      throw toHttpError(waitErr, 'Failed to find waiting patient');
    }

    const nextRow = waitingRows?.[0];
    if (!nextRow) {
      res.status(404);
      throw new Error('No waiting patients in the queue for today');
    }

    const { data: updatedRow, error: updateErr } = await supabase
      .from('tokens')
      .update({ status: 'In Progress', updated_at: new Date().toISOString() })
      .eq('id', nextRow.id)
      .select('*, patient:patient_id(id, name, phone, age, gender)')
      .single();

    if (updateErr) {
      throw toHttpError(updateErr, 'Failed to call next patient');
    }

    await emitQueueUpdate(req.app, req.user._id, today, today);

    res.status(200).json({ token: mapToken(updatedRow) });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Mark an in-progress token as Completed
 * @route   PATCH /api/doctor/complete/:tokenId
 * @access  Private (Doctor only)
 */
const completeToken = async (req, res, next) => {
  try {
    const supabase = getSupabase();
    const { tokenId } = req.params;
    const effectiveToday = resolveClientToday(req.body?.today || req.query?.today);

    if (!isValidUuid(tokenId)) {
      res.status(400);
      throw new Error('Invalid tokenId');
    }

    const { data: tokenRow, error: fetchErr } = await supabase
      .from('tokens')
      .select('*')
      .eq('id', tokenId)
      .maybeSingle();

    if (fetchErr) {
      throw toHttpError(fetchErr, 'Failed to fetch token');
    }

    if (!tokenRow) {
      res.status(404);
      throw new Error('Token not found');
    }

    if (String(tokenRow.doctor_id) !== String(req.user._id)) {
      res.status(403);
      throw new Error('You can only complete tokens assigned to you');
    }

    const tokenDate = tokenRow.appointment_date || tokenRow.date;
    if (String(tokenDate) !== effectiveToday) {
      res.status(400);
      throw new Error('Mark completed is only allowed for today’s appointments');
    }

    if (tokenRow.status !== 'In Progress') {
      res.status(400);
      throw new Error(
        `Only an "In Progress" token can be completed (current status: "${tokenRow.status}")`
      );
    }

    const { data: updatedRow, error: updateErr } = await supabase
      .from('tokens')
      .update({ status: 'Completed', updated_at: new Date().toISOString() })
      .eq('id', tokenId)
      .select('*')
      .single();

    if (updateErr) {
      throw toHttpError(updateErr, 'Failed to complete token');
    }

    await emitQueueUpdate(req.app, updatedRow.doctor_id, updatedRow.appointment_date || updatedRow.date, effectiveToday);

    res.status(200).json({ token: mapToken(updatedRow) });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get logged-in doctor's availability status and future Waiting appointment count
 * @route   GET /api/doctor/availability
 * @access  Private (Doctor only)
 */
const getDoctorAvailability = async (req, res, next) => {
  try {
    const supabase = getSupabase();
    const effectiveToday = resolveClientToday(req.query?.today);

    const { count, error } = await supabase
      .from('tokens')
      .select('id', { count: 'exact', head: true })
      .eq('doctor_id', req.user._id)
      .eq('status', 'Waiting')
      .gt('appointment_date', effectiveToday);

    if (error) {
      throw toHttpError(error, 'Failed to check upcoming appointments');
    }

    res.status(200).json({
      isAvailable: req.user.isAvailable !== false,
      leaveNote: req.user.leaveNote || '',
      upcomingCount: count || 0,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Update logged-in doctor's availability (Available / On leave)
 * @route   PATCH /api/doctor/availability
 * @access  Private (Doctor only)
 */
const updateDoctorAvailability = async (req, res, next) => {
  try {
    const supabase = getSupabase();
    const { isAvailable, leaveNote } = req.body;
    const effectiveToday = resolveClientToday(req.body?.today || req.query?.today);

    if (typeof isAvailable !== 'boolean') {
      res.status(400);
      throw new Error('isAvailable boolean is required');
    }

    const updates = {
      is_available: isAvailable,
      updated_at: new Date().toISOString(),
    };
    if (leaveNote !== undefined) {
      updates.leave_note = String(leaveNote || '').trim();
    } else if (isAvailable) {
      updates.leave_note = '';
    }

    const { data: updatedRow, error: updateErr } = await supabase
      .from('users')
      .update(updates)
      .eq('id', req.user._id)
      .eq('role', 'doctor')
      .select('*')
      .single();

    if (updateErr) {
      throw toHttpError(updateErr, 'Failed to update doctor availability');
    }

    const { count, error: countErr } = await supabase
      .from('tokens')
      .select('id', { count: 'exact', head: true })
      .eq('doctor_id', req.user._id)
      .eq('status', 'Waiting')
      .gt('appointment_date', effectiveToday);

    if (countErr) {
      console.warn('Upcoming count check warning:', countErr.message);
    }

    res.status(200).json({
      user: mapUser(updatedRow),
      upcomingCount: count || 0,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getDoctors,
  bookToken,
  getMyTokens,
  cancelToken,
  rescheduleToken,
  getDoctorQueue,
  getDoctorAppointments,
  callNextToken,
  completeToken,
  getDoctorAvailability,
  updateDoctorAvailability,
};
