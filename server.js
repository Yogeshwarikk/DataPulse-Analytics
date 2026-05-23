require('dotenv').config();
const express = require('express');
const path = require('path');
const cors = require('cors');
const multer = require('multer');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const Database = require('better-sqlite3');
const { parse } = require('csv-parse/sync');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'datapulse_secret_2025';
const UPLOAD_DIR = path.join(__dirname, 'uploads');

if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR);

// ── DATABASE SETUP ──────────────────────────────────────────────────────────
const db = new Database(path.join(__dirname, 'datapulse.db'));
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    role TEXT DEFAULT 'analyst',
    created_at TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS datasets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    filename TEXT NOT NULL,
    columns TEXT NOT NULL,
    row_count INTEGER DEFAULT 0,
    uploaded_by INTEGER,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY(uploaded_by) REFERENCES users(id)
  );
  CREATE TABLE IF NOT EXISTS annotations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    dataset_id INTEGER,
    row_index INTEGER,
    column_name TEXT,
    comment TEXT NOT NULL,
    created_by INTEGER,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY(dataset_id) REFERENCES datasets(id),
    FOREIGN KEY(created_by) REFERENCES users(id)
  );
  CREATE TABLE IF NOT EXISTS saved_charts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    dataset_id INTEGER,
    title TEXT NOT NULL,
    config TEXT NOT NULL,
    created_by INTEGER,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY(dataset_id) REFERENCES datasets(id),
    FOREIGN KEY(created_by) REFERENCES users(id)
  );
