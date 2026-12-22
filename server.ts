import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { Server as SocketIOServer } from 'socket.io';
import { GoogleGenAI } from '@google/genai';
import {
  ADMIN_ROLES,
  AuthedRequest,
  MANAGER_ROLES,
  extractTokenFromRequest,
  hashPassword,
  requireAuth,
  requireRoles,
  sanitizeUser,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from './server/auth.ts';
import { generateTimetableVersion } from './server/generator.ts';
import { buildRescuePlan } from './server/rescue.ts';
import { computeDashboardSummary, getCurrentDayOfWeek, getDb, resetDbToSeed, saveDb } from './server/store.ts';
import { getSlotLabel, validateTimetable } from './server/validator.ts';
import {
  DayOfWeek,
  DAYS_OF_WEEK,
  Disruption,
  GeneratorCandidate,
  NotificationRecord,
  TEACHING_SLOTS,
  TimetableEntry,
  TimetableVersion,
} from './src/types/classrescue.ts';

const PORT = Number(process.env.PORT || 3000);
const app = express();
const server = http.createServer(app);

const io = new SocketIOServer(server, {
  cors: {
    origin: true,
    credentials: true,
  },
});

io.on('connection', (socket) => {
  socket.emit('data:connected', { connectedAt: new Date().toISOString() });
});

const allowedOrigins = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map((o) => o.trim().replace(/\/+$/, ''))
  .filter(Boolean);

app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && (allowedOrigins.length === 0 || allowedOrigins.includes(origin))) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  }
  if (req.method === 'OPTIONS') {
    res.sendStatus(204);
    return;
  }
  next();
});

app.use(express.json({ limit: '5mb' }));

// Shared Gemini client (server-side only)
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

// Helper: filter sensitive fields & scope by role
function buildScopedBootstrap(userRole: string, user: AuthedRequest['user']) {
  const db = getDb();
  const isStudent = userRole === 'STUDENT';
  const validation = validateTimetable(db, db.timetable, { checkWeeklyRequirements: true });
  const visibleTimetable = isStudent && user?.classId
    ? db.timetable.filter((e) => e.classId === user.classId)
    : db.timetable;
  const visibleNotifications = isStudent && user?.classId
    ? db.notifications.filter(
        (n) =>
          n.recipientRoles.includes('STUDENT') &&
          (n.targetClassIds.length === 0 || n.targetClassIds.includes(user.classId!))
      )
    : db.notifications;

  return {
    settings: db.settings,
    departments: db.departments,
    classes: isStudent && user?.classId ? db.classes.filter((c) => c.id === user.classId) : db.classes,
    subjects: db.subjects,
    faculty: db.faculty,
    students: isStudent && user?.studentId
      ? db.students.filter((s) => s.id === user.studentId)
      : isStudent
        ? []
        : db.students,
    rooms: db.rooms,
    computers: db.computers,
    equipment: db.equipment,
    maintenanceRequests: db.maintenanceRequests,
    timetable: visibleTimetable,
    disruptions: isStudent ? [] : db.disruptions,
    leaveRequests: isStudent
      ? []
      : userRole === 'FACULTY' && user?.facultyId
        ? db.leaveRequests.filter((l) => l.facultyId === user.facultyId)
        : db.leaveRequests,
    notifications: visibleNotifications,
    academicEvents: db.academicEvents,
    versions: isStudent ? [] : db.versions.map(({ snapshot: _s, ...meta }) => ({ ...meta, snapshot: [] })),
    summary: computeDashboardSummary(db),
    validation,
    isDemoData: db.isDemoData,
    integrations: {
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
      mongoConfigured: Boolean(process.env.MONGODB_URI),
      emailConfigured: db.settings.emailEnabled,
      smsConfigured: db.settings.smsEnabled,
      whatsappConfigured: db.settings.whatsappEnabled,
      pushConfigured: db.settings.pushEnabled,
    },
  };
}

