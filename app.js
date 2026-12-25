const express = require('express');
const path = require('path');
const alertRoutes = require('./routes/alertRoutes');

const app = express();

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use('/api/alerts', alertRoutes);

// Unknown API routes get JSON, not an HTML page
app.use('/api', (req, res) => res.status(404).json({ statusCode: 404, data: null, message: 'Route not found' }));

module.exports = app;
