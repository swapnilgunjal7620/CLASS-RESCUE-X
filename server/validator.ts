import {
  DatabaseState,
  DayOfWeek,
  TEACHING_SLOTS,
  TimetableEntry,
  ValidationIssue,
  ValidationReport,
} from '../src/types/classrescue.ts';

const SLOT_INDEX = new Map<string, number>();
TEACHING_SLOTS.forEach((s, i) => SLOT_INDEX.set(s.id, i));

export function expandSlotIds(startSlotId: string, durationSlots: number): string[] {
  const startIdx = SLOT_INDEX.get(startSlotId);
  if (startIdx === undefined) return [startSlotId];
  const ids: string[] = [];
  for (let i = 0; i < Math.max(1, durationSlots); i++) {
    const slot = TEACHING_SLOTS[startIdx + i];
    if (slot) ids.push(slot.id);
  }
  return ids;
}

export function getSlotLabel(slotId: string, durationSlots = 1): string {
  const startIdx = SLOT_INDEX.get(slotId);
  if (startIdx === undefined) return slotId;
  const startSlot = TEACHING_SLOTS[startIdx];
  const endSlot = TEACHING_SLOTS[Math.min(startIdx + Math.max(1, durationSlots) - 1, TEACHING_SLOTS.length - 1)];
  if (!startSlot || !endSlot) return slotId;
  return `${startSlot.start} – ${endSlot.end}`;
}

