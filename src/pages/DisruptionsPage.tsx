import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, FlaskConical, Plus, XCircle } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import { cn, isManagerRole, timeAgo } from '../lib/utils';
import { DAYS_OF_WEEK, DayOfWeek, Disruption, TEACHING_SLOTS } from '../types/classrescue';
import { Button, Card, FormField, Modal, PageHeader, StatusText, inputClass, selectClass, textareaClass } from '../components/ui/Primitives';

export function DisruptionsPage() {
  const { user, data, pushToast, refreshData } = useApp();
  const canApprove = isManagerRole(user?.role);

  const [tab, setTab] = useState<'queue' | 'leaves' | 'history'>('queue');
  const [reportOpen, setReportOpen] = useState(false);
  const [simulateMode, setSimulateMode] = useState(false);
  const [simResult, setSimResult] = useState<{ disruption: Disruption; explanation: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [form, setForm] = useState({
    type: 'Faculty Absence' as Disruption['type'],
    title: '',
    description: '',
    targetDay: 'Tuesday' as DayOfWeek,
    afterSlotId: '',
    facultyId: '',
    roomId: '',
    reportedWorkingPcs: '',
  });

  if (!data) return null;

  const activeQueue = data.disruptions.filter((d) => d.status === 'Pending Review' || d.status === 'Proposed');
  const historyList = data.disruptions.filter((d) => d.status === 'Approved' || d.status === 'Rejected' || d.status === 'Resolved');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payload = {
        type: form.type,
        title: form.title || `${form.type} on ${form.targetDay}`,
        description: form.description || form.title,
        targetDay: form.targetDay,
        afterSlotId: form.afterSlotId || undefined,
        facultyIds: form.facultyId ? [form.facultyId] : [],
        roomIds: form.roomId ? [form.roomId] : [],
        reportedWorkingPcs: form.reportedWorkingPcs ? Number(form.reportedWorkingPcs) : undefined,
      };
      if (simulateMode) {
        const res = await apiRequest<{ disruption: Disruption; explanation: string }>('/api/rescue/simulate', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setSimResult(res);
        pushToast({ type: 'info', title: 'What-if simulation complete', message: 'Live timetable was NOT modified.' });
      } else {
        await apiRequest('/api/disruptions', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        pushToast({ type: 'success', title: 'Disruption logged', message: 'Rescue plan generated for coordinator review.' });
        setReportOpen(false);
        await refreshData();
      }
    } catch (err) {
      pushToast({ type: 'error', title: 'Operation failed', message: err instanceof Error ? err.message : '' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleApprove = async (d: Disruption) => {
    try {
      const res = await apiRequest<{ notificationsSent: number }>(`/api/disruptions/${d.id}/approve`, {
        method: 'POST',
        body: JSON.stringify({ selectedActionIds: d.selectedActionIds }),
      });
      pushToast({
        type: 'success',
        title: 'Rescue plan approved',
        message: `Timetable updated & ${res.notificationsSent} targeted notification(s) sent.`,
      });
      await refreshData();
    } catch (err) {
      pushToast({ type: 'error', title: 'Approval blocked', message: err instanceof Error ? err.message : '' });
    }
  };

  const handleReject = async (id: string) => {
    try {
      await apiRequest(`/api/disruptions/${id}/reject`, { method: 'POST' });
      pushToast({ type: 'info', title: 'Proposal rejected' });
      await refreshData();
    } catch (err) {
      pushToast({ type: 'error', title: 'Reject failed', message: err instanceof Error ? err.message : '' });
    }
  };

  const renderDisruptionCard = (d: Disruption) => (
    <Card key={d.id} className="p-5">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3 border-b border-slate-100">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-slate-900">{d.title}</h3>
            <StatusText
              label={d.severity}
              tone={d.severity === 'Critical' || d.severity === 'High' ? 'red' : 'amber'}
            />
            <StatusText
              label={d.status}
              tone={d.status === 'Approved' ? 'green' : d.status === 'Rejected' ? 'slate' : 'blue'}
            />
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {d.type} · {d.targetDay} · Reported by {d.reportedBy} · {timeAgo(d.reportedAt)}
          </p>
        </div>
        {canApprove && (d.status === 'Proposed' || d.status === 'Pending Review') && (
          <div className="flex items-center gap-2 shrink-0">
            <Button size="sm" onClick={() => handleApprove(d)}>
              <CheckCircle2 className="w-3.5 h-3.5" />
              Approve & Apply
            </Button>
            <Button size="sm" variant="secondary" onClick={() => handleReject(d.id)}>
              <XCircle className="w-3.5 h-3.5" />
              Reject
            </Button>
          </div>
        )}
      </div>

      {d.explanation && <p className="text-xs text-slate-600 mt-3">{d.explanation}</p>}

      {d.proposedActions.length > 0 && (
        <div className="mt-3 space-y-2">
          {d.proposedActions.map((act) => (
            <div key={act.id} className={cn('p-3 rounded-lg border text-xs', act.isValid ? 'bg-slate-50 border-slate-200' : 'bg-red-50 border-red-200')}>
              <div className="flex items-center justify-between gap-2 font-semibold text-slate-900">
                <span>{act.title}</span>
                <span className={act.isValid ? 'text-emerald-700' : 'text-red-700'}>
                  {act.isValid ? 'Validated' : 'Conflict'}
                </span>
              </div>
              <div className="text-slate-600 mt-1">{act.description}</div>
              <div className="text-[11px] font-mono text-slate-500 mt-1">
                {act.before.facultyName} · {act.before.roomNumber} · {act.before.day} {act.before.slotLabel}
                {' → '}
                {act.after.facultyName} · {act.after.roomNumber} · {act.after.day} {act.after.slotLabel}
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );

  return (
    <div>
      <PageHeader
        title="Disruptions & What-If Simulator"
        subtitle="Manage teacher absences, room/lab closures, leave requests, and preview rescue plans before approval."
        actions={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                setSimulateMode(true);
                setSimResult(null);
                setReportOpen(true);
              }}
            >
              <FlaskConical className="w-4 h-4 text-blue-600" />
              What-If Simulator
            </Button>
            <Button
              onClick={() => {
                setSimulateMode(false);
                setSimResult(null);
                setReportOpen(true);
              }}
            >
              <Plus className="w-4 h-4" />
              Report Disruption
            </Button>
          </>
        }
      />

      <div className="flex items-center gap-1 p-1 bg-slate-200/60 rounded-lg w-fit mb-5">
        {[
          { id: 'queue', label: `Pending Review (${activeQueue.length})` },
          { id: 'leaves', label: `Leave Requests (${data.leaveRequests.length})` },
          { id: 'history', label: `History (${historyList.length})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as 'queue' | 'leaves' | 'history')}
            className={cn(
              'px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer',
              tab === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'queue' && (
        <div className="space-y-4">
          {activeQueue.length === 0 ? (
            <Card className="py-12 text-center">
              <CheckCircle2 className="w-7 h-7 text-emerald-600 mx-auto mb-2" />
              <div className="text-sm font-semibold text-slate-900">No pending disruptions</div>
              <p className="text-xs text-slate-500 mt-1">All disruptions have been reviewed or resolved.</p>
            </Card>
          ) : (
            activeQueue.map(renderDisruptionCard)
          )}
        </div>
      )}

      {tab === 'leaves' && (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-3 text-left font-medium">Faculty</th>
                  <th className="px-4 py-3 text-left font-medium">Date / Day</th>
                  <th className="px-4 py-3 text-left font-medium">Type</th>
                  <th className="px-4 py-3 text-left font-medium">Reason</th>
                  <th className="px-4 py-3 text-left font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.leaveRequests.map((lv) => {
                  const fac = data.faculty.find((f) => f.id === lv.facultyId);
                  return (
                    <tr key={lv.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-medium text-slate-900">{fac?.name || lv.facultyId}</td>
                      <td className="px-4 py-3 text-slate-600 tabular-nums">{lv.date} · {lv.day}</td>
                      <td className="px-4 py-3 text-slate-600">{lv.type}</td>
                      <td className="px-4 py-3 text-slate-600">{lv.reason}</td>
                      <td className="px-4 py-3">
                        <StatusText
                          label={lv.status}
                          tone={lv.status === 'Approved' ? 'green' : lv.status === 'Rejected' ? 'red' : 'amber'}
                        />
                      </td>
                    </tr>
                  );
                })}
                {data.leaveRequests.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-xs text-slate-500">No leave requests logged.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {tab === 'history' && (
        <div className="space-y-4">
          {historyList.length === 0 ? (
            <Card className="py-12 text-center text-xs text-slate-500">
              <AlertTriangle className="w-6 h-6 text-slate-300 mx-auto mb-2" />
              No resolved disruption history yet.
            </Card>
          ) : (
            historyList.map(renderDisruptionCard)
          )}
        </div>
      )}

      {/* Report Disruption / What-If Modal */}
      <Modal
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        title={simulateMode ? 'What-If Disruption Simulator' : 'Report College Disruption'}
        subtitle={
          simulateMode
            ? 'Preview cascading impact and rescue proposals without modifying the live timetable.'
            : 'Generates a validated rescue plan for coordinator review.'
        }
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Disruption Type">
              <select className={selectClass} value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as Disruption['type'] })}>
                <option value="Faculty Absence">Faculty Absence (Full Day)</option>
                <option value="Partial Absence">Partial Absence</option>
                <option value="Room Closure">Room Closure</option>
                <option value="Lab Closure">Lab Closure</option>
                <option value="Computer Failure">Computer Failure</option>
                <option value="Equipment Failure">Equipment Failure</option>
                <option value="Network / Power">Network / Power Outage</option>
              </select>
            </FormField>
            <FormField label="Target Day">
              <select className={selectClass} value={form.targetDay} onChange={(e) => setForm({ ...form, targetDay: e.target.value as DayOfWeek })}>
                {DAYS_OF_WEEK.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </FormField>
          </div>
          <FormField label="Summary Title">
            <input className={inputClass} required placeholder="e.g. Prof. Patil absent after 11 AM" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            {(form.type === 'Faculty Absence' || form.type === 'Partial Absence') ? (
              <FormField label="Affected Faculty">
                <select className={selectClass} value={form.facultyId} onChange={(e) => setForm({ ...form, facultyId: e.target.value })}>
                  <option value="">Select faculty...</option>
                  {data.faculty.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                </select>
              </FormField>
            ) : (
              <FormField label="Affected Room / Lab">
                <select className={selectClass} value={form.roomId} onChange={(e) => setForm({ ...form, roomId: e.target.value })}>
                  <option value="">Select room/lab...</option>
                  {data.rooms.map((r) => <option key={r.id} value={r.id}>{r.roomNumber} — {r.name}</option>)}
                </select>
              </FormField>
            )}
            {form.type === 'Computer Failure' ? (
              <FormField label="Working PCs Remaining">
                <input type="number" className={inputClass} placeholder="e.g. 20" value={form.reportedWorkingPcs} onChange={(e) => setForm({ ...form, reportedWorkingPcs: e.target.value })} />
              </FormField>
            ) : (
              <FormField label="From Period (optional)">
                <select className={selectClass} value={form.afterSlotId} onChange={(e) => setForm({ ...form, afterSlotId: e.target.value })}>
                  <option value="">Full day</option>
                  {TEACHING_SLOTS.map((s) => <option key={s.id} value={s.id}>From {s.start} ({s.id})</option>)}
                </select>
              </FormField>
            )}
          </div>
          <FormField label="Details / Reason">
            <textarea className={textareaClass} rows={2} placeholder="Describe the issue or maintenance note..." value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </FormField>

          {simResult && (
            <div className="p-3.5 rounded-lg bg-blue-50 border border-blue-200 text-xs text-slate-800 space-y-2">
              <div className="font-semibold text-blue-900">Simulation Result (Live Timetable Unchanged)</div>
              <p>{simResult.explanation}</p>
              {simResult.disruption.proposedActions.map((a) => (
                <div key={a.id} className="p-2 rounded bg-white border border-blue-100">
                  <strong>{a.title}</strong> — {a.rationale}
                </div>
              ))}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setReportOpen(false)}>Close</Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Processing...' : simulateMode ? 'Run Simulation' : 'Generate Rescue Plan'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
