import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import cors from 'cors';
import dotenv from 'dotenv';
import express from 'express';
import jsonwebtoken from 'jsonwebtoken';
import multer from 'multer';
import { MongoClient, ObjectId } from 'mongodb';
import { MemoryMongoClient } from './memory-db.js';
import { diagnoseWhatsAppCredentials, sendWhatsAppText } from './app/services/whatsapp.js';
import PDFDocument from 'pdfkit';
import ExcelJS from 'exceljs';

dotenv.config();
const app = express();
const port = Number(process.env.PORT || 8000);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const storageRoot = process.env.VERCEL
  ? path.join('/tmp', 'accreditation-evidence-storage')
  : path.resolve(process.env.LOCAL_STORAGE_PATH || path.join(__dirname, 'storage'));
const jwtSecret = process.env.SECRET_KEY || 'dev-insecure-secret-key-change-in-production-32chars';
const allowedMimeTypes = (process.env.ALLOWED_MIME_TYPES || 'application/pdf,image/jpeg,image/png,image/webp,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  .split(',').map((item) => item.trim().toLowerCase());
const roles = { admin: 'admin', principal: 'principal', iqac: 'iqac_coordinator', department: 'department_coordinator' };
const globalViewRoles = [roles.admin, roles.principal, roles.iqac];
const approverRoles = [roles.admin, roles.iqac];
const sensitiveSettings = ['ai_api_key', 'whatsapp_access_token', 'whatsapp_verify_token', 'whatsapp_app_secret'];
const mongoUri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017';
const mongoClient = mongoUri.startsWith('memory://')
  ? new MemoryMongoClient()
  : new MongoClient(mongoUri, { serverSelectionTimeoutMS: 5000 });
let db;
let initializationPromise;

const now = () => new Date();
const idOf = (value) => ObjectId.isValid(value) ? new ObjectId(value) : null;
const serialize = (doc) => {
  if (!doc) return null;
  const { _id, ...rest } = doc;
  return { id: String(_id), ...rest };
};
const serializeMany = (docs) => docs.map(serialize);
const detailError = (status, detail) => Object.assign(new Error(detail), { status });
const collection = (name) => db.collection(name);
const canViewAll = (user) => globalViewRoles.includes(user.role);
const inDepartment = (user, departmentId) => canViewAll(user) || Boolean(departmentId && user.department_id === departmentId);
const scopeQuery = (user, departmentId) => !canViewAll(user) ? (user.department_id ? { department_id: user.department_id } : { _id: { $exists: false } }) : departmentId ? { department_id: departmentId } : {};
const cleanUser = (user) => {
  const value = serialize(user);
  if (value) delete value.password_hash;
  return value;
};

async function audit(action, entityType, entityId, actor, details = {}) {
  await collection('audit_logs').insertOne({
    action, entity_type: entityType, entity_id: entityId || null,
    actor_id: actor?.id || null, actor_name: actor?.name || null,
    actor_role: actor?.role || null, details, created_at: now(),
  });
}

async function ensureIndexes() {
  const indexList = {
    users: [[{ email: 1 }, { unique: true }], [{ role: 1 }, {}], [{ department_id: 1 }, {}]],
    departments: [[{ code: 1 }, { unique: true }], [{ name: 1 }, {}]],
    faculty: [[{ whatsapp_number: 1 }, { unique: true }], [{ department_id: 1 }, {}]],
    evidence: [[{ evidence_code: 1 }, { unique: true }], [{ department_id: 1 }, {}], [{ created_at: -1 }, {}], [{ academic_year: 1 }, {}]],
    accreditation_criteria: [[{ framework: 1, code: 1, academic_year: 1 }, { unique: true }]],
    notifications: [[{ created_at: -1 }, {}]],
    approvals: [[{ evidence_id: 1 }, {}]],
    academic_years: [[{ label: 1 }, { unique: true }]],
    integration_settings: [[{ key: 1 }, { unique: true }]],
    whatsapp_messages: [[{ message_id: 1 }, { unique: true }]],
  };
  for (const [name, indexes] of Object.entries(indexList)) {
    for (const [keys, options] of indexes) await collection(name).createIndex(keys, options);
  }
}

app.use(cors({ origin: (process.env.CORS_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173').split(',').map((v) => v.trim()), credentials: true }));
app.use(express.json({ limit: '2mb', verify: (req, _res, buffer) => { req.rawBody = Buffer.from(buffer); } }));

async function authenticate(req, _res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) return next(detailError(401, 'Authentication required.'));
  try {
    const claims = jsonwebtoken.verify(token, jwtSecret, { algorithms: ['HS256'] });
    const user = await collection('users').findOne({ _id: idOf(claims.sub), is_active: { $ne: false } });
    if (!user) return next(detailError(401, 'User account is unavailable.'));
    req.user = cleanUser(user);
    next();
  } catch {
    next(detailError(401, 'Invalid or expired access token.'));
  }
}

const allow = (...allowed) => (req, _res, next) => allowed.includes(req.user?.role)
  ? next() : next(detailError(403, 'You do not have permission to perform this action.'));
const requireAuth = (handler) => [authenticate, handler];
const route = (method, url, ...handlers) => app[method](`/api${url}`, ...handlers);
const sortNewest = { created_at: -1 };
const defaultRequirements = {
  Workshop: ['event_circular', 'attendance_sheet', 'event_photos', 'event_report', 'feedback_report'],
  Seminar: ['event_circular', 'attendance_sheet', 'event_photos', 'event_report'],
  FDP: ['event_circular', 'attendance_sheet', 'fdp_certificate', 'event_report'],
  'Industry Interaction': ['event_circular', 'event_photos', 'industry_interaction', 'event_report'],
  'Research Paper': ['research_paper'], Placement: ['placement_record'], MoU: ['mou'],
};

route('get', '/health', (_req, res) => res.json({ status: 'ok', app: process.env.APP_NAME || 'Zero-Login NAAC/NBA Accreditation Evidence Agent', environment: process.env.APP_ENV || 'development' }));

route('post', '/auth/login', async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const user = await collection('users').findOne({ email });
    if (!user || !await bcrypt.compare(String(req.body.password || ''), user.password_hash || '')) throw detailError(401, 'Invalid email or password');
    if (user.is_active === false) throw detailError(403, 'Account is disabled. Contact your administrator.');
    const token = jsonwebtoken.sign({ sub: String(user._id), role: user.role, email: user.email, department_id: user.department_id }, jwtSecret, { algorithm: 'HS256', expiresIn: `${Number(process.env.JWT_ACCESS_TOKEN_EXPIRE_MINUTES || 480)}m` });
    await collection('users').updateOne({ _id: user._id }, { $set: { last_login_at: now() } });
    await audit('user_login', 'user', String(user._id), cleanUser(user));
    res.json({ access_token: token, token_type: 'bearer', user: cleanUser(user) });
  } catch (error) { next(error); }
});
route('get', '/auth/me', ...requireAuth((req, res) => res.json(req.user)));
route('post', '/auth/change-password', ...requireAuth(async (req, res, next) => {
  try {
    const user = await collection('users').findOne({ _id: idOf(req.user.id) });
    if (!await bcrypt.compare(String(req.body.current_password || ''), user?.password_hash || '')) throw detailError(400, 'Current password is incorrect.');
    await collection('users').updateOne({ _id: user._id }, { $set: { password_hash: await bcrypt.hash(String(req.body.new_password || ''), 12), updated_at: now() } });
    await audit('password_changed', 'user', req.user.id, req.user);
    res.json({ message: 'Password updated successfully.' });
  } catch (error) { next(error); }
}));
route('post', '/auth/forgot-password', async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const user = await collection('users').findOne({ email });
    if (user) await audit('password_reset_requested', 'user', String(user._id), { name: email }, { note: 'SMTP not configured; administrator must reset password.' });
    res.json({ message: 'If an account with that email exists, a reset request has been logged for your administrator.' });
  } catch (error) { next(error); }
});

