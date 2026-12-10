const express = require('express');
const { getDoctorQueue } = require('../controllers/queueController');

const router = express.Router();

// GET /api/queue/:doctorId
router.get('/:doctorId', getDoctorQueue);

module.exports = router;
