import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, Layers, ShieldCheck, Wand2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import { cn, formatSlotTime, isManagerRole } from '../lib/utils';
import { GeneratorCandidate } from '../types/classrescue';
import { Button, Card, FormField, PageHeader, inputClass, selectClass } from '../components/ui/Primitives';

export function GenerateTimetablePage() {
  const { user, data, pushToast, refreshData } = useApp();
  const navigate = useNavigate();
  const canPublish = isManagerRole(user?.role);

  const [scope, setScope] = useState<'Full College' | 'Department' | 'Class'>('Full College');
  const [scopeId, setScopeId] = useState('');
  const [alternatives, setAlternatives] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [candidates, setCandidates] = useState<GeneratorCandidate[]>([]);
  const [selectedCandidateId, setSelectedCandidateId] = useState<string>('');
  const [previewClassId, setPreviewClassId] = useState<string>('');
  const [publishLabel, setPublishLabel] = useState('');
  const [publishReason, setPublishReason] = useState('Approved generated schedule');

  if (!data) return null;

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      const res = await apiRequest<{ candidates: GeneratorCandidate[] }>('/api/timetable/generate', {
        method: 'POST',
        body: JSON.stringify({
          scope,
          scopeId: scope === 'Full College' ? undefined : scopeId || (scope === 'Department' ? data.departments[0]?.id : data.classes[0]?.id),
          alternatives,
          seedOffset: Math.floor(Math.random() * 5),
        }),
      });
      setCandidates(res.candidates);
      const first = res.candidates[0];
      if (first) {
        setSelectedCandidateId(first.id);
        setPublishLabel(`v1.${data.versions.length} ${first.name}`);
      }
      setPreviewClassId(data.classes[0]?.id || '');
      pushToast({
        type: 'success',
        title: `Generated ${res.candidates.length} schedule option(s)`,
        message: 'Review conflicts and metrics before approving to publish.',
      });
    } catch (err) {
      pushToast({ type: 'error', title: 'Generation failed', message: err instanceof Error ? err.message : '' });
    } finally {
      setGenerating(false);
    }
  };

  const selectedCandidate = candidates.find((c) => c.id === selectedCandidateId) || null;

  const handlePublish = async () => {
    if (!selectedCandidate) return;
    setPublishing(true);
    try {
      await apiRequest('/api/timetable/publish', {
        method: 'POST',
        body: JSON.stringify({
          entries: selectedCandidate.entries,
          label: publishLabel || selectedCandidate.name,
          reason: publishReason,
        }),
      });
      pushToast({
        type: 'success',
        title: 'Timetable published',
        message: 'All student and faculty portals have been updated in real time.',
      });
      await refreshData();
      navigate('/timetable');
    } catch (err) {
      pushToast({ type: 'error', title: 'Publish blocked', message: err instanceof Error ? err.message : '' });
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Automatic Timetable Generator"
        subtitle="Constraint-aware scheduling across departments, labs, equipment, and faculty workloads. Nothing publishes without approval."
      />

      <Card className="p-5 mb-6">
        <div className="grid md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-3">
            <FormField label="Generation Scope">
              <select className={selectClass} value={scope} onChange={(e) => { setScope(e.target.value as 'Full College' | 'Department' | 'Class'); setScopeId(''); }}>
                <option value="Full College">Entire College</option>
                <option value="Department">Department-wise</option>
                <option value="Class">Class-wise</option>
              </select>
            </FormField>
          </div>
          {scope !== 'Full College' && (
            <div className="md:col-span-3">
              <FormField label={scope === 'Department' ? 'Department' : 'Class / Division'}>
                <select className={selectClass} value={scopeId} onChange={(e) => setScopeId(e.target.value)}>
                  {scope === 'Department'
                    ? data.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)
                    : data.classes.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.semester})</option>)}
                </select>
              </FormField>
            </div>
          )}
          <div className={scope === 'Full College' ? 'md:col-span-5' : 'md:col-span-3'}>
            <label className="flex items-center gap-2.5 h-9 px-3 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={alternatives}
                onChange={(e) => setAlternatives(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              Generate 3 alternative options to compare side-by-side
            </label>
          </div>
          <div className={scope === 'Full College' ? 'md:col-span-4 flex justify-end' : 'md:col-span-3 flex justify-end'}>
            <Button onClick={handleGenerate} disabled={generating || !canPublish}>
              <Wand2 className="w-4 h-4" />
              {generating ? 'Generating...' : 'Generate Schedules'}
            </Button>
          </div>
        </div>
        {!canPublish && (
          <p className="text-xs text-amber-700 mt-3">
            Note: Only Super Admin, College Admin, or Timetable Coordinator can generate and publish timetables.
          </p>
        )}
      </Card>

      {candidates.length === 0 ? (
        <Card className="py-14 px-6 text-center">
          <Layers className="w-8 h-8 text-slate-300 mx-auto mb-3" />
          <h3 className="text-sm font-semibold text-slate-900">Ready to Generate Candidate Schedules</h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto mt-1">
            The generator honors qualified faculty mappings, working hours, short & lunch breaks, lab PC availability, classroom seating capacity, and workload limits.
          </p>
        </Card>
      ) : (
        <>
          {/* Candidate comparison cards */}
          <div className="grid md:grid-cols-3 gap-4 mb-6">
            {candidates.map((cand, idx) => {
              const active = cand.id === selectedCandidateId;
              return (
                <button
                  key={cand.id}
                  type="button"
                  onClick={() => {
                    setSelectedCandidateId(cand.id);
                    setPublishLabel(`v1.${data.versions.length} ${cand.name}`);
                  }}
                  className={cn(
                    'text-left p-5 rounded-xl border transition-all cursor-pointer bg-white',
                    active ? 'border-blue-600 ring-2 ring-blue-500/15' : 'border-slate-200 hover:border-blue-300'
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-medium text-slate-400">Option {idx + 1}</div>
                      <div className="text-sm font-semibold text-slate-900 mt-0.5">{cand.name}</div>
                    </div>
                    {active && <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />}
                  </div>

                  <div className="grid grid-cols-2 gap-y-2.5 gap-x-3 mt-4 pt-3 border-t border-slate-100 text-xs">
                    <div>
                      <div className="text-slate-400">Clashes</div>
                      <div className={cn('font-semibold tabular-nums', cand.metrics.conflictCount === 0 ? 'text-emerald-700' : 'text-red-600')}>
                        {cand.metrics.conflictCount}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400">Hours Scheduled</div>
                      <div className="font-semibold text-slate-900 tabular-nums">
                        {cand.metrics.scheduledCount} / {cand.metrics.requiredCount}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400">Room / Lab Use</div>
                      <div className="font-semibold text-slate-900 tabular-nums">
                        {cand.metrics.roomUtilizationPct}% / {cand.metrics.labUtilizationPct}%
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400">Student Gaps</div>
                      <div className="font-semibold text-slate-900 tabular-nums">{cand.metrics.studentGapCount}</div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {selectedCandidate && (
            <Card className="p-5">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100 mb-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                    <ShieldCheck className={cn('w-4 h-4', selectedCandidate.validation.isValid ? 'text-emerald-600' : 'text-red-600')} />
                    Preview: {selectedCandidate.name}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {selectedCandidate.validation.errorCount} hard clash(es) · {selectedCandidate.validation.warningCount} warning(s) · Load spread SD {selectedCandidate.metrics.facultyWorkloadStdDev}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={previewClassId}
                    onChange={(e) => setPreviewClassId(e.target.value)}
                    className="h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg"
                  >
                    {data.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 mb-5">
                {data.settings.workingDays.map((day) => {
                  const entries = selectedCandidate.entries
                    .filter((e) => e.classId === previewClassId && e.day === day)
                    .sort((a, b) => a.slotId.localeCompare(b.slotId));
                  return (
                    <div key={day} className="border border-slate-200 rounded-lg p-3">
                      <div className="text-xs font-semibold text-slate-900 mb-2">{day}</div>
                      <div className="space-y-1.5">
                        {entries.map((e) => (
                          <div key={e.id} className="text-xs flex items-center justify-between gap-2 py-1 border-b last:border-b-0 border-slate-100">
                            <span className="truncate font-medium text-slate-800">
                              {data.subjects.find((s) => s.id === e.subjectId)?.shortName || e.subjectId}
                            </span>
                            <span className="font-mono text-[11px] text-slate-500 shrink-0 tabular-nums">
                              {formatSlotTime(e.slotId, e.durationSlots).split(' ')[0]} · {data.rooms.find((r) => r.id === e.roomId)?.roomNumber}
                            </span>
                          </div>
                        ))}
                        {entries.length === 0 && <span className="text-xs text-slate-400">Free</span>}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Approval & Publish Bar */}
              <div className="pt-4 border-t border-slate-200 grid md:grid-cols-12 gap-3 items-end">
                <div className="md:col-span-4">
                  <FormField label="Version Label">
                    <input className={inputClass} value={publishLabel} onChange={(e) => setPublishLabel(e.target.value)} />
                  </FormField>
                </div>
                <div className="md:col-span-5">
                  <FormField label="Approval Note">
                    <input className={inputClass} value={publishReason} onChange={(e) => setPublishReason(e.target.value)} />
                  </FormField>
                </div>
                <div className="md:col-span-3 flex justify-end">
                  <Button
                    onClick={handlePublish}
                    disabled={publishing || !selectedCandidate.validation.isValid}
                    className="w-full"
                  >
                    {publishing ? 'Publishing...' : 'Approve & Publish'}
                  </Button>
                </div>
              </div>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