route('get', '/users', ...requireAuth(allow(roles.admin)), async (req, res) => {
  const query = {};
  if (req.query.role) query.role = req.query.role;
  if (req.query.search) query.$or = [{ name: { $regex: req.query.search, $options: 'i' } }, { email: { $regex: req.query.search, $options: 'i' } }];
  res.json(serializeMany(await collection('users').find(query, { projection: { password_hash: 0 } }).sort(sortNewest).limit(500).toArray()));
});
route('post', '/users', ...requireAuth(allow(roles.admin)), async (req, res, next) => {
  try {
    const body = req.body;
    const email = String(body.email || '').trim().toLowerCase();
    if (await collection('users').findOne({ email })) throw detailError(409, 'A user with this email already exists.');
    const doc = { name: String(body.name || '').trim(), email, password_hash: await bcrypt.hash(String(body.password || ''), 12), role: body.role, department_id: body.department_id || null, phone: body.phone || null, is_active: body.is_active !== false, created_at: now(), updated_at: now() };
    const result = await collection('users').insertOne(doc);
    await audit('user_created', 'user', String(result.insertedId), req.user);
    res.status(201).json(cleanUser({ ...doc, _id: result.insertedId }));
  } catch (error) { next(error); }
});
route('put', '/users/:id', ...requireAuth(allow(roles.admin)), async (req, res, next) => {
  try {
    const oid = idOf(req.params.id);
    if (!oid) throw detailError(400, 'Invalid user ID');
    const body = { ...req.body }; delete body.password;
    if (req.body.password) body.password_hash = await bcrypt.hash(String(req.body.password), 12);
    body.updated_at = now();
    const result = await collection('users').findOneAndUpdate({ _id: oid }, { $set: body }, { returnDocument: 'after', projection: { password_hash: 0 } });
    if (!result) throw detailError(404, 'User not found');
    await audit('user_updated', 'user', req.params.id, req.user);
    res.json(serialize(result));
  } catch (error) { next(error); }
});
route('delete', '/users/:id', ...requireAuth(allow(roles.admin)), async (req, res, next) => {
  try {
    if (req.params.id === req.user.id) throw detailError(400, 'You cannot delete your own account.');
    const result = await collection('users').deleteOne({ _id: idOf(req.params.id) });
    if (!result.deletedCount) throw detailError(404, 'User not found');
    await audit('user_deleted', 'user', req.params.id, req.user);
    res.json({ message: 'User deleted successfully.' });
  } catch (error) { next(error); }
});

route('get', '/departments', ...requireAuth(async (req, res) => {
  const query = scopeQuery(req.user, req.query.department_id);
  if (!canViewAll(req.user) && !idOf(req.user.department_id)) return res.json([]);
  const depts = await collection('departments').find(query).sort({ name: 1 }).limit(200).toArray();
  const rows = await Promise.all(depts.map(async (dept) => {
    const did = String(dept._id);
    const [total, approved, pending, missing, facultyCount, coordinator] = await Promise.all([
      collection('evidence').countDocuments({ department_id: did }),
      collection('evidence').countDocuments({ department_id: did, approval_status: 'approved' }),
      collection('evidence').countDocuments({ department_id: did, approval_status: 'pending' }),
      collection('missing_documents').countDocuments({ department_id: did, follow_up_status: { $ne: 'resolved' } }),
      collection('faculty').countDocuments({ department_id: did }),
      dept.coordinator_id && idOf(dept.coordinator_id) ? collection('users').findOne({ _id: idOf(dept.coordinator_id) }) : null,
    ]);
    return { ...serialize(dept), coordinator_name: coordinator?.name || null, total_evidence: total, approved_evidence: approved, pending_evidence: pending, missing_documents: missing, faculty_count: facultyCount, collection_percentage: Math.round(Math.min(100, total / Math.max(1, Number(dept.target_evidence_count || 0)) * 100) * 10) / 10 };
  }));
  res.json(rows);
}));
route('post', '/departments', ...requireAuth(allow(roles.admin)), async (req, res, next) => {
  try {
    const code = String(req.body.code || '').trim().toUpperCase();
    if (await collection('departments').findOne({ code })) throw detailError(409, `Department code '${code}' already exists.`);
    const doc = { ...req.body, code, name: String(req.body.name || '').trim(), created_at: now(), updated_at: now() };
    const result = await collection('departments').insertOne(doc);
    await audit('department_created', 'department', String(result.insertedId), req.user);
    res.status(201).json(serialize({ ...doc, _id: result.insertedId }));
  } catch (error) { next(error); }
});
route('put', '/departments/:id', ...requireAuth(allow(roles.admin)), async (req, res, next) => {
  try {
    const oid = idOf(req.params.id); if (!oid) throw detailError(400, 'Invalid department ID');
    const body = { ...req.body, updated_at: now() };
    if (body.code) body.code = body.code.trim().toUpperCase();
    const result = await collection('departments').findOneAndUpdate({ _id: oid }, { $set: body }, { returnDocument: 'after' });
    if (!result) throw detailError(404, 'Department not found');
    await audit('department_updated', 'department', req.params.id, req.user);
    res.json(serialize(result));
  } catch (error) { next(error); }
});
route('delete', '/departments/:id', ...requireAuth(allow(roles.admin)), async (req, res, next) => {
  const result = await collection('departments').deleteOne({ _id: idOf(req.params.id) });
  if (!result.deletedCount) return next(detailError(404, 'Department not found'));
  await audit('department_deleted', 'department', req.params.id, req.user); res.json({ message: 'Department deleted successfully.' });
});