export function validateTimetable(
  state: Pick<
    DatabaseState,
    'classes' | 'subjects' | 'faculty' | 'rooms' | 'computers' | 'equipment' | 'settings'
  >,
  entries: TimetableEntry[],
  options?: { checkWeeklyRequirements?: boolean }
): ValidationReport {
  const issues: ValidationIssue[] = [];
  let issueSeq = 1;
  const addIssue = (issue: Omit<ValidationIssue, 'id'>) => {
    issues.push({ ...issue, id: `VAL-${String(issueSeq++).padStart(4, '0')}` });
  };

  const classMap = new Map(state.classes.map((c) => [c.id, c]));
  const subjectMap = new Map(state.subjects.map((s) => [s.id, s]));
  const facultyMap = new Map(state.faculty.map((f) => [f.id, f]));
  const roomMap = new Map(state.rooms.map((r) => [r.id, r]));

  const workingPcByLab = new Map<string, number>();
  for (const room of state.rooms) {
    if (room.type === 'Laboratory') {
      const pcs = state.computers.filter((pc) => pc.labId === room.id);
      const working = pcs.length > 0
        ? pcs.filter((pc) => pc.status === 'Working').length
        : room.totalComputers;
      workingPcByLab.set(room.id, working);
    }
  }

  const activeEntries = entries.filter((e) => e.status !== 'Cancelled');

  // Track occupancy per (day, slotId)
  const teacherOcc = new Map<string, TimetableEntry[]>();
  const classOcc = new Map<string, TimetableEntry[]>();
  const roomOcc = new Map<string, TimetableEntry[]>();
  const facultyDailyCount = new Map<string, number>();
  const facultyWeeklyCount = new Map<string, number>();

  for (const entry of activeEntries) {
    const cls = classMap.get(entry.classId);
    const subj = subjectMap.get(entry.subjectId);
    const fac = facultyMap.get(entry.facultyId);
    const room = roomMap.get(entry.roomId);
    const slots = expandSlotIds(entry.slotId, entry.durationSlots);

    // Check slot bounds (e.g., 2-slot lab starting on P7 or crossing lunch break)
    const startIdx = SLOT_INDEX.get(entry.slotId);
    if (startIdx === undefined || startIdx + entry.durationSlots > TEACHING_SLOTS.length) {
      addIssue({
        code: 'SLOT_BOUNDS',
        severity: 'error',
        category: 'Class Clash',
        message: `${subj?.name || entry.subjectId} for ${cls?.name || entry.classId} exceeds college working hours on ${entry.day} at ${entry.slotId}.`,
        entryIds: [entry.id],
        suggestion: 'Move the session to an earlier time slot with sufficient contiguous hours.',
      });
    }

    // Track weekly & daily workload
    const fKey = `${entry.facultyId}|${entry.day}`;
    facultyDailyCount.set(fKey, (facultyDailyCount.get(fKey) || 0) + entry.durationSlots);
    facultyWeeklyCount.set(entry.facultyId, (facultyWeeklyCount.get(entry.facultyId) || 0) + entry.durationSlots);

    // 4. Faculty qualification
    if (fac && subj && !fac.qualifiedSubjectIds.includes(subj.id) && !subj.qualifiedFacultyIds.includes(fac.id)) {
      addIssue({
        code: 'FACULTY_UNQUALIFIED',
        severity: 'error',
        category: 'Qualification',
        message: `${fac.name} is not qualified to teach ${subj.name} (${cls?.name || entry.classId}).`,
        entryIds: [entry.id],
        suggestion: 'Assign a faculty member listed as qualified for this subject.',
      });
    }

    // 5. Faculty availability
    if (fac) {
      if (fac.unavailableDays.includes(entry.day)) {
        addIssue({
          code: 'FACULTY_UNAVAILABLE_DAY',
          severity: 'error',
          category: 'Faculty Availability',
          message: `${fac.name} is marked unavailable on ${entry.day} for ${subj?.name || entry.subjectId} (${cls?.name || entry.classId}).`,
          entryIds: [entry.id],
          suggestion: 'Assign an available substitute faculty or reschedule to another day.',
        });
      }
      for (const sId of slots) {
        if (fac.unavailableSlotIds.some((u) => u.day === entry.day && u.slotId === sId)) {
          addIssue({
            code: 'FACULTY_UNAVAILABLE_SLOT',
            severity: 'error',
            category: 'Faculty Availability',
            message: `${fac.name} is unavailable on ${entry.day} (${getSlotLabel(sId)}) for ${subj?.name || entry.subjectId}.`,
            entryIds: [entry.id],
            suggestion: 'Select a different period or substitute faculty.',
          });
        }
      }
    }

    // 6. Room availability
    if (room && (room.status === 'Closed' || room.status === 'Maintenance')) {
      addIssue({
        code: 'ROOM_UNAVAILABLE',
        severity: 'error',
        category: 'Room Availability',
        message: `${room.roomNumber} (${room.name}) is currently under ${room.status.toLowerCase()} and cannot host ${subj?.name || entry.subjectId} (${cls?.name || entry.classId}).`,
        entryIds: [entry.id],
        suggestion: 'Relocate the lecture or practical to an available room with matching capacity.',
      });
    }

    // 7. Room capacity vs class enrollment
    if (room && cls && entry.type === 'Theory' && room.capacity < cls.studentCount) {
      addIssue({
        code: 'CAPACITY_VIOLATION',
        severity: 'error',
        category: 'Capacity',
        message: `${room.roomNumber} seats ${room.capacity} students, fewer than ${cls.name}'s enrollment of ${cls.studentCount}.`,
        entryIds: [entry.id],
        suggestion: `Move ${cls.name} to a classroom with capacity >= ${cls.studentCount}.`,
      });
    }

    // 8. Room type suitability
    if (room && subj) {
      if (entry.type === 'Practical' && room.type !== 'Laboratory') {
        addIssue({
          code: 'ROOM_TYPE_MISMATCH',
          severity: 'error',
          category: 'Room Type',
          message: `Practical subject ${subj.name} for ${cls?.name || entry.classId} is assigned to non-laboratory room ${room.roomNumber}.`,
          entryIds: [entry.id],
          suggestion: 'Assign a suitable laboratory room.',
        });
      }
    }

    // 9. Working equipment / computers for practicals
    if (room && subj && entry.type === 'Practical' && room.type === 'Laboratory') {
      const workingPcs = workingPcByLab.get(room.id) ?? 0;
      if (subj.minWorkingComputers > 0 && workingPcs < subj.minWorkingComputers) {
        addIssue({
          code: 'INSUFFICIENT_COMPUTERS',
          severity: 'error',
          category: 'Equipment / PCs',
          message: `${room.roomNumber} has only ${workingPcs} working PCs, below the ${subj.minWorkingComputers} required for ${subj.name} (${cls?.name || entry.classId}).`,
          entryIds: [entry.id],
          suggestion: 'Relocate to a laboratory with sufficient working computers or split the batch.',
        });
      }
    }

    // Check required room equipment (e.g. Projector fault warning)
    if (room && subj && subj.requiredEquipment.length > 0) {
      const roomEq = state.equipment.filter((eq) => eq.roomId === room.id);
      for (const req of subj.requiredEquipment) {
        const match = roomEq.find((eq) => eq.category.toLowerCase().includes(req.toLowerCase()) || eq.name.toLowerCase().includes(req.toLowerCase()));
        if (match && match.status !== 'Working') {
          addIssue({
            code: 'EQUIPMENT_FAULT',
            severity: 'warning',
            category: 'Equipment / PCs',
            message: `${match.name} in ${room.roomNumber} is currently ${match.status.toLowerCase()} (needed for ${subj.name}).`,
            entryIds: [entry.id],
            suggestion: 'Use an alternate room with working equipment or assign backup hardware.',
          });
        }
      }
    }

    // Accumulate slot occupancy maps
    for (const sId of slots) {
      const tKey = `${entry.facultyId}|${entry.day}|${sId}`;
      const cKey = `${entry.classId}|${entry.day}|${sId}`;
      const rKey = `${entry.roomId}|${entry.day}|${sId}`;

      if (!teacherOcc.has(tKey)) teacherOcc.set(tKey, []);
      teacherOcc.get(tKey)!.push(entry);

      if (!classOcc.has(cKey)) classOcc.set(cKey, []);
      classOcc.get(cKey)!.push(entry);

      if (!roomOcc.has(rKey)) roomOcc.set(rKey, []);
      roomOcc.get(rKey)!.push(entry);
    }
  }

  // 1. Teacher double-booking
  for (const [key, list] of teacherOcc.entries()) {
    if (list.length > 1) {
      const [facId, day, slotId] = key.split('|');
      const fac = facultyMap.get(facId);
      const classNames = list.map((e) => classMap.get(e.classId)?.name || e.classId).join(' & ');
      addIssue({
        code: 'TEACHER_CLASH',
        severity: 'error',
        category: 'Teacher Clash',
        message: `${fac?.name || facId} is double-booked on ${day} at ${getSlotLabel(slotId)} for ${classNames}.`,
        entryIds: list.map((e) => e.id),
        suggestion: 'Reassign one of the conflicting lectures to another qualified faculty or period.',
      });
    }
  }

  // 2. Class double-booking
  for (const [key, list] of classOcc.entries()) {
    if (list.length > 1) {
      const [clsId, day, slotId] = key.split('|');
      const cls = classMap.get(clsId);
      const subjNames = list.map((e) => subjectMap.get(e.subjectId)?.shortName || e.subjectId).join(' & ');
      addIssue({
        code: 'CLASS_CLASH',
        severity: 'error',
        category: 'Class Clash',
        message: `Class ${cls?.name || clsId} has overlapping lectures (${subjNames}) on ${day} at ${getSlotLabel(slotId)}.`,
        entryIds: list.map((e) => e.id),
        suggestion: 'Shift one of the sessions to a free period for this class.',
      });
    }
  }

  // 3. Room double-booking
  for (const [key, list] of roomOcc.entries()) {
    if (list.length > 1) {
      const [roomId, day, slotId] = key.split('|');
      const room = roomMap.get(roomId);
      const classNames = list.map((e) => classMap.get(e.classId)?.name || e.classId).join(' & ');
      addIssue({
        code: 'ROOM_CLASH',
        severity: 'error',
        category: 'Room Clash',
        message: `${room?.roomNumber || roomId} is double-booked on ${day} at ${getSlotLabel(slotId)} by ${classNames}.`,
        entryIds: list.map((e) => e.id),
        suggestion: 'Move one of the classes to a free room with suitable capacity.',
      });
    }
  }

  // 11. Faculty daily & weekly workload limits
  for (const fac of state.faculty) {
    const weekly = facultyWeeklyCount.get(fac.id) || 0;
    if (weekly > fac.maxWeeklyHours) {
      addIssue({
        code: 'WORKLOAD_WEEKLY',
        severity: 'warning',
        category: 'Workload Limit',
        message: `${fac.name} is assigned ${weekly} hrs/week, exceeding maximum limit of ${fac.maxWeeklyHours} hrs/week.`,
        entryIds: activeEntries.filter((e) => e.facultyId === fac.id).map((e) => e.id),
        suggestion: 'Redistribute lectures or practicals to co-qualified department faculty.',
      });
    }
    for (const day of state.settings.workingDays) {
      const daily = facultyDailyCount.get(`${fac.id}|${day}`) || 0;
      if (daily > fac.maxDailyHours) {
        addIssue({
          code: 'WORKLOAD_DAILY',
          severity: 'warning',
          category: 'Workload Limit',
          message: `${fac.name} has ${daily} hrs on ${day}, exceeding daily limit of ${fac.maxDailyHours} hrs.`,
          entryIds: activeEntries.filter((e) => e.facultyId === fac.id && e.day === day).map((e) => e.id),
          suggestion: 'Spread one lecture to a lighter day.',
        });
      }
    }
  }

  // 10. Weekly subject lecture requirements
  if (options?.checkWeeklyRequirements) {
    for (const cls of state.classes) {
      for (const sId of cls.subjectIds) {
        const subj = subjectMap.get(sId);
        if (!subj) continue;
        const scheduledSlots = activeEntries
          .filter((e) => e.classId === cls.id && e.subjectId === sId)
          .reduce((acc, e) => acc + e.durationSlots, 0);
        if (scheduledSlots < subj.weeklyLectures) {
          addIssue({
            code: 'WEEKLY_REQ_SHORT',
            severity: 'warning',
            category: 'Weekly Requirement',
            message: `${cls.name} has ${scheduledSlots}/${subj.weeklyLectures} weekly hrs scheduled for ${subj.name}.`,
            entryIds: [],
            suggestion: `Schedule ${subj.weeklyLectures - scheduledSlots} more hour(s) for ${subj.shortName}.`,
          });
        }
      }
    }
  }

  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const warningCount = issues.filter((i) => i.severity === 'warning').length;

  return {
    isValid: errorCount === 0,
    errorCount,
    warningCount,
    checkedAt: new Date().toISOString(),
    issues,
  };
}

export function isSlotRangeFreeForEntity(
  entries: TimetableEntry[],
  day: DayOfWeek,
  slotId: string,
  durationSlots: number,
  matcher: (entry: TimetableEntry) => boolean,
  ignoreEntryIds: string[] = []
): boolean {
  const targetSlots = new Set(expandSlotIds(slotId, durationSlots));
  for (const entry of entries) {
    if (entry.status === 'Cancelled' || ignoreEntryIds.includes(entry.id)) continue;
    if (entry.day !== day || !matcher(entry)) continue;
    const entrySlots = expandSlotIds(entry.slotId, entry.durationSlots);
    if (entrySlots.some((s) => targetSlots.has(s))) return false;
  }
  return true;
}
