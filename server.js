// server.js (drop-in, balanced & tested)
require('dotenv').config();

const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const nodemailer = require('nodemailer');

const app = express();
const PORT = process.env.PORT || 3000;

// -------------------- Middleware & Static --------------------
app.use(cors());
app.use(express.json());
app.use((_, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
app.use(express.static(path.join(__dirname, 'public'), { etag: false, lastModified: false, maxAge: 0 }));

// Log API calls
app.use('/api', (req, _res, next) => {
  const msg = `[API] ${req.method} ${req.url}`;
  if (req.method === 'GET') console.log(msg);
  else console.log(msg, 'body=', req.body);
  next();
});

// -------------------- Data Persistence --------------------
const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'app.json');

function ensureDataFile() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DATA_FILE)) {
    const seed = { mechanics: [], apprentices: [], jobs: [], repairs: [], notifications: [] };
    fs.writeFileSync(DATA_FILE, JSON.stringify(seed, null, 2));
  }
}
ensureDataFile();

function loadData() {
  try { return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); }
  catch { return { mechanics: [], apprentices: [], jobs: [], repairs: [], notifications: [] }; }
}
function saveData(d) {
  const tmp = DATA_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(d, null, 2));
  fs.renameSync(tmp, DATA_FILE);
}

let data = loadData();
if (!Array.isArray(data.notifications)) data.notifications = [];

const nextId = arr => (arr.length ? Math.max(...arr.map(x => Number(x.id) || 0)) + 1 : 1);
function removeById(arr, id) {
  const nid = Number(id);
  const i = arr.findIndex(x => Number(x.id) === nid);
  if (i === -1) return null;
  return arr.splice(i, 1)[0];
}

// -------------------- Email Transport --------------------
const SMTP_HOST = process.env.SMTP_HOST || 'smtp.gmail.com';
const SMTP_PORT = Number(process.env.SMTP_PORT || '587');
const SMTP_SECURE = String(process.env.SMTP_SECURE || 'false') === 'true';       // true for 465
const SMTP_REQUIRE_TLS = String(process.env.SMTP_REQUIRE_TLS || 'true') === 'true';
const TLS_INSECURE = String(process.env.TLS_INSECURE || 'false') === 'true';

const transporter = nodemailer.createTransport({
  host: SMTP_HOST,
  port: SMTP_PORT,
  secure: SMTP_SECURE,
  requireTLS: SMTP_REQUIRE_TLS,
  auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS },
  tls: TLS_INSECURE ? { rejectUnauthorized: false } : undefined,
});

const BASE_URL = process.env.BASE_URL || `http://localhost:${PORT}`;
const DIRECTOR_EMAIL = process.env.DIRECTOR_EMAIL || process.env.EMAIL_USER;

function escapeHtml(s) {
  return String(s ?? '')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#039;');
}

function recordNotification({ to, subject, meta }) {
  const token = crypto.randomUUID();
  const rec = {
    id: nextId(data.notifications),
    token, to, subject,
    meta: meta || {},
    status: 'sent',
    created_at: new Date().toISOString(),
    accepted_at: null,
  };
  data.notifications.push(rec);
  saveData(data);
  return rec;
}

async function sendEmailSafe(to, subject, text, opts) {
  if (!to) return { ok: false, error: 'no recipient' };
  const options = (opts && typeof opts === 'object') ? opts : {};
  const meta = options.meta || {};
  const notif = recordNotification({ to, subject, meta });
  const acceptUrl = `${BASE_URL}/notify/${notif.token}`;

  const defaultHtml = `
    <div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,Arial,sans-serif;line-height:1.5;">
      <p>${escapeHtml(text).replaceAll('\n', '<br>')}</p>
      <p style="margin:24px 0;">
        <a href="${acceptUrl}" style="background:#10b981;color:#fff;text-decoration:none;padding:12px 18px;border-radius:8px;display:inline-block;font-weight:600">Accept</a>
      </p>
      <p style="color:#666;font-size:12px">If the button doesn’t work, copy & paste this link:<br><a href="${acceptUrl}">${acceptUrl}</a></p>
    </div>`;
  const htmlBody = options.html || defaultHtml;
  const textBody = `${text}\n\nAccept: ${acceptUrl}`;

  try {
    const info = await transporter.sendMail({ from: process.env.EMAIL_USER, to, subject, text: textBody, html: htmlBody });
    console.log('Email accepted:', info.messageId, 'to', to);
    return { ok: true, id: info.messageId, token: notif.token };
  } catch (e) {
    console.error('Email send failed:', e && (e.response || e.message || e));
    return { ok: false, error: String(e && (e.response || e.message || e)), token: notif.token };
  }
}

