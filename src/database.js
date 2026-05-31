const initSqlJs = require('sql.js');
const path = require('path');
const fs = require('fs');

const DB_PATH = path.join(__dirname, '..', 'data', 'sludge_sim.db');

let db = null;
let saveTimer = null;

async function initDb() {
  const SQL = await initSqlJs();

  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  if (fs.existsSync(DB_PATH)) {
    const buffer = fs.readFileSync(DB_PATH);
    db = new SQL.Database(buffer);
  } else {
    db = new SQL.Database();
  }

  db.run(`
    CREATE TABLE IF NOT EXISTS parameters (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      timestamp TEXT NOT NULL DEFAULT (datetime('now','localtime')),
      return_ratio REAL NOT NULL,
      aeration_rate REAL NOT NULL,
      influent_cod REAL NOT NULL DEFAULT 300,
      influent_nh4n REAL NOT NULL DEFAULT 35,
      hrt REAL NOT NULL DEFAULT 6,
      srt REAL NOT NULL DEFAULT 10,
      temperature REAL NOT NULL DEFAULT 20
    );
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS snapshots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      timestamp TEXT NOT NULL DEFAULT (datetime('now','localtime')),
      param_id INTEGER,
      cod_effluent REAL NOT NULL,
      cod_removal REAL NOT NULL,
      nh4n_effluent REAL NOT NULL,
      nh4n_removal REAL NOT NULL,
      xbh REAL NOT NULL,
      xba REAL NOT NULL,
      ss REAL NOT NULL,
      xs REAL NOT NULL,
      xf REAL,
      svi REAL,
      sno REAL NOT NULL,
      so REAL NOT NULL,
      FOREIGN KEY (param_id) REFERENCES parameters(id)
    );
  `);

  try {
    db.exec('ALTER TABLE snapshots ADD COLUMN xf REAL');
  } catch(e) {}
  try {
    db.exec('ALTER TABLE snapshots ADD COLUMN svi REAL');
  } catch(e) {}
  try { db.exec('ALTER TABLE snapshots ADD COLUMN xi REAL'); } catch(e) {}
  try { db.exec('ALTER TABLE snapshots ADD COLUMN eff_tss REAL'); } catch(e) {}
  try { db.exec('ALTER TABLE snapshots ADD COLUMN xbh_young REAL'); } catch(e) {}
  try { db.exec('ALTER TABLE snapshots ADD COLUMN xbh_mature REAL'); } catch(e) {}
  try { db.exec('ALTER TABLE snapshots ADD COLUMN xbh_old REAL'); } catch(e) {}
  try { db.exec('ALTER TABLE snapshots ADD COLUMN xba_young REAL'); } catch(e) {}
  try { db.exec('ALTER TABLE snapshots ADD COLUMN xba_mature REAL'); } catch(e) {}
  try { db.exec('ALTER TABLE snapshots ADD COLUMN xba_old REAL'); } catch(e) {}
  try { db.exec('ALTER TABLE snapshots ADD COLUMN xf_young REAL'); } catch(e) {}
  try { db.exec('ALTER TABLE snapshots ADD COLUMN xf_mature REAL'); } catch(e) {}
  try { db.exec('ALTER TABLE snapshots ADD COLUMN xf_old REAL'); } catch(e) {}

  saveDb();
  return db;
}

function saveDb() {
  if (!db) return;
  const data = db.export();
  const buffer = Buffer.from(data);
  fs.writeFileSync(DB_PATH, buffer);
}

function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(saveDb, 500);
}

function getDb() {
  return db;
}

function saveParameters(params) {
  if (!db) return null;
  db.run(
    `INSERT INTO parameters (return_ratio, aeration_rate, influent_cod, influent_nh4n, hrt, srt, temperature)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [params.return_ratio, params.aeration_rate, params.influent_cod, params.influent_nh4n, params.hrt, params.srt, params.temperature]
  );
  const result = db.exec('SELECT last_insert_rowid() as id');
  const id = result[0] ? result[0].values[0][0] : null;
  scheduleSave();
  return id;
}

function saveSnapshot(paramId, snap) {
  if (!db) return null;
  db.run(
    `INSERT INTO snapshots (param_id, cod_effluent, cod_removal, nh4n_effluent, nh4n_removal,
      xbh, xba, ss, xs, xf, svi, sno, so, xi, eff_tss,
      xbh_young, xbh_mature, xbh_old, xba_young, xba_mature, xba_old,
      xf_young, xf_mature, xf_old)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [paramId, snap.cod_effluent, snap.cod_removal, snap.nh4n_effluent, snap.nh4n_removal,
     snap.xbh, snap.xba, snap.ss, snap.xs, snap.xf || null, snap.svi || null, snap.sno, snap.so,
     snap.xi || null, snap.eff_tss || null,
     snap.xbh_young || null, snap.xbh_mature || null, snap.xbh_old || null,
     snap.xba_young || null, snap.xba_mature || null, snap.xba_old || null,
     snap.xf_young || null, snap.xf_mature || null, snap.xf_old || null]
  );
  const result = db.exec('SELECT last_insert_rowid() as id');
  const id = result[0] ? result[0].values[0][0] : null;
  scheduleSave();
  return id;
}

function getRecentSnapshots(limit = 50) {
  if (!db) return [];
  const stmt = db.prepare(
    `SELECT s.id, s.timestamp, s.cod_effluent, s.cod_removal, s.nh4n_effluent, s.nh4n_removal,
            s.xbh, s.xba, s.ss, s.xs, s.xf, s.svi, s.sno, s.so,
            p.return_ratio, p.aeration_rate, p.influent_cod, p.influent_nh4n,
            p.hrt, p.srt, p.temperature
     FROM snapshots s
     LEFT JOIN parameters p ON s.param_id = p.id
     ORDER BY s.timestamp DESC
     LIMIT ?`
  );
  stmt.bind([limit]);
  const rows = [];
  while (stmt.step()) {
    const row = stmt.getAsObject();
    rows.push(row);
  }
  stmt.free();
  return rows;
}

function getLatestSnapshot() {
  if (!db) return null;
  const stmt = db.prepare(
    `SELECT s.id, s.timestamp, s.cod_effluent, s.cod_removal, s.nh4n_effluent, s.nh4n_removal,
            s.xbh, s.xba, s.ss, s.xs, s.xf, s.svi, s.sno, s.so,
            p.return_ratio, p.aeration_rate, p.hrt, p.srt, p.temperature
     FROM snapshots s
     LEFT JOIN parameters p ON s.param_id = p.id
     ORDER BY s.timestamp DESC
     LIMIT 1`
  );
  stmt.bind([]);
  let row = null;
  if (stmt.step()) {
    row = stmt.getAsObject();
  }
  stmt.free();
  return row;
}

module.exports = { initDb, getDb, saveParameters, saveSnapshot, getRecentSnapshots, getLatestSnapshot };
