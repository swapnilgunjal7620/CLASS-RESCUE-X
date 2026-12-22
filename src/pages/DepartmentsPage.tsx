import React, { useState } from 'react';
import { Building2, Plus, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import { isAdminRole, isManagerRole } from '../lib/utils';
import { Button, Card, FormField, Modal, PageHeader, inputClass, selectClass } from '../components/ui/Primitives';

export function DepartmentsPage() {
  const { user, data, pushToast, refreshData } = useApp();
  const canEdit = isAdminRole(user?.role);
  const canDelete = isManagerRole(user?.role);

  const [deptOpen, setDeptOpen] = useState(false);
  const [classOpen, setClassOpen] = useState(false);
  const [deptForm, setDeptForm] = useState({ name: '', code: '', hodName: '', building: 'Innovation Block A', description: '' });
  const [classForm, setClassForm] = useState({ name: '', departmentId: '', academicYear: 'SY', semester: 'Sem 4', division: 'A', studentCount: 60 });

  if (!data) return null;

  const handleAddDept = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/departments', { method: 'POST', body: JSON.stringify(deptForm) });
      pushToast({ type: 'success', title: 'Department added' });
      setDeptOpen(false);
      setDeptForm({ name: '', code: '', hodName: '', building: 'Innovation Block A', description: '' });
      await refreshData();
    } catch (err) {
      pushToast({ type: 'error', title: 'Failed', message: err instanceof Error ? err.message : '' });
    }
  };

  const handleAddClass = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/classes', {
        method: 'POST',
        body: JSON.stringify({ ...classForm, departmentId: classForm.departmentId || data.departments[0]?.id }),
      });
      pushToast({ type: 'success', title: 'Class division added' });
      setClassOpen(false);
      setClassForm({ name: '', departmentId: '', academicYear: 'SY', semester: 'Sem 4', division: 'A', studentCount: 60 });
      await refreshData();
    } catch (err) {
      pushToast({ type: 'error', title: 'Failed', message: err instanceof Error ? err.message : '' });
    }
  };

  const handleDeleteClass = async (id: string) => {
    try {
      await apiRequest(`/api/classes/${id}`, { method: 'DELETE' });
      pushToast({ type: 'info', title: 'Class removed' });
      await refreshData();
    } catch (err) {
      pushToast({ type: 'error', title: 'Failed', message: err instanceof Error ? err.message : '' });
    }
  };

  return (
    <div>
      <PageHeader
        title="Departments & Classes"
        subtitle="Organize academic departments, heads, student divisions, and assigned rooms."
        actions={
          canEdit && (
            <>
              <Button variant="secondary" onClick={() => setClassOpen(true)}>
                <Plus className="w-4 h-4" />
                Add Class
              </Button>
              <Button onClick={() => setDeptOpen(true)}>
                <Plus className="w-4 h-4" />
                Add Department
              </Button>
            </>
          )
        }
      />

      {/* Departments Grid */}
      <div className="grid md:grid-cols-3 gap-4 mb-6">
        {data.departments.map((d) => {
          const deptClasses = data.classes.filter((c) => c.departmentId === d.id);
          const deptFaculty = data.faculty.filter((f) => f.departmentId === d.id);
          const deptStudents = deptClasses.reduce((acc, c) => acc + c.studentCount, 0);
          return (
            <Card key={d.id} className="p-5">
              <div className="flex items-start justify-between gap-2">
                <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                  <Building2 className="w-4 h-4" />
                </div>
                <span className="text-xs font-mono font-semibold text-slate-400">{d.code}</span>
              </div>
              <h2 className="text-base font-semibold text-slate-900 mt-3">{d.name}</h2>
              <p className="text-xs text-slate-500 mt-0.5">HOD: {d.hodName} · {d.building}</p>
              <div className="grid grid-cols-3 gap-2 mt-4 pt-3 border-t border-slate-100 text-xs">
                <div>
                  <div className="text-slate-400">Classes</div>
                  <div className="font-semibold text-slate-900 tabular-nums">{deptClasses.length}</div>
                </div>
                <div>
                  <div className="text-slate-400">Faculty</div>
                  <div className="font-semibold text-slate-900 tabular-nums">{deptFaculty.length}</div>
                </div>
                <div>
                  <div className="text-slate-400">Students</div>
                  <div className="font-semibold text-slate-900 tabular-nums">{deptStudents}</div>
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      {/* Classes & Divisions Table */}
      <Card className="overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Classes & Divisions</h2>
          <span className="text-xs text-slate-500 tabular-nums">{data.classes.length} total</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
              <tr>
                <th className="px-4 py-3 text-left font-medium">Class</th>
                <th className="px-4 py-3 text-left font-medium">Department</th>
                <th className="px-4 py-3 text-left font-medium">Year / Semester</th>
                <th className="px-4 py-3 text-left font-medium">Home Room</th>
                <th className="px-4 py-3 text-right font-medium">Enrollment</th>
                <th className="px-4 py-3 text-right font-medium">Subjects</th>
                {canDelete && <th className="px-4 py-3 text-right font-medium">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.classes.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-semibold text-slate-900">{c.name}</td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {data.departments.find((d) => d.id === c.departmentId)?.name || c.departmentId}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">{c.academicYear} · {c.semester}</td>
                  <td className="px-4 py-3 text-xs font-mono text-slate-600">
                    {data.rooms.find((r) => r.id === c.defaultRoomId)?.roomNumber || '—'}
                  </td>
                  <td className="px-4 py-3 text-right text-xs font-mono tabular-nums">{c.studentCount}</td>
                  <td className="px-4 py-3 text-right text-xs font-mono tabular-nums">{c.subjectIds.length}</td>
                  {canDelete && (
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleDeleteClass(c.id)}
                        className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                        aria-label={`Delete ${c.name}`}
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

      <Modal open={deptOpen} onClose={() => setDeptOpen(false)} title="Add Department">
        <form onSubmit={handleAddDept} className="space-y-3.5">
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <FormField label="Department Name">
                <input className={inputClass} required value={deptForm.name} onChange={(e) => setDeptForm({ ...deptForm, name: e.target.value })} />
              </FormField>
            </div>
            <FormField label="Code">
              <input className={inputClass} required placeholder="MECH" value={deptForm.code} onChange={(e) => setDeptForm({ ...deptForm, code: e.target.value })} />
            </FormField>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Head of Department">
              <input className={inputClass} value={deptForm.hodName} onChange={(e) => setDeptForm({ ...deptForm, hodName: e.target.value })} />
            </FormField>
            <FormField label="Building">
              <input className={inputClass} value={deptForm.building} onChange={(e) => setDeptForm({ ...deptForm, building: e.target.value })} />
            </FormField>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setDeptOpen(false)}>Cancel</Button>
            <Button type="submit">Create Department</Button>
          </div>
        </form>
      </Modal>

      <Modal open={classOpen} onClose={() => setClassOpen(false)} title="Add Class / Division">
        <form onSubmit={handleAddClass} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Class Name">
              <input className={inputClass} required placeholder="e.g. TY-B" value={classForm.name} onChange={(e) => setClassForm({ ...classForm, name: e.target.value })} />
            </FormField>
            <FormField label="Department">
              <select className={selectClass} value={classForm.departmentId} onChange={(e) => setClassForm({ ...classForm, departmentId: e.target.value })}>
                {data.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </FormField>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <FormField label="Academic Year">
              <select className={selectClass} value={classForm.academicYear} onChange={(e) => setClassForm({ ...classForm, academicYear: e.target.value })}>
                <option value="FE">FE</option>
                <option value="SY">SY</option>
                <option value="TY">TY</option>
                <option value="BE">BE</option>
              </select>
            </FormField>
            <FormField label="Semester">
              <input className={inputClass} value={classForm.semester} onChange={(e) => setClassForm({ ...classForm, semester: e.target.value })} />
            </FormField>
            <FormField label="Enrollment">
              <input type="number" className={inputClass} value={classForm.studentCount} onChange={(e) => setClassForm({ ...classForm, studentCount: Number(e.target.value) })} />
            </FormField>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setClassOpen(false)}>Cancel</Button>
            <Button type="submit">Create Class</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