// -------------------- Health & Debug --------------------
app.get('/api/health', async (_req, res) => {
  try { await transporter.verify(); res.json({ ok: true, smtp: 'ready', time: new Date().toISOString() }); }
  catch (e) { res.json({ ok: true, smtp: `error: ${e.message}`, time: new Date().toISOString() }); }
});
app.get('/api/debug/env', (_req, res) => {
  res.json({ hasEmailUser: !!process.env.EMAIL_USER, hasEmailPass: !!process.env.EMAIL_PASS, host: SMTP_HOST, port: SMTP_PORT, secure: SMTP_SECURE, requireTLS: SMTP_REQUIRE_TLS, baseUrl: BASE_URL });
});
app.post('/api/test-email', async (req, res) => {
  try {
    const to = (req.body && req.body.to) || process.env.EMAIL_USER;
    await transporter.verify();
    const r = await sendEmailSafe(to, 'Mechanic App Test', 'If you got this, SMTP is working 🎉', { meta: { kind: 'test' } });
    if (!r.ok) return res.status(500).json(r);
    res.json({ ok: true, ...r });
  } catch (e) { res.status(500).json({ ok: false, error: String(e && (e.response || e.message || e)) }); }
});
app.get('/api/debug/ids', (_req, res) => {
  res.json({
    jobs: data.jobs.map(j => ({ id: j.id, title: j.title, region: j.region })),
    repairs: data.repairs.map(r => ({ id: r.id, title: r.title, region: r.region })),
    mechanics: data.mechanics.map(m => ({ id: m.id, name: m.name, region: m.region })),
    apprentices: data.apprentices.map(a => ({ id: a.id, name: a.name, region: a.region })),
  });
});

// -------------------- Region Data --------------------
app.get('/api/data/:region', (req, res) => {
  const region = req.params.region;
  res.json({
    mechanics: data.mechanics.filter(m => m.region === region),
    apprentices: data.apprentices.filter(a => a.region === region),
    jobs: data.jobs.filter(j => j.region === region),
    repairs: data.repairs.filter(r => r.region === region),
  });
});

// -------------------- Apprentice Assign/Unassign --------------------
app.post('/api/assign-apprentice', async (req, res) => {
  const { apprenticeId, mechanicId } = req.body;
  const apprentice = data.apprentices.find(a => Number(a.id) === Number(apprenticeId));
  const mechanic = data.mechanics.find(m => Number(m.id) === Number(mechanicId));
  if (!apprentice || !mechanic) return res.status(404).json({ error: 'Apprentice or mechanic not found' });

  if (apprentice.mechanicId) {
    const prev = data.mechanics.find(m => Number(m.id) === Number(apprentice.mechanicId));
    if (prev) prev.apprentices = (prev.apprentices || []).filter(id => Number(id) !== Number(apprentice.id));
  }
  apprentice.mechanicId = mechanic.id;
  mechanic.apprentices = mechanic.apprentices || [];
  if (!mechanic.apprentices.includes(apprentice.id)) mechanic.apprentices.push(apprentice.id);

  await sendEmailSafe(apprentice.email, 'Assignment Update', `You have been assigned to work with ${mechanic.name} in ${mechanic.region}.`,
    { meta: { kind: 'apprentice_assign', apprenticeId: apprentice.id, apprenticeName: apprentice.name, mechanicId: mechanic.id, mechanicName: mechanic.name, region: mechanic.region } });
  await sendEmailSafe(mechanic.email, 'New Apprentice Assignment', `${apprentice.name} has been assigned to work with you.`,
    { meta: { kind: 'apprentice_assign_notice', apprenticeId: apprentice.id, apprenticeName: apprentice.name, mechanicId: mechanic.id, mechanicName: mechanic.name, region: mechanic.region } });

  saveData(data);
  res.json({ success: true });
});

