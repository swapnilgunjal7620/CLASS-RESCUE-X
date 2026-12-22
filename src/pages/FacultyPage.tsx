import React, { useMemo, useState } from 'react';
import { CalendarClock, Plus } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import { formatSlotTime, isAdminRole } from '../lib/utils';
import { Faculty } from '../types/classrescue';
import { Button, Card, FormField, Modal, PageHeader, SearchInput, StatusText, inputClass, selectClass } from '../components/ui/Primitives';

export function FacultyPage() {
  const { user, data, pushToast, refreshData } = useApp();
  const canEdit = isAdminRole(user?.role);

  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('All');
  const [selectedFaculty, setSelectedFaculty] = useState<Faculty | null>(null);
  const [addOpen, setAddOpen] = useState(false);

  const [form, setForm] = useState({
    name: '',
    departmentId: '',
    designation: 'Assistant Professor',
    email: '',
    phone: '',
    maxWeeklyHours: 18,
    maxDailyHours: 5,
  });

  const weeklyLoadMap = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of data?.timetable || []) {
      if (e.status === 'Cancelled') continue;
      m.set(e.facultyId, (m.get(e.facultyId) || 0) + e.durationSlots);
    }
    return m;
  }, [data]);

  const filtered = useMemo(() => {
    if (!data) return [];
    return data.faculty.filter((f) => {
      if (deptFilter !== 'All' && f.departmentId !== deptFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return f.name.toLowerCase().includes(q) || f.employeeCode.toLowerCase().includes(q) || f.designation.toLowerCase().includes(q);
      }
      return true;
    });
  }, [data, deptFilter, search]);

  if (!data) return null;

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/faculty', {
        method: 'POST',
        body: JSON.stringify({ ...form, departmentId: form.departmentId || data.departments[0]?.id }),
      });
      pushToast({ type: 'success', title: 'Faculty member added' });
      setAddOpen(false);
      setForm({ name: '', departmentId: '', designation: 'Assistant Professor', email: '', phone: '', maxWeeklyHours: 18, maxDailyHours: 5 });
      await refreshData();
    } catch (err) {
      pushToast({ type: 'error', title: 'Failed', message: err instanceof Error ? err.message : '' });
    }
  };

  const handleStatusChange = async (fac: Faculty, status: Faculty['status']) => {
    try {
      await apiRequest(`/api/faculty/${fac.id}`, { method: 'PUT', body: JSON.stringify({ status }) });
      pushToast({ type: 'success', title: `${fac.shortName} status set to ${status}` });
      await refreshData();
    } catch (err) {
      pushToast({ type: 'error', title: 'Failed', message: err instanceof Error ? err.message : '' });
    }
  };

  return (
    <div>
      <PageHeader
        title="Faculty Management"
        subtitle="Track qualifications, weekly teaching workload, availability, substitute history, and individual schedules."
        actions={
          canEdit && (
            <Button onClick={() => setAddOpen(true)}>
              <Plus className="w-4 h-4" />
              Add Faculty
            </Button>
          )
        }
      />

      <Card className="overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <SearchInput value={search} onChange={setSearch} placeholder="Search faculty..." className="w-64" />
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg"
            >
              <option value="All">All Departments</option>
              {data.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </div>
          <span className="text-xs text-slate-500 tabular-nums">{filtered.length} faculty members</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
              <tr>
                <th className="px-4 py-3 text-left font-medium">Faculty</th>
                <th className="px-4 py-3 text-left font-medium">Department</th>
                <th className="px-4 py-3 text-left font-medium">Qualified Subjects</th>
                <th className="px-4 py-3 text-left font-medium">Weekly Load</th>
                <th className="px-4 py-3 text-left font-medium">Status</th>
                <th className="px-4 py-3 text-right font-medium">Schedule</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((f) => {
                const hrs = weeklyLoadMap.get(f.id) || 0;
                const pct = Math.min(100, Math.round((hrs / Math.max(1, f.maxWeeklyHours)) * 100));
                const dept = data.departments.find((d) => d.id === f.departmentId);
                return (
                  <tr key={f.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900 text-xs">{f.name}</div>
                      <div className="text-[11px] text-slate-500">{f.employeeCode} · {f.designation}</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{dept?.code || f.departmentId}</td>
                    <td className="px-4 py-3 text-xs text-slate-600 max-w-[220px] truncate">
                      {f.qualifiedSubjectIds.map((id) => data.subjects.find((s) => s.id === id)?.shortName || id).join(', ') || '—'}
                    </td>
                    <td className="px-4 py-3 w-40">
                      <div className="flex items-center justify-between text-[11px] tabular-nums mb-1">
                        <span className="font-medium text-slate-700">{hrs}/{f.maxWeeklyHours} hrs</span>
                        <span className="text-slate-400">{pct}%</span>
                      </div>
                      <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div className={pct >= 90 ? 'h-full bg-amber-500' : 'h-full bg-blue-600'} style={{ width: `${pct}%` }} />
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {canEdit ? (
                        <select
                          value={f.status}
                          onChange={(e) => handleStatusChange(f, e.target.value as Faculty['status'])}
                          className="h-8 px-2 text-xs bg-white border border-slate-200 rounded-md"
                        >
                          <option value="Available">Available</option>
                          <option value="On Leave">On Leave</option>
                          <option value="Partial Leave">Partial Leave</option>
                          <option value="Busy">Busy</option>
                        </select>
                      ) : (
                        <StatusText label={f.status} tone={f.status === 'Available' ? 'green' : 'amber'} />
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button variant="secondary" size="sm" onClick={() => setSelectedFaculty(f)}>
                        <CalendarClock className="w-3.5 h-3.5" />
                        Timetable
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Individual Faculty Timetable Modal */}
      <Modal
        open={Boolean(selectedFaculty)}
        onClose={() => setSelectedFaculty(null)}
        title={selectedFaculty ? `${selectedFaculty.name} — Schedule` : ''}
        subtitle={selectedFaculty ? `${selectedFaculty.designation} · ${selectedFaculty.substituteHistory.length} substitute duties recorded` : ''}
        maxWidth="max-w-2xl"
      >
        {selectedFaculty && (
          <div className="space-y-2.5 max-h-96 overflow-y-auto">
            {data.timetable
              .filter((e) => e.facultyId === selectedFaculty.id && e.status !== 'Cancelled')
              .sort((a, b) => a.day.localeCompare(b.day) || a.slotId.localeCompare(b.slotId))
              .map((e) => (
                <div key={e.id} className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="font-semibold text-slate-900">
                      {data.subjects.find((s) => s.id === e.subjectId)?.name || e.subjectId}
                    </div>
                    <div className="text-slate-500 mt-0.5">
                      {data.classes.find((c) => c.id === e.classId)?.name} · {data.rooms.find((r) => r.id === e.roomId)?.roomNumber} · {e.type}
                    </div>
                  </div>
                  <div className="text-right font-mono text-slate-700 tabular-nums shrink-0">
                    <div>{e.day}</div>
                    <div className="text-[11px] text-slate-500">{formatSlotTime(e.slotId, e.durationSlots)}</div>
                  </div>
                </div>
              ))}
          </div>
        )}
      </Modal>

      {/* Add Faculty Modal */}
      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Add Faculty Member">
        <form onSubmit={handleAdd} className="space-y-3.5">
          <FormField label="Full Name">
            <input className={inputClass} required placeholder="e.g. Prof. Rahul Sharma" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Department">
              <select className={selectClass} value={form.departmentId} onChange={(e) => setForm({ ...form, departmentId: e.target.value })}>
                {data.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </FormField>
            <FormField label="Designation">
              <input className={inputClass} value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} />
            </FormField>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Email">
              <input type="email" className={inputClass} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </FormField>
            <FormField label="Phone">
              <input className={inputClass} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </FormField>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Max Weekly Hours">
              <input type="number" className={inputClass} value={form.maxWeeklyHours} onChange={(e) => setForm({ ...form, maxWeeklyHours: Number(e.target.value) })} />
            </FormField>
            <FormField label="Max Daily Hours">
              <input type="number" className={inputClass} value={form.maxDailyHours} onChange={(e) => setForm({ ...form, maxDailyHours: Number(e.target.value) })} />
            </FormField>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button type="submit">Save Faculty</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
