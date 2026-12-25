# Live Alert Board (SIT725 Task 7.3P)

A real-time security alert board built with **Express** and **Socket.IO**.
Team members join with a name, raise alerts with a severity, and everyone online sees each alert,
acknowledgement and resolution instantly, with no page refresh.

Author: Zalak Joishar (S226560291)

## Run it

```bash
npm install
npm start          # http://localhost:3000
npm test           # 11 Mocha tests using real socket clients
```

Open the page in two browser windows (or one normal and one incognito) with different names to see the real-time updates.

## Structure

```
server.js                 HTTP server + Socket.IO setup, threat-level timer
app.js                    Express app (static files + REST routes)
routes/alertRoutes.js     /api/alerts routes
controllers/alertController.js   REST handlers (also broadcast through io)
services/alertService.js  in-memory store, validation, stats, threat level
sockets/alertSocket.js    all Socket.IO event handlers
public/                   index.html, css/style.css, js/main.js
test/alerts.test.js       socket + API tests
```

## Socket events

| Direction | Event | What it does |
|---|---|---|
| client → server | `user:join` | Join with a display name (acknowledgement callback) |
| client → server | `alert:new` | Raise an alert; validation errors go back only to the sender |
| client → server | `alert:ack` / `alert:resolve` | Move an alert OPEN → ACKNOWLEDGED → RESOLVED |
| client → server | `user:typing` | Typing indicator, sent to everyone except the typer |
| server → client | `alerts:init` | Current board for a newly connected client |
| server → all | `alert:created` / `alert:updated` | Live feed changes |
| server → all | `stats:update` | Summary counts |
| server → all | `presence:update` / `toast` | Who is online, join/leave messages |
| server → all | `threat:level` | Pushed every 5 seconds and after every change |

## REST API

| Method | Path | Notes |
|---|---|---|
| GET | `/api/alerts` | All alerts and stats |
| POST | `/api/alerts` | Body: `title`, `category`, `severity`, `reporter`. Returns 201, and the alert appears live in every open browser |
| GET | `/api/alerts/stats` | Counts and current threat level |