app.post('/api/unassign-apprentice', async (req, res) => {
  const { apprenticeId } = req.body;
  const apprentice = data.apprentices.find(a => Number(a.id) === Number(apprenticeId));
  if (!apprentice || !apprentice.mechanicId) return res.status(404).json({ error: 'Apprentice not found or not assigned' });

  const mechanic = data.mechanics.find(m => Number(m.id) === Number(apprentice.mechanicId));
  apprentice.mechanicId = null;
  if (mechanic) mechanic.apprentices = (mechanic.apprentices || []).filter(id => Number(id) !== Number(apprentice.id));

  await sendEmailSafe(apprentice.email, 'Assignment Update', `You have been unassigned from ${mechanic ? mechanic.name : 'your previous mechanic'}.`,
    { meta: { kind: 'apprentice_unassign', apprenticeId: apprentice.id, apprenticeName: apprentice.name, mechanicId: mechanic?.id, mechanicName: mechanic?.name } });
  if (mechanic) {
    await sendEmailSafe(mechanic.email, 'Apprentice Unassignment', `${apprentice.name} has been unassigned from working with you.`,
      { meta: { kind: 'apprentice_unassign_notice', apprenticeId: apprentice.id, apprenticeName: apprentice.name, mechanicId: mechanic.id, mechanicName: mechanic.name } });
  }

  saveData(data);
  res.json({ success: true });
});

// -------------------- Mechanic ↔ Job --------------------
app.post('/api/assign-mechanic-job', async (req, res) => {
  const { mechanicId, jobId } = req.body;
  const mechanic = data.mechanics.find(m => Number(m.id) === Number(mechanicId));
  const job = data.jobs.find(j => Number(j.id) === Number(jobId));
  if (!mechanic || !job) return res.status(404).json({ error: 'Mechanic or job not found' });

  job.mechanics = job.mechanics || [];
  if (!job.mechanics.includes(mechanic.id)) job.mechanics.push(mechanic.id);

  await sendEmailSafe(mechanic.email, 'Job Assignment', `You have been assigned to job: ${job.title} - ${job.description}`,
    { meta: { kind: 'job_assign', jobId: job.id, jobTitle: job.title, region: job.region, mechanicId: mechanic.id, mechanicName: mechanic.name } });

  saveData(data);
  res.json({ success: true });
});

app.post('/api/unassign-mechanic-job', async (req, res) => {
  const { mechanicId, jobId } = req.body;
  const mechanic = data.mechanics.find(m => Number(m.id) === Number(mechanicId));
  const job = data.jobs.find(j => Number(j.id) === Number(jobId));
  if (!mechanic || !job) return res.status(404).json({ error: 'Mechanic or job not found' });

  job.mechanics = (job.mechanics || []).filter(id => Number(id) !== Number(mechanic.id));

  await sendEmailSafe(mechanic.email, 'Job Unassignment', `You have been removed from job: ${job.title}`,
    { meta: { kind: 'job_unassign', jobId: job.id, jobTitle: job.title, region: job.region, mechanicId: mechanic.id, mechanicName: mechanic.name } });

  saveData(data);
  res.json({ success: true });
});

// -------------------- Mechanic ↔ Repair --------------------
app.post('/api/assign-mechanic-repair', async (req, res) => {
  const { mechanicId, repairId } = req.body;
  const mechanic = data.mechanics.find(m => Number(m.id) === Number(mechanicId));
  const repair = data.repairs.find(r => Number(r.id) === Number(repairId));
  if (!mechanic || !repair) return res.status(404).json({ error: 'Mechanic or repair not found' });

  repair.mechanics = repair.mechanics || [];
  if (!repair.mechanics.includes(mechanic.id)) repair.mechanics.push(mechanic.id);

  await sendEmailSafe(mechanic.email, 'Repair Assignment', `You have been assigned to repair: ${repair.title} - ${repair.description}`,
    { meta: { kind: 'repair_assign', repairId: repair.id, repairTitle: repair.title, region: repair.region, mechanicId: mechanic.id, mechanicName: mechanic.name } });

  saveData(data);
  res.json({ success: true });
});

app.post('/api/unassign-mechanic-repair', async (req, res) => {
  const { mechanicId, repairId } = req.body;
  const mechanic = data.mechanics.find(m => Number(m.id) === Number(mechanicId));
  const repair = data.repairs.find(r => Number(r.id) === Number(repairId));
  if (!mechanic || !repair) return res.status(404).json({ error: 'Mechanic or repair not found' });

  repair.mechanics = (repair.mechanics || []).filter(id => Number(id) !== Number(mechanic.id));

  await sendEmailSafe(mechanic.email, 'Repair Unassignment', `You have been removed from repair: ${repair.title}`,
    { meta: { kind: 'repair_unassign', repairId: repair.id, repairTitle: repair.title, region: repair.region, mechanicId: mechanic.id, mechanicName: mechanic.name } });

  saveData(data);
  res.json({ success: true });
});

