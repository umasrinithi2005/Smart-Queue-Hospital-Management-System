const { getSupabase } = require('../config/supabase');
const { isValidDepartment } = require('../constants/departments');
const { mapUser, toHttpError } = require('../utils/mappers');

/**
 * @desc    Get logged-in user's profile
 * @route   GET /api/profile
 * @access  Private
 */
const getProfile = async (req, res) => {
  res.status(200).json({ user: req.user });
};

/**
 * @desc    Update logged-in user's profile
 * @route   PUT /api/profile
 * @access  Private
 */
const updateProfile = async (req, res, next) => {
  try {
    const supabase = getSupabase();
    const forbiddenFields = [
      'role',
      'approvalStatus',
      'approval_status',
      'reviewedBy',
      'reviewed_by',
      'reviewedAt',
      'reviewed_at',
      'rejectionReason',
      'rejection_reason',
    ];
    if (forbiddenFields.some((key) => req.body[key] !== undefined)) {
      res.status(403);
      throw new Error('Only administrators can modify role or approval status');
    }

    const {
      name,
      phone,
      age,
      gender,
      address,
      department,
      qualification,
      availableTimings,
      isAvailable,
      leaveNote,
    } = req.body;

    const updates = {
      updated_at: new Date().toISOString(),
    };

    if (name !== undefined) {
      if (!String(name).trim()) {
        res.status(400);
        throw new Error('Name cannot be empty');
      }
      updates.name = String(name).trim();
    }

    if (phone !== undefined) updates.phone = String(phone).trim();
    if (gender !== undefined) updates.gender = String(gender).trim();
    if (address !== undefined) updates.address = String(address).trim();

    if (age !== undefined) {
      if (age === '' || age === null) {
        updates.age = null;
      } else {
        const numericAge = Number(age);
        if (Number.isNaN(numericAge) || numericAge < 0 || numericAge > 150) {
          res.status(400);
          throw new Error('Please provide a valid age between 0 and 150');
        }
        updates.age = numericAge;
      }
    }

    if (req.user.role === 'doctor') {
      if (department !== undefined) {
        const cleanedDept = String(department).trim();
        if (!isValidDepartment(cleanedDept)) {
          res.status(400);
          throw new Error('Please select a valid department from the list');
        }
        updates.department = cleanedDept;
      }
      if (qualification !== undefined) updates.qualification = String(qualification).trim();
      if (availableTimings !== undefined) {
        updates.available_timings = String(availableTimings).trim();
      }
      if (isAvailable !== undefined) {
        updates.is_available = Boolean(isAvailable);
      }
      if (leaveNote !== undefined) {
        updates.leave_note = String(leaveNote || '').trim();
      }
    }

    const { data: updatedRow, error } = await supabase
      .from('users')
      .update(updates)
      .eq('id', req.user._id)
      .select('*')
      .single();

    if (error) {
      throw toHttpError(error, 'Failed to update profile');
    }

    res.status(200).json({ user: mapUser(updatedRow) });
  } catch (error) {
    next(error);
  }
};

module.exports = { getProfile, updateProfile };
