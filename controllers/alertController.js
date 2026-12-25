// REST controller. A POST here also reaches every open browser,
// because the controller emits through the shared io instance.

const alertService = require('../services/alertService');

const send = (res, statusCode, data, message, errors) =>
  res.status(statusCode).json({ statusCode, data, message, ...(errors ? { errors } : {}) });

exports.getAlerts = (req, res) => {
  send(res, 200, { alerts: alertService.listAlerts(), stats: alertService.getStats() }, 'Alerts loaded');
};

exports.createAlert = (req, res) => {
  const result = alertService.createAlert(req.body);
  if (result.errors) return send(res, 400, null, 'Validation failed', result.errors);

  const io = req.app.get('io');
  if (io) {
    io.emit('alert:created', result.alert);
    io.emit('stats:update', alertService.getStats());
    io.emit('threat:level', alertService.getThreatLevel());
    io.emit('toast', `New ${result.alert.severity} alert from the API`);
  }
  send(res, 201, result.alert, 'Alert created and broadcast');
};

exports.getStats = (req, res) => {
  send(res, 200, { ...alertService.getStats(), threat: alertService.getThreatLevel() }, 'Stats loaded');
};