route('get', '/faculty', ...requireAuth(async (req, res) => {
  const query = scopeQuery(req.user, req.query.department_id);
  if (req.query.search) query.$or = ['name', 'whatsapp_number', 'email', 'employee_id'].map((key) => ({ [key]: { $regex: req.query.search, $options: 'i' } }));
  const [faculty, depts] = await Promise.all([collection('faculty').find(query).sort({ name: 1 }).limit(500).toArray(), collection('departments').find().toArray()]);
  const deptMap = new Map(depts.map((d) => [String(d._id), d]));
  res.json(await Promise.all(faculty.map(async (person) => ({ ...serialize(person), department_name: deptMap.get(person.department_id)?.name || null, department_code: deptMap.get(person.department_id)?.code || null, submissions_count: await collection('evidence').countDocuments({ faculty_id: String(person._id) }), pending_missing_documents: await collection('missing_documents').countDocuments({ faculty_id: String(person._id), follow_up_status: { $ne: 'resolved' } }) }))));
}));
route('post', '/faculty', ...requireAuth(allow(roles.admin, roles.iqac)), async (req, res, next) => {
  try {
    const phone = String(req.body.whatsapp_number || '').replace(/\D/g, '');
    if (phone.length < 8) throw detailError(400, 'Please enter a valid WhatsApp phone number.');
    if (await collection('faculty').findOne({ whatsapp_number: phone })) throw detailError(409, 'This WhatsApp number is already registered to another faculty member.');
    if (!idOf(req.body.department_id) || !await collection('departments').findOne({ _id: idOf(req.body.department_id) })) throw detailError(400, 'Selected department does not exist.');
    const doc = { ...req.body, name: String(req.body.name || '').trim(), whatsapp_number: phone, email: req.body.email ? req.body.email.trim().toLowerCase() : null, created_at: now(), updated_at: now() };
    const result = await collection('faculty').insertOne(doc);
    await audit('faculty_created', 'faculty', String(result.insertedId), req.user);
    res.status(201).json(serialize({ ...doc, _id: result.insertedId }));
  } catch (error) { next(error); }
});
route('put', '/faculty/:id', ...requireAuth(allow(roles.admin, roles.iqac)), async (req, res, next) => {
  try {
    const oid = idOf(req.params.id); if (!oid) throw detailError(400, 'Invalid faculty ID');
    const body = { ...req.body, updated_at: now() };
    if (body.whatsapp_number) body.whatsapp_number = body.whatsapp_number.replace(/\D/g, '');
    if (body.email) body.email = body.email.trim().toLowerCase();
    const result = await collection('faculty').findOneAndUpdate({ _id: oid }, { $set: body }, { returnDocument: 'after' });
    if (!result) throw detailError(404, 'Faculty member not found');
    await audit('faculty_updated', 'faculty', req.params.id, req.user); res.json(serialize(result));
  } catch (error) { next(error); }
});
route('get', '/faculty/:id/submissions', ...requireAuth(async (req, res) => res.json(serializeMany(await collection('evidence').find({ faculty_id: req.params.id }).sort(sortNewest).limit(100).toArray()))));
route('delete', '/faculty/:id', ...requireAuth(allow(roles.admin, roles.iqac)), async (req, res, next) => {
  const result = await collection('faculty').deleteOne({ _id: idOf(req.params.id) });
  if (!result.deletedCount) return next(detailError(404, 'Faculty member not found'));
  await audit('faculty_deleted', 'faculty', req.params.id, req.user); res.json({ message: 'Faculty member deleted successfully.' });
});

