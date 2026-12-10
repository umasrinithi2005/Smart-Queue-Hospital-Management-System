const express = require('express');
const { getDoctors } = require('../controllers/queueController');

const router = express.Router();

// GET /api/doctors?department=
router.get('/', getDoctors);

module.exports = router;
