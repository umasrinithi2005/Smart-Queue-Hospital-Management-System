const { getSupabase } = require('../config/supabase');
const { isValidUuid, mapReport, toHttpError } = require('../utils/mappers');

/**
 * @desc    Create a medical report / prescription for a patient's token
 * @route   POST /api/reports
 * @access  Private (Doctor only)
 */
const createReport = async (req, res, next) => {
  try {
    const supabase = getSupabase();
    const tokenId = req.body.tokenId || req.body.token;
    const { notes = '', medicines = [], advice = '' } = req.body;

    if (!tokenId || !isValidUuid(tokenId)) {
      res.status(400);
      throw new Error('A valid tokenId is required');
    }

    const { data: tokenRow, error: tokenErr } = await supabase
      .from('tokens')
      .select('*')
      .eq('id', tokenId)
      .maybeSingle();

    if (tokenErr) {
      throw toHttpError(tokenErr, 'Failed to fetch token');
    }

    if (!tokenRow) {
      res.status(404);
      throw new Error('Token not found');
    }

    if (String(tokenRow.doctor_id) !== String(req.user._id)) {
      res.status(403);
      throw new Error('You can only create reports for your own appointments');
    }

    if (tokenRow.status === 'Cancelled') {
      res.status(400);
      throw new Error('Cannot create a report for a cancelled token');
    }

    const { data: existingReport, error: existErr } = await supabase
      .from('reports')
      .select('id')
      .eq('token_id', tokenRow.id)
      .maybeSingle();

    if (existErr) {
      throw toHttpError(existErr, 'Failed to check existing report');
    }

    if (existingReport) {
      res.status(409);
      throw new Error('A report already exists for this token');
    }

    if (!Array.isArray(medicines)) {
      res.status(400);
      throw new Error('Medicines must be an array');
    }

    const normalizedMedicines = medicines.map((med) => {
      if (!med || !med.name || !String(med.name).trim()) {
        res.status(400);
        throw new Error('Each medicine entry must include a name');
      }
      return {
        name: String(med.name).trim(),
        dosage: String(med.dosage || '').trim(),
        duration: String(med.duration || '').trim(),
      };
    });

    const { data: createdRow, error: insertErr } = await supabase
      .from('reports')
      .insert({
        token_id: tokenRow.id,
        patient_id: tokenRow.patient_id,
        doctor_id: req.user._id,
        notes: String(notes || '').trim(),
        medicines: normalizedMedicines,
        advice: String(advice || '').trim(),
      })
      .select(
        '*, patient:patient_id(id, name, age, gender, phone), doctor:doctor_id(id, name, department, qualification), token:token_id(id, token_number, appointment_date, date, department, status)'
      )
      .single();

    if (insertErr) {
      throw toHttpError(insertErr, 'Failed to save report');
    }

    res.status(201).json({ report: mapReport(createdRow) });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get all medical reports for the logged-in patient
 * @route   GET /api/reports/my
 * @access  Private (Patient only)
 */
const getMyReports = async (req, res, next) => {
  try {
    const supabase = getSupabase();
    const { data: rows, error } = await supabase
      .from('reports')
      .select(
        '*, patient:patient_id(id, name, age, gender), doctor:doctor_id(id, name, department, qualification), token:token_id(id, token_number, appointment_date, date, department, status)'
      )
      .eq('patient_id', req.user._id)
      .order('created_at', { ascending: false });

    if (error) {
      throw toHttpError(error, 'Failed to fetch reports');
    }

    res.status(200).json({ reports: (rows || []).map(mapReport) });
  } catch (error) {
    next(error);
  }
};

module.exports = { createReport, getMyReports };
