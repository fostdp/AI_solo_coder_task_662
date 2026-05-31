const express = require('express');
const path = require('path');
const db = require('./src/database');
const { simulate, simulateTransient } = require('./src/simulation');
const { diagnose, healthScore } = require('./src/diagnosis');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.post('/api/simulate', (req, res) => {
  try {
    const params = {
      return_ratio: parseFloat(req.body.return_ratio) || 0.5,
      aeration_rate: parseFloat(req.body.aeration_rate) || 2.0,
      influent_cod: parseFloat(req.body.influent_cod) || 300,
      influent_nh4n: parseFloat(req.body.influent_nh4n) || 35,
      hrt: parseFloat(req.body.hrt) || 6,
      srt: parseFloat(req.body.srt) || 10,
      temperature: parseFloat(req.body.temperature) || 20
    };

    const result = simulate(params);
    const paramId = db.saveParameters(params);
    if (paramId) db.saveSnapshot(paramId, result);

    const diag = diagnose(result, params);
    const hScore = healthScore(result);

    res.json({ success: true, params, result, diagnosis: diag, healthScore: hScore });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/simulate-transient', (req, res) => {
  try {
    const params = {
      return_ratio: parseFloat(req.body.return_ratio) || 0.5,
      aeration_rate: parseFloat(req.body.aeration_rate) || 2.0,
      influent_cod: parseFloat(req.body.influent_cod) || 300,
      influent_nh4n: parseFloat(req.body.influent_nh4n) || 35,
      hrt: parseFloat(req.body.hrt) || 6,
      temperature: parseFloat(req.body.temperature) || 20
    };
    const currentState = req.body.current_state || {};
    const dtHours = parseFloat(req.body.dt_hours) || 1;

    const newState = simulateTransient(params, currentState, dtHours);

    res.json({ success: true, new_state: newState });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    pid: process.pid,
    port: PORT,
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
    instanceId: `sludge-backend-${PORT}-${process.pid}`
  });
});

app.post('/api/diagnose', (req, res) => {
  try {
    const result = req.body.result || {};
    const params = req.body.params || {};
    const diag = diagnose(result, params);
    const hScore = healthScore(result);
    res.json({ success: true, diagnosis: diag, healthScore: hScore });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/snapshots', (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 50;
    const snapshots = db.getRecentSnapshots(limit);
    res.json({ success: true, snapshots });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/latest', (req, res) => {
  try {
    const latest = db.getLatestSnapshot();
    res.json({ success: true, snapshot: latest });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

async function start() {
  await db.initDb();
  return new Promise((resolve, reject) => {
    const server = app.listen(PORT, () => {
      console.log(`Activated Sludge Simulator running at http://localhost:${PORT}`);
      resolve(server);
    });
    server.on('error', reject);
  });
}

module.exports = { app, start };

if (require.main === module) {
  start().catch(err => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
