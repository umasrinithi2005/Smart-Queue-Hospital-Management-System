const { getSupabase } = require('../config/supabase');
const { isValidUuid, mapToken, mapUser, toHttpError } = require('../utils/mappers');
const {
  getTodayDateString,
  normalizeDateString,
  resolveClientToday,
  isDoctorAvailableOnDate,
  getQueueSummary,
  emitQueueUpdate,
} = require('../utils/queueHelper');

/**
 * @desc    List doctors, optionally filtered by department
 * @route   GET /api/doctors?department=
 * @access  Public
 */
const getDoctors = async (req, res, next) => {
  try {
    const supabase = getSupabase();
    let query = supabase
      .from('users')
      .select('id, role, name, department, qualification, available_timings, created_at, updated_at')
      .eq('role', 'doctor')
      .order('name', { ascending: true });

    if (req.query.department && req.query.department.trim()) {
      query = query.eq('department', req.query.department.trim());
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
      .select('id, role, name, department, qualification, available_timings, phone, email')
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

    if (!department) {
      res.status(400);
      throw new Error('Selected doctor does not have a department assigned');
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
      .select('*, doctor:doctor_id(id, name, department, qualification, available_timings, phone)')
      .eq('patient_id', req.user._id)
      .order('date', { ascending: false })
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
      .select('id, role, name, department, qualification, available_timings')
      .eq('id', doctorId)
      .eq('role', 'doctor')
      .maybeSingle();

    if (docErr) {
      throw toHttpError(docErr, 'Failed to load doctor');
    }

    if (!doctorRow) {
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

module.exports = {
  getDoctors,
  bookToken,
  getMyTokens,
  cancelToken,
  getDoctorQueue,
  getDoctorAppointments,
  callNextToken,
  completeToken,
};