// -------------------- Add Entries --------------------
app.post('/api/add-mechanic', (req, res) => {
  const { name, email, region } = req.body;
  const newMechanic = { id: nextId(data.mechanics), name, email, region, apprentices: [] };
  data.mechanics.push(newMechanic);
  saveData(data);
  res.json(newMechanic);
});
app.post('/api/add-apprentice', (req, res) => {
  const { name, email, region } = req.body;
  const newApprentice = { id: nextId(data.apprentices), name, email, region, mechanicId: null };
  data.apprentices.push(newApprentice);
  saveData(data);
  res.json(newApprentice);
});
app.post('/api/add-job', (req, res) => {
  const { title, description, region } = req.body;
  const newJob = { id: nextId(data.jobs), title, description, region, mechanics: [], status: 'Open' };
  data.jobs.push(newJob);
  saveData(data);
  res.json(newJob);
});
app.post('/api/add-repair', (req, res) => {
  const { title, description, region } = req.body;
  const newRepair = { id: nextId(data.repairs), title, description, region, mechanics: [], status: 'Open' };
  data.repairs.push(newRepair);
  saveData(data);
  res.json(newRepair);
});

// -------------------- Delete Entries --------------------
app.delete('/api/job/:id', async (req, res) => {
  const idNum = Number(req.params.id);
  if (!Number.isFinite(idNum)) return res.status(400).json({ error: 'Invalid job id' });
  const job = removeById(data.jobs, idNum);
  if (!job) return res.status(404).json({ error: 'Job not found' });

  const mechanicsToNotify = (job.mechanics || [])
    .map(mid => data.mechanics.find(m => Number(m.id) === Number(mid))).filter(Boolean);
  for (const mech of mechanicsToNotify) {
    await sendEmailSafe(mech.email, 'Job Deleted', `The job "${job.title}" has been deleted. You are no longer assigned.`,
      { meta: { kind: 'job_delete', jobId: job.id, jobTitle: job.title, region: job.region, mechanicId: mech.id, mechanicName: mech.name } });
  }
  saveData(data);
  res.json({ ok: true });
});

app.delete('/api/repair/:id', async (req, res) => {
  const idNum = Number(req.params.id);
  if (!Number.isFinite(idNum)) return res.status(400).json({ error: 'Invalid repair id' });
  const repair = removeById(data.repairs, idNum);
  if (!repair) return res.status(404).json({ error: 'Repair not found' });

  const mechanicsToNotify = (repair.mechanics || [])
    .map(mid => data.mechanics.find(m => Number(m.id) === Number(mid))).filter(Boolean);
  for (const mech of mechanicsToNotify) {
    await sendEmailSafe(mech.email, 'Repair Deleted', `The repair "${repair.title}" has been deleted. You are no longer assigned.`,
      { meta: { kind: 'repair_delete', repairId: repair.id, repairTitle: repair.title, region: repair.region, mechanicId: mech.id, mechanicName: mech.name } });
  }
  saveData(data);
  res.json({ ok: true });
});

app.delete('/api/mechanic/:id', async (req, res) => {
  const idNum = Number(req.params.id);
  if (!Number.isFinite(idNum)) return res.status(400).json({ error: 'Invalid mechanic id' });
  const mech = removeById(data.mechanics, idNum);
  if (!mech) return res.status(404).json({ error: 'Mechanic not found' });

  await sendEmailSafe(mech.email, 'Mechanic Removed', 'Your mechanic profile has been removed from the system.',
    { meta: { kind: 'mechanic_delete', mechanicId: mech.id, mechanicName: mech.name, region: mech.region } });

  for (const a of data.apprentices) {
    if (Number(a.mechanicId) === idNum) {
      a.mechanicId = null;
      await sendEmailSafe(a.email, 'Mechanic Unavailable', `You have been unassigned because ${mech.name} was removed from the system.`,
        { meta: { kind: 'mechanic_delete_unassign', apprenticeId: a.id, apprenticeName: a.name, mechanicId: mech.id, mechanicName: mech.name } });
    }
  }
  data.jobs.forEach(j => j.mechanics = (j.mechanics || []).filter(mid => Number(mid) !== idNum));
  data.repairs.forEach(r => r.mechanics = (r.mechanics || []).filter(mid => Number(mid) !== idNum));

  saveData(data);
  res.json({ ok: true });
});

