const { createClient } = require('@supabase/supabase-js');
const dotenv = require('dotenv');

dotenv.config();

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseSecretKey = process.env.SUPABASE_SECRET_KEY;
const supabasePublishableKey = process.env.SUPABASE_PUBLISHABLE_KEY;

let supabase = null;

if (!supabaseUrl || !supabaseSecretKey) {
  console.warn('SUPABASE_URL or SUPABASE_SECRET_KEY is not set in .env.');
} else {
  supabase = createClient(supabaseUrl, supabaseSecretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

/**
 * Create a short-lived publishable/anon Supabase client for Auth OTP session bridging.
 */
const createAnonClient = () => {
  if (!supabaseUrl || !supabasePublishableKey) return null;
  return createClient(supabaseUrl, supabasePublishableKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
};

/**
 * Return the configured Supabase client or throw a clear 503 error.
 */
const getSupabase = () => {
  if (!supabase) {
    const err = new Error('Supabase is not configured. Check SUPABASE_URL and SUPABASE_SECRET_KEY.');
    err.statusCode = 503;
    throw err;
  }
  return supabase;
};

/**
 * Verify Supabase reachability and schema readiness at server startup.
 */
const checkSupabaseConnection = async () => {
  if (!supabase) return;

  try {
    const { error } = await supabase.from('users').select('id').limit(1);
    if (!error) {
      console.log('Supabase connected and schema verified.');
    } else if (error.code === 'PGRST205') {
      console.warn(
        'Supabase connected, but tables are missing. Run server/supabase/schema.sql in your Supabase SQL Editor.'
      );
    } else {
      console.error(`Supabase connection check warning: ${error.message}`);
    }
  } catch (err) {
    console.error(`Supabase connection error: ${err.message}`);
  }
};

module.exports = { supabase, getSupabase, createAnonClient, checkSupabaseConnection };
