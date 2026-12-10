const express = require('express');
const {
  bookToken,
  getMyTokens,
  cancelToken,
} = require('../controllers/queueController');
const { protect, patientOnly } = require('../middleware/authMiddleware');

const router = express.Router();

// Patient-only token routes
router.post('/', protect, patientOnly, bookToken);
router.get('/my', protect, patientOnly, getMyTokens);
router.patch('/:id/cancel', protect, patientOnly, cancelToken);

module.exports = router;
