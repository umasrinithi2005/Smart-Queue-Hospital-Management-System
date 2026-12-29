const express = require('express');
const {
  getAdminStats,
  listAdminDoctors,
  approveDoctor,
  rejectOrRevokeDoctor,
  approveAllPendingDoctors,
} = require('../controllers/adminController');
const { protect, adminOnly } = require('../middleware/authMiddleware');

const router = express.Router();

// Every admin endpoint requires a verified Admin user (no patient medical data returned)
router.use(protect, adminOnly);

router.get('/stats', getAdminStats);
router.get('/doctors', listAdminDoctors);
router.patch('/doctors/:id/approve', approveDoctor);
router.patch('/doctors/:id/reject', rejectOrRevokeDoctor);
router.post('/doctors/approve-all', approveAllPendingDoctors);

module.exports = router;
