import React, { useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import { isAdminRole, isManagerRole } from '../lib/utils';
import { Button, Card, FormField, Modal, PageHeader, SearchInput, StatusText, inputClass, selectClass } from '../components/ui/Primitives';

export function SubjectsPage() {
  const { user, data, pushToast, refreshData } = useApp();
  const canEdit = isAdminRole(user?.role);
  const canDelete = isManagerRole(user?.role);

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'All' | 'Theory' | 'Practical'>('All');
  const [addOpen, setAddOpen] = useState(false);

  const [form, setForm] = useState({
    name: '',
    shortName: '',
    code: '',
    departmentId: '',
    semester: 'Sem 4',
    type: 'Theory' as 'Theory' | 'Practical',
    weeklyLectures: 3,
    minWorkingComputers: 0,
  });

  const filtered = useMemo(() => {
    if (!data) return [];
    return data.subjects.filter((s) => {
      if (typeFilter !== 'All' && s.type !== typeFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return s.name.toLowerCase().includes(q) || s.code.toLowerCase().includes(q) || s.shortName.toLowerCase().includes(q);
      }
      return true;
    });
  }, [data, typeFilter, search]);

  if (!data) return null;

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/subjects', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          departmentId: form.departmentId || data.departments[0]?.id,
          durationSlots: form.type === 'Practical' ? 2 : 1,
        }),
      });
      pushToast({ type: 'success', title: 'Subject added' });
      setAddOpen(false);
      setForm({ name: '', shortName: '', code: '', departmentId: '', semester: 'Sem 4', type: 'Theory', weeklyLectures: 3, minWorkingComputers: 0 });
      await refreshData();
    } catch (err) {
      pushToast({ type: 'error', title: 'Failed', message: err instanceof Error ? err.message : '' });
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiRequest(`/api/subjects/${id}`, { method: 'DELETE' });
      pushToast({ type: 'info', title: 'Subject deleted' });
      await refreshData();
    } catch (err) {
      pushToast({ type: 'error', title: 'Failed', message: err instanceof Error ? err.message : '' });
    }
  };

  return (
    <div>
      <PageHeader
        title="Subjects & Requirements"
        subtitle="Manage theory and practical subjects, weekly hour quotas, qualified faculty, and minimum working PC requirements."
        actions={
          canEdit && (
            <Button onClick={() => setAddOpen(true)}>
              <Plus className="w-4 h-4" />
              Add Subject
            </Button>
          )
        }
      />

      <Card className="overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <SearchInput value={search} onChange={setSearch} placeholder="Search subjects..." className="w-64" />
            <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as typeof typeFilter)} className="h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg">
              <option value="All">All Types</option>
              <option value="Theory">Theory</option>
              <option value="Practical">Practical</option>
            </select>
          </div>
          <span className="text-xs text-slate-500 tabular-nums">{filtered.length} subject(s)</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
              <tr>
                <th className="px-4 py-3 text-left font-medium">Subject</th>
                <th className="px-4 py-3 text-left font-medium">Code</th>
                <th className="px-4 py-3 text-left font-medium">Type</th>
                <th className="px-4 py-3 text-right font-medium">Hrs / Week</th>
                <th className="px-4 py-3 text-right font-medium">Min PCs</th>
                <th className="px-4 py-3 text-left font-medium">Qualified Faculty</th>
                {canDelete && <th className="px-4 py-3 text-right font-medium">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <div className="text-xs font-semibold text-slate-900">{s.name}</div>
                    <div className="text-[11px] text-slate-500">{s.semester} · {data.departments.find((d) => d.id === s.departmentId)?.code}</div>
                  </td>
                  <td className="px-4 py-3 text-xs font-mono text-slate-600">{s.code}</td>
                  <td className="px-4 py-3">
                    <StatusText label={s.type} tone={s.type === 'Practical' ? 'green' : 'blue'} />
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">{s.weeklyLectures}</td>
                  <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">{s.minWorkingComputers || '—'}</td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {s.qualifiedFacultyIds.map((id) => data.faculty.find((f) => f.id === id)?.shortName || id).join(', ') || 'None'}
                  </td>
                  {canDelete && (
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleDelete(s.id)}
                        className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Add Subject">
        <form onSubmit={handleAdd} className="space-y-3.5">
          <FormField label="Subject Name">
            <input className={inputClass} required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Short Label">
              <input className={inputClass} required placeholder="e.g. DSA" value={form.shortName} onChange={(e) => setForm({ ...form, shortName: e.target.value })} />
            </FormField>
            <FormField label="Course Code">
              <input className={inputClass} required placeholder="CS405" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} />
            </FormField>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Department">
              <select className={selectClass} value={form.departmentId} onChange={(e) => setForm({ ...form, departmentId: e.target.value })}>
                {data.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </FormField>
            <FormField label="Type">
              <select className={selectClass} value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as 'Theory' | 'Practical' })}>
                <option value="Theory">Theory</option>
                <option value="Practical">Practical</option>
              </select>
            </FormField>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Weekly Hours">
              <input type="number" className={inputClass} value={form.weeklyLectures} onChange={(e) => setForm({ ...form, weeklyLectures: Number(e.target.value) })} />
            </FormField>
            {form.type === 'Practical' && (
              <FormField label="Min Working PCs">
                <input type="number" className={inputClass} value={form.minWorkingComputers} onChange={(e) => setForm({ ...form, minWorkingComputers: Number(e.target.value) })} />
              </FormField>
            )}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button type="submit">Add Subject</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
