const express = require('express');
const {
  getDoctorAppointments,
  callNextToken,
  completeToken,
  getDoctorAvailability,
  updateDoctorAvailability,
} = require('../controllers/queueController');
const { protect, approvedDoctorOnly } = require('../middleware/authMiddleware');

const router = express.Router();

// All routes here require an authenticated and admin-approved doctor
router.use(protect, approvedDoctorOnly);

router.get('/appointments', getDoctorAppointments);
router.patch('/call-next', callNextToken);
router.patch('/complete/:tokenId', completeToken);
router.get('/availability', getDoctorAvailability);
router.patch('/availability', updateDoctorAvailability);

module.exports = router;
