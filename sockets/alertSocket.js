// All Socket.IO events live here, separate from Express routes.
// Events from the browser:  user:join, alert:new, alert:ack, alert:resolve, user:typing
// Events to the browser:    alerts:init, alert:created, alert:updated, stats:update,
//                           presence:update, user:typing, threat:level, toast

const alertService = require('../services/alertService');

const onlineUsers = new Map(); // socket.id -> display name
const log = msg => { if (process.env.NODE_ENV !== 'test') console.log(msg); };

function presenceList() {
  return [...onlineUsers.values()];
}

function registerAlertSocket(io) {
  io.on('connection', socket => {
    log(`Socket connected: ${socket.id}`);

    // New client gets the current board straight away
    socket.emit('alerts:init', {
      alerts: alertService.listAlerts(),
      stats: alertService.getStats(),
      threat: alertService.getThreatLevel(),
    });

    socket.on('user:join', (name, reply) => {
      const clean = typeof name === 'string' ? name.trim().slice(0, 30) : '';
      if (clean.length < 2) return typeof reply === 'function' && reply({ ok: false, error: 'Name must be at least 2 characters.' });
      onlineUsers.set(socket.id, clean);
      io.emit('presence:update', presenceList());
      // tell everyone except the new user
      socket.broadcast.emit('toast', `${clean} joined the board`);
      if (typeof reply === 'function') reply({ ok: true, name: clean });
    });

    // Create an alert. The callback (acknowledgement) tells only the sender
    // whether it worked; the new alert is broadcast to everyone.
    socket.on('alert:new', (data, reply) => {
      const reporter = onlineUsers.get(socket.id);
      const result = alertService.createAlert({ ...data, reporter });
      if (result.errors) {
        if (typeof reply === 'function') reply({ ok: false, errors: result.errors });
        return;
      }
      io.emit('alert:created', result.alert);
      io.emit('stats:update', alertService.getStats());
      io.emit('threat:level', alertService.getThreatLevel());
      if (typeof reply === 'function') reply({ ok: true, alert: result.alert });
    });

    const handleStatus = action => (id, reply) => {
      const user = onlineUsers.get(socket.id);
      const result = alertService.changeStatus(id, action, user);
      if (result.error) {
        if (typeof reply === 'function') reply({ ok: false, error: result.error });
        return;
      }
      io.emit('alert:updated', result.alert);
      io.emit('stats:update', alertService.getStats());
      io.emit('threat:level', alertService.getThreatLevel());
      if (typeof reply === 'function') reply({ ok: true, alert: result.alert });
    };
    socket.on('alert:ack', handleStatus('ack'));
    socket.on('alert:resolve', handleStatus('resolve'));

    // "Zalak is typing..." goes to everyone except the person typing
    socket.on('user:typing', isTyping => {
      const name = onlineUsers.get(socket.id);
      if (name) socket.broadcast.emit('user:typing', { name, isTyping: Boolean(isTyping) });
    });

    socket.on('disconnect', () => {
      const name = onlineUsers.get(socket.id);
      onlineUsers.delete(socket.id);
      io.emit('presence:update', presenceList());
      if (name) io.emit('toast', `${name} left the board`);
      log(`Socket disconnected: ${socket.id}`);
    });
  });
}

// Server pushes the threat level on a timer, without any client asking
function startThreatBroadcast(io, ms = 5000) {
  return setInterval(() => io.emit('threat:level', alertService.getThreatLevel()), ms);
}

module.exports = { registerAlertSocket, startThreatBroadcast };
