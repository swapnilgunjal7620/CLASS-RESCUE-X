import React, { useState } from 'react';
import { Calendar, Plus, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import { isAdminRole, isManagerRole } from '../lib/utils';
import { AcademicEvent } from '../types/classrescue';
import { Button, Card, FormField, Modal, PageHeader, StatusText, inputClass, selectClass, textareaClass } from '../components/ui/Primitives';

export function CalendarPage() {
  const { user, data, pushToast, refreshData } = useApp();
  const canEdit = isAdminRole(user?.role);
  const canDelete = isManagerRole(user?.role);

  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState({
    title: '',
    type: 'College Event' as AcademicEvent['type'],
    startDate: '2027-01-15',
    endDate: '2027-01-15',
    description: '',
    isNonWorking: false,
  });

  if (!data) return null;

  const sorted = [...data.academicEvents].sort((a, b) => a.startDate.localeCompare(b.startDate));

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/academic-events', { method: 'POST', body: JSON.stringify(form) });
      pushToast({ type: 'success', title: 'Academic event added' });
      setAddOpen(false);
      setForm({ title: '', type: 'College Event', startDate: '2027-01-15', endDate: '2027-01-15', description: '', isNonWorking: false });
      await refreshData();
    } catch (err) {
      pushToast({ type: 'error', title: 'Failed', message: err instanceof Error ? err.message : '' });
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiRequest(`/api/academic-events/${id}`, { method: 'DELETE' });
      pushToast({ type: 'info', title: 'Event deleted' });
      await refreshData();
    } catch (err) {
      pushToast({ type: 'error', title: 'Failed', message: err instanceof Error ? err.message : '' });
    }
  };

  return (
    <div>
      <PageHeader
        title="Academic Calendar"
        subtitle={`Key semester dates, examinations, public holidays, and workshops · ${data.settings.academicYear}`}
        actions={
          canEdit && (
            <Button onClick={() => setAddOpen(true)}>
              <Plus className="w-4 h-4" />
              Add Event
            </Button>
          )
        }
      />

      <Card className="divide-y divide-slate-100 overflow-hidden">
        {sorted.map((ev) => (
          <div key={ev.id} className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/60">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                <Calendar className="w-4 h-4" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">{ev.title}</h3>
                  <StatusText
                    label={ev.type}
                    tone={ev.isNonWorking ? 'amber' : 'blue'}
                  />
                </div>
                <p className="text-xs text-slate-500 mt-0.5">{ev.description}</p>
              </div>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <div className="text-right font-mono text-xs text-slate-700 tabular-nums">
                <div>{ev.startDate}</div>
                {ev.endDate !== ev.startDate && <div className="text-[11px] text-slate-400">to {ev.endDate}</div>}
              </div>
              {canDelete && (
                <button
                  type="button"
                  onClick={() => handleDelete(ev.id)}
                  className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        ))}
      </Card>

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Add Academic Calendar Event">
        <form onSubmit={handleAdd} className="space-y-3.5">
          <FormField label="Event Title">
            <input className={inputClass} required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          </FormField>
          <FormField label="Event Type">
            <select className={selectClass} value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as AcademicEvent['type'] })}>
              {['Semester', 'Holiday', 'Public Holiday', 'Exam', 'Internal Assessment', 'Practical Exam', 'College Event', 'Workshop', 'Seminar', 'Department Event'].map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Start Date">
              <input type="date" className={inputClass} value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
            </FormField>
            <FormField label="End Date">
              <input type="date" className={inputClass} value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
            </FormField>
          </div>
          <FormField label="Description">
            <textarea className={textareaClass} rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </FormField>
          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input type="checkbox" checked={form.isNonWorking} onChange={(e) => setForm({ ...form, isNonWorking: e.target.checked })} className="rounded text-blue-600" />
            Non-working teaching day (respected by timetable generator)
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button type="submit">Add Event</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