`);

// Seed default admin user
const adminExists = db.prepare('SELECT id FROM users WHERE email = ?').get('admin@datapulse.com');
if (!adminExists) {
  const hash = bcrypt.hashSync('admin123', 10);
  db.prepare('INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, ?)').run('Admin', 'admin@datapulse.com', hash, 'admin');
}

// ── MIDDLEWARE ──────────────────────────────────────────────────────────────
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const upload = multer({ dest: UPLOAD_DIR });

function authMiddleware(req, res, next) {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Unauthorized' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Invalid token' });
  }
}

function adminOnly(req, res, next) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin only' });
  next();
}

// ── AUTH ROUTES ─────────────────────────────────────────────────────────────
app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body;
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user || !bcrypt.compareSync(password, user.password))
    return res.status(401).json({ error: 'Invalid credentials' });
  const token = jwt.sign({ id: user.id, name: user.name, email: user.email, role: user.role }, JWT_SECRET, { expiresIn: '7d' });
  res.json({ token, user: { id: user.id, name: user.name, email: user.email, role: user.role } });
});

app.post('/api/auth/register', authMiddleware, adminOnly, (req, res) => {
  const { name, email, password, role } = req.body;
  if (!name || !email || !password) return res.status(400).json({ error: 'Missing fields' });
  const hash = bcrypt.hashSync(password, 10);
  try {
    const result = db.prepare('INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, ?)').run(name, email, hash, role || 'analyst');
    res.json({ id: result.lastInsertRowid, name, email, role: role || 'analyst' });
  } catch {
    res.status(400).json({ error: 'Email already exists' });
  }
});

app.get('/api/auth/me', authMiddleware, (req, res) => {
  res.json(req.user);
});

// ── USER MANAGEMENT ─────────────────────────────────────────────────────────
app.get('/api/users', authMiddleware, adminOnly, (req, res) => {
  const users = db.prepare('SELECT id, name, email, role, created_at FROM users').all();
  res.json(users);
});

app.delete('/api/users/:id', authMiddleware, adminOnly, (req, res) => {
  if (parseInt(req.params.id) === req.user.id) return res.status(400).json({ error: 'Cannot delete yourself' });
  db.prepare('DELETE FROM users WHERE id = ?').run(req.params.id);
  res.json({ success: true });
});

app.patch('/api/users/:id/role', authMiddleware, adminOnly, (req, res) => {
  db.prepare('UPDATE users SET role = ? WHERE id = ?').run(req.body.role, req.params.id);
  res.json({ success: true });
});

// ── DATASET ROUTES ──────────────────────────────────────────────────────────
app.post('/api/datasets/upload', authMiddleware, upload.single('file'), (req, res) => {
  try {
    const filePath = path.join(UPLOAD_DIR, req.file.filename);
    const content = fs.readFileSync(filePath, 'utf-8');
    const records = parse(content, { columns: true, skip_empty_lines: true, trim: true });
    if (records.length === 0) return res.status(400).json({ error: 'Empty CSV' });
    const columns = Object.keys(records[0]);
    const dataStr = JSON.stringify(records);
    const dataFile = req.file.filename + '.json';
    fs.writeFileSync(path.join(UPLOAD_DIR, dataFile), dataStr);
    fs.unlinkSync(filePath);
    const result = db.prepare('INSERT INTO datasets (name, filename, columns, row_count, uploaded_by) VALUES (?, ?, ?, ?, ?)').run(
      req.body.name || req.file.originalname, dataFile, JSON.stringify(columns), records.length, req.user.id
    );
    res.json({ id: result.lastInsertRowid, name: req.body.name, columns, row_count: records.length });
  } catch (e) {
    res.status(500).json({ error: 'Failed to parse CSV: ' + e.message });
  }
});

app.get('/api/datasets', authMiddleware, (req, res) => {
  const datasets = db.prepare(`
    SELECT d.*, u.name as uploader_name FROM datasets d
    LEFT JOIN users u ON d.uploaded_by = u.id
    ORDER BY d.created_at DESC
  `).all();
  res.json(datasets.map(d => ({ ...d, columns: JSON.parse(d.columns) })));
});

app.get('/api/datasets/:id/data', authMiddleware, (req, res) => {
  const dataset = db.prepare('SELECT * FROM datasets WHERE id = ?').get(req.params.id);
  if (!dataset) return res.status(404).json({ error: 'Not found' });
  const { search, column, page = 1, limit = 100 } = req.query;
  let data = JSON.parse(fs.readFileSync(path.join(UPLOAD_DIR, dataset.filename), 'utf-8'));
  if (search && column) {
    data = data.filter(row => String(row[column] || '').toLowerCase().includes(search.toLowerCase()));
  } else if (search) {
    data = data.filter(row => Object.values(row).some(v => String(v).toLowerCase().includes(search.toLowerCase())));
  }
  const total = data.length;
  const start = (page - 1) * limit;
  res.json({ total, page: parseInt(page), data: data.slice(start, start + parseInt(limit)), columns: JSON.parse(dataset.columns) });
});

app.delete('/api/datasets/:id', authMiddleware, (req, res) => {
  const dataset = db.prepare('SELECT * FROM datasets WHERE id = ?').get(req.params.id);
  if (!dataset) return res.status(404).json({ error: 'Not found' });
  try { fs.unlinkSync(path.join(UPLOAD_DIR, dataset.filename)); } catch {}
  db.prepare('DELETE FROM annotations WHERE dataset_id = ?').run(req.params.id);
  db.prepare('DELETE FROM saved_charts WHERE dataset_id = ?').run(req.params.id);
  db.prepare('DELETE FROM datasets WHERE id = ?').run(req.params.id);
  res.json({ success: true });
});

// ── ANNOTATIONS ─────────────────────────────────────────────────────────────
app.post('/api/annotations', authMiddleware, (req, res) => {
  const { dataset_id, row_index, column_name, comment } = req.body;
  const result = db.prepare('INSERT INTO annotations (dataset_id, row_index, column_name, comment, created_by) VALUES (?, ?, ?, ?, ?)').run(dataset_id, row_index, column_name, comment, req.user.id);
  res.json({ id: result.lastInsertRowid });
});

app.get('/api/annotations/:dataset_id', authMiddleware, (req, res) => {
  const annotations = db.prepare(`
    SELECT a.*, u.name as author FROM annotations a
    LEFT JOIN users u ON a.created_by = u.id
    WHERE a.dataset_id = ? ORDER BY a.created_at DESC
  `).all(req.params.dataset_id);
  res.json(annotations);
});

app.delete('/api/annotations/:id', authMiddleware, (req, res) => {
  db.prepare('DELETE FROM annotations WHERE id = ? AND created_by = ?').run(req.params.id, req.user.id);
  res.json({ success: true });
});

// ── SAVED CHARTS ─────────────────────────────────────────────────────────────
app.post('/api/charts', authMiddleware, (req, res) => {
  const { dataset_id, title, config } = req.body;
  const result = db.prepare('INSERT INTO saved_charts (dataset_id, title, config, created_by) VALUES (?, ?, ?, ?)').run(dataset_id, title, JSON.stringify(config), req.user.id);
  res.json({ id: result.lastInsertRowid });
});

app.get('/api/charts', authMiddleware, (req, res) => {
  const charts = db.prepare(`
    SELECT c.*, u.name as creator FROM saved_charts c
    LEFT JOIN users u ON c.created_by = u.id
    ORDER BY c.created_at DESC
  `).all();
  res.json(charts.map(c => ({ ...c, config: JSON.parse(c.config) })));
});

app.delete('/api/charts/:id', authMiddleware, (req, res) => {
  db.prepare('DELETE FROM saved_charts WHERE id = ?').run(req.params.id);
  res.json({ success: true });
});

// ── STATS ────────────────────────────────────────────────────────────────────
app.get('/api/stats', authMiddleware, (req, res) => {
  const totalDatasets = db.prepare('SELECT COUNT(*) as c FROM datasets').get().c;
  const totalUsers = db.prepare('SELECT COUNT(*) as c FROM users').get().c;
  const totalAnnotations = db.prepare('SELECT COUNT(*) as c FROM annotations').get().c;
  const totalRows = db.prepare('SELECT SUM(row_count) as c FROM datasets').get().c || 0;
  res.json({ totalDatasets, totalUsers, totalAnnotations, totalRows });
});

// ── SERVE FRONTEND ────────────────────────────────────────────────────────────
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => console.log(`DataPulse running on http://localhost:${PORT}`));