route('get', '/criteria', ...requireAuth(async (req, res) => {
  const query = {};
  if (req.query.framework) query.framework = String(req.query.framework).toUpperCase();
  if (req.query.academic_year) query.academic_year = req.query.academic_year;
  if (req.query.search) query.$or = ['code', 'title', 'description'].map((key) => ({ [key]: { $regex: req.query.search, $options: 'i' } }));
  res.json(serializeMany(await collection('accreditation_criteria').find(query).sort({ framework: 1, code: 1 }).limit(500).toArray()));
}));
route('post', '/criteria', ...requireAuth(allow(roles.admin, roles.iqac)), async (req, res, next) => {
  try {
    const doc = { ...req.body, framework: String(req.body.framework || '').toUpperCase(), code: String(req.body.code || '').trim(), academic_year: String(req.body.academic_year || '').trim(), created_at: now(), updated_at: now() };
    if (await collection('accreditation_criteria').findOne({ framework: doc.framework, code: doc.code, academic_year: doc.academic_year })) throw detailError(409, 'This criterion code already exists for the selected framework and academic year.');
    const result = await collection('accreditation_criteria').insertOne(doc); await audit('criterion_created', 'accreditation_criteria', String(result.insertedId), req.user); res.status(201).json(serialize({ ...doc, _id: result.insertedId }));
  } catch (error) { next(error); }
});
route('put', '/criteria/:id', ...requireAuth(allow(roles.admin, roles.iqac)), async (req, res, next) => {
  try { const result = await collection('accreditation_criteria').findOneAndUpdate({ _id: idOf(req.params.id) }, { $set: { ...req.body, updated_at: now() } }, { returnDocument: 'after' }); if (!result) throw detailError(404, 'Criterion not found'); await audit('criterion_updated', 'accreditation_criteria', req.params.id, req.user); res.json(serialize(result)); } catch (error) { next(error); }
});
route('delete', '/criteria/:id', ...requireAuth(allow(roles.admin, roles.iqac)), async (req, res, next) => { const result = await collection('accreditation_criteria').deleteOne({ _id: idOf(req.params.id) }); if (!result.deletedCount) return next(detailError(404, 'Criterion not found')); await audit('criterion_deleted', 'accreditation_criteria', req.params.id, req.user); res.json({ message: 'Criterion deleted successfully.' }); });

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: Number(process.env.MAX_FILE_SIZE_MB || 25) * 1024 * 1024, files: 10 }, fileFilter: (_req, file, callback) => allowedMimeTypes.includes(file.mimetype.toLowerCase()) ? callback(null, true) : callback(detailError(400, 'File type is not allowed.')) });
function validateFile(file) {
  const data = file.buffer;
  const signatures = [
    ['application/pdf', data.subarray(0, 5).toString() === '%PDF-'],
    ['image/jpeg', data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff],
    ['image/png', data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))],
    ['image/webp', data.subarray(0, 4).toString() === 'RIFF' && data.subarray(8, 12).toString() === 'WEBP'],
  ];
  const check = signatures.find(([mime]) => mime === file.mimetype.toLowerCase());
  if (check && !check[1]) throw detailError(400, 'File content does not match its declared type.');
  const filename = path.basename(file.originalname || 'document').replace(/[^a-zA-Z0-9._-]/g, '_');
  return { filename, sha256: crypto.createHash('sha256').update(data).digest('hex') };
}
async function saveUpload(file, subdir) {
  const { filename, sha256 } = validateFile(file);
  const dir = path.join(storageRoot, subdir);
  await fs.mkdir(dir, { recursive: true });
  const stored = `${crypto.randomUUID()}_${filename}`;
  const absolute = path.join(dir, stored);
  await fs.writeFile(absolute, file.buffer, { flag: 'wx' });
  return { doc_id: crypto.randomUUID().replaceAll('-', ''), filename, mime_type: file.mimetype, size_bytes: file.size, sha256, storage_key: path.relative(storageRoot, absolute), cloudinary_public_id: null, cloudinary_resource_type: null, cloudinary_format: null };
}
function evidenceCode() { return `EV-${now().getUTCFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`; }
route('get', '/evidence', ...requireAuth(async (req, res) => {
  const query = scopeQuery(req.user, req.query.department_id);
  for (const key of ['academic_year', 'approval_status']) if (req.query[key]) query[key] = req.query[key];
  if (req.query.evidence_type) query.document_types = req.query.evidence_type;
  if (req.query.framework) query['suggested_criteria.framework'] = String(req.query.framework).toUpperCase();
  if (req.query.criterion) query['suggested_criteria.criterion'] = req.query.criterion;
  if (req.query.search) query.$or = ['activity_name', 'evidence_code', 'faculty_name', 'event_type', 'extracted_text'].map((key) => ({ [key]: { $regex: req.query.search, $options: 'i' } }));
  const page = Math.max(1, Number(req.query.page || 1)); const pageSize = Math.min(100, Math.max(1, Number(req.query.page_size || 20)));
  const [total, items] = await Promise.all([collection('evidence').countDocuments(query), collection('evidence').find(query).sort(sortNewest).skip((page - 1) * pageSize).limit(pageSize).toArray()]);
  res.json({ items: serializeMany(items), total, page, page_size: pageSize, total_pages: Math.max(1, Math.ceil(total / pageSize)) });
}));
route('post', '/evidence/upload', authenticate, upload.array('files', 10), async (req, res, next) => {
  try {
    if (!req.files?.length) throw detailError(400, 'At least one file is required.');
    const departmentId = String(req.body.department_id || '');
    if (!inDepartment(req.user, departmentId)) throw detailError(403, 'You can only upload evidence for your department.');
    const dept = idOf(departmentId) ? await collection('departments').findOne({ _id: idOf(departmentId) }) : null;
    if (!dept) throw detailError(400, 'Invalid department selected.');
    const faculty = idOf(req.body.faculty_id) ? await collection('faculty').findOne({ _id: idOf(req.body.faculty_id) }) : null;
    const year = String(req.body.academic_year || '').trim();
    const documents = await Promise.all(req.files.map((file) => saveUpload(file, `${year.replaceAll('/', '-')}/${dept.code || 'GEN'}`)));
    const fileHashes = documents.map((doc) => doc.sha256);
    const duplicateWarnings = [];
    for (const doc of documents) { const duplicate = await collection('evidence').findOne({ file_hashes: doc.sha256 }, { projection: { evidence_code: 1 } }); if (duplicate) duplicateWarnings.push({ filename: doc.filename, existing_code: duplicate.evidence_code }); }
    const record = {
      evidence_code: evidenceCode(), activity_name: String(req.body.activity_name || '').trim() || 'Pending AI Extraction', activity_date: req.body.activity_date || null, event_type: req.body.event_type || null,
      department_id: departmentId, department_name: dept.name, department_code: dept.code, academic_year: year, faculty_id: faculty ? String(faculty._id) : null, faculty_name: faculty?.name || req.user.name,
      faculty_whatsapp: faculty?.whatsapp_number || null, faculty_coordinator: req.body.faculty_coordinator || faculty?.name || null, resource_person: req.body.resource_person || null,
      participant_count: req.body.participant_count ? Number(req.body.participant_count) : null, source: 'web_portal', caption: req.body.caption || null, documents, file_hashes: fileHashes, duplicate_warnings: duplicateWarnings,
      extracted_text: '', document_types: String(req.body.document_types || '').split(',').map((v) => v.trim().toLowerCase()).filter(Boolean), suggested_criteria: [], ai_confidence: 0, ai_status: 'disabled', ai_provider: null, ai_model: null,
      ai_summary: null, ai_error: 'Node.js processing pipeline is not configured.', extraction_warnings: [], missing_documents: [], approval_status: 'pending', processing_status: 'needs_manual_review', reviewer_remarks: null, reviewed_by: null, reviewed_at: null, created_at: now(), updated_at: now(),
    };
    const result = await collection('evidence').insertOne(record);
    await audit('evidence_uploaded', 'evidence', String(result.insertedId), req.user, { evidence_code: record.evidence_code, file_count: documents.length });
    res.status(201).json(serialize({ ...record, _id: result.insertedId }));
  } catch (error) { next(error); }
});
route('get', '/evidence/:id', ...requireAuth(async (req, res, next) => {
  const evidence = await collection('evidence').findOne({ _id: idOf(req.params.id) });
  if (!evidence) return next(detailError(404, 'Evidence not found'));
  if (!inDepartment(req.user, evidence.department_id)) return next(detailError(403, "Access denied for this department's evidence."));
  res.json(serialize(evidence));
}));
route('put', '/evidence/:id', ...requireAuth(allow(roles.admin, roles.iqac)), async (req, res, next) => {
  try {
    const oid = idOf(req.params.id); const existing = oid ? await collection('evidence').findOne({ _id: oid }) : null;
    if (!existing) throw detailError(404, 'Evidence not found');
    const body = { ...req.body, updated_at: now() };
    if (body.department_id && idOf(body.department_id)) { const dept = await collection('departments').findOne({ _id: idOf(body.department_id) }); if (dept) { body.department_name = dept.name; body.department_code = dept.code; } }
    if (body.event_type || body.document_types) {
      const config = await collection('integration_settings').findOne({ key: 'institution_config' });
      const required = config?.activity_requirements?.[body.event_type || existing.event_type] || [];
      const provided = body.document_types || existing.document_types || [];
      body.missing_documents = required.filter((item) => !provided.includes(item));
    }
    await collection('evidence').updateOne({ _id: oid }, { $set: body });
    await audit('evidence_updated', 'evidence', req.params.id, req.user);
    res.json(serialize(await collection('evidence').findOne({ _id: oid })));
  } catch (error) { next(error); }
});
route('post', '/evidence/:id/reprocess', ...requireAuth(allow(roles.admin, roles.iqac)), async (req, res, next) => {
  const oid = idOf(req.params.id); const result = oid ? await collection('evidence').updateOne({ _id: oid }, { $set: { processing_status: 'needs_manual_review', ai_status: 'disabled', ai_error: 'Node.js processing pipeline is not configured.', updated_at: now() } }) : null;
  if (!result?.matchedCount) return next(detailError(404, 'Evidence not found'));
  res.json({ message: 'AI reprocessing is unavailable until an AI/OCR provider is configured for the Node.js backend.' });
});
route('get', '/evidence/:id/files/:docId', ...requireAuth(async (req, res, next) => {
  const evidence = await collection('evidence').findOne({ _id: idOf(req.params.id) });
  if (!evidence) return next(detailError(404, 'Evidence not found'));
  if (!inDepartment(req.user, evidence.department_id)) return next(detailError(403, 'Access denied.'));
  const file = (evidence.documents || []).find((item) => item.doc_id === req.params.docId);
  if (!file?.storage_key) return next(detailError(404, 'File content unavailable in storage.'));
  const absolute = path.resolve(storageRoot, file.storage_key);
  if (!absolute.startsWith(`${storageRoot}${path.sep}`)) return next(detailError(400, 'Invalid storage path.'));
  res.setHeader('Content-Type', file.mime_type || 'application/octet-stream');
  res.setHeader('Content-Disposition', `${req.query.download === 'true' ? 'attachment' : 'inline'}; filename="${path.basename(file.filename)}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.sendFile(absolute, (error) => { if (error && !res.headersSent) next(detailError(404, 'File content unavailable in storage.')); });
}));
route('delete', '/evidence/:id', ...requireAuth(allow(roles.admin, roles.iqac)), async (req, res, next) => {
  const oid = idOf(req.params.id); const doc = oid ? await collection('evidence').findOne({ _id: oid }) : null;
  if (!doc) return next(detailError(404, 'Evidence not found'));
  for (const file of doc.documents || []) if (file.storage_key) await fs.rm(path.resolve(storageRoot, file.storage_key), { force: true });
  await collection('evidence').deleteOne({ _id: oid }); await collection('missing_documents').deleteMany({ evidence_id: req.params.id }); await collection('approvals').deleteMany({ evidence_id: req.params.id });
  await audit('evidence_deleted', 'evidence', req.params.id, req.user, { evidence_code: doc.evidence_code }); res.json({ message: 'Evidence deleted successfully.' });
});

route('get', '/approvals/pending', ...requireAuth(async (req, res) => {
  const query = { ...scopeQuery(req.user, req.query.department_id), approval_status: { $in: ['pending', 'correction_requested'] } };
  res.json(serializeMany(await collection('evidence').find(query).sort(sortNewest).limit(200).toArray()));
}));
route('post', '/approvals/:evidenceId/decision', ...requireAuth(allow(roles.admin, roles.iqac)), async (req, res, next) => {
  try {
    const oid = idOf(req.params.evidenceId); const evidence = oid ? await collection('evidence').findOne({ _id: oid }) : null;
    if (!evidence) throw detailError(404, 'Evidence not found');
    const action = req.body.action;
    if (!['approved', 'rejected', 'correction_requested'].includes(action)) throw detailError(400, 'Invalid approval action.');
    const time = now();
    let criteria = req.body.confirmed_criteria;
    if (!criteria && action === 'approved') criteria = (evidence.suggested_criteria || []).map((item) => ({ ...item, verified_by_reviewer: true }));
    if (criteria) criteria = criteria.map((item) => ({ ...item, verified_by_reviewer: action === 'approved' }));
    const updates = { approval_status: action, reviewer_remarks: req.body.reviewer_remarks || null, reviewed_by: req.user.id, reviewed_by_name: req.user.name, reviewed_at: time, updated_at: time };
    if (criteria) updates.suggested_criteria = criteria;
    await collection('evidence').updateOne({ _id: oid }, { $set: updates });
    await collection('approvals').insertOne({ evidence_id: req.params.evidenceId, evidence_code: evidence.evidence_code, activity_name: evidence.activity_name, decision: action, reviewer_remarks: req.body.reviewer_remarks || null, reviewed_by: req.user.id, reviewed_by_name: req.user.name, created_at: time });
    await collection('notifications').insertOne({ title: `Evidence ${action.replaceAll('_', ' ')}`, message: `${evidence.evidence_code} (${evidence.activity_name}) was marked ${action.replaceAll('_', ' ')}.`, type: 'approval', department_id: evidence.department_id, is_read: false, created_at: time });
    await audit(`evidence_${action}`, 'evidence', req.params.evidenceId, req.user, { remarks: req.body.reviewer_remarks });
    res.json(serialize(await collection('evidence').findOne({ _id: oid })));
  } catch (error) { next(error); }
});
route('get', '/approvals/history', ...requireAuth(async (req, res) => res.json(serializeMany(await collection('approvals').find().sort(sortNewest).limit(Math.min(200, Number(req.query.limit) || 50)).toArray()))));

route('get', '/missing-documents', ...requireAuth(async (req, res) => {
  const query = scopeQuery(req.user, req.query.department_id);
  if (req.query.status) query.follow_up_status = req.query.status;
  const [docs, depts] = await Promise.all([collection('missing_documents').find(query).sort(sortNewest).limit(300).toArray(), collection('departments').find().toArray()]);
  const names = new Map(depts.map((dept) => [String(dept._id), dept.name]));
  res.json(serializeMany(docs).map((item) => ({ ...item, department_name: names.get(item.department_id) || null })));
}));
route('post', '/missing-documents/:id/remind', ...requireAuth(allow(roles.admin, roles.iqac)), async (req, res, next) => {
  const oid = idOf(req.params.id); const record = oid ? await collection('missing_documents').findOne({ _id: oid }) : null;
  if (!record) return next(detailError(404, 'Missing document record not found'));
  const message = req.body.message || `Please submit the following documents for ${record.activity_name || 'your activity'}: ${(record.missing_document_types || []).join(', ')}.`;
  const history = { sent_at: now().toISOString(), sent_by: req.user.name, message, channel: 'whatsapp', status: 'not_configured', error: 'WhatsApp Cloud API is not configured for this Node.js backend.' };
  await collection('missing_documents').updateOne({ _id: oid }, { $push: { reminder_history: history }, $set: { last_reminder_at: now(), updated_at: now() } });
  await audit('missing_doc_reminder_triggered', 'missing_documents', req.params.id, req.user, { status: history.status });
  res.json({ sent: false, status: history.status, error: history.error, message, history_entry: history });
});
route('put', '/missing-documents/:id', ...requireAuth(allow(roles.admin, roles.iqac)), async (req, res, next) => {
  const oid = idOf(req.params.id); const existing = oid ? await collection('missing_documents').findOne({ _id: oid }) : null;
  if (!existing) return next(detailError(404, 'Record not found'));
  const body = { ...req.body, updated_at: now() };
  if (body.follow_up_status === 'resolved') { body.resolved_at = now(); body.missing_document_types = []; if (idOf(existing.evidence_id)) await collection('evidence').updateOne({ _id: idOf(existing.evidence_id) }, { $set: { missing_documents: [], updated_at: now() } }); }
  await collection('missing_documents').updateOne({ _id: oid }, { $set: body }); res.json(serialize(await collection('missing_documents').findOne({ _id: oid })));
});
route('get', '/notifications', ...requireAuth(async (req, res) => {
  const query = canViewAll(req.user) ? {} : { $or: [{ department_id: req.user.department_id }, { department_id: null }] };
  res.json(serializeMany(await collection('notifications').find(query).sort(sortNewest).limit(Math.min(100, Number(req.query.limit) || 30)).toArray()));
}));
route('post', '/notifications/:id/read', ...requireAuth(async (req, res) => { await collection('notifications').updateOne({ _id: idOf(req.params.id) }, { $set: { is_read: true } }); res.json({ message: 'Notification marked as read.' }); }));

route('get', '/settings', ...requireAuth(async (_req, res) => {
  const stored = await collection('integration_settings').findOne({ key: 'institution_config' }) || {};
  const config = { key: 'institution_config', institution_name: process.env.DEFAULT_INSTITUTION_NAME || 'Engineering Institute of Technology', institution_code: '', default_academic_year: process.env.DEFAULT_ACADEMIC_YEAR || '2026-2027', ai_provider: process.env.AI_PROVIDER || 'disabled', ai_model: process.env.AI_MODEL || 'gpt-4o-mini', whatsapp_enabled: Boolean(process.env.WHATSAPP_ACCESS_TOKEN), cloudinary_enabled: Boolean(process.env.CLOUDINARY_CLOUD_NAME), cloudinary_folder_template: '{institution}/{academic_year}/{department}/{framework}/{criterion}/{event_type}', max_file_size_mb: Number(process.env.MAX_FILE_SIZE_MB || 25), activity_requirements: defaultRequirements, ...stored };
  const result = { ...serialize(config), integration_status: { whatsapp_configured: Boolean(config.whatsapp_access_token || process.env.WHATSAPP_ACCESS_TOKEN), cloudinary_configured: Boolean(process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET), ai_configured: Boolean((config.ai_provider || 'disabled') !== 'disabled' && (config.ai_api_key || process.env.AI_API_KEY)) } };
  for (const field of sensitiveSettings) { result[`${field}_configured`] = Boolean(config[field] || process.env[field.toUpperCase()]); result[field] = result[`${field}_configured`] ? '••••••••' : ''; }
  res.json(result);
}));
route('put', '/settings', ...requireAuth(allow(roles.admin)), async (req, res, next) => {
  try {
    const updates = { ...req.body, key: 'institution_config', updated_at: now() };
    for (const key of sensitiveSettings) if (!updates[key] || updates[key] === '••••••••') delete updates[key];
    await collection('integration_settings').updateOne({ key: 'institution_config' }, { $set: updates }, { upsert: true });
    await audit('settings_updated', 'integration_settings', null, req.user, { updated_keys: Object.keys(updates).filter((key) => !sensitiveSettings.includes(key)) });
    const saved = await collection('integration_settings').findOne({ key: 'institution_config' });
    const output = serialize(saved); for (const key of sensitiveSettings) { output[`${key}_configured`] = Boolean(output[key]); output[key] = output[key] ? '••••••••' : ''; }
    output.integration_status = { whatsapp_configured: Boolean(saved.whatsapp_access_token || process.env.WHATSAPP_ACCESS_TOKEN), cloudinary_configured: Boolean(process.env.CLOUDINARY_CLOUD_NAME), ai_configured: Boolean(saved.ai_api_key || process.env.AI_API_KEY) };
    res.json(output);
  } catch (error) { next(error); }
});
route('get', '/settings/academic-years', ...requireAuth(async (_req, res) => res.json(serializeMany(await collection('academic_years').find().sort({ label: -1 }).limit(50).toArray()))));
route('post', '/settings/academic-years', ...requireAuth(allow(roles.admin)), async (req, res, next) => {
  try { const label = String(req.body.label || '').trim(); if (await collection('academic_years').findOne({ label })) throw detailError(409, 'Academic year already exists.'); if (req.body.is_active) await collection('academic_years').updateMany({}, { $set: { is_active: false } }); const doc = { label, start_date: req.body.start_date || null, end_date: req.body.end_date || null, is_active: req.body.is_active === true, created_at: now() }; const result = await collection('academic_years').insertOne(doc); res.status(201).json(serialize({ ...doc, _id: result.insertedId })); } catch (error) { next(error); }
});
route('delete', '/settings/academic-years/:id', ...requireAuth(allow(roles.admin)), async (req, res, next) => { const result = await collection('academic_years').deleteOne({ _id: idOf(req.params.id) }); if (!result.deletedCount) return next(detailError(404, 'Academic year not found')); res.json({ message: 'Academic year deleted.' }); });

route('get', '/activities', ...requireAuth(async (req, res) => res.json(serializeMany(await collection('activities').find({ ...scopeQuery(req.user, req.query.department_id), ...(req.query.academic_year ? { academic_year: req.query.academic_year } : {}) }).sort(sortNewest).limit(200).toArray()))));
route('get', '/activities/audit-logs', ...requireAuth(allow(roles.admin, roles.iqac)), async (req, res) => res.json(serializeMany(await collection('audit_logs').find().sort(sortNewest).limit(Math.min(200, Number(req.query.limit) || 50)).toArray())));

route('get', '/dashboard/summary', ...requireAuth(async (req, res) => {
  const evQuery = { ...scopeQuery(req.user), ...(req.query.academic_year ? { academic_year: req.query.academic_year } : {}) };
  const [evidence, depts, missing, auditLogs] = await Promise.all([collection('evidence').find(evQuery).limit(5000).toArray(), collection('departments').find(canViewAll(req.user) ? {} : { _id: idOf(req.user.department_id) }).limit(200).toArray(), collection('missing_documents').find({ ...scopeQuery(req.user), follow_up_status: { $ne: 'resolved' } }).sort(sortNewest).limit(500).toArray(), collection('audit_logs').find().sort(sortNewest).limit(12).toArray()]);
  const total = evidence.length; const count = (status) => evidence.filter((item) => item.approval_status === status).length;
  const target = depts.reduce((sum, item) => sum + Number(item.target_evidence_count || 0), 0);
  const deptChart = depts.map((dept) => { const rows = evidence.filter((item) => item.department_id === String(dept._id)); return { department: dept.code || dept.name, name: dept.name, collected: rows.length, approved: rows.filter((item) => item.approval_status === 'approved').length, target: Number(dept.target_evidence_count || 0) }; });
  const monthMap = new Map(); for (const item of evidence) { const date = new Date(item.created_at || 0); if (!Number.isNaN(date.valueOf())) { const key = date.toISOString().slice(0, 7); monthMap.set(key, (monthMap.get(key) || 0) + 1); } }
  const coverage = (framework) => { const counts = new Map(); evidence.forEach((item) => (item.suggested_criteria || []).forEach((criterion) => { if (criterion.framework === framework) { const key = `C${criterion.criterion || 'Unknown'}`; counts.set(key, (counts.get(key) || 0) + 1); } })); return [...counts].sort().map(([criterion, value]) => ({ criterion, count: value })); };
  const latest = evidence.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0)).slice(0, 8);
  const names = new Map(depts.map((dept) => [String(dept._id), dept.name]));
  res.json({ stats: { total_evidence: total, approved_evidence: count('approved'), pending_approvals: count('pending'), missing_documents: missing.length, total_departments: depts.length, collection_percentage: target ? Math.round(Math.min(100, total / target * 100) * 10) / 10 : 0 }, charts: { department_wise: deptChart, monthly_submissions: [...monthMap].sort().slice(-12).map(([month, submissions]) => ({ month, submissions })), naac_coverage: coverage('NAAC'), nba_coverage: coverage('NBA'), approval_status: [{ name: 'Approved', value: count('approved'), color: '#16a34a' }, { name: 'Pending', value: count('pending'), color: '#2563eb' }, { name: 'Correction Requested', value: count('correction_requested'), color: '#d97706' }, { name: 'Rejected', value: count('rejected'), color: '#dc2626' }] }, recent_submissions: serializeMany(latest), pending_approvals: serializeMany(latest.filter((item) => item.approval_status === 'pending').slice(0, 6)), missing_documents: serializeMany(missing.slice(0, 6).map((item) => ({ ...item, department_name: names.get(item.department_id) || null }))), recent_activities: serializeMany(auditLogs) });
}));

async function reportData(type, year, departmentId, user) {
  const filter = { ...scopeQuery(user, departmentId), ...(year ? { academic_year: year } : {}) };
  const evidence = await collection('evidence').find(filter).sort(sortNewest).limit(5000).toArray();
  if (type === 'approved') return { title: 'Approved Accreditation Evidence Report', headers: ['Evidence ID', 'Activity Name', 'Department', 'Academic Year', 'Faculty', 'Criteria', 'Reviewed By'], rows: evidence.filter((item) => item.approval_status === 'approved').map((item) => [item.evidence_code, item.activity_name, item.department_code || item.department_name, item.academic_year, item.faculty_name, (item.suggested_criteria || []).map((c) => `${c.framework} ${c.criterion}`).join(', '), item.reviewed_by_name || '']) };
  if (type === 'missing') { const rows = await collection('missing_documents').find({ ...scopeQuery(user, departmentId), follow_up_status: { $ne: 'resolved' } }).sort(sortNewest).limit(2000).toArray(); return { title: 'Missing Accreditation Documents Report', headers: ['Evidence ID', 'Activity Name', 'Department', 'Faculty', 'Missing Documents', 'Status', 'Reminders Sent'], rows: rows.map((item) => [item.evidence_code, item.activity_name, item.department_code || '', item.faculty_name, (item.missing_document_types || []).join(', '), item.follow_up_status, (item.reminder_history || []).length]) }; }
  if (type === 'criteria') { const counts = new Map(); evidence.forEach((item) => (item.suggested_criteria || []).forEach((criterion) => { const key = `${criterion.framework}\u0000${criterion.criterion}`; counts.set(key, (counts.get(key) || 0) + 1); })); return { title: 'Criteria-Wise Evidence Coverage Report', headers: ['Framework', 'Criterion', 'Evidence Count'], rows: [...counts].sort().map(([key, value]) => [...key.split('\u0000'), value]) }; }
  if (type === 'department') { const depts = await collection('departments').find(canViewAll(user) ? {} : { _id: idOf(user.department_id) }).sort({ name: 1 }).toArray(); return { title: 'Department-Wise Accreditation Progress Report', headers: ['Code', 'Department Name', 'Total Evidence', 'Approved', 'Pending', 'Target', 'Collection %'], rows: await Promise.all(depts.map(async (dept) => { const query = { department_id: String(dept._id), ...(year ? { academic_year: year } : {}) }; const total = await collection('evidence').countDocuments(query); const approved = await collection('evidence').countDocuments({ ...query, approval_status: 'approved' }); const pending = await collection('evidence').countDocuments({ ...query, approval_status: 'pending' }); const target = Math.max(1, Number(dept.target_evidence_count || 0)); return [dept.code, dept.name, total, approved, pending, target, `${Math.round(Math.min(100, total / target * 100) * 10) / 10}%`]; })) }; }
  return { title: 'Overall Accreditation Evidence Report', headers: ['Evidence ID', 'Activity Name', 'Department', 'Academic Year', 'Event Type', 'Status', 'AI Confidence'], rows: evidence.map((item) => [item.evidence_code, item.activity_name, item.department_code || item.department_name, item.academic_year, item.event_type || '', item.approval_status, `${Math.round((item.ai_confidence || 0) * 100)}%`]) };
}
route('get', '/reports/summary', ...requireAuth(async (req, res) => { const type = req.query.report_type || 'overall'; const report = await reportData(type, req.query.academic_year, req.query.department_id, req.user); res.json({ ...report, report_type: type, row_count: report.rows.length }); }));
route('get', '/reports/export', ...requireAuth(async (req, res, next) => {
  try {
    const type = req.query.report_type || 'overall'; const format = req.query.format || 'excel'; const report = await reportData(type, req.query.academic_year, req.query.department_id, req.user);
    if (format === 'excel') { const workbook = new ExcelJS.Workbook(); const sheet = workbook.addWorksheet('Report'); sheet.addRow(report.headers); sheet.addRows(report.rows); const output = Buffer.from(await workbook.xlsx.writeBuffer()); res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').attachment(`accreditation_${type}_report.xlsx`).send(output); return; }
    if (format === 'pdf') { res.type('application/pdf').attachment(`accreditation_${type}_report.pdf`); const pdf = new PDFDocument({ margin: 36, size: 'A4', layout: 'landscape' }); pdf.pipe(res); pdf.fontSize(16).text(report.title); pdf.moveDown().fontSize(8).text(report.headers.join(' | ')); pdf.moveDown(0.5); for (const row of report.rows) pdf.text(row.map((v) => String(v ?? '')).join(' | '), { width: 760 }); pdf.end(); return; }
    throw detailError(400, 'Invalid export format.');
  } catch (error) { next(error); }
}));

route('get', '/whatsapp/webhook', (req, res, next) => {
  if (!process.env.WHATSAPP_VERIFY_TOKEN) return next(detailError(503, 'WhatsApp verify token is not configured.'));
  if (req.query['hub.mode'] === 'subscribe' && req.query['hub.verify_token'] === process.env.WHATSAPP_VERIFY_TOKEN) return res.type('text/plain').send(req.query['hub.challenge'] || '');
  next(detailError(403, 'Webhook verification failed.'));
});
route('post', '/whatsapp/webhook', async (req, res, next) => {
  try {
    const secret = process.env.WHATSAPP_APP_SECRET;
    if (secret) {
      const expected = `sha256=${crypto.createHmac('sha256', secret).update(req.rawBody || Buffer.alloc(0)).digest('hex')}`;
      const actual = req.get('x-hub-signature-256') || '';
      if (actual.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(actual), Buffer.from(expected))) throw detailError(403, 'Invalid webhook signature.');
    }
    for (const entry of req.body.entry || []) for (const change of entry.changes || []) for (const message of change.value?.messages || []) {
      if (message.id) await collection('whatsapp_messages').updateOne({ message_id: message.id }, { $setOnInsert: { message_id: message.id, sender_phone: String(message.from || '').replace(/\D/g, ''), type: message.type, raw_payload: message, delivery_status: 'received', created_at: now() } }, { upsert: true });
    }
    res.json({ status: 'accepted' });
  } catch (error) { next(error); }
});
route('get', '/whatsapp/diagnostics', ...requireAuth(allow(roles.admin, roles.iqac)), async (_req, res) => {
  const result = await diagnoseWhatsAppCredentials(process.env);
  const status = result.diagnosis === 'missing_configuration' || result.diagnosis === 'invalid_configuration'
    ? 503
    : result.diagnosis === 'network_error' ? 502 : 200;
  res.status(status).json(result);
});
route('post', '/whatsapp/send', ...requireAuth(allow(roles.admin, roles.iqac)), async (req, res) => {
  const recipient = String(req.body.to || '').trim();
  const to = recipient.replace(/\D/g, '');
  const message = String(req.body.message || '').trim();
  if (!/^[+\d\s().-]+$/.test(recipient) || !/^\d{8,15}$/.test(to)) return res.status(400).json({ success: false, error: 'Provide a recipient number with country code (8-15 digits).' });
  if (!message || message.length > 4096) return res.status(400).json({ success: false, error: 'Message must contain 1-4096 characters.' });
  const result = await sendWhatsAppText({ to, message }, process.env);
  const status = result.success ? 200 : result.diagnosis === 'missing_configuration' || result.diagnosis === 'invalid_configuration' ? 503 : 502;
  res.status(status).json(result);
});
route('get', '/whatsapp/status', ...requireAuth(allow(roles.admin, roles.iqac)), async (_req, res) => res.json({ configured: Boolean(process.env.WHATSAPP_PHONE_NUMBER_ID && process.env.WHATSAPP_ACCESS_TOKEN), webhook_path: '/api/whatsapp/webhook', recent_messages: serializeMany(await collection('whatsapp_messages').find().sort(sortNewest).limit(20).toArray()) }));

app.use((_req, _res, next) => next(detailError(404, 'Not found')));
app.use((error, _req, res, _next) => {
  if (error.code === 11000) return res.status(409).json({ detail: 'A record with the same unique value already exists.' });
  const status = Number(error.status || (error instanceof multer.MulterError ? 400 : 500));
  if (status >= 500) console.error(error);
  res.status(status).json({ detail: error.message || 'Internal server error.' });
});

async function initialize() {
  if (!initializationPromise) {
    initializationPromise = (async () => {
      await mongoClient.connect();
      db = mongoClient.db(process.env.MONGODB_DB_NAME || 'accreditation_evidence_db');
      await ensureIndexes();
      await seedMemoryDatabase();
    })();
  }
  try {
    await initializationPromise;
  } catch (error) {
    initializationPromise = undefined;
    throw error;
  }
}

async function start() {
  await initialize();
  app.listen(port, '0.0.0.0', () => console.log(`Express API listening on port ${port}`));
}
if (process.env.NODE_ENV !== 'test' && !process.env.VERCEL) start().catch((error) => { console.error('Backend startup failed:', error.message); process.exitCode = 1; });

export { app, initialize, start };
export default async function handler(req, res) {
  await initialize();
  return app(req, res);
}

async function seedMemoryDatabase() {
  if (!mongoUri.startsWith('memory://')) return;
  const departmentsCollection = collection('departments');
  if (await departmentsCollection.countDocuments() === 0) {
    const depts = [
      { code: 'CSE', name: 'Computer Science & Engineering', hod_name: 'Dr. A. K. Sharma', target_evidence_count: 40 },
      { code: 'ECE', name: 'Electronics & Communication', hod_name: 'Dr. Priya Nair', target_evidence_count: 35 },
      { code: 'ME', name: 'Mechanical Engineering', hod_name: 'Dr. R. Deshmukh', target_evidence_count: 30 },
      { code: 'IT', name: 'Information Technology', hod_name: 'Dr. S. Kulkarni', target_evidence_count: 35 },
    ];
    await departmentsCollection.insertMany(depts.map((dept) => ({ ...dept, created_at: now(), updated_at: now() })));
  }

  const cse = await departmentsCollection.findOne({ code: 'CSE' });
  const cseId = cse ? String(cse._id) : null;
  const usersCollection = collection('users');
  const demoUsers = [
    ['admin@college.edu', 'Admin123!', 'System Administrator', 'admin', null],
    ['principal@college.edu', 'Principal123!', 'Dr. M. Venkatesh', 'principal', null],
    ['iqac@college.edu', 'Iqac1234!', 'Dr. Kavita Rao', 'iqac_coordinator', null],
    ['cse.coord@college.edu', 'Coord123!', 'Prof. Rohan Joshi', 'department_coordinator', cseId],
  ];
  for (const [email, password, name, role, department_id] of demoUsers) {
    if (!await usersCollection.findOne({ email })) {
      await usersCollection.insertOne({ name, email, password_hash: await bcrypt.hash(password, 12), role, department_id, is_active: true, is_demo: true, created_at: now(), updated_at: now() });
    }
  }

  const years = collection('academic_years');
  if (await years.countDocuments() === 0) {
    await years.insertMany([
      { label: '2026-2027', start_date: '2026-07-01', end_date: '2027-06-30', is_active: true, created_at: now() },
      { label: '2025-2026', start_date: '2025-07-01', end_date: '2026-06-30', is_active: false, created_at: now() },
    ]);
  }

  const criteria = collection('accreditation_criteria');
  if (await criteria.countDocuments() === 0) {
    await criteria.insertMany([
      { framework: 'NAAC', code: '3.2', title: 'Innovation Ecosystem & Research Publications', description: 'Workshops, seminars, MoUs, and research publications.', academic_year: '2026-2027', weightage: 30, activity_types: ['Workshop', 'Seminar', 'Research Paper', 'MoU'], required_evidence_types: ['event_circular', 'event_report', 'attendance_sheet', 'research_paper'], keywords: ['research', 'publication', 'innovation'], subcriteria: [], is_active: true, created_at: now(), updated_at: now() },
      { framework: 'NAAC', code: '5.1', title: 'Student Support and Progression', description: 'Capacity building, placement records, and student achievements.', academic_year: '2026-2027', weightage: 40, activity_types: ['Workshop', 'Placement'], required_evidence_types: ['event_circular', 'placement_record', 'attendance_sheet'], keywords: ['placement', 'student', 'career'], subcriteria: [], is_active: true, created_at: now(), updated_at: now() },
      { framework: 'NBA', code: '2', title: 'Program Curriculum & Teaching-Learning Processes', description: 'Industry interactions and workshops enhancing curriculum.', academic_year: '2026-2027', weightage: 120, activity_types: ['Workshop', 'Seminar', 'Industry Interaction'], required_evidence_types: ['event_circular', 'attendance_sheet', 'event_report'], keywords: ['curriculum', 'workshop', 'industry'], subcriteria: [], is_active: true, created_at: now(), updated_at: now() },
    ]);
  }
}