app.delete('/api/apprentice/:id', async (req, res) => {
  const idNum = Number(req.params.id);
  if (!Number.isFinite(idNum)) return res.status(400).json({ error: 'Invalid apprentice id' });
  const appr = removeById(data.apprentices, idNum);
  if (!appr) return res.status(404).json({ error: 'Apprentice not found' });

  await sendEmailSafe(appr.email, 'Apprentice Removed', 'Your apprentice profile has been removed from the system.',
    { meta: { kind: 'apprentice_delete', apprenticeId: appr.id, apprenticeName: appr.name, region: appr.region } });

  for (const m of data.mechanics) {
    if (Array.isArray(m.apprentices) && m.apprentices.includes(idNum)) {
      m.apprentices = m.apprentices.filter(aid => Number(aid) !== idNum);
      await sendEmailSafe(m.email, 'Apprentice Removed', `${appr.name} has been removed from the system and is no longer assigned to you.`,
        { meta: { kind: 'apprentice_delete_unassign', apprenticeId: appr.id, apprenticeName: appr.name, mechanicId: m.id, mechanicName: m.name } });
    }
  }

  saveData(data);
  res.json({ ok: true });
});

// -------------------- Notifications: list / delete / clear --------------------
app.get('/api/notifications', (_req, res) => {
  const list = [...data.notifications].reverse().slice(0, 200);
  res.json(list);
});
app.delete('/api/notification/:id', (req, res) => {
  const idNum = Number(req.params.id);
  if (!Number.isFinite(idNum)) return res.status(400).json({ error: 'Invalid id' });
  const before = data.notifications.length;
  data.notifications = data.notifications.filter(n => Number(n.id) !== idNum);
  if (data.notifications.length === before) return res.status(404).json({ error: 'Notification not found' });
  saveData(data);
  res.json({ ok: true, deleted: idNum });
});
app.delete('/api/notifications', (req, res) => {
  const status = String(req.query.status || 'all').toLowerCase(); // accepted|sent|all
  const before = data.notifications.length;
  if (status === 'accepted') {
    data.notifications = data.notifications.filter(n => !n.accepted_at);
  } else if (status === 'sent') {
    data.notifications = data.notifications.filter(n => !!n.accepted_at);
  } else {
    data.notifications = [];
  }
  const deleted = before - data.notifications.length;
  saveData(data);
  res.json({ ok: true, deleted, status });
});

// -------------------- Notification Acceptance --------------------
app.get('/notify/:token', async (req, res) => {
  const { token } = req.params;
  const rec = data.notifications.find(n => n.token === token);
  if (!rec) {
    return res.status(404).send(`
      <html><body style="font-family:system-ui;padding:24px">
        <h2>Link invalid or expired</h2>
        <p>Please contact the sender.</p>
      </body></html>`);
  }
  if (!rec.accepted_at) {
    rec.status = 'accepted';
    rec.accepted_at = new Date().toISOString();
    saveData(data);

    if (DIRECTOR_EMAIL) {
      const m = rec.meta || {};
      let ctx = '';
      if (m.jobTitle) ctx = `Job: ${m.jobTitle}${m.jobId ? ' (#' + m.jobId + ')' : ''}`;
      else if (m.repairTitle) ctx = `Repair: ${m.repairTitle}${m.repairId ? ' (#' + m.repairId + ')' : ''}`;
      else if (m.apprenticeName || m.mechanicName) ctx = `Apprentice: ${m.apprenticeName ?? ''} | Mechanic: ${m.mechanicName ?? ''}`;
      else ctx = `meta: ${JSON.stringify(m)}`;

      await sendEmailSafe(
        DIRECTOR_EMAIL,
        `Accepted: ${rec.subject}`,
        `${rec.to} accepted "${rec.subject}" at ${rec.accepted_at}\n${ctx}`,
        { meta: { kind: 'notify_accept', token: rec.token, ...m } }
      );
    }
  }
  res.send(`
    <html><body style="font-family:system-ui;padding:24px">
      <h2>Thanks — marked as accepted.</h2>
      <p>You may close this window.</p>
    </body></html>`);
});

// -------------------- Index & Error --------------------
app.get('/', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});
app.use((err, _req, res, next) => {
  console.error('Unhandled error:', err && (err.stack || err));
  if (res.headersSent) return next(err);
  res.status(500).json({ error: err && err.message ? err.message : 'Server error' });
});

// -------------------- Start --------------------
app.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
