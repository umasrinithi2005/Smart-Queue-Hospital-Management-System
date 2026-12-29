const jwt = require('jsonwebtoken');
const { getSupabase } = require('../config/supabase');
const { mapUser, toHttpError } = require('../utils/mappers');

/**
 * Protect private routes using a Bearer JWT token.
 * Loads the user from Supabase `users` table and attaches mapped user to req.user.
 */
const protect = async (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'Not authorized, token missing' });
  }

  const token = authHeader.split(' ')[1];

  try {
    const secret = process.env.JWT_SECRET || 'smartqueue_dev_secret';
    const decoded = jwt.verify(token, secret);

    const supabase = getSupabase();
    const { data: userRow, error } = await supabase
      .from('users')
      .select('*')
      .eq('id', decoded.id)
      .maybeSingle();

    if (error) {
      return next(toHttpError(error, 'Failed to verify user session'));
    }

    if (!userRow) {
      return res.status(401).json({ message: 'Not authorized, user no longer exists' });
    }

    req.user = mapUser(userRow);
    return next();
  } catch {
    return res.status(401).json({ message: 'Not authorized, invalid token' });
  }
};

/**
 * Restrict route access to specific user roles (e.g., 'patient', 'doctor').
 */
const authorize = (...roles) => (req, res, next) => {
  if (!req.user || !roles.includes(req.user.role)) {
    return res.status(403).json({
      message: `Access denied. Required role: ${roles.join(' or ')}`,
    });
  }
  return next();
};

const patientOnly = authorize('patient');
const doctorOnly = authorize('doctor');
const adminOnly = (req, res, next) => {
  if (!req.user || req.user.role !== 'admin' || req.user.approvalStatus !== 'approved') {
    return res.status(403).json({
      message: 'Access denied. Admin privileges required.',
    });
  }
  return next();
};

const approvedDoctorOnly = (req, res, next) => {
  if (!req.user || req.user.role !== 'doctor') {
    return res.status(403).json({
      message: 'Access denied. Required role: doctor',
    });
  }
  if (req.user.approvalStatus !== 'approved') {
    return res.status(403).json({
      message:
        req.user.approvalStatus === 'rejected'
          ? 'Your doctor registration was not approved.'
          : 'Waiting for admin approval before accessing doctor tools.',
      approvalStatus: req.user.approvalStatus,
    });
  }
  return next();
};

module.exports = {
  protect,
  authorize,
  patientOnly,
  doctorOnly,
  adminOnly,
  approvedDoctorOnly,
};
