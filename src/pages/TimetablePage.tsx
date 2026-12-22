import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Coffee,
  Download,
  FlaskConical,
  History,
  Plus,
  Printer,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Utensils,
  Wand2,
} from 'lucide-react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import { cn, exportToCsv, formatSlotTime, getEntryCardStyle, isManagerRole } from '../lib/utils';
import {
  DEFAULT_TIME_SLOTS,
  DAYS_OF_WEEK,
  DayOfWeek,
  TEACHING_SLOTS,
  TimetableEntry,
  ValidationIssue,
} from '../types/classrescue';
import { Button, Card, ConfirmDialog, FormField, Modal, PageHeader, selectClass } from '../components/ui/Primitives';

type ViewMode = 'weekly' | 'daily' | 'monthly' | 'semester';
type FilterMode = 'class' | 'department' | 'faculty' | 'subject' | 'room';

export function TimetablePage() {
  const { user, data, pushToast, refreshData } = useApp();
  const navigate = useNavigate();
  const canEdit = isManagerRole(user?.role);

  const [viewMode, setViewMode] = useState<ViewMode>('weekly');
  const [filterMode, setFilterMode] = useState<FilterMode>(
    user?.role === 'FACULTY' ? 'faculty' : 'class'
  );
  const [selectedId, setSelectedId] = useState<string>('');
  const [selectedDay, setSelectedDay] = useState<DayOfWeek>('Monday');
  const [weekOffset, setWeekOffset] = useState(0);
  const [dragEntryId, setDragEntryId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);

  const [editingEntry, setEditingEntry] = useState<TimetableEntry | null>(null);
  const [creatingNew, setCreatingNew] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<TimetableEntry | null>(null);
  const [validationModalOpen, setValidationModalOpen] = useState(false);
  const [versionsModalOpen, setVersionsModalOpen] = useState(false);
  const [showSummary, setShowSummary] = useState(false);
  const [saving, setSaving] = useState(false);

  const [formState, setFormState] = useState({
    classId: '',
    subjectId: '',
    facultyId: '',
    roomId: '',
    day: 'Monday' as DayOfWeek,
    slotId: 'P1',
    durationSlots: 1,
    type: 'Theory' as 'Theory' | 'Practical',
    changeReason: '',
  });
  const [formIssues, setFormIssues] = useState<ValidationIssue[]>([]);

  // Effective default selection based on role
  const effectiveSelectedId = useMemo(() => {
    if (!data) return '';
    if (user?.role === 'STUDENT' && user.classId) return user.classId;
    if (selectedId) return selectedId;
    if (filterMode === 'faculty' && user?.facultyId) return user.facultyId;
    if (filterMode === 'class') return data.classes[1]?.id || data.classes[0]?.id || '';
    if (filterMode === 'department') return data.departments[0]?.id || '';
    if (filterMode === 'faculty') return data.faculty[0]?.id || '';
    if (filterMode === 'subject') return data.subjects[0]?.id || '';
    if (filterMode === 'room') return data.rooms[0]?.id || '';
    return '';
  }, [data, user, selectedId, filterMode]);

  const maps = useMemo(() => {
    const subj = new Map((data?.subjects || []).map((s) => [s.id, s]));
    const fac = new Map((data?.faculty || []).map((f) => [f.id, f]));
    const room = new Map((data?.rooms || []).map((r) => [r.id, r]));
    const cls = new Map((data?.classes || []).map((c) => [c.id, c]));
    return { subj, fac, room, cls };
  }, [data]);

  const filteredEntries = useMemo(() => {
    if (!data) return [];
    if (user?.role === 'STUDENT' && user.classId) {
      return data.timetable.filter((e) => e.classId === user.classId);
    }
    return data.timetable.filter((e) => {
      if (!effectiveSelectedId) return true;
      if (filterMode === 'class') return e.classId === effectiveSelectedId;
      if (filterMode === 'department') return e.departmentId === effectiveSelectedId;
      if (filterMode === 'faculty') return e.facultyId === effectiveSelectedId;
      if (filterMode === 'subject') return e.subjectId === effectiveSelectedId;
      if (filterMode === 'room') return e.roomId === effectiveSelectedId;
      return true;
    });
  }, [data, user, filterMode, effectiveSelectedId]);

  const weekLabel = useMemo(() => {
    const base = new Date();
    const dayOfWeek = base.getDay();
    const monday = new Date(base);
    monday.setDate(base.getDate() - (dayOfWeek === 0 ? 6 : dayOfWeek - 1) + weekOffset * 7);
    const saturday = new Date(monday);
    saturday.setDate(monday.getDate() + 5);
    const fmt = (d: Date) => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
    return `${fmt(monday)} – ${fmt(saturday)}, ${saturday.getFullYear()}`;
  }, [weekOffset]);

  // Workload summary donut matching Timetable Builder reference
  const workloadDonut = useMemo(() => {
    const theoryHrs = filteredEntries.filter((e) => e.type === 'Theory' && e.status !== 'Cancelled').reduce((a, b) => a + b.durationSlots, 0);
    const labHrs = filteredEntries.filter((e) => e.type === 'Practical' && e.status !== 'Cancelled').reduce((a, b) => a + b.durationSlots, 0);
    return [
      { name: 'Lectures', value: theoryHrs, color: '#2563EB' },
      { name: 'Practicals', value: labHrs, color: '#0D9488' },
    ];
  }, [filteredEntries]);

  const roomUtilBars = useMemo(() => {
    if (!data) return [];
    const total = Math.max(1, data.settings.workingDays.length * TEACHING_SLOTS.length);
    return data.rooms
      .slice(0, 5)
      .map((r) => {
        const hrs = data.timetable
          .filter((e) => e.roomId === r.id && e.status !== 'Cancelled')
          .reduce((a, b) => a + b.durationSlots, 0);
        return { name: r.roomNumber, pct: Math.min(100, Math.round((hrs / total) * 100)) };
      });
  }, [data]);

  const recentChanges = useMemo(
    () =>
      (data?.timetable || []).filter(
        (e) => e.status === 'Substituted' || e.status === 'Relocated' || e.status === 'Changed'
      ),
    [data]
  );

  const openEditModal = (entry: TimetableEntry) => {
    setFormIssues([]);
    setEditingEntry(entry);
    setCreatingNew(false);
    setFormState({
      classId: entry.classId,
      subjectId: entry.subjectId,
      facultyId: entry.facultyId,
      roomId: entry.roomId,
      day: entry.day,
      slotId: entry.slotId,
      durationSlots: entry.durationSlots,
      type: entry.type,
      changeReason: entry.changeReason || '',
    });
  };

  const openAddModal = (day: DayOfWeek = 'Monday', slotId = 'P1') => {
    if (!data || !canEdit) return;
    setFormIssues([]);
    setEditingEntry(null);
    setCreatingNew(true);
    setFormState({
      classId: filterMode === 'class' && effectiveSelectedId ? effectiveSelectedId : data.classes[0]?.id || '',
      subjectId: data.subjects[0]?.id || '',
      facultyId: data.faculty[0]?.id || '',
      roomId: data.rooms[0]?.id || '',
      day,
      slotId,
      durationSlots: 1,
      type: 'Theory',
      changeReason: '',
    });
  };

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormIssues([]);
    try {
      if (editingEntry) {
        await apiRequest(`/api/timetable/entries/${editingEntry.id}`, {
          method: 'PUT',
          body: JSON.stringify(formState),
        });
        pushToast({ type: 'success', title: 'Lecture updated', message: 'Validated with 0 clashes and notified affected users.' });
      } else {
        await apiRequest('/api/timetable/entries', {
          method: 'POST',
          body: JSON.stringify(formState),
        });
        pushToast({ type: 'success', title: 'Lecture added', message: 'Clash validation passed.' });
      }
      setEditingEntry(null);
      setCreatingNew(false);
      await refreshData();
    } catch (err) {
      const eObj = err as Error & { issues?: ValidationIssue[] };
      setFormIssues(eObj.issues || []);
      pushToast({ type: 'error', title: 'Validation blocked change', message: eObj.message });
    } finally {
      setSaving(false);
    }
  };

  const handleDropOnCell = async (day: DayOfWeek, slotId: string) => {
    setDropTarget(null);
    if (!dragEntryId || !canEdit || !data) return;
    const entry = data.timetable.find((e) => e.id === dragEntryId);
    setDragEntryId(null);
    if (!entry || (entry.day === day && entry.slotId === slotId)) return;

    try {
      await apiRequest(`/api/timetable/entries/${entry.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          day,
          slotId,
          status: 'Changed',
          changeReason: `Dragged to ${day} ${formatSlotTime(slotId, entry.durationSlots)}`,
        }),
      });
      pushToast({
        type: 'success',
        title: 'Lecture moved',
        message: `${maps.subj.get(entry.subjectId)?.shortName || entry.subjectId} moved to ${day} ${formatSlotTime(slotId, entry.durationSlots)}.`,
      });
      await refreshData();
    } catch (err) {
      const eObj = err as Error & { issues?: ValidationIssue[] };
      const detail = eObj.issues?.[0]?.message || eObj.message;
      pushToast({ type: 'error', title: 'Move rejected (clash detected)', message: detail });
    }
  };

  const handleDeleteEntry = async () => {
    if (!deleteTarget) return;
    try {
      await apiRequest(`/api/timetable/entries/${deleteTarget.id}`, { method: 'DELETE' });
      pushToast({ type: 'success', title: 'Lecture removed' });
      setDeleteTarget(null);
      setEditingEntry(null);
      await refreshData();
    } catch (err) {
      pushToast({ type: 'error', title: 'Delete failed', message: err instanceof Error ? err.message : '' });
    }
  };

  const handleRestoreVersion = async (versionId: string, label: string) => {
    try {
      await apiRequest(`/api/versions/${versionId}/restore`, { method: 'POST' });
      pushToast({ type: 'success', title: `Restored ${label}` });
      setVersionsModalOpen(false);
      await refreshData();
    } catch (err) {
      pushToast({ type: 'error', title: 'Restore blocked', message: err instanceof Error ? err.message : '' });
    }
  };

  const handleExportCsv = () => {
    const rows = filteredEntries.map((e) => [
      e.day,
      formatSlotTime(e.slotId, e.durationSlots),
      maps.cls.get(e.classId)?.name || e.classId,
      maps.subj.get(e.subjectId)?.name || e.subjectId,
      maps.fac.get(e.facultyId)?.name || e.facultyId,
      maps.room.get(e.roomId)?.roomNumber || e.roomId,
      e.type,
      e.status,
    ]);
    exportToCsv(
      `classrescue-timetable-${filterMode}-${effectiveSelectedId || 'all'}.csv`,
      ['Day', 'Time', 'Class', 'Subject', 'Faculty', 'Room', 'Type', 'Status'],
      rows
    );
    pushToast({ type: 'success', title: 'Timetable exported to CSV' });
  };

  if (!data) return null;

  const workingDays = data.settings.workingDays.length > 0 ? data.settings.workingDays : DAYS_OF_WEEK;

  // Map entries covering each (day, slotId)
  const getEntriesAt = (day: DayOfWeek, slotId: string) => {
    const targetIdx = TEACHING_SLOTS.findIndex((s) => s.id === slotId);
    return filteredEntries.filter((e) => {
      if (e.day !== day) return false;
      const startIdx = TEACHING_SLOTS.findIndex((s) => s.id === e.slotId);
      if (startIdx < 0) return false;
      return targetIdx >= startIdx && targetIdx < startIdx + Math.max(1, e.durationSlots);
    });
  };

  const isContinuationSlot = (entry: TimetableEntry, slotId: string) => entry.slotId !== slotId;

  const validationCounts = {
    classClash: data.validation.issues.filter((i) => i.category === 'Class Clash').length,
    teacherClash: data.validation.issues.filter((i) => i.category === 'Teacher Clash').length,
    roomClash: data.validation.issues.filter((i) => i.category === 'Room Clash').length,
    workload: data.validation.issues.filter((i) => i.category === 'Workload Limit').length,
  };

  const totalHoursShown = workloadDonut[0].value + workloadDonut[1].value;

  return (
    <div>
      <PageHeader
        title="Timetable"
        subtitle={
          user?.role === 'STUDENT'
            ? `${maps.cls.get(user.classId || '')?.name || 'Division'}`
            : data.summary.activeTimetableLabel
        }
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={() => setValidationModalOpen(true)}>
              <ShieldCheck className={cn('w-4 h-4', data.validation.isValid ? 'text-emerald-600' : 'text-red-600')} />
              {data.validation.isValid ? '0 Clashes' : `${data.validation.errorCount} Conflicts`}
            </Button>
            {canEdit && (
              <>
                <Button variant="secondary" size="sm" onClick={() => setVersionsModalOpen(true)}>
                  <History className="w-4 h-4" />
                  Versions
                </Button>
                <Button variant="secondary" size="sm" onClick={() => openAddModal()}>
                  <Plus className="w-4 h-4" />
                  Add Lecture
                </Button>
                <Button size="sm" onClick={() => navigate('/generate')}>
                  <Wand2 className="w-4 h-4" />
                  Auto Generate
                </Button>
              </>
            )}
          </>
        }
      />

      {/* Toolbar matching Edumerge Timetable Builder reference */}
      <Card className="p-3.5 mb-5 no-print">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* View mode segmented buttons */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['weekly', 'daily', 'monthly', 'semester'] as ViewMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setViewMode(mode)}
                className={cn(
                  'px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors cursor-pointer',
                  viewMode === mode
                    ? 'bg-white text-blue-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                )}
              >
                {mode}
              </button>
            ))}
          </div>

          {/* Entity filter selectors (hidden for students locked to their class) */}
          {user?.role !== 'STUDENT' && (
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={filterMode}
                onChange={(e) => {
                  setFilterMode(e.target.value as FilterMode);
                  setSelectedId('');
                }}
                className="h-8 px-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-blue-500"
              >
                <option value="class">By Class</option>
                <option value="department">By Department</option>
                <option value="faculty">By Faculty</option>
                <option value="subject">By Subject</option>
                <option value="room">By Room / Lab</option>
              </select>

              <select
                value={effectiveSelectedId}
                onChange={(e) => setSelectedId(e.target.value)}
                className="h-8 px-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 font-medium min-w-[160px] focus:outline-none focus:border-blue-500"
              >
                {filterMode === 'class' && data.classes.map((c) => (
                  <option key={c.id} value={c.id}>{c.name} ({c.semester})</option>
                ))}
                {filterMode === 'department' && data.departments.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
                {filterMode === 'faculty' && data.faculty.map((f) => (
                  <option key={f.id} value={f.id}>{f.name}</option>
                ))}
                {filterMode === 'subject' && data.subjects.map((s) => (
                  <option key={s.id} value={s.id}>{s.shortName} — {s.name}</option>
                ))}
                {filterMode === 'room' && data.rooms.map((r) => (
                  <option key={r.id} value={r.id}>{r.roomNumber} — {r.name}</option>
                ))}
              </select>
            </div>
          )}

          {/* Week navigation + Print / CSV */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setWeekOffset((w) => w - 1)}
              className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
              aria-label="Previous week"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setWeekOffset(0)}
              className="px-2.5 h-8 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap tabular-nums cursor-pointer"
            >
              {weekOffset === 0 ? 'This week' : weekLabel}
            </button>
            <button
              type="button"
              onClick={() => setWeekOffset((w) => w + 1)}
              className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
              aria-label="Next week"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <Button variant="secondary" size="sm" onClick={handleExportCsv}>
              <Download className="w-3.5 h-3.5" />
              CSV
            </Button>
            <Button variant="secondary" size="sm" onClick={() => window.print()}>
              <Printer className="w-3.5 h-3.5" />
              Print
            </Button>
            <Button
              variant={showSummary ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => setShowSummary((s) => !s)}
            >
              {showSummary ? 'Hide Summary' : 'Summary'}
            </Button>
          </div>
        </div>
      </Card>

      {/* WEEKLY TIMETABLE GRID */}
      {viewMode === 'weekly' && (
        <Card className="overflow-hidden mb-5">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200">
                  <th className="w-[122px] px-3 py-3 text-left text-xs font-semibold text-slate-600 border-r border-slate-200">
                    Time / Day
                  </th>
                  {workingDays.map((day) => (
                    <th key={day} className="px-3 py-3 text-left text-xs font-semibold text-slate-800 border-r last:border-r-0 border-slate-200">
                      {day}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {DEFAULT_TIME_SLOTS.map((slot) => {
                  if (slot.isBreak) {
                    const BreakIcon = slot.breakLabel?.includes('Lunch') ? Utensils : Coffee;
                    return (
                      <tr key={slot.id} className="bg-slate-50/80 border-b border-slate-200">
                        <td className="px-3 py-2 text-[11px] font-mono text-slate-500 border-r border-slate-200 whitespace-nowrap tabular-nums">
                          {slot.label}
                        </td>
                        <td colSpan={workingDays.length} className="px-3 py-2 text-center">
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
                            <BreakIcon className="w-3.5 h-3.5" />
                            {slot.breakLabel}
                          </span>
                        </td>
                      </tr>
                    );
                  }

                  return (
                    <tr key={slot.id} className="border-b last:border-b-0 border-slate-200 align-top">
                      <td className="px-3 py-3 border-r border-slate-200 bg-white">
                        <div className="text-xs font-semibold text-blue-700 font-mono">{slot.id}</div>
                        <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5 whitespace-nowrap">
                          {slot.label}
                        </div>
                      </td>

                      {workingDays.map((day) => {
                        const cellEntries = getEntriesAt(day, slot.id);
                        const cellKey = `${day}|${slot.id}`;
                        const isOver = dropTarget === cellKey;

                        return (
                          <td
                            key={cellKey}
                            onDragOver={(e) => {
                              if (!canEdit) return;
                              e.preventDefault();
                              setDropTarget(cellKey);
                            }}
                            onDragLeave={() => {
                              if (dropTarget === cellKey) setDropTarget(null);
                            }}
                            onDrop={() => handleDropOnCell(day, slot.id)}
                            className={cn(
                              'p-1.5 border-r last:border-r-0 border-slate-100 min-w-[140px] h-[94px] transition-colors',
                              isOver && 'bg-blue-50/80'
                            )}
                          >
                            {cellEntries.length === 0 ? (
                              canEdit ? (
                                <button
                                  type="button"
                                  onClick={() => openAddModal(day, slot.id)}
                                  className="w-full h-full min-h-[78px] rounded-lg border border-dashed border-transparent hover:border-slate-300 hover:bg-slate-50 text-slate-300 hover:text-slate-500 flex items-center justify-center transition-colors cursor-pointer"
                                  title={`Add lecture on ${day} ${slot.start}`}
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                              ) : (
                                <div className="w-full h-full min-h-[78px] flex items-center justify-center text-[11px] text-slate-300">
                                  —
                                </div>
                              )
                            ) : (
                              <div className="space-y-1.5">
                                {cellEntries.map((entry) => {
                                  const cont = isContinuationSlot(entry, slot.id);
                                  const subj = maps.subj.get(entry.subjectId);
                                  const fac = maps.fac.get(entry.facultyId);
                                  const room = maps.room.get(entry.roomId);
                                  const cls = maps.cls.get(entry.classId);
                                  const tint = getEntryCardStyle(entry.subjectId, entry.status, entry.type);
                                  const Icon = entry.type === 'Practical' ? FlaskConical : BookOpen;
                                  return (
                                    <div
                                      key={`${entry.id}-${slot.id}`}
                                      draggable={canEdit && !cont}
                                      onDragStart={() => setDragEntryId(entry.id)}
                                      onDragEnd={() => {
                                        setDragEntryId(null);
                                        setDropTarget(null);
                                      }}
                                      onClick={() => (canEdit ? openEditModal(entry) : undefined)}
                                      className={cn(
                                        'p-2.5 rounded-lg border text-left transition-all',
                                        tint.bg,
                                        tint.border,
                                        canEdit && 'cursor-pointer hover:shadow-sm',
                                        cont && 'opacity-80'
                                      )}
                                    >
                                      <div className="flex items-start justify-between gap-1.5">
                                        <span className={cn('text-xs font-semibold leading-snug', tint.title)}>
                                          {subj?.shortName || entry.subjectId}
                                          {cont ? ' (cont.)' : ''}
                                        </span>
                                        <Icon className={cn('w-3.5 h-3.5 shrink-0 mt-0.5', tint.accent)} />
                                      </div>
                                      <div className="text-[11px] text-slate-600 mt-1 truncate">
                                        {filterMode === 'faculty'
                                          ? `${cls?.name || entry.classId}`
                                          : fac?.shortName || entry.facultyId}
                                      </div>
                                      <div className="text-[11px] text-slate-500 flex items-center justify-between gap-1 mt-0.5">
                                        <span className="truncate font-mono">{room?.roomNumber || entry.roomId}</span>
                                        {entry.status !== 'Scheduled' && (
                                          <span className={cn('text-[10px] font-semibold', tint.accent)}>
                                            {entry.status}
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {canEdit && (
            <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 no-print">
              <span>Tip: Drag any lecture card to another cell to reschedule — conflicts are validated automatically before saving.</span>
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-blue-100 border border-blue-200" /> Theory</span>
                <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-emerald-100 border border-emerald-200" /> Practical</span>
                <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-orange-100 border border-orange-300" /> Changed</span>
                <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-red-100 border border-red-200" /> Cancelled</span>
              </div>
            </div>
          )}
        </Card>
      )}

      {/* DAILY VIEW */}
      {viewMode === 'daily' && (
        <Card className="p-5 mb-5">
          <div className="flex flex-wrap items-center gap-1.5 mb-4">
            {workingDays.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setSelectedDay(d)}
                className={cn(
                  'px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer border',
                  selectedDay === d
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                )}
              >
                {d}
              </button>
            ))}
          </div>
          <div className="space-y-2.5">
            {filteredEntries
              .filter((e) => e.day === selectedDay)
              .sort((a, b) => a.slotId.localeCompare(b.slotId))
              .map((entry) => {
                const subj = maps.subj.get(entry.subjectId);
                const fac = maps.fac.get(entry.facultyId);
                const room = maps.room.get(entry.roomId);
                const cls = maps.cls.get(entry.classId);
                const tint = getEntryCardStyle(entry.subjectId, entry.status, entry.type);
                return (
                  <div
                    key={entry.id}
                    onClick={() => (canEdit ? openEditModal(entry) : undefined)}
                    className={cn('p-4 rounded-xl border flex flex-wrap items-center justify-between gap-4', tint.bg, tint.border, canEdit && 'cursor-pointer')}
                  >
                    <div>
                      <div className={cn('text-sm font-semibold', tint.title)}>
                        {subj?.name || entry.subjectId} · {cls?.name || entry.classId}
                      </div>
                      <div className="text-xs text-slate-600 mt-1">
                        {fac?.name || entry.facultyId} · {room?.roomNumber || entry.roomId} ({room?.name}) · {entry.type}
                        {entry.status !== 'Scheduled' && ` · ${entry.status}`}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 text-xs font-mono font-medium text-slate-700 tabular-nums">
                      <Clock className="w-3.5 h-3.5" />
                      {formatSlotTime(entry.slotId, entry.durationSlots)}
                    </div>
                  </div>
                );
              })}
            {filteredEntries.filter((e) => e.day === selectedDay).length === 0 && (
              <p className="text-sm text-slate-500 py-8 text-center">No lectures scheduled on {selectedDay}.</p>
            )}
          </div>
        </Card>
      )}

      {/* MONTHLY / SEMESTER VIEW */}
      {(viewMode === 'monthly' || viewMode === 'semester') && (
        <Card className="p-5 mb-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-slate-900">
              {viewMode === 'monthly' ? `Monthly Schedule Overview — ${weekLabel}` : `Semester Plan — ${data.settings.academicYear} (${data.settings.semester})`}
            </h2>
            <span className="text-xs text-slate-500 tabular-nums">{filteredEntries.length} recurring sessions/week</span>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {workingDays.map((day) => {
              const dayList = filteredEntries
                .filter((e) => e.day === day)
                .sort((a, b) => a.slotId.localeCompare(b.slotId));
              return (
                <div key={day} className="border border-slate-200 rounded-xl p-4">
                  <div className="flex items-center justify-between mb-2.5">
                    <span className="text-xs font-semibold text-slate-900">{day}</span>
                    <span className="text-[11px] text-slate-400 tabular-nums">{dayList.length} session(s)</span>
                  </div>
                  <div className="space-y-1.5">
                    {dayList.map((e) => (
                      <div key={e.id} className="text-xs flex items-center justify-between gap-2 py-1 border-b last:border-b-0 border-slate-100">
                        <span className="font-medium text-slate-800 truncate">
                          {maps.subj.get(e.subjectId)?.shortName || e.subjectId}
                        </span>
                        <span className="text-[11px] font-mono text-slate-500 shrink-0 tabular-nums">
                          {formatSlotTime(e.slotId, e.durationSlots).split(' ')[0]} · {maps.room.get(e.roomId)?.roomNumber}
                        </span>
                      </div>
                    ))}
                    {dayList.length === 0 && <span className="text-xs text-slate-400">Free day</span>}
                  </div>
                </div>
              );
            })}
          </div>
          {viewMode === 'semester' && data.academicEvents.length > 0 && (
            <div className="mt-5 pt-4 border-t border-slate-200">
              <h3 className="text-xs font-semibold text-slate-700 mb-2.5 inline-flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-blue-600" />
                Key Academic Dates Affecting This Semester
              </h3>
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {data.academicEvents.slice(0, 8).map((ev) => (
                  <div key={ev.id} className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                    <div className="text-xs font-semibold text-slate-900 truncate">{ev.title}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">{ev.startDate} · {ev.type}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>
      )}

      {/* Bottom 4-panel analytics strip (hidden by default for a cleaner grid) */}
      {showSummary && (
      <div className="grid md:grid-cols-2 xl:grid-cols-4 gap-4 no-print">
        <Card className="p-4">
          <h3 className="text-xs font-semibold text-slate-900 mb-2">Workload Summary</h3>
          <div className="flex items-center gap-3">
            <div className="w-24 h-24 shrink-0 relative">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={workloadDonut} dataKey="value" innerRadius={28} outerRadius={40} paddingAngle={2}>
                    {workloadDonut.map((item, idx) => (
                      <Cell key={idx} fill={item.color} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="text-sm font-bold text-slate-900 tabular-nums">{totalHoursShown}</span>
                <span className="text-[9px] text-slate-400">hrs/wk</span>
              </div>
            </div>
            <div className="space-y-1.5 text-xs flex-1">
              {workloadDonut.map((item) => {
                const pct = totalHoursShown > 0 ? Math.round((item.value / totalHoursShown) * 100) : 0;
                return (
                  <div key={item.name} className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-slate-600">
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: item.color }} />
                      {item.name}
                    </span>
                    <span className="font-mono text-slate-900 tabular-nums">{pct}%</span>
                  </div>
                );
              })}
            </div>
          </div>
        </Card>

        <Card className="p-4">
          <h3 className="text-xs font-semibold text-slate-900 mb-3">Room Utilization</h3>
          <div className="space-y-2.5">
            {roomUtilBars.map((r) => (
              <div key={r.name} className="flex items-center gap-2 text-xs">
                <span className="w-12 text-slate-600 font-mono truncate">{r.name}</span>
                <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div className="h-full bg-blue-600 rounded-full" style={{ width: `${r.pct}%` }} />
                </div>
                <span className="w-8 text-right font-mono text-slate-700 tabular-nums">{r.pct}%</span>
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xs font-semibold text-slate-900">Substitutions & Changes</h3>
            <button onClick={() => navigate('/disruptions')} className="text-[11px] font-medium text-blue-600 cursor-pointer">
              Manage
            </button>
          </div>
          {recentChanges.length === 0 ? (
            <p className="text-xs text-slate-500 py-5 text-center">No substitutions applied in this version.</p>
          ) : (
            <div className="space-y-2">
              {recentChanges.slice(0, 3).map((e) => (
                <div key={e.id} className="text-xs flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-medium text-slate-900 truncate">{maps.subj.get(e.subjectId)?.shortName} · {maps.cls.get(e.classId)?.name}</div>
                    <div className="text-[11px] text-slate-500 truncate">{maps.fac.get(e.facultyId)?.shortName}</div>
                  </div>
                  <span className="text-[11px] font-medium text-amber-700 shrink-0">{e.status}</span>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-4">
          <h3 className="text-xs font-semibold text-slate-900 mb-2.5">Timetable Status</h3>
          <div className={cn('p-2.5 rounded-lg border mb-2.5', data.validation.isValid ? 'bg-emerald-50 border-emerald-200' : 'bg-red-50 border-red-200')}>
            <div className={cn('text-xs font-semibold flex items-center gap-1.5', data.validation.isValid ? 'text-emerald-800' : 'text-red-800')}>
              {data.validation.isValid ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertCircle className="w-3.5 h-3.5" />}
              {data.validation.isValid ? 'No Hard Conflicts Found' : `${data.validation.errorCount} Conflict(s) Detected`}
            </div>
          </div>
          <ul className="space-y-1.5 text-xs text-slate-600">
            {[
              { label: 'Class Conflicts', count: validationCounts.classClash },
              { label: 'Faculty Conflicts', count: validationCounts.teacherClash },
              { label: 'Room Conflicts', count: validationCounts.roomClash },
              { label: 'Workload Rules', count: validationCounts.workload },
            ].map((item) => (
              <li key={item.label} className="flex items-center justify-between">
                <span>{item.label}</span>
                <span className={cn('font-mono tabular-nums font-medium', item.count === 0 ? 'text-emerald-700' : 'text-red-600')}>
                  {item.count === 0 ? 'OK' : item.count}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
      )}

      {/* Add / Edit Lecture Modal */}
      <Modal
        open={Boolean(editingEntry) || creatingNew}
        onClose={() => {
          setEditingEntry(null);
          setCreatingNew(false);
        }}
        title={editingEntry ? 'Edit Scheduled Lecture' : 'Add Lecture to Timetable'}
        subtitle="Independent clash validation runs automatically before saving."
      >
        <form onSubmit={handleSaveEntry} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Class / Division">
              <select className={selectClass} value={formState.classId} onChange={(e) => setFormState({ ...formState, classId: e.target.value })}>
                {data.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </FormField>
            <FormField label="Subject">
              <select
                className={selectClass}
                value={formState.subjectId}
                onChange={(e) => {
                  const s = data.subjects.find((x) => x.id === e.target.value);
                  setFormState({
                    ...formState,
                    subjectId: e.target.value,
                    type: s?.type || 'Theory',
                    durationSlots: s?.durationSlots || 1,
                  });
                }}
              >
                {data.subjects.map((s) => <option key={s.id} value={s.id}>{s.shortName} — {s.name}</option>)}
              </select>
            </FormField>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Faculty">
              <select className={selectClass} value={formState.facultyId} onChange={(e) => setFormState({ ...formState, facultyId: e.target.value })}>
                {data.faculty.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
              </select>
            </FormField>
            <FormField label="Room / Laboratory">
              <select className={selectClass} value={formState.roomId} onChange={(e) => setFormState({ ...formState, roomId: e.target.value })}>
                {data.rooms.map((r) => <option key={r.id} value={r.id}>{r.roomNumber} ({r.type})</option>)}
              </select>
            </FormField>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <FormField label="Day">
              <select className={selectClass} value={formState.day} onChange={(e) => setFormState({ ...formState, day: e.target.value as DayOfWeek })}>
                {workingDays.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </FormField>
            <FormField label="Start Slot">
              <select className={selectClass} value={formState.slotId} onChange={(e) => setFormState({ ...formState, slotId: e.target.value })}>
                {TEACHING_SLOTS.map((s) => <option key={s.id} value={s.id}>{s.id} ({s.start})</option>)}
              </select>
            </FormField>
            <FormField label="Duration (hrs)">
              <select className={selectClass} value={formState.durationSlots} onChange={(e) => setFormState({ ...formState, durationSlots: Number(e.target.value) })}>
                <option value={1}>1 hour</option>
                <option value={2}>2 hours</option>
              </select>
            </FormField>
          </div>
          {formIssues.length > 0 && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 space-y-1">
              <div className="text-xs font-semibold text-red-800">Clash Validator Blocked Save:</div>
              {formIssues.map((iss) => (
                <div key={iss.id} className="text-xs text-red-700">· {iss.message}</div>
              ))}
            </div>
          )}
          <div className="flex items-center justify-between pt-3 border-t border-slate-100">
            <div>
              {editingEntry && (
                <Button type="button" variant="ghost" className="text-red-600 hover:bg-red-50" onClick={() => setDeleteTarget(editingEntry)}>
                  <Trash2 className="w-4 h-4" />
                  Delete
                </Button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button type="button" variant="secondary" onClick={() => { setEditingEntry(null); setCreatingNew(false); }}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? 'Validating...' : editingEntry ? 'Save Changes' : 'Add Lecture'}
              </Button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Clash Validation Report Modal */}
      <Modal
        open={validationModalOpen}
        onClose={() => setValidationModalOpen(false)}
        title="Independent Clash Validation Report"
        subtitle={`Checked deterministically · ${data.validation.errorCount} error(s) · ${data.validation.warningCount} warning(s)`}
        maxWidth="max-w-xl"
      >
        {data.validation.issues.length === 0 ? (
          <div className="py-8 text-center">
            <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto mb-2" />
            <div className="text-sm font-semibold text-slate-900">Timetable Passed Every Hard Constraint</div>
            <p className="text-xs text-slate-500 mt-1">Zero teacher, class, room, capacity, or equipment conflicts found.</p>
          </div>
        ) : (
          <div className="space-y-2.5 max-h-96 overflow-y-auto">
            {data.validation.issues.map((iss) => (
              <div
                key={iss.id}
                className={cn(
                  'p-3 rounded-lg border text-xs',
                  iss.severity === 'error'
                    ? 'bg-red-50 border-red-200 text-red-900'
                    : 'bg-amber-50 border-amber-200 text-amber-900'
                )}
              >
                <div className="font-semibold">{iss.category} · {iss.severity === 'error' ? 'Blocking Error' : 'Warning'}</div>
                <p className="mt-1">{iss.message}</p>
                {iss.suggestion && <p className="mt-1 opacity-80">Suggested fix: {iss.suggestion}</p>}
              </div>
            ))}
          </div>
        )}
      </Modal>

      {/* Version History & Rollback Modal */}
      <Modal
        open={versionsModalOpen}
        onClose={() => setVersionsModalOpen(false)}
        title="Timetable Version History"
        subtitle="Audit approved snapshots or restore a previous valid version."
        maxWidth="max-w-xl"
      >
        <div className="divide-y divide-slate-100">
          {data.versions.map((ver) => (
            <div key={ver.id} className="py-3.5 first:pt-0 last:pb-0 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-slate-900">{ver.label}</span>
                  <span className={cn('text-[11px] font-medium', ver.status === 'Published' ? 'text-emerald-700' : 'text-slate-400')}>
                    {ver.status}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">{ver.reason}</p>
                <div className="text-[11px] text-slate-400 mt-1 tabular-nums">
                  {new Date(ver.createdAt).toLocaleString('en-IN')} · By {ver.createdBy} · {ver.entriesCount} sessions
                </div>
              </div>
              {ver.status !== 'Published' && canEdit && (
                <Button variant="secondary" size="sm" onClick={() => handleRestoreVersion(ver.id, ver.label)}>
                  <RotateCcw className="w-3.5 h-3.5" />
                  Restore
                </Button>
              )}
            </div>
          ))}
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete lecture entry?"
        message="This removes the scheduled session from the active timetable. Affected users should be informed if needed."
        confirmLabel="Delete Lecture"
        danger
        onConfirm={handleDeleteEntry}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
