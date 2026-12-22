import {
  DatabaseState,
  DayOfWeek,
  Disruption,
  RescueChainEdge,
  RescueChainNode,
  RescueProposedAction,
  TEACHING_SLOTS,
  TimetableEntry,
} from '../src/types/classrescue.ts';
import { expandSlotIds, getSlotLabel, isSlotRangeFreeForEntity, validateTimetable } from './validator.ts';

export interface RescueRequestInput {
  type: Disruption['type'];
  title: string;
  description: string;
  reportedBy: string;
  targetDay?: DayOfWeek;
  targetDate?: string;
  afterSlotId?: string;
  facultyIds?: string[];
  roomIds?: string[];
  computerIds?: string[];
  classIds?: string[];
  subjectIds?: string[];
  reportedWorkingPcs?: number;
  language?: string;
  aiSummary?: string;
  simulateOnly?: boolean;
}

const SLOT_POS = new Map<string, number>();
TEACHING_SLOTS.forEach((s, i) => SLOT_POS.set(s.id, i));

function getWorkingPcsForRoom(state: DatabaseState, roomId: string): number {
  const pcs = state.computers.filter((c) => c.labId === roomId);
  if (pcs.length === 0) {
    return state.rooms.find((r) => r.id === roomId)?.totalComputers || 0;
  }
  return pcs.filter((c) => c.status === 'Working').length;
}

