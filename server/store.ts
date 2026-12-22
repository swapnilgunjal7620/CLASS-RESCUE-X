import fs from 'fs';
import path from 'path';
import { DatabaseState, DashboardSummary, DayOfWeek, DAYS_OF_WEEK, TEACHING_SLOTS } from '../src/types/classrescue.ts';
import { buildSeedDatabase } from './seed.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'classrescue-db.json');

let memoryState: DatabaseState | null = null;

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function getDb(): DatabaseState {
  if (memoryState) return memoryState;
  ensureDir();
  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(raw) as DatabaseState;
      if (parsed && parsed.settings && Array.isArray(parsed.departments)) {
        // Keep integration flags live from environment
        parsed.settings.demoMode = !process.env.MONGODB_URI;
        parsed.settings.emailEnabled = Boolean(process.env.SMTP_HOST && process.env.SMTP_USER);
        parsed.settings.smsEnabled = Boolean(process.env.TWILIO_ACCOUNT_SID);
        parsed.settings.whatsappEnabled = Boolean(process.env.WHATSAPP_BUSINESS_TOKEN);
        parsed.settings.pushEnabled = Boolean(process.env.PUSH_FCM_SERVER_KEY);
        memoryState = parsed;
        return memoryState;
      }
    } catch (err) {
      console.error('[ClassRescue Store] Failed to parse db file, reseeding:', err);
    }
  }
  memoryState = buildSeedDatabase();
  saveDb(memoryState);
  return memoryState;
}

export function saveDb(state: DatabaseState): void {
  memoryState = state;
  ensureDir();
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
}

export function resetDbToSeed(): DatabaseState {
  const seeded = buildSeedDatabase();
  saveDb(seeded);
  return seeded;
}

export function getCurrentDayOfWeek(): DayOfWeek {
  const jsDay = new Date().getDay(); // 0=Sun..6=Sat
  if (jsDay === 0) return 'Monday';
  return DAYS_OF_WEEK[jsDay - 1] || 'Monday';
}

export function computeDashboardSummary(state: DatabaseState): DashboardSummary {
  const todayDay = getCurrentDayOfWeek();
  const activeVersion = state.versions.find((v) => v.id === state.settings.activeVersionId);
  const classrooms = state.rooms.filter((r) => r.type === 'Classroom' || r.type === 'Seminar Hall');
  const labs = state.rooms.filter((r) => r.type === 'Laboratory');
  const totalSlotsPerWeek = Math.max(1, state.settings.workingDays.length * TEACHING_SLOTS.length);

  const usedClassroomHours = state.timetable
    .filter((e) => e.type === 'Theory' && e.status !== 'Cancelled')
    .reduce((acc, e) => acc + e.durationSlots, 0);
  const usedLabHours = state.timetable
    .filter((e) => e.type === 'Practical' && e.status !== 'Cancelled')
    .reduce((acc, e) => acc + e.durationSlots, 0);

  return {
    totalStudents: state.classes.reduce((acc, c) => acc + c.studentCount, 0),
    totalFaculty: state.faculty.length,
    totalDepartments: state.departments.length,
    totalClasses: state.classes.length,
    totalClassrooms: classrooms.length,
    totalLabs: labs.length,
    activeTimetableLabel: activeVersion?.label || state.settings.activeVersionId,
    todayDay,
    todaysLectures: state.timetable.filter((e) => e.day === todayDay && e.status !== 'Cancelled').length,
    facultyUnavailable: state.faculty.filter((f) => f.status === 'On Leave' || f.status === 'Partial Leave').length,
    activeDisruptions: state.disruptions.filter((d) => d.status === 'Pending Review' || d.status === 'Proposed').length,
    pendingApprovals:
      state.disruptions.filter((d) => d.status === 'Proposed' || d.status === 'Pending Review').length +
      state.leaveRequests.filter((l) => l.status === 'Pending').length,
    availableClassrooms: classrooms.filter((r) => r.status === 'Available').length,
    workingComputers: state.computers.filter((c) => c.status === 'Working').length,
    faultyComputers: state.computers.filter((c) => c.status !== 'Working').length,
    pendingMaintenance: state.maintenanceRequests.filter((m) => m.status !== 'Resolved').length,
    roomUtilizationPct: classrooms.length > 0 ? Math.min(100, Math.round((usedClassroomHours / (classrooms.length * totalSlotsPerWeek)) * 100)) : 0,
    labUtilizationPct: labs.length > 0 ? Math.min(100, Math.round((usedLabHours / (labs.length * totalSlotsPerWeek)) * 100)) : 0,
  };
}