function createNotification(params: {
  title: string;
  message: string;
  subjectName?: string;
  originalFaculty?: string;
  replacementFaculty?: string;
  originalRoom?: string;
  newRoom?: string;
  originalTime?: string;
  newTime?: string;
  reason?: string;
  implementationDate?: string;
  targetClassIds: string[];
  targetFacultyIds: string[];
  relatedDisruptionId?: string;
}): NotificationRecord {
  const db = getDb();
  const notif: NotificationRecord = {
    id: `NTF-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    title: params.title,
    message: params.message,
    subjectName: params.subjectName,
    originalFaculty: params.originalFaculty,
    replacementFaculty: params.replacementFaculty,
    originalRoom: params.originalRoom,
    newRoom: params.newRoom,
    originalTime: params.originalTime,
    newTime: params.newTime,
    reason: params.reason,
    implementationDate: params.implementationDate || new Date().toISOString().slice(0, 10),
    recipientRoles: ['SUPER_ADMIN', 'COLLEGE_ADMIN', 'TIMETABLE_COORDINATOR', 'DEPARTMENT_HEAD', 'FACULTY', 'STUDENT'],
    targetClassIds: params.targetClassIds,
    targetFacultyIds: params.targetFacultyIds,
    channels: {
      inApp: 'Delivered',
      email: db.settings.emailEnabled ? 'Sent' : 'Not Configured',
      sms: db.settings.smsEnabled ? 'Sent' : 'Not Configured',
      whatsapp: db.settings.whatsappEnabled ? 'Sent' : 'Not Configured',
      push: db.settings.pushEnabled ? 'Sent' : 'Not Configured',
    },
    createdAt: new Date().toISOString(),
    readByUserIds: [],
    relatedDisruptionId: params.relatedDisruptionId,
    approvalStatus: 'Approved',
  };
  db.notifications.unshift(notif);
  return notif;
}

// ==========================================
// PUBLIC & AUTH ROUTES
// ==========================================

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'ClassRescue API',
    demoMode: !process.env.MONGODB_URI,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
  });
});

app.get('/api/auth/demo-accounts', (_req, res) => {
  const db = getDb();
  res.json({
    accounts: db.users.map((u) => sanitizeUser(u)),
    collegeName: db.settings.collegeName,
    tagline: db.settings.tagline,
    demoMode: db.settings.demoMode,
  });
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }
  const db = getDb();
  const user = db.users.find((u) => u.email.toLowerCase() === String(email).trim().toLowerCase());
  if (!user || !verifyPassword(String(password), user.passwordSalt, user.passwordHash)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }
  const safe = sanitizeUser(user);
  const token = signSessionToken(safe);
  res.setHeader('Set-Cookie', `cr_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800`);
  res.json({ user: safe, token });
});

app.post('/api/auth/demo-switch', (req, res) => {
  const { userId } = req.body || {};
  const db = getDb();
  const user = db.users.find((u) => u.id === userId);
  if (!user) {
    res.status(404).json({ error: 'Demo account not found.' });
    return;
  }
  const safe = sanitizeUser(user);
  const token = signSessionToken(safe);
  res.setHeader('Set-Cookie', `cr_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800`);
  res.json({ user: safe, token });
});

app.post('/api/auth/logout', (_req, res) => {
  res.setHeader('Set-Cookie', 'cr_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
  res.json({ ok: true });
});

app.get('/api/auth/me', (req, res) => {
  const token = extractTokenFromRequest(req);
  if (!token) {
    res.json({ user: null });
    return;
  }
  const payload = verifySessionToken(token);
  if (!payload) {
    res.json({ user: null });
    return;
  }
  const db = getDb();
  const user = db.users.find((u) => u.id === payload.sub);
  res.json({ user: user ? sanitizeUser(user) : null });
});

// Middleware for all protected API routes below
const authGuard = requireAuth((id) => getDb().users.find((u) => u.id === id));

// ==========================================
// BOOTSTRAP & GLOBAL SEARCH
// ==========================================

app.get('/api/bootstrap', authGuard, (req: AuthedRequest, res) => {
  res.json(buildScopedBootstrap(req.user!.role, req.user));
});

app.get('/api/search', authGuard, (req: AuthedRequest, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  if (!q) {
    res.json({ results: [] });
    return;
  }
  const db = getDb();
  const results: Array<{ type: string; id: string; title: string; subtitle: string; route: string }> = [];

  for (const d of db.departments) {
    if (d.name.toLowerCase().includes(q) || d.code.toLowerCase().includes(q)) {
      results.push({ type: 'Department', id: d.id, title: d.name, subtitle: `${d.code} · ${d.hodName}`, route: '/departments' });
    }
  }
  for (const f of db.faculty) {
    if (f.name.toLowerCase().includes(q) || f.employeeCode.toLowerCase().includes(q)) {
      results.push({ type: 'Faculty', id: f.id, title: f.name, subtitle: `${f.designation} · ${f.status}`, route: '/faculty' });
    }
  }
  for (const s of db.subjects) {
    if (s.name.toLowerCase().includes(q) || s.code.toLowerCase().includes(q) || s.shortName.toLowerCase().includes(q)) {
      results.push({ type: 'Subject', id: s.id, title: s.name, subtitle: `${s.code} · ${s.type}`, route: '/subjects' });
    }
  }
  for (const r of db.rooms) {
    if (r.roomNumber.toLowerCase().includes(q) || r.name.toLowerCase().includes(q)) {
      results.push({ type: 'Room', id: r.id, title: `${r.roomNumber} — ${r.name}`, subtitle: `${r.type} · ${r.status}`, route: '/rooms' });
    }
  }
  if (req.user?.role !== 'STUDENT') {
    for (const c of db.classes) {
      if (c.name.toLowerCase().includes(q)) {
        results.push({ type: 'Class', id: c.id, title: c.name, subtitle: `${c.semester} · ${c.studentCount} students`, route: '/departments' });
      }
    }
    for (const st of db.students) {
      if (st.name.toLowerCase().includes(q) || st.studentCode.toLowerCase().includes(q)) {
        results.push({ type: 'Student', id: st.id, title: st.name, subtitle: `${st.studentCode} · ${st.enrollmentStatus}`, route: '/students' });
      }
    }
  }

  res.json({ results: results.slice(0, 12) });
});

// ==========================================
// SETTINGS
// ==========================================

app.put('/api/settings', authGuard, requireRoles(['SUPER_ADMIN', 'COLLEGE_ADMIN']), (req: AuthedRequest, res) => {
  const db = getDb();
  const allowed = ['collegeName', 'collegeCode', 'tagline', 'city', 'academicYear', 'semester', 'workingDays', 'lectureDurationMins'];
  for (const key of allowed) {
    if (req.body?.[key] !== undefined) {
      (db.settings as unknown as Record<string, unknown>)[key] = req.body[key];
    }
  }
  saveDb(db);
  io.emit('data:synced', { scope: 'settings' });
  res.json({ settings: db.settings });
});

app.post('/api/admin/reset-demo-data', authGuard, requireRoles(['SUPER_ADMIN', 'COLLEGE_ADMIN']), (_req, res) => {
  const db = resetDbToSeed();
  io.emit('data:synced', { scope: 'all' });
  res.json({ ok: true, summary: computeDashboardSummary(db) });
});

// ==========================================
// DEPARTMENTS & CLASSES CRUD
// ==========================================

app.post('/api/departments', authGuard, requireRoles(ADMIN_ROLES), (req, res) => {
  const { name, code, hodName, building, academicYears, description } = req.body || {};
  if (!name || !code) {
    res.status(400).json({ error: 'Department name and code are required.' });
    return;
  }
  const db = getDb();
  const dept = {
    id: `DEPT-${String(code).toUpperCase().replace(/[^A-Z0-9]/g, '')}-${Date.now().toString().slice(-3)}`,
    name: String(name).trim(),
    code: String(code).trim().toUpperCase(),
    hodName: String(hodName || 'TBD').trim(),
    building: String(building || 'Main Block').trim(),
    academicYears: Array.isArray(academicYears) ? academicYears : ['SY', 'TY', 'BE'],
    description: String(description || '').trim(),
  };
  db.departments.push(dept);
  saveDb(db);
  io.emit('data:synced', { scope: 'departments' });
  res.status(201).json(dept);
});

app.put('/api/departments/:id', authGuard, requireRoles(ADMIN_ROLES), (req, res) => {
  const db = getDb();
  const idx = db.departments.findIndex((d) => d.id === req.params.id);
  if (idx < 0) {
    res.status(404).json({ error: 'Department not found.' });
    return;
  }
  db.departments[idx] = { ...db.departments[idx], ...req.body, id: db.departments[idx].id };
  saveDb(db);
  io.emit('data:synced', { scope: 'departments' });
  res.json(db.departments[idx]);
});

app.delete('/api/departments/:id', authGuard, requireRoles(MANAGER_ROLES), (req, res) => {
  const db = getDb();
  db.departments = db.departments.filter((d) => d.id !== req.params.id);
  saveDb(db);
  io.emit('data:synced', { scope: 'departments' });
  res.json({ ok: true });
});

app.post('/api/classes', authGuard, requireRoles(ADMIN_ROLES), (req, res) => {
  const { name, departmentId, academicYear, semester, division, studentCount, defaultRoomId, subjectIds } = req.body || {};
  if (!name || !departmentId) {
    res.status(400).json({ error: 'Class name and department are required.' });
    return;
  }
  const db = getDb();
  const cls = {
    id: `CLS-${Date.now()}`,
    departmentId,
    name: String(name).trim(),
    academicYear: String(academicYear || 'SY'),
    semester: String(semester || 'Sem 4'),
    division: String(division || 'A'),
    studentCount: Math.max(1, Number(studentCount || 60)),
    defaultRoomId: defaultRoomId || undefined,
    subjectIds: Array.isArray(subjectIds) ? subjectIds : [],
  };
  db.classes.push(cls);
  saveDb(db);
  io.emit('data:synced', { scope: 'classes' });
  res.status(201).json(cls);
});

app.put('/api/classes/:id', authGuard, requireRoles(ADMIN_ROLES), (req, res) => {
  const db = getDb();
  const idx = db.classes.findIndex((c) => c.id === req.params.id);
  if (idx < 0) {
    res.status(404).json({ error: 'Class not found.' });
    return;
  }
  db.classes[idx] = { ...db.classes[idx], ...req.body, id: db.classes[idx].id };
  saveDb(db);
  io.emit('data:synced', { scope: 'classes' });
  res.json(db.classes[idx]);
});

app.delete('/api/classes/:id', authGuard, requireRoles(MANAGER_ROLES), (req, res) => {
  const db = getDb();
  db.classes = db.classes.filter((c) => c.id !== req.params.id);
  db.timetable = db.timetable.filter((t) => t.classId !== req.params.id);
  saveDb(db);
  io.emit('timetable:updated', { scope: 'classes' });
  res.json({ ok: true });
});

// ==========================================
// FACULTY CRUD
// ==========================================

app.post('/api/faculty', authGuard, requireRoles(ADMIN_ROLES), (req, res) => {
  const { name, departmentId, designation, email, phone, maxWeeklyHours, maxDailyHours, qualifiedSubjectIds } = req.body || {};
  if (!name || !departmentId) {
    res.status(400).json({ error: 'Faculty name and department are required.' });
    return;
  }
  const db = getDb();
  const fac = {
    id: `FAC-${Date.now()}`,
    employeeCode: `FC-${110 + db.faculty.length}`,
    name: String(name).trim(),
    shortName: String(name).trim().split(' ').slice(0, 2).join(' '),
    departmentId,
    designation: String(designation || 'Assistant Professor'),
    email: String(email || '').trim(),
    phone: String(phone || '').trim(),
    qualifiedSubjectIds: Array.isArray(qualifiedSubjectIds) ? qualifiedSubjectIds : [],
    assignedClassIds: [],
    maxWeeklyHours: Number(maxWeeklyHours || 18),
    maxDailyHours: Number(maxDailyHours || 5),
    status: 'Available' as const,
    unavailableDays: [],
    unavailableSlotIds: [],
    preferredSlotIds: ['P1', 'P2', 'P3'],
    absenceHistory: [],
    substituteHistory: [],
  };
  db.faculty.push(fac);
  saveDb(db);
  io.emit('data:synced', { scope: 'faculty' });
  res.status(201).json(fac);
});

app.put('/api/faculty/:id', authGuard, requireRoles(ADMIN_ROLES), (req, res) => {
  const db = getDb();
  const idx = db.faculty.findIndex((f) => f.id === req.params.id);
  if (idx < 0) {
    res.status(404).json({ error: 'Faculty not found.' });
    return;
  }
  db.faculty[idx] = { ...db.faculty[idx], ...req.body, id: db.faculty[idx].id };
  saveDb(db);
  io.emit('data:synced', { scope: 'faculty' });
  res.json(db.faculty[idx]);
});

app.delete('/api/faculty/:id', authGuard, requireRoles(MANAGER_ROLES), (req, res) => {
  const db = getDb();
  db.faculty = db.faculty.filter((f) => f.id !== req.params.id);
  saveDb(db);
  io.emit('data:synced', { scope: 'faculty' });
  res.json({ ok: true });
});

// ==========================================
// STUDENTS CRUD
// ==========================================

app.post('/api/students', authGuard, requireRoles(ADMIN_ROLES), (req, res) => {
  const { name, departmentId, academicYear, classId, division, email, phone, enrollmentStatus } = req.body || {};
  if (!name || !classId) {
    res.status(400).json({ error: 'Student name and class are required.' });
    return;
  }
  const db = getDb();
  const stu = {
    id: `STU-${Date.now()}`,
    studentCode: `CR-${String(db.students.length + 101).padStart(3, '0')}`,
    name: String(name).trim(),
    departmentId: departmentId || 'DEPT-COMP',
    academicYear: academicYear || 'SY',
    classId,
    division: division || 'A',
    email: String(email || '').trim(),
    phone: String(phone || '').trim(),
    enrollmentStatus: enrollmentStatus || 'Active',
  };
  db.students.push(stu);
  saveDb(db);
  io.emit('data:synced', { scope: 'students' });
  res.status(201).json(stu);
});

app.put('/api/students/:id', authGuard, requireRoles(ADMIN_ROLES), (req, res) => {
  const db = getDb();
  const idx = db.students.findIndex((s) => s.id === req.params.id);
  if (idx < 0) {
    res.status(404).json({ error: 'Student not found.' });
    return;
  }
  db.students[idx] = { ...db.students[idx], ...req.body, id: db.students[idx].id };
  saveDb(db);
  io.emit('data:synced', { scope: 'students' });
  res.json(db.students[idx]);
});

app.delete('/api/students/:id', authGuard, requireRoles(MANAGER_ROLES), (req, res) => {
  const db = getDb();
  db.students = db.students.filter((s) => s.id !== req.params.id);
  saveDb(db);
  io.emit('data:synced', { scope: 'students' });
  res.json({ ok: true });
});

// ==========================================
// SUBJECTS CRUD
// ==========================================

app.post('/api/subjects', authGuard, requireRoles(ADMIN_ROLES), (req, res) => {
  const { name, shortName, code, departmentId, semester, type, weeklyLectures, durationSlots, qualifiedFacultyIds, minWorkingComputers, requiredEquipment } = req.body || {};
  if (!name || !code) {
    res.status(400).json({ error: 'Subject name and code are required.' });
    return;
  }
  const db = getDb();
  const subj = {
    id: `SUB-${Date.now()}`,
    name: String(name).trim(),
    shortName: String(shortName || name).trim(),
    code: String(code).trim().toUpperCase(),
    departmentId: departmentId || 'DEPT-COMP',
    semester: semester || 'Sem 4',
    type: type === 'Practical' ? ('Practical' as const) : ('Theory' as const),
    weeklyLectures: Math.max(1, Number(weeklyLectures || 3)),
    durationSlots: type === 'Practical' ? Math.max(1, Number(durationSlots || 2)) : 1,
    qualifiedFacultyIds: Array.isArray(qualifiedFacultyIds) ? qualifiedFacultyIds : [],
    requiredRoomType: type === 'Practical' ? ('Laboratory' as const) : ('Classroom' as const),
    minWorkingComputers: type === 'Practical' ? Number(minWorkingComputers || 20) : 0,
    requiredEquipment: Array.isArray(requiredEquipment) ? requiredEquipment : [],
  };
  db.subjects.push(subj);
  for (const fId of subj.qualifiedFacultyIds) {
    const f = db.faculty.find((x) => x.id === fId);
    if (f && !f.qualifiedSubjectIds.includes(subj.id)) f.qualifiedSubjectIds.push(subj.id);
  }
  saveDb(db);
  io.emit('data:synced', { scope: 'subjects' });
  res.status(201).json(subj);
});

app.put('/api/subjects/:id', authGuard, requireRoles(ADMIN_ROLES), (req, res) => {
  const db = getDb();
  const idx = db.subjects.findIndex((s) => s.id === req.params.id);
  if (idx < 0) {
    res.status(404).json({ error: 'Subject not found.' });
    return;
  }
  db.subjects[idx] = { ...db.subjects[idx], ...req.body, id: db.subjects[idx].id };
  saveDb(db);
  io.emit('data:synced', { scope: 'subjects' });
  res.json(db.subjects[idx]);
});

app.delete('/api/subjects/:id', authGuard, requireRoles(MANAGER_ROLES), (req, res) => {
  const db = getDb();
  db.subjects = db.subjects.filter((s) => s.id !== req.params.id);
  saveDb(db);
  io.emit('data:synced', { scope: 'subjects' });
  res.json({ ok: true });
});

// ==========================================
// ROOMS & LABS CRUD
// ==========================================

app.post('/api/rooms', authGuard, requireRoles(ADMIN_ROLES), (req, res) => {
  const { roomNumber, name, building, floor, type, capacity, totalComputers, departmentId, status } = req.body || {};
  if (!roomNumber || !name) {
    res.status(400).json({ error: 'Room number and name are required.' });
    return;
  }
  const db = getDb();
  const roomId = `RM-${Date.now()}`;
  const room = {
    id: roomId,
    roomNumber: String(roomNumber).trim(),
    name: String(name).trim(),
    building: String(building || 'Innovation Block A'),
    floor: String(floor || 'Floor 1'),
    type: (type || 'Classroom') as 'Classroom' | 'Laboratory' | 'Seminar Hall',
    departmentId: departmentId || 'DEPT-COMP',
    capacity: Math.max(1, Number(capacity || 60)),
    equipment: ['Projector'],
    status: (status || 'Available') as 'Available' | 'Maintenance' | 'Closed' | 'Reserved',
    totalComputers: type === 'Laboratory' ? Math.max(1, Number(totalComputers || 20)) : 0,
    practicalSuitability: [],
    mapX: 50,
    mapY: 50,
  };
  db.rooms.push(room);
  if (room.type === 'Laboratory' && room.totalComputers > 0) {
    for (let i = 1; i <= room.totalComputers; i++) {
      const num = String(i).padStart(2, '0');
      db.computers.push({
        id: `${roomId}-PC-${num}`,
        pcNumber: `PC-${num}`,
        numericOrder: i,
        labId: roomId,
        specs: 'Core i5 · 16GB RAM · 512GB SSD',
        status: 'Working',
        repairStatus: 'None',
        maintenanceHistory: [],
      });
    }
  }
  saveDb(db);
  io.emit('data:synced', { scope: 'rooms' });
  res.status(201).json(room);
});

app.put('/api/rooms/:id', authGuard, requireRoles(ADMIN_ROLES), (req, res) => {
  const db = getDb();
  const idx = db.rooms.findIndex((r) => r.id === req.params.id);
  if (idx < 0) {
    res.status(404).json({ error: 'Room not found.' });
    return;
  }
  db.rooms[idx] = { ...db.rooms[idx], ...req.body, id: db.rooms[idx].id };
  saveDb(db);
  io.emit('equipment:updated', { scope: 'rooms', roomId: req.params.id });
  res.json(db.rooms[idx]);
});

// ==========================================
// COMPUTERS, EQUIPMENT & MAINTENANCE
// ==========================================

app.put('/api/computers/:id', authGuard, requireRoles([...ADMIN_ROLES, 'FACULTY']), (req: AuthedRequest, res) => {
  const db = getDb();
  const idx = db.computers.findIndex((c) => c.id === req.params.id);
  if (idx < 0) {
    res.status(404).json({ error: 'Computer record not found.' });
    return;
  }
  const pc = db.computers[idx];
  const prevStatus = pc.status;
  const nextStatus = req.body.status || prevStatus;
  const faultDesc = req.body.faultDescription !== undefined ? req.body.faultDescription : pc.faultDescription;

  pc.status = nextStatus;
  pc.faultDescription = nextStatus === 'Working' ? undefined : faultDesc || 'Reported fault';
  pc.repairStatus = nextStatus === 'Working' ? 'Resolved' : nextStatus === 'Under Repair' ? 'In Progress' : 'Pending';
  pc.reportedDate = nextStatus === 'Working' ? pc.reportedDate : new Date().toISOString().slice(0, 10);
  if (req.body.assignedTechnician !== undefined) pc.assignedTechnician = req.body.assignedTechnician;
  if (req.body.expectedRepairDate !== undefined) pc.expectedRepairDate = req.body.expectedRepairDate;

  let maintenanceTicket = null;
  let impactAssessment = null;

  if (nextStatus !== 'Working' && prevStatus === 'Working') {
    pc.maintenanceHistory.unshift({
      id: `MH-${Date.now()}`,
      date: new Date().toISOString().slice(0, 10),
      issue: pc.faultDescription || 'Hardware fault',
      action: 'Logged via ClassRescue inventory',
      technician: pc.assignedTechnician || 'IT Maintenance Team',
      status: 'Open',
    });
    maintenanceTicket = {
      id: `MNT-${Date.now()}`,
      assetType: 'Computer' as const,
      assetId: pc.id,
      assetLabel: `${pc.pcNumber} (${db.rooms.find((r) => r.id === pc.labId)?.roomNumber || pc.labId})`,
      roomId: pc.labId,
      issue: pc.faultDescription || 'Fault reported',
      priority: 'Medium' as const,
      status: 'Open' as const,
      reportedBy: req.user!.name,
      reportedDate: new Date().toISOString().slice(0, 10),
      assignedTechnician: pc.assignedTechnician || 'Mahesh Sawant',
      expectedRepairDate: pc.expectedRepairDate,
    };
    db.maintenanceRequests.unshift(maintenanceTicket);

    // Check practical adequacy in this lab!
    const workingCount = db.computers.filter((c) => c.labId === pc.labId && c.status === 'Working').length;
    const affectedPracticals = db.timetable.filter((e) => e.roomId === pc.labId && e.type === 'Practical' && e.status !== 'Cancelled');
    const belowMin = affectedPracticals.filter((e) => {
      const subj = db.subjects.find((s) => s.id === e.subjectId);
      return subj && workingCount < subj.minWorkingComputers;
    });
    impactAssessment = {
      labId: pc.labId,
      workingComputers: workingCount,
      affectedSessions: affectedPracticals.length,
      sessionsBelowRequirement: belowMin.length,
      canContinue: belowMin.length === 0,
      message:
        belowMin.length === 0
          ? `${workingCount} computers remain working. Scheduled practicals can continue without cancellation.`
          : `${workingCount} working PCs is below minimum requirement for ${belowMin.length} practical(s). Relocation recommended.`,
    };
  } else if (nextStatus === 'Working' && prevStatus !== 'Working') {
    for (const m of db.maintenanceRequests) {
      if (m.assetId === pc.id && m.status !== 'Resolved') {
        m.status = 'Resolved';
        m.resolvedDate = new Date().toISOString().slice(0, 10);
      }
    }
  }

  saveDb(db);
  io.emit('equipment:updated', { scope: 'computers', labId: pc.labId, computerId: pc.id });
  res.json({ computer: pc, maintenanceTicket, impactAssessment });
});

app.post('/api/equipment', authGuard, requireRoles(ADMIN_ROLES), (req: AuthedRequest, res) => {
  const { name, category, roomId, assetCode, status } = req.body || {};
  if (!name || !roomId) {
    res.status(400).json({ error: 'Equipment name and room are required.' });
    return;
  }
  const db = getDb();
  const item = {
    id: `EQ-${Date.now()}`,
    assetCode: assetCode || `AST-${Date.now().toString().slice(-4)}`,
    name: String(name).trim(),
    category: category || 'Lab Instrument',
    roomId,
    status: status || 'Working',
    maintenanceCount: 0,
    lastServicedDate: new Date().toISOString().slice(0, 10),
  };
  db.equipment.push(item);
  saveDb(db);
  io.emit('equipment:updated', { scope: 'equipment' });
  res.status(201).json(item);
});

app.put('/api/equipment/:id', authGuard, requireRoles([...ADMIN_ROLES, 'FACULTY']), (req: AuthedRequest, res) => {
  const db = getDb();
  const idx = db.equipment.findIndex((e) => e.id === req.params.id);
  if (idx < 0) {
    res.status(404).json({ error: 'Equipment item not found.' });
    return;
  }
  const item = db.equipment[idx];
  const prevStatus = item.status;
  db.equipment[idx] = { ...item, ...req.body, id: item.id };
  if (req.body.status && req.body.status !== 'Working' && prevStatus === 'Working') {
    db.equipment[idx].maintenanceCount += 1;
    db.equipment[idx].reportedDate = new Date().toISOString().slice(0, 10);
    db.maintenanceRequests.unshift({
      id: `MNT-${Date.now()}`,
      assetType: 'Equipment',
      assetId: item.id,
      assetLabel: `${item.name} (${db.rooms.find((r) => r.id === item.roomId)?.roomNumber || item.roomId})`,
      roomId: item.roomId,
      issue: req.body.faultDescription || `${item.category} fault reported`,
      priority: 'Medium',
      status: 'Open',
      reportedBy: req.user!.name,
      reportedDate: new Date().toISOString().slice(0, 10),
      assignedTechnician: req.body.assignedTechnician || 'Ramesh Jadhav',
    });
  }
  saveDb(db);
  io.emit('equipment:updated', { scope: 'equipment' });
  res.json(db.equipment[idx]);
});

app.put('/api/maintenance/:id', authGuard, requireRoles(ADMIN_ROLES), (req, res) => {
  const db = getDb();
  const idx = db.maintenanceRequests.findIndex((m) => m.id === req.params.id);
  if (idx < 0) {
    res.status(404).json({ error: 'Maintenance request not found.' });
    return;
  }
  db.maintenanceRequests[idx] = { ...db.maintenanceRequests[idx], ...req.body, id: db.maintenanceRequests[idx].id };
  if (req.body.status === 'Resolved') {
    db.maintenanceRequests[idx].resolvedDate = new Date().toISOString().slice(0, 10);
    const reqItem = db.maintenanceRequests[idx];
    if (reqItem.assetType === 'Computer') {
      const pc = db.computers.find((c) => c.id === reqItem.assetId);
      if (pc) {
        pc.status = 'Working';
        pc.repairStatus = 'Resolved';
        pc.faultDescription = undefined;
      }
    } else if (reqItem.assetType === 'Equipment') {
      const eq = db.equipment.find((e) => e.id === reqItem.assetId);
      if (eq) {
        eq.status = 'Working';
        eq.faultDescription = undefined;
        eq.lastServicedDate = new Date().toISOString().slice(0, 10);
      }
    }
  }
  saveDb(db);
  io.emit('equipment:updated', { scope: 'maintenance' });
  res.json(db.maintenanceRequests[idx]);
});

// ==========================================
// TIMETABLE CRUD, VALIDATION & VERSIONING
// ==========================================

app.get('/api/timetable/validate', authGuard, (_req, res) => {
  const db = getDb();
  const report = validateTimetable(db, db.timetable, { checkWeeklyRequirements: true });
  res.json(report);
});

app.post('/api/timetable/validate-draft', authGuard, (req, res) => {
  const db = getDb();
  const entries = Array.isArray(req.body?.entries) ? req.body.entries : db.timetable;
  const report = validateTimetable(db, entries, { checkWeeklyRequirements: false });
  res.json(report);
});

app.post('/api/timetable/entries', authGuard, requireRoles(MANAGER_ROLES), (req: AuthedRequest, res) => {
  const db = getDb();
  const { classId, subjectId, facultyId, roomId, day, slotId, durationSlots, type } = req.body || {};
  if (!classId || !subjectId || !facultyId || !roomId || !day || !slotId) {
    res.status(400).json({ error: 'All lecture fields are required.' });
    return;
  }
  const cls = db.classes.find((c) => c.id === classId);
  const newEntry: TimetableEntry = {
    id: `TT-${Date.now()}`,
    classId,
    departmentId: cls?.departmentId || 'DEPT-COMP',
    subjectId,
    facultyId,
    roomId,
    day: day as DayOfWeek,
    slotId,
    durationSlots: Math.max(1, Number(durationSlots || (type === 'Practical' ? 2 : 1))),
    type: type === 'Practical' ? 'Practical' : 'Theory',
    status: 'Scheduled',
    versionId: db.settings.activeVersionId,
    updatedAt: new Date().toISOString(),
  };

  const validation = validateTimetable(db, [...db.timetable, newEntry]);
  const entryErrors = validation.issues.filter((i) => i.severity === 'error' && i.entryIds.includes(newEntry.id));
  if (entryErrors.length > 0 && !req.body.force) {
    res.status(409).json({
      error: 'Timetable validation failed. Resolve conflicts before saving.',
      issues: entryErrors,
    });
    return;
  }

  db.timetable.push(newEntry);
  saveDb(db);
  io.emit('timetable:updated', { action: 'create', entryId: newEntry.id });
  res.status(201).json({ entry: newEntry, validation });
});

app.put('/api/timetable/entries/:id', authGuard, requireRoles(MANAGER_ROLES), (req: AuthedRequest, res) => {
  const db = getDb();
  const idx = db.timetable.findIndex((e) => e.id === req.params.id);
  if (idx < 0) {
    res.status(404).json({ error: 'Timetable entry not found.' });
    return;
  }
  const prev = db.timetable[idx];
  const updated: TimetableEntry = {
    ...prev,
    ...req.body,
    id: prev.id,
    originalDay: prev.originalDay || prev.day,
    originalSlotId: prev.originalSlotId || prev.slotId,
    originalFacultyId: prev.originalFacultyId || prev.facultyId,
    originalRoomId: prev.originalRoomId || prev.roomId,
    status: req.body.status || 'Changed',
    changeReason: req.body.changeReason || `Manual edit by ${req.user!.name}`,
    updatedAt: new Date().toISOString(),
  };

  const candidateList = db.timetable.map((e, i) => (i === idx ? updated : e));
  const validation = validateTimetable(db, candidateList);
  const entryErrors = validation.issues.filter((i) => i.severity === 'error' && i.entryIds.includes(updated.id));
  if (entryErrors.length > 0) {
    res.status(409).json({
      error: 'Edit rejected by clash validation engine.',
      issues: entryErrors,
    });
    return;
  }

  db.timetable[idx] = updated;
  const subj = db.subjects.find((s) => s.id === updated.subjectId);
  const oldFac = db.faculty.find((f) => f.id === prev.facultyId);
  const newFac = db.faculty.find((f) => f.id === updated.facultyId);
  const oldRoom = db.rooms.find((r) => r.id === prev.roomId);
  const newRoom = db.rooms.find((r) => r.id === updated.roomId);
  const cls = db.classes.find((c) => c.id === updated.classId);

  createNotification({
    title: `Schedule Updated: ${subj?.shortName || updated.subjectId} (${cls?.name || updated.classId})`,
    message: `Moved to ${updated.day} ${getSlotLabel(updated.slotId, updated.durationSlots)} in ${newRoom?.roomNumber || updated.roomId} with ${newFac?.shortName || updated.facultyId}.`,
    subjectName: subj?.name,
    originalFaculty: oldFac?.name,
    replacementFaculty: newFac?.name,
    originalRoom: oldRoom?.roomNumber,
    newRoom: newRoom?.roomNumber,
    originalTime: `${prev.day} ${getSlotLabel(prev.slotId, prev.durationSlots)}`,
    newTime: `${updated.day} ${getSlotLabel(updated.slotId, updated.durationSlots)}`,
    reason: updated.changeReason,
    targetClassIds: [updated.classId],
    targetFacultyIds: Array.from(new Set([prev.facultyId, updated.facultyId])),
  });

  saveDb(db);
  io.emit('timetable:updated', { action: 'update', entryId: updated.id });
  io.emit('notification:created', { scope: 'timetable' });
  res.json({ entry: updated, validation });
});

app.delete('/api/timetable/entries/:id', authGuard, requireRoles(MANAGER_ROLES), (req, res) => {
  const db = getDb();
  const existed = db.timetable.some((e) => e.id === req.params.id);
  if (!existed) {
    res.status(404).json({ error: 'Entry not found.' });
    return;
  }
  db.timetable = db.timetable.filter((e) => e.id !== req.params.id);
  saveDb(db);
  io.emit('timetable:updated', { action: 'delete', entryId: req.params.id });
  res.json({ ok: true });
});

// ==========================================
// AUTOMATIC TIMETABLE GENERATOR
// ==========================================

app.post('/api/timetable/generate', authGuard, requireRoles(MANAGER_ROLES), (req: AuthedRequest, res) => {
  const db = getDb();
  const scope = (req.body?.scope || 'Full College') as 'Full College' | 'Department' | 'Class';
  const scopeId = req.body?.scopeId as string | undefined;
  const generateAlternatives = Boolean(req.body?.alternatives);

  const strategies: Array<'balanced' | 'compact' | 'room-optimized'> = generateAlternatives
    ? ['balanced', 'compact', 'room-optimized']
    : [(req.body?.strategy || 'balanced') as 'balanced' | 'compact' | 'room-optimized'];

  const candidates: GeneratorCandidate[] = strategies.map((strategy, idx) =>
    generateTimetableVersion(db, {
      scope,
      scopeId,
      strategy,
      seedOffset: idx * 2 + (Number(req.body?.seedOffset) || 0),
      versionId: `DRAFT-${Date.now()}-${idx + 1}`,
    })
  );

  res.json({ candidates });
});

app.post('/api/timetable/publish', authGuard, requireRoles(MANAGER_ROLES), (req: AuthedRequest, res) => {
  const db = getDb();
  const { entries, label, reason } = req.body || {};
  if (!Array.isArray(entries) || entries.length === 0) {
    res.status(400).json({ error: 'Cannot publish an empty timetable.' });
    return;
  }

  const validation = validateTimetable(db, entries, { checkWeeklyRequirements: true });
  if (!validation.isValid) {
    res.status(409).json({
      error: `Cannot publish invalid timetable: ${validation.errorCount} conflict(s) detected by the independent validation engine.`,
      validation,
    });
    return;
  }

  // Archive old published version
  for (const v of db.versions) {
    if (v.status === 'Published') v.status = 'Archived';
  }

  const versionNum = `1.${db.versions.length}`;
  const newVersionId = `VER-${versionNum}`;
  const stampedEntries: TimetableEntry[] = entries.map((e: TimetableEntry) => ({
    ...e,
    versionId: newVersionId,
    updatedAt: new Date().toISOString(),
  }));

  const newVersion: TimetableVersion = {
    id: newVersionId,
    label: label || `v${versionNum} Approved Timetable`,
    createdAt: new Date().toISOString(),
    createdBy: req.user!.name,
    reason: reason || 'Generated and approved by administrator.',
    status: 'Published',
    entriesCount: stampedEntries.length,
    snapshot: stampedEntries.map((e) => ({ ...e })),
    changesSummary: [
      `Published ${stampedEntries.length} validated sessions`,
      `0 hard conflicts · ${validation.warningCount} warning(s)`,
    ],
    validationReport: validation,
  };

  db.versions.unshift(newVersion);
  db.timetable = stampedEntries;
  db.settings.activeVersionId = newVersionId;

  createNotification({
    title: `New Timetable Published: ${newVersion.label}`,
    message: `Approved by ${req.user!.name}. ${stampedEntries.length} scheduled sessions are now live across all portals.`,
    reason: newVersion.reason,
    targetClassIds: db.classes.map((c) => c.id),
    targetFacultyIds: db.faculty.map((f) => f.id),
  });

  saveDb(db);
  io.emit('timetable:updated', { action: 'publish', versionId: newVersionId });
  io.emit('notification:created', { scope: 'publish' });
  res.json({ version: { ...newVersion, snapshot: [] }, validation });
});

app.get('/api/versions/:id', authGuard, requireRoles(ADMIN_ROLES), (req, res) => {
  const db = getDb();
  const ver = db.versions.find((v) => v.id === req.params.id);
  if (!ver) {
    res.status(404).json({ error: 'Version not found.' });
    return;
  }
  res.json(ver);
});

app.post('/api/versions/:id/restore', authGuard, requireRoles(MANAGER_ROLES), (req: AuthedRequest, res) => {
  const db = getDb();
  const ver = db.versions.find((v) => v.id === req.params.id);
  if (!ver) {
    res.status(404).json({ error: 'Timetable version not found.' });
    return;
  }
  const validation = validateTimetable(db, ver.snapshot, { checkWeeklyRequirements: true });
  if (!validation.isValid) {
    res.status(409).json({
      error: `Restoring ${ver.label} produces ${validation.errorCount} conflict(s) against current room/faculty state.`,
      validation,
    });
    return;
  }
  for (const v of db.versions) v.status = v.id === ver.id ? 'Published' : 'Archived';
  db.timetable = ver.snapshot.map((e) => ({ ...e }));
  db.settings.activeVersionId = ver.id;

  createNotification({
    title: `Timetable Rolled Back to ${ver.label}`,
    message: `Restored by ${req.user!.name}. All portals updated to the verified snapshot.`,
    reason: 'Version rollback',
    targetClassIds: db.classes.map((c) => c.id),
    targetFacultyIds: db.faculty.map((f) => f.id),
  });

  saveDb(db);
  io.emit('timetable:updated', { action: 'restore', versionId: ver.id });
  res.json({ ok: true, versionId: ver.id });
});

// ==========================================
// DISRUPTIONS, RESCUE ENGINE & WHAT-IF SIM
// ==========================================

app.post('/api/rescue/simulate', authGuard, requireRoles([...ADMIN_ROLES, 'FACULTY']), (req: AuthedRequest, res) => {
  const db = getDb();
  const result = buildRescuePlan(db, {
    ...req.body,
    reportedBy: req.user!.name,
    simulateOnly: true,
  });
  res.json(result);
});

app.post('/api/disruptions', authGuard, requireRoles([...ADMIN_ROLES, 'FACULTY']), (req: AuthedRequest, res) => {
  const db = getDb();
  const result = buildRescuePlan(db, {
    ...req.body,
    reportedBy: req.user!.name,
  });
  db.disruptions.unshift(result.disruption);
  saveDb(db);
  io.emit('disruption:updated', { action: 'create', id: result.disruption.id });
  res.status(201).json(result);
});

app.post('/api/disruptions/:id/approve', authGuard, requireRoles(MANAGER_ROLES), (req: AuthedRequest, res) => {
  const db = getDb();
  const idx = db.disruptions.findIndex((d) => d.id === req.params.id);
  if (idx < 0) {
    res.status(404).json({ error: 'Disruption not found.' });
    return;
  }
  const dis = db.disruptions[idx];
  const selectedIds: string[] = Array.isArray(req.body?.selectedActionIds)
    ? req.body.selectedActionIds
    : dis.selectedActionIds;

  // Build candidate timetable to validate deterministically before committing!
  const nextTimetable = db.timetable.map((e) => ({ ...e }));
  const appliedSummaries: string[] = [];
  const affectedClasses = new Set<string>();
  const affectedFaculty = new Set<string>(dis.affectedFacultyIds);

  const actionsToApply = dis.proposedActions.filter((a) => selectedIds.includes(a.id));

  for (const act of actionsToApply) {
    const tIdx = nextTimetable.findIndex((e) => e.id === act.entryId);
    if (tIdx < 0) continue;
    const orig = nextTimetable[tIdx];
    affectedClasses.add(orig.classId);
    affectedFaculty.add(orig.facultyId);
    affectedFaculty.add(act.after.facultyId);

    if (act.actionType === 'CONTINUE_WITH_REDUCED_CAPACITY') {
      appliedSummaries.push(`${act.before.subjectName} (${act.before.className}) continues in ${act.after.roomNumber}`);
      continue;
    }

    nextTimetable[tIdx] = {
      ...orig,
      day: act.after.day,
      slotId: act.after.slotId,
      facultyId: act.after.facultyId,
      roomId: act.after.roomId,
      originalDay: orig.originalDay || orig.day,
      originalSlotId: orig.originalSlotId || orig.slotId,
      originalFacultyId: orig.originalFacultyId || orig.facultyId,
      originalRoomId: orig.originalRoomId || orig.roomId,
      status:
        act.actionType === 'SUBSTITUTE_FACULTY'
          ? 'Substituted'
          : act.actionType === 'RELOCATE_ROOM'
            ? 'Relocated'
            : act.actionType === 'CANCEL_LECTURE'
              ? 'Cancelled'
              : 'Changed',
      changeReason: dis.title,
      updatedAt: new Date().toISOString(),
    };
    appliedSummaries.push(act.title);
  }

  // Independent validation gate
  const validation = validateTimetable(db, nextTimetable);
  const relevantIds = new Set(actionsToApply.map((a) => a.entryId));
  const blockingErrors = validation.issues.filter(
    (i) => i.severity === 'error' && i.entryIds.some((id) => relevantIds.has(id))
  );

  // Allow faculty absence / room closure warning only if that action didn't resolve the exact disruption error
  const hardClashErrors = blockingErrors.filter((e) =>
    ['Teacher Clash', 'Class Clash', 'Room Clash', 'Capacity', 'Room Type'].includes(e.category)
  );
  if (hardClashErrors.length > 0) {
    res.status(409).json({
      error: `Approval blocked by clash validator (${hardClashErrors.length} conflict(s)).`,
      issues: hardClashErrors,
    });
    return;
  }

  // Commit central database update
  db.timetable = nextTimetable;
  dis.status = 'Approved';
  dis.selectedActionIds = selectedIds;
  dis.resolvedAt = new Date().toISOString();
  dis.resolutionMinutes = Math.max(
    1,
    Math.round((new Date(dis.resolvedAt).getTime() - new Date(dis.reportedAt).getTime()) / 60000)
  );

  // Update substitute history & leave history
  for (const act of actionsToApply) {
    if (act.actionType === 'SUBSTITUTE_FACULTY') {
      const subFac = db.faculty.find((f) => f.id === act.after.facultyId);
      const origEntry = db.timetable.find((e) => e.id === act.entryId);
      if (subFac && origEntry) {
        subFac.substituteHistory.unshift({
          id: `SH-${Date.now()}-${Math.floor(Math.random() * 100)}`,
          date: dis.targetDate || new Date().toISOString().slice(0, 10),
          subjectId: origEntry.subjectId,
          classId: origEntry.classId,
          slotId: origEntry.slotId,
          originalFacultyId: act.before.facultyId,
        });
      }
    }
  }

  // Update matching leave requests if any
  for (const lv of db.leaveRequests) {
    if (lv.disruptionId === dis.id) {
      lv.status = 'Approved';
      lv.reviewedBy = req.user!.name;
    }
  }

  // Save timetable version snapshot
  const newVerNum = `1.${db.versions.length}`;
  const newVerId = `VER-${newVerNum}`;
  for (const v of db.versions) {
    if (v.status === 'Published') v.status = 'Archived';
  }
  const newVer: TimetableVersion = {
    id: newVerId,
    label: `v${newVerNum} Rescue Update`,
    createdAt: new Date().toISOString(),
    createdBy: req.user!.name,
    reason: dis.title,
    status: 'Published',
    entriesCount: db.timetable.length,
    snapshot: db.timetable.map((e) => ({ ...e })),
    changesSummary: appliedSummaries.length > 0 ? appliedSummaries : [dis.title],
    validationReport: validation,
  };
  db.versions.unshift(newVer);
  db.settings.activeVersionId = newVerId;

  // Send targeted notifications ONLY to affected students & faculty
  const sentNotifs: NotificationRecord[] = [];
  for (const act of actionsToApply) {
    const entry = db.timetable.find((e) => e.id === act.entryId);
    const n = createNotification({
      title: `Approved Update: ${act.before.subjectName} (${act.before.className})`,
      message: act.description,
      subjectName: act.before.subjectName,
      originalFaculty: act.before.facultyName,
      replacementFaculty: act.after.facultyName,
      originalRoom: act.before.roomNumber,
      newRoom: act.after.roomNumber,
      originalTime: `${act.before.day} ${act.before.slotLabel}`,
      newTime: `${act.after.day} ${act.after.slotLabel}`,
      reason: dis.title,
      implementationDate: dis.targetDate || new Date().toISOString().slice(0, 10),
      targetClassIds: entry ? [entry.classId] : Array.from(affectedClasses),
      targetFacultyIds: Array.from(new Set([act.before.facultyId, act.after.facultyId])),
      relatedDisruptionId: dis.id,
    });
    sentNotifs.push(n);
  }

  saveDb(db);
  io.emit('timetable:updated', { action: 'rescue_approved', disruptionId: dis.id });
  io.emit('disruption:updated', { action: 'approved', id: dis.id });
  io.emit('notification:created', { count: sentNotifs.length });

  res.json({ disruption: dis, version: { ...newVer, snapshot: [] }, notificationsSent: sentNotifs.length, validation });
});

app.post('/api/disruptions/:id/reject', authGuard, requireRoles(MANAGER_ROLES), (req: AuthedRequest, res) => {
  const db = getDb();
  const dis = db.disruptions.find((d) => d.id === req.params.id);
  if (!dis) {
    res.status(404).json({ error: 'Disruption not found.' });
    return;
  }
  dis.status = 'Rejected';
  for (const lv of db.leaveRequests) {
    if (lv.disruptionId === dis.id) {
      lv.status = 'Rejected';
      lv.reviewedBy = req.user!.name;
    }
  }
  saveDb(db);
  io.emit('disruption:updated', { action: 'rejected', id: dis.id });
  res.json({ disruption: dis });
});

// ==========================================
// AI RESCUE ASSISTANT (GEMINI SERVER-SIDE)
// ==========================================

app.post('/api/ai/rescue', authGuard, requireRoles([...ADMIN_ROLES, 'FACULTY']), async (req: AuthedRequest, res) => {
  const { message } = req.body || {};
  if (!message || String(message).trim().length === 0) {
    res.status(400).json({ error: 'Please enter a disruption or rescheduling request.' });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets to enable natural-language parsing, or use the manual disruption form.',
    });
    return;
  }

  const db = getDb();
  const todayDay = getCurrentDayOfWeek();
  const tomorrowIdx = (DAYS_OF_WEEK.indexOf(todayDay) + 1) % DAYS_OF_WEEK.length;
  const tomorrowDay = DAYS_OF_WEEK[tomorrowIdx];

  const groundedContext = {
    todayDay,
    tomorrowDay,
    workingDays: db.settings.workingDays,
    timeSlots: TEACHING_SLOTS.map((s) => ({ id: s.id, label: s.label, start: s.start })),
    faculty: db.faculty.map((f) => ({ id: f.id, name: f.name, shortName: f.shortName, dept: f.departmentId })),
    classes: db.classes.map((c) => ({ id: c.id, name: c.name, division: c.division })),
    subjects: db.subjects.map((s) => ({ id: s.id, name: s.name, shortName: s.shortName, type: s.type })),
    rooms: db.rooms.map((r) => ({ id: r.id, roomNumber: r.roomNumber, name: r.name, type: r.type, totalComputers: r.totalComputers })),
  };

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: `You are ClassRescue's grounded natural-language disruption parser for a college timetable system.
You understand English, Hindi, and Marathi requests fluently.
STRICT RULES:
1. NEVER invent faculty IDs, room IDs, class IDs, subject IDs, or timetable entries. ONLY pick exact IDs from the provided college context JSON.
2. If critical information is missing or ambiguous (for example, "two teachers are absent" without naming them, or "shift a lecture" without specifying which class/subject), set needsClarification to true and ask a concise, helpful clarification question in the SAME language the user used (English, Hindi, or Marathi).
3. Resolve relative time words using todayDay="${todayDay}" and tomorrowDay="${tomorrowDay}". Map times like "after 11 AM" to afterSlotId="P3" (11:15-12:15), "after 1 PM" to "P5", "morning" to "P1".
4. For computer fault reports like "PC number 4 in Lab 1 is not working", set disruptionType="Computer Failure", include lab ID in roomIds, set pcNumber=4.
5. For "Only 20 computers are working in Lab 1", set disruptionType="Computer Failure", reportedWorkingPcs=20, and include the lab ID in roomIds.
6. Reply field assistantMessage must be in the user's language, clear, concise, and professional.`,
      input: JSON.stringify({
        userRequest: String(message).trim(),
        collegeContext: groundedContext,
      }),
      generation_config: { thinking_level: 'low' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            language: { type: 'string' },
            needsClarification: { type: 'boolean' },
            clarificationQuestion: { type: 'string' },
            assistantMessage: { type: 'string' },
            disruptionType: {
              type: 'string',
              enum: [
                'Faculty Absence',
                'Partial Absence',
                'Room Closure',
                'Lab Closure',
                'Computer Failure',
                'Equipment Failure',
                'Network / Power',
                'College Event',
                'Lecture Shift',
              ],
            },
            title: { type: 'string' },
            targetDay: {
              type: 'string',
              enum: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
            },
            afterSlotId: { type: 'string' },
            facultyIds: { type: 'array', items: { type: 'string' } },
            roomIds: { type: 'array', items: { type: 'string' } },
            classIds: { type: 'array', items: { type: 'string' } },
            subjectIds: { type: 'array', items: { type: 'string' } },
            pcNumber: { type: 'integer' },
            reportedWorkingPcs: { type: 'integer' },
          },
          required: ['language', 'needsClarification', 'assistantMessage', 'disruptionType', 'title', 'targetDay'],
        },
      },
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      res.status(502).json({ error: 'Gemini returned an empty response. Please try rephrasing your request.' });
      return;
    }

    const parsed = JSON.parse(rawText);

    if (parsed.needsClarification) {
      res.json({
        needsClarification: true,
        language: parsed.language || 'English',
        assistantMessage: parsed.clarificationQuestion || parsed.assistantMessage,
        disruption: null,
      });
      return;
    }

    // Validate IDs strictly against central DB (never trust hallucinated IDs)
    const validFacIds = (Array.isArray(parsed.facultyIds) ? parsed.facultyIds : []).filter((id: string) =>
      db.faculty.some((f) => f.id === id)
    );
    const validRoomIds = (Array.isArray(parsed.roomIds) ? parsed.roomIds : []).filter((id: string) =>
      db.rooms.some((r) => r.id === id)
    );
    const validClassIds = (Array.isArray(parsed.classIds) ? parsed.classIds : []).filter((id: string) =>
      db.classes.some((c) => c.id === id)
    );
    const validSubjectIds = (Array.isArray(parsed.subjectIds) ? parsed.subjectIds : []).filter((id: string) =>
      db.subjects.some((s) => s.id === id)
    );

    const matchedComputerIds: string[] = [];
    if (parsed.pcNumber && validRoomIds.length > 0) {
      const targetPc = db.computers.find(
        (c) => validRoomIds.includes(c.labId) && c.numericOrder === Number(parsed.pcNumber)
      );
      if (targetPc) matchedComputerIds.push(targetPc.id);
    }

    // Run deterministic emergency rescheduling engine & independent clash validator!
    const plan = buildRescuePlan(db, {
      type: parsed.disruptionType as Disruption['type'],
      title: parsed.title || String(message).trim().slice(0, 64),
      description: String(message).trim(),
      reportedBy: req.user!.name,
      targetDay: (DAYS_OF_WEEK.includes(parsed.targetDay) ? parsed.targetDay : tomorrowDay) as DayOfWeek,
      afterSlotId: parsed.afterSlotId && TEACHING_SLOTS.some((s) => s.id === parsed.afterSlotId) ? parsed.afterSlotId : undefined,
      facultyIds: validFacIds,
      roomIds: validRoomIds,
      computerIds: matchedComputerIds,
      classIds: validClassIds,
      subjectIds: validSubjectIds,
      reportedWorkingPcs: typeof parsed.reportedWorkingPcs === 'number' ? parsed.reportedWorkingPcs : undefined,
      language: parsed.language || 'English',
      aiSummary: parsed.assistantMessage,
    });

    // Save as pending proposal — NEVER auto-publish or modify live timetable without coordinator approval!
    db.disruptions.unshift(plan.disruption);
    saveDb(db);
    io.emit('disruption:updated', { action: 'create', id: plan.disruption.id });

    res.json({
      needsClarification: false,
      language: parsed.language || 'English',
      assistantMessage: `${parsed.assistantMessage}\n\n${plan.explanation}`,
      parsedEntities: {
        faculty: validFacIds.map((id: string) => db.faculty.find((f) => f.id === id)?.name).filter(Boolean),
        rooms: validRoomIds.map((id: string) => db.rooms.find((r) => r.id === id)?.roomNumber).filter(Boolean),
        computers: matchedComputerIds.map((id) => db.computers.find((c) => c.id === id)?.pcNumber).filter(Boolean),
        classes: validClassIds.map((id: string) => db.classes.find((c) => c.id === id)?.name).filter(Boolean),
        subjects: validSubjectIds.map((id: string) => db.subjects.find((s) => s.id === id)?.shortName).filter(Boolean),
      },
      disruption: plan.disruption,
      substituteRecommendations: plan.substituteRecommendations,
    });
  } catch (err: unknown) {
    const errMsg = err instanceof Error ? err.message : 'Unexpected Gemini API error';
    console.error('[ClassRescue AI Rescue Error]:', errMsg);
    if (errMsg.includes('API_KEY_INVALID') || errMsg.includes('PERMISSION_DENIED') || errMsg.includes('403')) {
      res.status(403).json({ error: 'Gemini API key is invalid or unauthorized. Please check Settings > Secrets.' });
      return;
    }
    if (errMsg.includes('RESOURCE_EXHAUSTED') || errMsg.includes('429')) {
      res.status(429).json({ error: 'Gemini API quota reached. Please retry shortly or check Settings > Secrets.' });
      return;
    }
    res.status(502).json({ error: `AI Rescue failed: ${errMsg}` });
  }
});

