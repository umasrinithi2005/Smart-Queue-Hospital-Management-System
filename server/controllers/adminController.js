const { createClient } = require('@supabase/supabase-js');
const { getSupabase } = require('../config/supabase');
const { isValidUuid, mapUser, toHttpError } = require('../utils/mappers');
const { resolveClientToday } = require('../utils/queueHelper');

const escapeIlikePattern = (value) =>
  String(value || '')
    .trim()
    .replace(/[\\%_]/g, (ch) => `\\${ch}`);

const VALID_APPROVAL_STATUSES = ['pending', 'approved', 'rejected'];

/**
 * Helper to invoke PostgreSQL admin_stats() RPC using the caller's Supabase Auth token when available.
 */
async function callAdminStatsRpc(supabaseToken, effectiveToday) {
  const url = process.env.SUPABASE_URL;
  const publishableKey =
    process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY;
  if (!url || !publishableKey || !supabaseToken) {
    return null;
  }

  const userClient = createClient(url, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${supabaseToken}` } },
  });

  const { data, error } = await userClient.rpc('admin_stats', {
    p_today: effectiveToday,
  });

  if (error) {
    throw error;
  }
  return data;
}

/**
 * @desc    Get hospital operational stats for admin dashboard (no patient PII / report notes)
 * @route   GET /api/admin/stats?today=YYYY-MM-DD
 * @access  Private (Admin only)
 */
const getAdminStats = async (req, res, next) => {
  try {
    const effectiveToday = resolveClientToday(req.query?.today);
    const supabaseToken = req.headers['x-supabase-token'];

    if (supabaseToken && typeof supabaseToken === 'string') {
      try {
        const rpcData = await callAdminStatsRpc(supabaseToken.trim(), effectiveToday);
        if (rpcData) {
          return res.status(200).json({ stats: rpcData });
        }
      } catch (rpcErr) {
        if (rpcErr?.code === '42501') {
          res.status(403);
          throw new Error(rpcErr.message || 'Admin privileges required');
        }
        console.warn('admin_stats RPC fallback warning:', rpcErr?.message);
      }
    }

    // Fallback aggregate count-only queries via verified admin middleware (zero report/patient PII)
    const supabase = getSupabase();

    const [patientsRes, doctorsRes, todayTokensRes] = await Promise.all([
      supabase.from('users').select('id', { count: 'exact', head: true }).eq('role', 'patient'),
      supabase.from('users').select('approval_status').eq('role', 'doctor'),
      supabase.from('tokens').select('status, department').eq('appointment_date', effectiveToday),
    ]);

    if (patientsRes.error) throw toHttpError(patientsRes.error, 'Failed to load patient count');
    if (doctorsRes.error) throw toHttpError(doctorsRes.error, 'Failed to load doctor counts');
    if (todayTokensRes.error) throw toHttpError(todayTokensRes.error, 'Failed to load token stats');

    const doctorRows = doctorsRes.data || [];
    let approvedDoctors = 0;
    let pendingDoctors = 0;
    let rejectedDoctors = 0;

    for (const d of doctorRows) {
      if (d.approval_status === 'approved') approvedDoctors += 1;
      else if (d.approval_status === 'rejected') rejectedDoctors += 1;
      else pendingDoctors += 1;
    }

    const tokenRows = todayTokensRes.data || [];
    const tokensTodayByStatus = {
      Waiting: 0,
      'In Progress': 0,
      Completed: 0,
      Cancelled: 0,
    };
    const deptCounts = new Map();

    for (const t of tokenRows) {
      if (Object.prototype.hasOwnProperty.call(tokensTodayByStatus, t.status)) {
        tokensTodayByStatus[t.status] += 1;
      }
      const dept = t.department || 'Unspecified';
      deptCounts.set(dept, (deptCounts.get(dept) || 0) + 1);
    }

    const tokensTodayByDepartment = Array.from(deptCounts.entries())
      .map(([department, count]) => ({ department, count }))
      .sort((a, b) => b.count - a.count || a.department.localeCompare(b.department));

    res.status(200).json({
      stats: {
        today: effectiveToday,
        totalPatients: patientsRes.count || 0,
        totalDoctors: doctorRows.length,
        approvedDoctors,
        pendingDoctors,
        rejectedDoctors,
        tokensToday: tokenRows.length,
        tokensTodayByStatus,
        tokensTodayByDepartment,
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    List doctors for Admin (Approval queue & All Doctors directory, with upcoming Waiting counts)
 * @route   GET /api/admin/doctors?status=&department=&search=
 * @access  Private (Admin only)
 */
const listAdminDoctors = async (req, res, next) => {
  try {
    const supabase = getSupabase();
    const effectiveToday = resolveClientToday(req.query?.today);
    const statusFilter = String(req.query?.status || '').trim();
    const departmentFilter = String(req.query?.department || '').trim();
    const searchFilter = String(req.query?.search || '').trim();

    let query = supabase
      .from('users')
      .select(
        'id, role, name, phone, email, department, qualification, available_timings, is_available, leave_note, approval_status, reviewed_by, reviewed_at, rejection_reason, created_at, updated_at'
      )
      .eq('role', 'doctor')
      .order('created_at', { ascending: false });

    if (statusFilter && VALID_APPROVAL_STATUSES.includes(statusFilter)) {
      query = query.eq('approval_status', statusFilter);
    }

    if (departmentFilter) {
      query = query.eq('department', departmentFilter);
    }

    if (searchFilter) {
      const escaped = escapeIlikePattern(searchFilter);
      query = query.ilike('name', `%${escaped}%`);
    }

    const { data: doctorRows, error } = await query;
    if (error) {
      throw toHttpError(error, 'Failed to load doctors');
    }

    const doctors = (doctorRows || []).map((row) => mapUser(row));
    const doctorIds = doctors.map((d) => d._id);

    const upcomingCountMap = new Map();
    if (doctorIds.length > 0) {
      const { data: waitingTokens, error: tokErr } = await supabase
        .from('tokens')
        .select('doctor_id')
        .in('doctor_id', doctorIds)
        .eq('status', 'Waiting')
        .gte('appointment_date', effectiveToday);

      if (tokErr) {
        console.warn('Upcoming token count check warning:', tokErr.message);
      } else {
        for (const t of waitingTokens || []) {
          upcomingCountMap.set(t.doctor_id, (upcomingCountMap.get(t.doctor_id) || 0) + 1);
        }
      }
    }

    const enrichedDoctors = doctors.map((doc) => ({
      ...doc,
      upcomingWaitingCount: upcomingCountMap.get(doc._id) || 0,
    }));

    res.status(200).json({ doctors: enrichedDoctors });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Approve a pending or rejected doctor
 * @route   PATCH /api/admin/doctors/:id/approve
 * @access  Private (Admin only)
 */
const approveDoctor = async (req, res, next) => {
  try {
    const supabase = getSupabase();
    const { id } = req.params;

    if (!isValidUuid(id)) {
      res.status(400);
      throw new Error('Invalid doctor ID');
    }

    const nowIso = new Date().toISOString();
    const { data: updatedRow, error } = await supabase
      .from('users')
      .update({
        approval_status: 'approved',
        reviewed_by: req.user._id,
        reviewed_at: nowIso,
        rejection_reason: null,
        updated_at: nowIso,
      })
      .eq('id', id)
      .eq('role', 'doctor')
      .select(
        'id, role, name, phone, email, department, qualification, available_timings, is_available, leave_note, approval_status, reviewed_by, reviewed_at, rejection_reason, created_at, updated_at'
      )
      .maybeSingle();

    if (error) {
      throw toHttpError(error, 'Failed to approve doctor');
    }

    if (!updatedRow) {
      res.status(404);
      throw new Error('Doctor not found');
    }

    res.status(200).json({ doctor: mapUser(updatedRow) });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Reject or revoke a doctor's approval (does NOT cancel existing patient tokens)
 * @route   PATCH /api/admin/doctors/:id/reject
 * @access  Private (Admin only)
 */
const rejectOrRevokeDoctor = async (req, res, next) => {
  try {
    const supabase = getSupabase();
    const { id } = req.params;
    const reason = req.body?.reason !== undefined ? String(req.body.reason || '').trim() : '';

    if (!isValidUuid(id)) {
      res.status(400);
      throw new Error('Invalid doctor ID');
    }

    const nowIso = new Date().toISOString();
    const { data: updatedRow, error } = await supabase
      .from('users')
      .update({
        approval_status: 'rejected',
        reviewed_by: req.user._id,
        reviewed_at: nowIso,
        rejection_reason: reason || null,
        updated_at: nowIso,
      })
      .eq('id', id)
      .eq('role', 'doctor')
      .select(
        'id, role, name, phone, email, department, qualification, available_timings, is_available, leave_note, approval_status, reviewed_by, reviewed_at, rejection_reason, created_at, updated_at'
      )
      .maybeSingle();

    if (error) {
      throw toHttpError(error, 'Failed to update doctor approval status');
    }

    if (!updatedRow) {
      res.status(404);
      throw new Error('Doctor not found');
    }

    res.status(200).json({ doctor: mapUser(updatedRow) });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Approve all currently pending doctors at once
 * @route   POST /api/admin/doctors/approve-all
 * @access  Private (Admin only)
 */
const approveAllPendingDoctors = async (req, res, next) => {
  try {
    const supabase = getSupabase();
    const nowIso = new Date().toISOString();

    const { data: updatedRows, error } = await supabase
      .from('users')
      .update({
        approval_status: 'approved',
        reviewed_by: req.user._id,
        reviewed_at: nowIso,
        rejection_reason: null,
        updated_at: nowIso,
      })
      .eq('role', 'doctor')
      .eq('approval_status', 'pending')
      .select(
        'id, role, name, phone, email, department, qualification, available_timings, is_available, leave_note, approval_status, reviewed_by, reviewed_at, rejection_reason, created_at, updated_at'
      );

    if (error) {
      throw toHttpError(error, 'Failed to approve pending doctors');
    }

    const approvedDoctors = (updatedRows || []).map((row) => mapUser(row));
    res.status(200).json({
      approvedCount: approvedDoctors.length,
      doctors: approvedDoctors,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getAdminStats,
  listAdminDoctors,
  approveDoctor,
  rejectOrRevokeDoctor,
  approveAllPendingDoctors,
};
