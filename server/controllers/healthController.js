const { supabase } = require('../config/supabase');

/**
 * @desc    Check if the SmartQueue API server and Supabase connection are working
 * @route   GET /api/health
 * @access  Public
 */
const getHealth = async (req, res) => {
  let database = 'disconnected';

  if (supabase) {
    try {
      const { error } = await supabase.from('users').select('id').limit(1);
      if (!error) {
        database = 'connected';
      } else if (error.code === 'PGRST205') {
        database = 'schema_pending';
      }
    } catch {
      database = 'disconnected';
    }
  }

  res.status(200).json({
    status: 'ok',
    service: 'SmartQueue API',
    provider: 'supabase',
    database,
    timestamp: new Date().toISOString(),
  });
};

module.exports = { getHealth };
