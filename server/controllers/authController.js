const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { getSupabase, createAnonClient } = require('../config/supabase');
const { isValidDepartment } = require('../constants/departments');
const { mapUser, toHttpError } = require('../utils/mappers');

/**
 * Generate a signed JWT for the given user.
 */
const generateToken = (user) => {
  const secret = process.env.JWT_SECRET || 'smartqueue_dev_secret';
  return jwt.sign({ id: user._id, role: user.role }, secret, {
    expiresIn: '7d',
  });
};

/**
 * Mint an RLS-compatible Supabase Auth session (access_token + refresh_token)
 * matching the verified public.users UUID (auth.uid() === user._id).
 */
const issueSupabaseSession = async (user) => {
  if (!user?._id || !user?.email) return null;
  const adminClient = getSupabase();
  const anonClient = createAnonClient();
  if (!adminClient || !anonClient) return null;

  try {
    const { error: createErr } = await adminClient.auth.admin.createUser({
      id: user._id,
      email: user.email,
      email_confirm: true,
      user_metadata: { role: user.role, name: user.name },
    });

    if (
      createErr &&
      createErr.code !== 'email_exists' &&
      !/already/i.test(createErr.message || '')
    ) {
      console.warn('Supabase auth bridge createUser warning:', createErr.message);
    }

    const { data: linkData, error: linkErr } = await adminClient.auth.admin.generateLink({
      type: 'magiclink',
      email: user.email,
    });
    if (linkErr || !linkData?.properties?.hashed_token) {
      console.warn('Supabase auth bridge generateLink warning:', linkErr?.message);
      return null;
    }

    const { data: otpData, error: otpErr } = await anonClient.auth.verifyOtp({
      token_hash: linkData.properties.hashed_token,
      type: 'magiclink',
    });
    if (otpErr || !otpData?.session?.access_token) {
      console.warn('Supabase auth bridge verifyOtp warning:', otpErr?.message);
      return null;
    }

    return {
      access_token: otpData.session.access_token,
      refresh_token: otpData.session.refresh_token,
    };
  } catch (err) {
    console.warn('Supabase auth bridge error:', err.message);
    return null;
  }
};

/**
 * @desc    Register a new patient or doctor
 * @route   POST /api/auth/register
 * @access  Public
 */
const register = async (req, res, next) => {
  try {
    const supabase = getSupabase();
    const {
      role = 'patient',
      name,
      phone = '',
      email,
      password,
      age,
      gender = '',
      address = '',
      department = '',
      qualification = '',
      availableTimings = '',
    } = req.body;

    if (!name || !email || !password) {
      res.status(400);
      throw new Error('Name, email, and password are required');
    }

    if (!['patient', 'doctor'].includes(role)) {
      res.status(role === 'admin' ? 403 : 400);
      throw new Error(
        role === 'admin'
          ? 'Admin accounts cannot be created through registration'
          : 'Role must be either patient or doctor'
      );
    }

    if (role === 'doctor') {
      const cleanedDept = String(department || '').trim();
      if (!isValidDepartment(cleanedDept)) {
        res.status(400);
        throw new Error('Please select a valid department from the list');
      }
    }

    const strongPasswordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;
    if (!strongPasswordRegex.test(String(password))) {
      res.status(400);
      throw new Error(
        'Password must be at least 8 characters and include uppercase, lowercase, number, and special character'
      );
    }

    if (age !== undefined && age !== '') {
      const numericAge = Number(age);
      if (Number.isNaN(numericAge) || numericAge < 0 || numericAge > 150) {
        res.status(400);
        throw new Error('Please enter a valid age between 0 and 150');
      }
    }

    const normalizedEmail = String(email).toLowerCase().trim();

    const { data: existingUser, error: findErr } = await supabase
      .from('users')
      .select('id')
      .eq('email', normalizedEmail)
      .maybeSingle();

    if (findErr) {
      throw toHttpError(findErr, 'Failed to check existing email');
    }

    if (existingUser) {
      res.status(409);
      throw new Error('An account with this email already exists');
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const insertPayload = {
      role,
      name: String(name).trim(),
      phone: String(phone || '').trim(),
      email: normalizedEmail,
      password: hashedPassword,
      age: age !== undefined && age !== '' ? Number(age) : null,
      gender: String(gender || '').trim(),
      address: String(address || '').trim(),
      department: role === 'doctor' ? String(department || '').trim() : '',
      qualification: role === 'doctor' ? String(qualification || '').trim() : '',
      available_timings: role === 'doctor' ? String(availableTimings || '').trim() : '',
      approval_status: role === 'doctor' ? 'pending' : 'approved',
      reviewed_by: null,
      reviewed_at: null,
      rejection_reason: null,
    };

    const { data: createdRow, error: insertErr } = await supabase
      .from('users')
      .insert(insertPayload)
      .select('*')
      .single();

    if (insertErr) {
      if (insertErr.code === '23505') {
        res.status(409);
        throw new Error('An account with this email already exists');
      }
      throw toHttpError(insertErr, 'Failed to create user');
    }

    const user = mapUser(createdRow);
    const token = generateToken(user);
    const supabaseSession = await issueSupabaseSession(user);

    res.status(201).json({
      token,
      supabaseSession,
      supabaseConfig: {
        url: process.env.SUPABASE_URL || '',
        publishableKey: process.env.SUPABASE_PUBLISHABLE_KEY || '',
      },
      user,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Authenticate user by email or phone and return JWT
 * @route   POST /api/auth/login
 * @access  Public
 */
const login = async (req, res, next) => {
  try {
    const supabase = getSupabase();
    const identifier = String(req.body.identifier || req.body.email || '').trim();
    const { password } = req.body;

    if (!identifier || !password) {
      res.status(400);
      throw new Error('Phone number or email and password are required');
    }

    let query = supabase.from('users').select('*');
    if (identifier.includes('@')) {
      query = query.eq('email', identifier.toLowerCase());
    } else {
      query = query.or(`email.eq.${identifier.toLowerCase()},phone.eq.${identifier}`);
    }

    const { data: rows, error } = await query.limit(1);
    if (error) {
      throw toHttpError(error, 'Failed to query user');
    }

    const userRow = rows?.[0];
    if (!userRow) {
      res.status(401);
      throw new Error('Invalid credentials');
    }

    const isMatch = await bcrypt.compare(password, userRow.password);
    if (!isMatch) {
      res.status(401);
      throw new Error('Invalid credentials');
    }

    const user = mapUser(userRow);
    const token = generateToken(user);
    const supabaseSession = await issueSupabaseSession(user);

    res.status(200).json({
      token,
      supabaseSession,
      supabaseConfig: {
        url: process.env.SUPABASE_URL || '',
        publishableKey: process.env.SUPABASE_PUBLISHABLE_KEY || '',
      },
      user,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get currently logged-in user
 * @route   GET /api/auth/me
 * @access  Private
 */
const getMe = async (req, res) => {
  const supabaseSession = await issueSupabaseSession(req.user);
  res.status(200).json({
    user: req.user,
    supabaseSession,
    supabaseConfig: {
      url: process.env.SUPABASE_URL || '',
      publishableKey: process.env.SUPABASE_PUBLISHABLE_KEY || '',
    },
  });
};

module.exports = { register, login, getMe };
