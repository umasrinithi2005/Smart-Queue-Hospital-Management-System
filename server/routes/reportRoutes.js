const express = require('express');
const { createReport, getMyReports } = require('../controllers/reportController');
const { protect, approvedDoctorOnly, patientOnly } = require('../middleware/authMiddleware');

const router = express.Router();

// Approved doctor creates a report; patient views their own reports
router.post('/', protect, approvedDoctorOnly, createReport);
router.get('/my', protect, patientOnly, getMyReports);

module.exports = router;
