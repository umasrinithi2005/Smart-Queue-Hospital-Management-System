const express = require('express');
const {
  bookToken,
  getMyTokens,
  cancelToken,
  rescheduleToken,
} = require('../controllers/queueController');
const { protect, patientOnly } = require('../middleware/authMiddleware');

const router = express.Router();

// Patient-only token routes
router.post('/', protect, patientOnly, bookToken);
router.get('/my', protect, patientOnly, getMyTokens);
router.patch('/:id/cancel', protect, patientOnly, cancelToken);
router.patch('/:id/reschedule', protect, patientOnly, rescheduleToken);

module.exports = router;
