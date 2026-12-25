const express = require('express');
const controller = require('../controllers/alertController');

const router = express.Router();

router.get('/', controller.getAlerts);
router.post('/', controller.createAlert);
router.get('/stats', controller.getStats);

module.exports = router;