// ==========================================
// LEAVE REQUESTS, NOTIFICATIONS, CALENDAR
// ==========================================

app.post('/api/leave-requests', authGuard, requireRoles([...ADMIN_ROLES, 'FACULTY']), (req: AuthedRequest, res) => {
  const db = getDb();
  const facultyId = req.body.facultyId || req.user!.facultyId;
  if (!facultyId) {
    res.status(400).json({ error: 'Faculty member must be specified.' });
    return;
  }
  const fac = db.faculty.find((f) => f.id === facultyId);
  const day = (DAYS_OF_WEEK.includes(req.body.day) ? req.body.day : 'Tuesday') as DayOfWeek;
  const type = req.body.type === 'Partial Day' ? ('Partial Day' as const) : ('Full Day' as const);

  // Automatically analyze disruption impact for coordinator review
  const rescue = buildRescuePlan(db, {
    type: type === 'Partial Day' ? 'Partial Absence' : 'Faculty Absence',
    title: `${fac?.shortName || facultyId} ${type === 'Partial Day' ? 'partial leave' : 'leave'} on ${day}`,
    description: req.body.reason || 'Faculty leave request',
    reportedBy: req.user!.name,
    targetDay: day,
    targetDate: req.body.date,
    afterSlotId: type === 'Partial Day' ? req.body.fromSlotId || 'P3' : undefined,
    facultyIds: [facultyId],
  });

  const lv = {
    id: `LV-${Date.now()}`,
    facultyId,
    date: req.body.date || new Date().toISOString().slice(0, 10),
    day,
    type,
    fromSlotId: req.body.fromSlotId,
    reason: String(req.body.reason || 'Personal work').trim(),
    status: 'Pending' as const,
    submittedAt: new Date().toISOString(),
    disruptionId: rescue.disruption.id,
  };
  db.leaveRequests.unshift(lv);
  db.disruptions.unshift(rescue.disruption);
  saveDb(db);
  io.emit('disruption:updated', { action: 'create', id: rescue.disruption.id });
  res.status(201).json({ leaveRequest: lv, disruption: rescue.disruption });
});

