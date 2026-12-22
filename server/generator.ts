import {
  AcademicClass,
  DatabaseState,
  DayOfWeek,
  GeneratorCandidate,
  TEACHING_SLOTS,
  TimetableEntry,
} from '../src/types/classrescue.ts';
import { expandSlotIds, validateTimetable } from './validator.ts';

interface GeneratorOptions {
  scope: 'Full College' | 'Department' | 'Class';
  scopeId?: string;
  versionId?: string;
  strategy?: 'balanced' | 'compact' | 'room-optimized';
  seedOffset?: number;
}

function rotated<T>(arr: T[], offset: number): T[] {
  if (arr.length === 0) return arr;
  const k = ((offset % arr.length) + arr.length) % arr.length;
  return [...arr.slice(k), ...arr.slice(0, k)];
}

export function generateTimetableVersion(
  state: Pick<
    DatabaseState,
    'classes' | 'subjects' | 'faculty' | 'rooms' | 'computers' | 'equipment' | 'settings' | 'timetable'
  >,
  opts: GeneratorOptions
): GeneratorCandidate {
  const versionId = opts.versionId || `GEN-${Date.now()}`;
  const strategy = opts.strategy || 'balanced';
  const offset = opts.seedOffset || 0;
  const days: DayOfWeek[] = state.settings.workingDays.length > 0
    ? state.settings.workingDays
    : ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  const targetClasses: AcademicClass[] = state.classes.filter((cls) => {
    if (opts.scope === 'Department' && opts.scopeId) return cls.departmentId === opts.scopeId;
    if (opts.scope === 'Class' && opts.scopeId) return cls.id === opts.scopeId;
    return true;
  });

  const targetClassIds = new Set(targetClasses.map((c) => c.id));
  // Preserve entries outside the generation scope
  const entries: TimetableEntry[] =
    opts.scope === 'Full College'
      ? []
      : state.timetable
          .filter((e) => !targetClassIds.has(e.classId))
          .map((e) => ({ ...e, versionId }));

  const facultyMap = new Map(state.faculty.map((f) => [f.id, f]));
  const subjectMap = new Map(state.subjects.map((s) => [s.id, s]));

  // Occupancy maps: `${id}|${day}|${slotId}`
  const facBusy = new Set<string>();
  const clsBusy = new Set<string>();
  const roomBusy = new Set<string>();
  const facWeeklyLoad = new Map<string, number>();
  const facDailyLoad = new Map<string, number>();
  const classDaySubject = new Map<string, number>();
  const classDaySlotUsed = new Map<string, number[]>();

  const markBusy = (entry: TimetableEntry) => {
    const slots = expandSlotIds(entry.slotId, entry.durationSlots);
    for (const sId of slots) {
      facBusy.add(`${entry.facultyId}|${entry.day}|${sId}`);
      clsBusy.add(`${entry.classId}|${entry.day}|${sId}`);
      roomBusy.add(`${entry.roomId}|${entry.day}|${sId}`);
      const sIdx = TEACHING_SLOTS.findIndex((t) => t.id === sId);
      const cdKey = `${entry.classId}|${entry.day}`;
      const list = classDaySlotUsed.get(cdKey) || [];
      if (sIdx >= 0) list.push(sIdx);
      classDaySlotUsed.set(cdKey, list);
    }
    facWeeklyLoad.set(entry.facultyId, (facWeeklyLoad.get(entry.facultyId) || 0) + entry.durationSlots);
    facDailyLoad.set(`${entry.facultyId}|${entry.day}`, (facDailyLoad.get(`${entry.facultyId}|${entry.day}`) || 0) + entry.durationSlots);
    const cdsKey = `${entry.classId}|${entry.day}|${entry.subjectId}`;
    classDaySubject.set(cdsKey, (classDaySubject.get(cdsKey) || 0) + 1);
  };

  for (const existing of entries) markBusy(existing);

  const workingPcByLab = new Map<string, number>();
  for (const room of state.rooms) {
    if (room.type === 'Laboratory') {
      const pcs = state.computers.filter((pc) => pc.labId === room.id);
      workingPcByLab.set(room.id, pcs.length > 0 ? pcs.filter((p) => p.status === 'Working').length : room.totalComputers);
    }
  }

  interface Task {
    classObj: AcademicClass;
    subjectId: string;
    durationSlots: number;
    type: 'Theory' | 'Practical';
    priority: number;
  }

  const tasks: Task[] = [];
  let requiredCount = 0;

  for (const cls of targetClasses) {
    for (const subjId of cls.subjectIds) {
      const subj = subjectMap.get(subjId);
      if (!subj) continue;
      requiredCount += subj.weeklyLectures;
      if (subj.type === 'Practical') {
        const sessions = Math.max(1, Math.floor(subj.weeklyLectures / Math.max(1, subj.durationSlots)));
        for (let i = 0; i < sessions; i++) {
          tasks.push({
            classObj: cls,
            subjectId: subj.id,
            durationSlots: subj.durationSlots || 2,
            type: 'Practical',
            priority: 100 - subj.qualifiedFacultyIds.length * 5,
          });
        }
      } else {
        for (let i = 0; i < subj.weeklyLectures; i++) {
          tasks.push({
            classObj: cls,
            subjectId: subj.id,
            durationSlots: 1,
            type: 'Theory',
            priority: 50 - subj.qualifiedFacultyIds.length * 3,
          });
        }
      }
    }
  }

  // Schedule practicals & constrained subjects first
  tasks.sort((a, b) => b.priority - a.priority || b.durationSlots - a.durationSlots);

  let entrySeq = 1;

  for (const task of tasks) {
    const subj = subjectMap.get(task.subjectId);
    if (!subj) continue;
    const cls = task.classObj;

    const candidateFaculty = state.faculty.filter(
      (f) => f.qualifiedSubjectIds.includes(subj.id) || subj.qualifiedFacultyIds.includes(f.id)
    );
    const candidateRooms = state.rooms.filter((r) => {
      if (r.status === 'Closed' || r.status === 'Maintenance') return false;
      if (task.type === 'Practical') {
        if (r.type !== 'Laboratory') return false;
        const working = workingPcByLab.get(r.id) ?? 0;
        if (subj.minWorkingComputers > 0 && working < subj.minWorkingComputers) return false;
        return true;
      }
      return (r.type === 'Classroom' || r.type === 'Seminar Hall') && r.capacity >= cls.studentCount;
    });

    if (candidateFaculty.length === 0 || candidateRooms.length === 0) continue;

    let bestChoice: {
      day: DayOfWeek;
      slotId: string;
      facultyId: string;
      roomId: string;
      score: number;
    } | null = null;

    const orderedDays = rotated(days, offset + entrySeq % days.length);
    const maxSlotStart = TEACHING_SLOTS.length - task.durationSlots;

    // For practicals, avoid spanning across lunch break (P4->P5) or short break awkwardly when possible
    const validStartIndices: number[] = [];
    for (let i = 0; i <= maxSlotStart; i++) {
      // Prevent practical starting at P4 (12:15) spanning lunch break into P5 (14:00)
      if (task.durationSlots === 2 && (TEACHING_SLOTS[i].id === 'P4' || TEACHING_SLOTS[i].id === 'P2')) {
        continue;
      }
      validStartIndices.push(i);
    }
    const slotOrder =
      strategy === 'compact'
        ? validStartIndices
        : rotated(validStartIndices, task.type === 'Practical' ? 3 : offset % Math.max(1, validStartIndices.length));

    for (const day of orderedDays) {
      for (const sIdx of slotOrder) {
        const slot = TEACHING_SLOTS[sIdx];
        const neededSlots = expandSlotIds(slot.id, task.durationSlots);

        // Class free?
        if (neededSlots.some((sId) => clsBusy.has(`${cls.id}|${day}|${sId}`))) continue;

        // Avoid repeating same subject on same day
        const sameDayCount = classDaySubject.get(`${cls.id}|${day}|${subj.id}`) || 0;
        if (sameDayCount > 0 && strategy !== 'compact') {
          // soft penalty only if we still have alternatives
        }

        // Find best available faculty
        let pickedFac = '';
        let bestFacScore = -9999;
        for (const fac of candidateFaculty) {
          if (fac.unavailableDays.includes(day)) continue;
          if (neededSlots.some((sId) => fac.unavailableSlotIds.some((u) => u.day === day && u.slotId === sId))) continue;
          if (neededSlots.some((sId) => facBusy.has(`${fac.id}|${day}|${sId}`))) continue;
          const weekly = facWeeklyLoad.get(fac.id) || 0;
          const daily = facDailyLoad.get(`${fac.id}|${day}`) || 0;
          if (weekly + task.durationSlots > fac.maxWeeklyHours) continue;
          if (daily + task.durationSlots > fac.maxDailyHours) continue;

          const fScore =
            (fac.maxWeeklyHours - weekly) * 4 +
            (fac.maxDailyHours - daily) * 3 +
            (fac.preferredSlotIds.includes(slot.id) ? 6 : 0) +
            (fac.departmentId === cls.departmentId ? 4 : 0);
          if (fScore > bestFacScore) {
            bestFacScore = fScore;
            pickedFac = fac.id;
          }
        }
        if (!pickedFac) continue;

        // Find best available room
        let pickedRoom = '';
        let bestRoomScore = -9999;
        for (const room of candidateRooms) {
          if (neededSlots.some((sId) => roomBusy.has(`${room.id}|${day}|${sId}`))) continue;
          let rScore = 0;
          if (cls.defaultRoomId === room.id && task.type === 'Theory') rScore += 25;
          if (room.departmentId === cls.departmentId) rScore += 10;
          if (strategy === 'room-optimized') {
            rScore += Math.max(0, 100 - Math.abs(room.capacity - cls.studentCount));
          } else {
            rScore += Math.max(0, 40 - Math.abs(room.capacity - cls.studentCount) * 0.5);
          }
          if (task.type === 'Practical' && room.practicalSuitability.some((p) => subj.name.toLowerCase().includes(p.toLowerCase()))) {
            rScore += 15;
          }
          if (rScore > bestRoomScore) {
            bestRoomScore = rScore;
            pickedRoom = room.id;
          }
        }
        if (!pickedRoom) continue;

        // Overall placement score
        let score = bestFacScore + bestRoomScore;
        score -= sameDayCount * 60;
        const usedToday = classDaySlotUsed.get(`${cls.id}|${day}`) || [];
        if (usedToday.length > 0) {
          const adjacent = usedToday.some((idx) => Math.abs(idx - sIdx) === 1);
          if (adjacent) score += strategy === 'compact' ? 22 : 10;
        } else if (sIdx === 0) {
          score += 8;
        }
        if (day === 'Saturday') score -= 18;
        if (task.type === 'Practical' && sIdx >= 4) score += 8; // prefer afternoon labs slightly
        if (task.type === 'Theory' && sIdx <= 3) score += 6; // prefer morning theory slightly

        if (!bestChoice || score > bestChoice.score) {
          bestChoice = { day, slotId: slot.id, facultyId: pickedFac, roomId: pickedRoom, score };
        }
      }
    }

    if (bestChoice) {
      const newEntry: TimetableEntry = {
        id: `TT-${versionId}-${String(entrySeq++).padStart(4, '0')}`,
        classId: cls.id,
        departmentId: cls.departmentId,
        subjectId: subj.id,
        facultyId: bestChoice.facultyId,
        roomId: bestChoice.roomId,
        day: bestChoice.day,
        slotId: bestChoice.slotId,
        durationSlots: task.durationSlots,
        type: task.type,
        status: 'Scheduled',
        versionId,
        updatedAt: new Date().toISOString(),
        isSample: true,
      };
      entries.push(newEntry);
      markBusy(newEntry);
    }
  }

  const validation = validateTimetable(state, entries, { checkWeeklyRequirements: true });

  // Compute real quality metrics
  const totalSlotsPerWeek = days.length * TEACHING_SLOTS.length;
  const classrooms = state.rooms.filter((r) => r.type === 'Classroom' || r.type === 'Seminar Hall');
  const labs = state.rooms.filter((r) => r.type === 'Laboratory');
  const usedClassroomHours = entries
    .filter((e) => e.type === 'Theory' && e.status !== 'Cancelled')
    .reduce((acc, e) => acc + e.durationSlots, 0);
  const usedLabHours = entries
    .filter((e) => e.type === 'Practical' && e.status !== 'Cancelled')
    .reduce((acc, e) => acc + e.durationSlots, 0);

  const roomUtilizationPct = classrooms.length > 0
    ? Math.min(100, Math.round((usedClassroomHours / (classrooms.length * totalSlotsPerWeek)) * 100))
    : 0;
  const labUtilizationPct = labs.length > 0
    ? Math.min(100, Math.round((usedLabHours / (labs.length * totalSlotsPerWeek)) * 100))
    : 0;

  let studentGapCount = 0;
  for (const [, list] of classDaySlotUsed.entries()) {
    if (list.length < 2) continue;
    const sorted = [...list].sort((a, b) => a - b);
    for (let i = 1; i < sorted.length; i++) {
      const gap = sorted[i] - sorted[i - 1] - 1;
      if (gap > 0) studentGapCount += gap;
    }
  }

  const loads = state.faculty.map((f) => facWeeklyLoad.get(f.id) || 0);
  const meanLoad = loads.length > 0 ? loads.reduce((a, b) => a + b, 0) / loads.length : 0;
  const variance = loads.length > 0
    ? loads.reduce((acc, v) => acc + (v - meanLoad) ** 2, 0) / loads.length
    : 0;
  const facultyWorkloadStdDev = Math.round(Math.sqrt(variance) * 10) / 10;

  const scheduledCount = entries
    .filter((e) => opts.scope === 'Full College' || targetClassIds.has(e.classId))
    .reduce((acc, e) => acc + e.durationSlots, 0);

  const strategyLabel =
    strategy === 'balanced'
      ? 'Balanced Workload & Spread'
      : strategy === 'compact'
        ? 'Minimal Student Gaps'
        : 'High Room Utilization';

  return {
    id: versionId,
    name: `${strategyLabel}`,
    strategy: strategyLabel,
    scope: opts.scope,
    scopeId: opts.scopeId,
    metrics: {
      scheduledCount,
      requiredCount,
      conflictCount: validation.errorCount,
      warningCount: validation.warningCount,
      roomUtilizationPct,
      labUtilizationPct,
      studentGapCount,
      facultyWorkloadStdDev,
    },
    validation,
    entries,
  };
}