export function buildRescuePlan(
  state: DatabaseState,
  input: RescueRequestInput
): {
  disruption: Disruption;
  explanation: string;
  substituteRecommendations: Array<{
    facultyId: string;
    facultyName: string;
    subjectName: string;
    currentWeeklyHours: number;
    maxWeeklyHours: number;
    previousSubstitutes: number;
    availableForSlot: boolean;
    score: number;
  }>;
} {
  const disruptionId = `DIS-${Date.now()}`;
  const targetDay: DayOfWeek = input.targetDay || 'Tuesday';
  const afterIdx = input.afterSlotId ? SLOT_POS.get(input.afterSlotId) ?? -1 : -1;

  const facultyMap = new Map(state.faculty.map((f) => [f.id, f]));
  const roomMap = new Map(state.rooms.map((r) => [r.id, r]));
  const subjectMap = new Map(state.subjects.map((s) => [s.id, s]));
  const classMap = new Map(state.classes.map((c) => [c.id, c]));

  const affectedFacSet = new Set(input.facultyIds || []);
  const affectedRoomSet = new Set(input.roomIds || []);
  const affectedCompSet = new Set(input.computerIds || []);
  const affectedClassSet = new Set(input.classIds || []);
  const affectedSubjSet = new Set(input.subjectIds || []);

  // Expand labs from affected computers
  for (const compId of affectedCompSet) {
    const pc = state.computers.find((c) => c.id === compId);
    if (pc) affectedRoomSet.add(pc.labId);
  }

  // Find affected timetable entries
  const affectedEntries = state.timetable.filter((entry) => {
    if (entry.status === 'Cancelled') return false;
    if (entry.day !== targetDay && input.type !== 'Room Closure' && input.type !== 'Lab Closure') {
      // For computer/room failures without specific day, check targetDay
      if (input.targetDay && entry.day !== input.targetDay) return false;
    }
    if (input.targetDay && entry.day !== input.targetDay) return false;

    const entryStartIdx = SLOT_POS.get(entry.slotId) ?? 0;
    if (afterIdx >= 0 && entryStartIdx < afterIdx) return false;

    if (input.type === 'Faculty Absence' || input.type === 'Partial Absence') {
      return affectedFacSet.has(entry.facultyId);
    }
    if (input.type === 'Room Closure' || input.type === 'Lab Closure' || input.type === 'Equipment Failure' || input.type === 'Network / Power') {
      return affectedRoomSet.has(entry.roomId);
    }
    if (input.type === 'Computer Failure') {
      return affectedRoomSet.has(entry.roomId) && entry.type === 'Practical';
    }
    if (input.type === 'Lecture Shift') {
      const matchClass = affectedClassSet.size === 0 || affectedClassSet.has(entry.classId);
      const matchSubj = affectedSubjSet.size === 0 || affectedSubjSet.has(entry.subjectId);
      const matchFac = affectedFacSet.size === 0 || affectedFacSet.has(entry.facultyId);
      return matchClass && matchSubj && matchFac && (affectedClassSet.size > 0 || affectedSubjSet.size > 0 || affectedFacSet.size > 0);
    }
    return affectedFacSet.has(entry.facultyId) || affectedRoomSet.has(entry.roomId);
  });

  // Compute faculty current weekly load
  const weeklyLoad = new Map<string, number>();
  for (const e of state.timetable) {
    if (e.status === 'Cancelled') continue;
    weeklyLoad.set(e.facultyId, (weeklyLoad.get(e.facultyId) || 0) + e.durationSlots);
  }

  const proposedActions: RescueProposedAction[] = [];
  const selectedActionIds: string[] = [];
  const substituteRecommendations: Array<{
    facultyId: string;
    facultyName: string;
    subjectName: string;
    currentWeeklyHours: number;
    maxWeeklyHours: number;
    previousSubstitutes: number;
    availableForSlot: boolean;
    score: number;
  }> = [];

  const nodes: RescueChainNode[] = [
    {
      id: 'node-dis',
      type: 'disruption',
      label: input.title,
      sublabel: `${input.type} · ${targetDay}`,
      status: 'alert',
    },
  ];
  const edges: RescueChainEdge[] = [];
  const addedNodes = new Set<string>(['node-dis']);
  const ensureNode = (node: RescueChainNode) => {
    if (!addedNodes.has(node.id)) {
      addedNodes.add(node.id);
      nodes.push(node);
    }
  };

  let seq = 1;
  const explanationParts: string[] = [];

  // Special check for Computer Failure: DO NOT cancel practical if remaining working PCs suffice!
  if (input.type === 'Computer Failure' && affectedRoomSet.size > 0) {
    for (const labId of affectedRoomSet) {
      const lab = roomMap.get(labId);
      if (!lab) continue;
      const workingCount =
        input.reportedWorkingPcs !== undefined
          ? input.reportedWorkingPcs
          : Math.max(
              0,
              getWorkingPcsForRoom(state, labId) -
                state.computers.filter(
                  (c) => affectedCompSet.has(c.id) && c.labId === labId && c.status === 'Working'
                ).length
            );
      if (affectedEntries.length === 0) {
        explanationParts.push(
          `${lab.roomNumber} now has ${workingCount} working PCs. No practical sessions on ${targetDay} are impacted.`
        );
      } else {
        explanationParts.push(
          `${lab.roomNumber} has ${workingCount} working PCs available after the reported fault.`
        );
      }
    }
  }

  // Generate candidate rescue actions for each affected entry
  const simulatedTimetable: TimetableEntry[] = state.timetable.map((e) => ({ ...e }));

  for (const entry of affectedEntries) {
    const subj = subjectMap.get(entry.subjectId);
    const cls = classMap.get(entry.classId);
    const fac = facultyMap.get(entry.facultyId);
    const room = roomMap.get(entry.roomId);
    if (!subj || !cls || !fac || !room) continue;

    const lecNodeId = `node-lec-${entry.id}`;
    ensureNode({
      id: lecNodeId,
      type: 'lecture',
      label: `${subj.shortName} (${cls.name})`,
      sublabel: `${entry.day} ${getSlotLabel(entry.slotId, entry.durationSlots)}`,
      status: 'affected',
    });
    edges.push({ from: 'node-dis', to: lecNodeId, label: 'impacts' });

    const clsNodeId = `node-cls-${cls.id}`;
    ensureNode({
      id: clsNodeId,
      type: 'class',
      label: cls.name,
      sublabel: `${cls.studentCount} students`,
      status: 'affected',
    });
    edges.push({ from: lecNodeId, to: clsNodeId });

    // 1. Computer failure adequacy check
    if (input.type === 'Computer Failure') {
      const currentWorking =
        input.reportedWorkingPcs !== undefined
          ? input.reportedWorkingPcs
          : Math.max(
              0,
              getWorkingPcsForRoom(state, room.id) -
                state.computers.filter(
                  (c) => affectedCompSet.has(c.id) && c.labId === room.id && c.status === 'Working'
                ).length
            );
      if (currentWorking >= subj.minWorkingComputers) {
        const actionId = `ACT-${disruptionId}-${seq++}`;
        const action: RescueProposedAction = {
          id: actionId,
          entryId: entry.id,
          actionType: 'CONTINUE_WITH_REDUCED_CAPACITY',
          title: `Continue ${subj.shortName} in ${room.roomNumber}`,
          description: `${currentWorking} working PCs remain, which meets the minimum requirement of ${subj.minWorkingComputers} PCs for ${cls.name}. No cancellation needed.`,
          before: {
            subjectName: subj.name,
            className: cls.name,
            day: entry.day,
            slotId: entry.slotId,
            slotLabel: getSlotLabel(entry.slotId, entry.durationSlots),
            facultyName: fac.name,
            facultyId: fac.id,
            roomNumber: room.roomNumber,
            roomId: room.id,
          },
          after: {
            day: entry.day,
            slotId: entry.slotId,
            slotLabel: getSlotLabel(entry.slotId, entry.durationSlots),
            facultyName: fac.name,
            facultyId: fac.id,
            roomNumber: room.roomNumber,
            roomId: room.id,
          },
          score: 98,
          rationale: `Sufficient working equipment (${currentWorking}/${subj.minWorkingComputers} required). Practical continues uninterrupted while technician repairs faulty hardware.`,
          validationIssues: [],
          isValid: true,
        };
        proposedActions.push(action);
        selectedActionIds.push(actionId);
        const resNodeId = `node-res-${actionId}`;
        ensureNode({
          id: resNodeId,
          type: 'resolution',
          label: `Continue in ${room.roomNumber}`,
          sublabel: `${currentWorking} PCs ready`,
          status: 'resolved',
        });
        edges.push({ from: lecNodeId, to: resNodeId, label: 'sufficient PCs' });
        continue;
      }
    }

    // 2. Faculty Absence -> find best qualified & available substitute
    if (input.type === 'Faculty Absence' || input.type === 'Partial Absence') {
      const candidates = state.faculty
        .filter((f) => f.id !== fac.id && !affectedFacSet.has(f.id))
        .map((cand) => {
          const isQualified =
            cand.qualifiedSubjectIds.includes(subj.id) || subj.qualifiedFacultyIds.includes(cand.id);
          const load = weeklyLoad.get(cand.id) || 0;
          const freeSlot = isSlotRangeFreeForEntity(
            simulatedTimetable,
            entry.day,
            entry.slotId,
            entry.durationSlots,
            (e) => e.facultyId === cand.id,
            [entry.id]
          );
          const notOnLeave =
            !cand.unavailableDays.includes(entry.day) &&
            !expandSlotIds(entry.slotId, entry.durationSlots).some((sId) =>
              cand.unavailableSlotIds.some((u) => u.day === entry.day && u.slotId === sId)
            );
          const headroom = cand.maxWeeklyHours - load;
          const prevSubs = cand.substituteHistory.length;
          const score =
            (isQualified ? 50 : 0) +
            (freeSlot && notOnLeave ? 35 : -100) +
            Math.max(0, headroom * 2) +
            (cand.departmentId === subj.departmentId ? 10 : 0) -
            Math.min(10, prevSubs * 2);

          return { cand, isQualified, freeSlot: freeSlot && notOnLeave, load, prevSubs, score };
        })
        .sort((a, b) => b.score - a.score);

      for (const c of candidates.slice(0, 4)) {
        substituteRecommendations.push({
          facultyId: c.cand.id,
          facultyName: c.cand.name,
          subjectName: subj.name,
          currentWeeklyHours: c.load,
          maxWeeklyHours: c.cand.maxWeeklyHours,
          previousSubstitutes: c.prevSubs,
          availableForSlot: c.freeSlot,
          score: Math.max(0, Math.min(100, c.score)),
        });
      }

      const qualifiedAvailable = candidates.filter((c) => c.isQualified && c.freeSlot);
      if (qualifiedAvailable.length > 0) {
        const best = qualifiedAvailable[0];
        const testEntries = simulatedTimetable.map((e) =>
          e.id === entry.id ? { ...e, facultyId: best.cand.id, status: 'Substituted' as const } : e
        );
        const val = validateTimetable(state, testEntries);
        const relevantIssues = val.issues.filter((i) => i.entryIds.includes(entry.id));
        const actionId = `ACT-${disruptionId}-${seq++}`;
        const action: RescueProposedAction = {
          id: actionId,
          entryId: entry.id,
          actionType: 'SUBSTITUTE_FACULTY',
          title: `Assign ${best.cand.name} for ${subj.shortName}`,
          description: `Substitute ${fac.name} with ${best.cand.name} for ${cls.name} (${getSlotLabel(entry.slotId, entry.durationSlots)}).`,
          before: {
            subjectName: subj.name,
            className: cls.name,
            day: entry.day,
            slotId: entry.slotId,
            slotLabel: getSlotLabel(entry.slotId, entry.durationSlots),
            facultyName: fac.name,
            facultyId: fac.id,
            roomNumber: room.roomNumber,
            roomId: room.id,
          },
          after: {
            day: entry.day,
            slotId: entry.slotId,
            slotLabel: getSlotLabel(entry.slotId, entry.durationSlots),
            facultyName: best.cand.name,
            facultyId: best.cand.id,
            roomNumber: room.roomNumber,
            roomId: room.id,
          },
          score: Math.max(70, Math.min(99, best.score)),
          rationale: `Qualified for ${subj.shortName}, free on ${entry.day} ${getSlotLabel(entry.slotId, entry.durationSlots)}, workload ${best.load}/${best.cand.maxWeeklyHours} hrs.`,
          validationIssues: relevantIssues,
          isValid: relevantIssues.filter((i) => i.severity === 'error').length === 0,
        };
        proposedActions.push(action);
        if (action.isValid) {
          selectedActionIds.push(actionId);
          // update simulated timetable so subsequent conflicts are avoided
          const idx = simulatedTimetable.findIndex((e) => e.id === entry.id);
          if (idx >= 0) simulatedTimetable[idx] = { ...simulatedTimetable[idx], facultyId: best.cand.id };
          weeklyLoad.set(best.cand.id, (weeklyLoad.get(best.cand.id) || 0) + entry.durationSlots);
        }
        const resNodeId = `node-res-${actionId}`;
        ensureNode({
          id: resNodeId,
          type: 'resolution',
          label: best.cand.shortName,
          sublabel: `Substitute · Valid`,
          status: action.isValid ? 'resolved' : 'alert',
        });
        edges.push({ from: lecNodeId, to: resNodeId, label: 'substitute' });
        continue;
      }
    }

    // 3. Room / Lab / Equipment Failure -> find alternate room/lab with sufficient capacity & PCs
    if (
      input.type === 'Room Closure' ||
      input.type === 'Lab Closure' ||
      input.type === 'Computer Failure' ||
      input.type === 'Equipment Failure' ||
      input.type === 'Network / Power'
    ) {
      const altRooms = state.rooms
        .filter((r) => {
          if (r.id === room.id || affectedRoomSet.has(r.id)) return false;
          if (r.status === 'Closed' || r.status === 'Maintenance') return false;
          if (entry.type === 'Practical') {
            if (r.type !== 'Laboratory') return false;
            const working = getWorkingPcsForRoom(state, r.id);
            if (working < subj.minWorkingComputers) return false;
          } else {
            if (r.type === 'Laboratory' || r.capacity < cls.studentCount) return false;
          }
          return isSlotRangeFreeForEntity(
            simulatedTimetable,
            entry.day,
            entry.slotId,
            entry.durationSlots,
            (e) => e.roomId === r.id,
            [entry.id]
          );
        })
        .sort((a, b) => {
          const scoreA = entry.type === 'Practical' ? getWorkingPcsForRoom(state, a.id) : Math.max(0, 100 - Math.abs(a.capacity - cls.studentCount));
          const scoreB = entry.type === 'Practical' ? getWorkingPcsForRoom(state, b.id) : Math.max(0, 100 - Math.abs(b.capacity - cls.studentCount));
          return scoreB - scoreA;
        });

      if (altRooms.length > 0) {
        const alt = altRooms[0];
        const testEntries = simulatedTimetable.map((e) =>
          e.id === entry.id ? { ...e, roomId: alt.id, status: 'Relocated' as const } : e
        );
        const val = validateTimetable(state, testEntries);
        const relevantIssues = val.issues.filter((i) => i.entryIds.includes(entry.id));
        const actionId = `ACT-${disruptionId}-${seq++}`;
        const pcNote = entry.type === 'Practical' ? `, ${getWorkingPcsForRoom(state, alt.id)} working PCs` : `, capacity ${alt.capacity}`;
        const action: RescueProposedAction = {
          id: actionId,
          entryId: entry.id,
          actionType: 'RELOCATE_ROOM',
          title: `Relocate ${subj.shortName} to ${alt.roomNumber}`,
          description: `Move ${cls.name} (${subj.shortName}) from ${room.roomNumber} to ${alt.roomNumber} (${alt.name}).`,
          before: {
            subjectName: subj.name,
            className: cls.name,
            day: entry.day,
            slotId: entry.slotId,
            slotLabel: getSlotLabel(entry.slotId, entry.durationSlots),
            facultyName: fac.name,
            facultyId: fac.id,
            roomNumber: room.roomNumber,
            roomId: room.id,
          },
          after: {
            day: entry.day,
            slotId: entry.slotId,
            slotLabel: getSlotLabel(entry.slotId, entry.durationSlots),
            facultyName: fac.name,
            facultyId: fac.id,
            roomNumber: alt.roomNumber,
            roomId: alt.id,
          },
          score: 92,
          rationale: `${alt.roomNumber} is free at ${getSlotLabel(entry.slotId, entry.durationSlots)}${pcNote}, preserving the original subject and faculty.`,
          validationIssues: relevantIssues,
          isValid: relevantIssues.filter((i) => i.severity === 'error').length === 0,
        };
        proposedActions.push(action);
        if (action.isValid) {
          selectedActionIds.push(actionId);
          const idx = simulatedTimetable.findIndex((e) => e.id === entry.id);
          if (idx >= 0) simulatedTimetable[idx] = { ...simulatedTimetable[idx], roomId: alt.id };
        }
        const resNodeId = `node-res-${actionId}`;
        ensureNode({
          id: resNodeId,
          type: 'resolution',
          label: alt.roomNumber,
          sublabel: `Relocated${pcNote}`,
          status: action.isValid ? 'resolved' : 'alert',
        });
        edges.push({ from: lecNodeId, to: resNodeId, label: 'relocate' });
        continue;
      }
    }

    // 4. Fallback: Find an alternative free slot on same or other working day (preserves original subject & faculty when possible)
    let rescheduled = false;
    const daySearchOrder = state.settings.workingDays.filter((d) =>
      input.type === 'Faculty Absence' ? d !== entry.day : true
    );
    for (const altDay of daySearchOrder) {
      if (rescheduled) break;
      for (const altSlot of TEACHING_SLOTS) {
        const sIdx = SLOT_POS.get(altSlot.id) ?? 0;
        if (sIdx + entry.durationSlots > TEACHING_SLOTS.length) continue;
        if (altDay === entry.day && altSlot.id === entry.slotId) continue;

        const classFree = isSlotRangeFreeForEntity(
          simulatedTimetable, altDay, altSlot.id, entry.durationSlots, (e) => e.classId === cls.id, [entry.id]
        );
        const facFree =
          !fac.unavailableDays.includes(altDay) &&
          isSlotRangeFreeForEntity(
            simulatedTimetable, altDay, altSlot.id, entry.durationSlots, (e) => e.facultyId === fac.id, [entry.id]
          );
        const roomFree =
          !affectedRoomSet.has(room.id) &&
          room.status === 'Available' &&
          isSlotRangeFreeForEntity(
            simulatedTimetable, altDay, altSlot.id, entry.durationSlots, (e) => e.roomId === room.id, [entry.id]
          );

        if (classFree && facFree && roomFree) {
          const testEntries = simulatedTimetable.map((e) =>
            e.id === entry.id ? { ...e, day: altDay, slotId: altSlot.id, status: 'Changed' as const } : e
          );
          const val = validateTimetable(state, testEntries);
          const relevantIssues = val.issues.filter((i) => i.entryIds.includes(entry.id));
          if (relevantIssues.filter((i) => i.severity === 'error').length === 0) {
            const actionId = `ACT-${disruptionId}-${seq++}`;
            const action: RescueProposedAction = {
              id: actionId,
              entryId: entry.id,
              actionType: 'RESCHEDULE_SLOT',
              title: `Reschedule ${subj.shortName} to ${altDay} ${altSlot.start}`,
              description: `Move ${cls.name}'s ${subj.shortName} lecture from ${entry.day} ${getSlotLabel(entry.slotId, entry.durationSlots)} to ${altDay} ${getSlotLabel(altSlot.id, entry.durationSlots)}.`,
              before: {
                subjectName: subj.name,
                className: cls.name,
                day: entry.day,
                slotId: entry.slotId,
                slotLabel: getSlotLabel(entry.slotId, entry.durationSlots),
                facultyName: fac.name,
                facultyId: fac.id,
                roomNumber: room.roomNumber,
                roomId: room.id,
              },
              after: {
                day: altDay,
                slotId: altSlot.id,
                slotLabel: getSlotLabel(altSlot.id, entry.durationSlots),
                facultyName: fac.name,
                facultyId: fac.id,
                roomNumber: room.roomNumber,
                roomId: room.id,
              },
              score: 84,
              rationale: `Preserves original subject (${subj.shortName}), faculty (${fac.shortName}), and room (${room.roomNumber}) with zero scheduling clashes.`,
              validationIssues: relevantIssues,
              isValid: true,
            };
            proposedActions.push(action);
            selectedActionIds.push(actionId);
            const idx = simulatedTimetable.findIndex((e) => e.id === entry.id);
            if (idx >= 0) simulatedTimetable[idx] = { ...simulatedTimetable[idx], day: altDay, slotId: altSlot.id };
            const resNodeId = `node-res-${actionId}`;
            ensureNode({
              id: resNodeId,
              type: 'resolution',
              label: `${altDay.slice(0, 3)} ${altSlot.start}`,
              sublabel: `Rescheduled · Valid`,
              status: 'resolved',
            });
            edges.push({ from: lecNodeId, to: resNodeId, label: 'shift' });
            rescheduled = true;
            break;
          }
        }
      }
    }

    if (!rescheduled) {
      const actionId = `ACT-${disruptionId}-${seq++}`;
      proposedActions.push({
        id: actionId,
        entryId: entry.id,
        actionType: 'CANCEL_LECTURE',
        title: `No clash-free option found for ${subj.shortName} (${cls.name})`,
        description: `All qualified substitutes, alternate rooms, and free slots are occupied. Coordinator review required before cancelling.`,
        before: {
          subjectName: subj.name,
          className: cls.name,
          day: entry.day,
          slotId: entry.slotId,
          slotLabel: getSlotLabel(entry.slotId, entry.durationSlots),
          facultyName: fac.name,
          facultyId: fac.id,
          roomNumber: room.roomNumber,
          roomId: room.id,
        },
        after: {
          day: entry.day,
          slotId: entry.slotId,
          slotLabel: getSlotLabel(entry.slotId, entry.durationSlots),
          facultyName: 'Unassigned',
          facultyId: fac.id,
          roomNumber: room.roomNumber,
          roomId: room.id,
        },
        score: 20,
        rationale: `Constraint deadlock: no qualified substitute or free room/period satisfies workload and capacity rules simultaneously.`,
        validationIssues: [],
        isValid: true,
      });
    }
  }

  const severity: Disruption['severity'] =
    affectedEntries.length >= 4 || input.type === 'Network / Power'
      ? 'Critical'
      : affectedEntries.length >= 2 || input.type === 'Lab Closure'
        ? 'High'
        : affectedEntries.length === 1
          ? 'Medium'
          : 'Low';

  const summary =
    affectedEntries.length === 0
      ? `No active timetable sessions are impacted on ${targetDay} by this disruption.`
      : `Identified ${affectedEntries.length} affected session(s) on ${targetDay} and generated ${proposedActions.length} validated rescue proposal(s) awaiting coordinator approval.`;

  const explanation = [summary, ...explanationParts].join(' ');

  const disruption: Disruption = {
    id: disruptionId,
    type: input.type,
    title: input.title,
    description: input.description,
    reportedBy: input.reportedBy,
    reportedAt: new Date().toISOString(),
    targetDate: input.targetDate,
    targetDay,
    afterSlotId: input.afterSlotId,
    affectedFacultyIds: Array.from(affectedFacSet),
    affectedRoomIds: Array.from(affectedRoomSet),
    affectedComputerIds: Array.from(affectedCompSet),
    affectedEntryIds: affectedEntries.map((e) => e.id),
    severity,
    status: 'Proposed',
    proposedActions,
    selectedActionIds,
    chain: { nodes, edges },
    explanation,
    language: input.language,
    aiSummary: input.aiSummary,
  };

  return { disruption, explanation, substituteRecommendations };
}