app.post('/api/notifications/:id/read', authGuard, (req: AuthedRequest, res) => {
  const db = getDb();
  const n = db.notifications.find((x) => x.id === req.params.id);
  if (n && !n.readByUserIds.includes(req.user!.id)) {
    n.readByUserIds.push(req.user!.id);
    saveDb(db);
  }
  res.json({ ok: true });
});

app.post('/api/notifications/read-all', authGuard, (req: AuthedRequest, res) => {
  const db = getDb();
  for (const n of db.notifications) {
    if (!n.readByUserIds.includes(req.user!.id)) {
      n.readByUserIds.push(req.user!.id);
    }
  }
  saveDb(db);
  res.json({ ok: true });
});

app.post('/api/academic-events', authGuard, requireRoles(ADMIN_ROLES), (req, res) => {
  const { title, type, startDate, endDate, departmentId, description, isNonWorking } = req.body || {};
  if (!title || !startDate) {
    res.status(400).json({ error: 'Event title and start date are required.' });
    return;
  }
  const db = getDb();
  const ev = {
    id: `EV-${Date.now()}`,
    title: String(title).trim(),
    type: type || 'College Event',
    startDate,
    endDate: endDate || startDate,
    departmentId: departmentId || undefined,
    description: String(description || '').trim(),
    isNonWorking: Boolean(isNonWorking),
  };
  db.academicEvents.push(ev);
  saveDb(db);
  io.emit('data:synced', { scope: 'calendar' });
  res.status(201).json(ev);
});

