// Entry point: wraps the Express app in an HTTP server and attaches Socket.IO.
const http = require('http');
const { Server } = require('socket.io');
const app = require('./app');
const { registerAlertSocket, startThreatBroadcast } = require('./sockets/alertSocket');

const PORT = process.env.PORT || 3000;

const server = http.createServer(app);
const io = new Server(server);

app.set('io', io); // lets REST controllers broadcast too
registerAlertSocket(io);
startThreatBroadcast(io);

server.listen(PORT, () => {
  console.log(`Live Alert Board running at http://localhost:${PORT}`);
});
