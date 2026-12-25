// Keeps alerts in memory and holds all the rules about them.
// Both the REST controller and the socket handlers call this file,
// so an alert created either way is checked the same way.

const SEVERITIES = ['Low', 'Medium', 'High', 'Critical'];
const CATEGORIES = ['Phishing', 'Suspicious login', 'Malware', 'Data leak', 'Other'];
const MAX_ALERTS = 50; // oldest alerts drop off after this

let alerts = [];
let nextId = 1;

function validateAlert(input) {
  const errors = [];
  const body = input || {};
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const reporter = typeof body.reporter === 'string' ? body.reporter.trim() : '';

  if (title.length < 5 || title.length > 80) errors.push('Title must be 5 to 80 characters.');
  if (!SEVERITIES.includes(body.severity)) errors.push(`Severity must be one of: ${SEVERITIES.join(', ')}.`);
  if (!CATEGORIES.includes(body.category)) errors.push(`Category must be one of: ${CATEGORIES.join(', ')}.`);
  if (reporter.length < 2 || reporter.length > 30) errors.push('Reporter name must be 2 to 30 characters.');

  return { errors, clean: { title, severity: body.severity, category: body.category, reporter } };
}

function createAlert(input) {
  const { errors, clean } = validateAlert(input);
  if (errors.length) return { errors };

  const alert = {
    id: nextId++,
    ...clean,
    status: 'OPEN',
    createdAt: new Date().toISOString(),
    acknowledgedBy: null,
    resolvedBy: null,
  };
  alerts.unshift(alert);
  if (alerts.length > MAX_ALERTS) alerts = alerts.slice(0, MAX_ALERTS);
  return { alert };
}

// Status can only move forward: OPEN -> ACKNOWLEDGED -> RESOLVED
function changeStatus(id, action, user) {
  const alert = alerts.find(a => a.id === Number(id));
  if (!alert) return { error: 'Alert not found.' };
  const name = typeof user === 'string' && user.trim() ? user.trim() : 'Unknown';

  if (action === 'ack') {
    if (alert.status !== 'OPEN') return { error: 'Only OPEN alerts can be acknowledged.' };
    alert.status = 'ACKNOWLEDGED';
    alert.acknowledgedBy = name;
  } else if (action === 'resolve') {
    if (alert.status === 'RESOLVED') return { error: 'Alert is already resolved.' };
    alert.status = 'RESOLVED';
    alert.resolvedBy = name;
  } else {
    return { error: 'Unknown action.' };
  }
  alert.updatedAt = new Date().toISOString();
  return { alert };
}

function listAlerts() {
  return alerts;
}

// Counts for the summary cards, worked out on the server so every client agrees
function getStats() {
  const open = alerts.filter(a => a.status !== 'RESOLVED');
  const bySeverity = Object.fromEntries(SEVERITIES.map(s => [s, open.filter(a => a.severity === s).length]));
  return {
    total: alerts.length,
    open: open.length,
    acknowledged: alerts.filter(a => a.status === 'ACKNOWLEDGED').length,
    resolved: alerts.filter(a => a.status === 'RESOLVED').length,
    bySeverity,
  };
}

// Threat level is pushed to every client on a timer.
// Weighted score of unresolved alerts: Critical 5, High 3, Medium 2, Low 1.
function getThreatLevel() {
  const weights = { Low: 1, Medium: 2, High: 3, Critical: 5 };
  const score = alerts
    .filter(a => a.status !== 'RESOLVED')
    .reduce((sum, a) => sum + weights[a.severity], 0);
  let level = 'CALM';
  if (score >= 15) level = 'SEVERE';
  else if (score >= 8) level = 'ELEVATED';
  else if (score >= 1) level = 'GUARDED';
  return { score, level, checkedAt: new Date().toISOString() };
}

function reset() {
  alerts = [];
  nextId = 1;
}

module.exports = { SEVERITIES, CATEGORIES, validateAlert, createAlert, changeStatus, listAlerts, getStats, getThreatLevel, reset };