app.delete('/api/academic-events/:id', authGuard, requireRoles(MANAGER_ROLES), (req, res) => {
  const db = getDb();
  db.academicEvents = db.academicEvents.filter((e) => e.id !== req.params.id);
  saveDb(db);
  io.emit('data:synced', { scope: 'calendar' });
  res.json({ ok: true });
});

// Add user account management for Super Admin
app.get('/api/users', authGuard, requireRoles(['SUPER_ADMIN', 'COLLEGE_ADMIN']), (_req, res) => {
  const db = getDb();
  res.json({ users: db.users.map(sanitizeUser) });
});

app.post('/api/users', authGuard, requireRoles(['SUPER_ADMIN', 'COLLEGE_ADMIN']), (req, res) => {
  const { name, email, role, password, designation, departmentId, facultyId, classId } = req.body || {};
  if (!name || !email || !role || !password) {
    res.status(400).json({ error: 'Name, email, role, and password are required.' });
    return;
  }
  const db = getDb();
  if (db.users.some((u) => u.email.toLowerCase() === String(email).toLowerCase())) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }
  const pw = hashPassword(String(password));
  const newUser = {
    id: `USR-${Date.now()}`,
    name: String(name).trim(),
    email: String(email).trim().toLowerCase(),
    role,
    designation: designation || role,
    departmentId,
    facultyId,
    classId,
    passwordHash: pw.hash,
    passwordSalt: pw.salt,
  };
  db.users.push(newUser);
  saveDb(db);
  res.status(201).json(sanitizeUser(newUser));
});

// ==========================================
// VITE DEV MIDDLEWARE / PRODUCTION STATIC
// ==========================================

async function startServer() {
  // Ensure database is initialized on boot
  getDb();

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        next();
      }
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[ClassRescue] Server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('[ClassRescue] Failed to start server:', err);
  process.exit(1);
});
