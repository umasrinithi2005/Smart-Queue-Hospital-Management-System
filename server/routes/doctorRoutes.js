const express = require('express');
const {
  getDoctorAppointments,
  callNextToken,
  completeToken,
  getDoctorAvailability,
  updateDoctorAvailability,
} = require('../controllers/queueController');
const { protect, doctorOnly } = require('../middleware/authMiddleware');

const router = express.Router();

// All routes here require an authenticated doctor
router.use(protect, doctorOnly);

router.get('/appointments', getDoctorAppointments);
router.patch('/call-next', callNextToken);
router.patch('/complete/:tokenId', completeToken);
router.get('/availability', getDoctorAvailability);
router.patch('/availability', updateDoctorAvailability);

module.exports = router;
