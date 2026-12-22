import React, { useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import { isAdminRole, isManagerRole } from '../lib/utils';
import { Button, Card, FormField, Modal, PageHeader, SearchInput, StatusText, inputClass, selectClass } from '../components/ui/Primitives';

export function StudentsPage() {
  const { user, data, pushToast, refreshData } = useApp();
  const canEdit = isAdminRole(user?.role);
  const canDelete = isManagerRole(user?.role);

  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('All');
  const [addOpen, setAddOpen] = useState(false);

  const [form, setForm] = useState({
    name: '',
    classId: '',
    email: '',
    phone: '',
    enrollmentStatus: 'Active',
  });

  const filtered = useMemo(() => {
    if (!data) return [];
    return data.students.filter((s) => {
      if (classFilter !== 'All' && s.classId !== classFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return s.name.toLowerCase().includes(q) || s.studentCode.toLowerCase().includes(q) || s.email.toLowerCase().includes(q);
      }
      return true;
    });
  }, [data, classFilter, search]);

  if (!data) return null;

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const cls = data.classes.find((c) => c.id === (form.classId || data.classes[0]?.id));
    try {
      await apiRequest('/api/students', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          classId: cls?.id,
          departmentId: cls?.departmentId,
          academicYear: cls?.academicYear,
          division: cls?.division,
        }),
      });
      pushToast({ type: 'success', title: 'Student added' });
      setAddOpen(false);
      setForm({ name: '', classId: '', email: '', phone: '', enrollmentStatus: 'Active' });
      await refreshData();
    } catch (err) {
      pushToast({ type: 'error', title: 'Failed', message: err instanceof Error ? err.message : '' });
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiRequest(`/api/students/${id}`, { method: 'DELETE' });
      pushToast({ type: 'info', title: 'Student record removed' });
      await refreshData();
    } catch (err) {
      pushToast({ type: 'error', title: 'Failed', message: err instanceof Error ? err.message : '' });
    }
  };

  return (
    <div>
      <PageHeader
        title="Student Management"
        subtitle="Sample directory representing enrolled students. Students only see timetables for their assigned class and division."
        actions={
          canEdit && (
            <Button onClick={() => setAddOpen(true)}>
              <Plus className="w-4 h-4" />
              Add Student
            </Button>
          )
        }
      />

      <Card className="overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <SearchInput value={search} onChange={setSearch} placeholder="Search name, ID, email..." className="w-64" />
            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg"
            >
              <option value="All">All Classes</option>
              {data.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <span className="text-xs text-slate-500 tabular-nums">{filtered.length} student record(s)</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
              <tr>
                <th className="px-4 py-3 text-left font-medium">Student</th>
                <th className="px-4 py-3 text-left font-medium">ID</th>
                <th className="px-4 py-3 text-left font-medium">Class & Div</th>
                <th className="px-4 py-3 text-left font-medium">Contact</th>
                <th className="px-4 py-3 text-left font-medium">Status</th>
                {canDelete && <th className="px-4 py-3 text-right font-medium">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 text-xs font-semibold text-slate-900">{s.name}</td>
                  <td className="px-4 py-3 text-xs font-mono text-slate-500">{s.studentCode}</td>
                  <td className="px-4 py-3 text-xs text-slate-700">
                    {data.classes.find((c) => c.id === s.classId)?.name || s.classId} · Div {s.division}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500">{s.email}</td>
                  <td className="px-4 py-3">
                    <StatusText label={s.enrollmentStatus} tone={s.enrollmentStatus === 'Active' ? 'green' : 'slate'} />
                  </td>
                  {canDelete && (
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleDelete(s.id)}
                        className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                        aria-label={`Remove ${s.name}`}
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

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Add Student">
        <form onSubmit={handleAdd} className="space-y-3.5">
          <FormField label="Full Name">
            <input className={inputClass} required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </FormField>
          <FormField label="Class & Division">
            <select className={selectClass} value={form.classId} onChange={(e) => setForm({ ...form, classId: e.target.value })}>
              {data.classes.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.semester})</option>)}
            </select>
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Email">
              <input type="email" className={inputClass} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </FormField>
            <FormField label="Phone">
              <input className={inputClass} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </FormField>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button type="submit">Add Student</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
