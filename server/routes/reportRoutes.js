const express = require('express');
const { createReport, getMyReports } = require('../controllers/reportController');
const { protect, doctorOnly, patientOnly } = require('../middleware/authMiddleware');

const router = express.Router();

// Doctor creates a report; patient views their own reports
router.post('/', protect, doctorOnly, createReport);
router.get('/my', protect, patientOnly, getMyReports);

module.exports = router;
