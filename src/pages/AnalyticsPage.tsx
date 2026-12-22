import React, { useMemo, useState } from 'react';
import { AlertTriangle, Download, Printer, ShieldAlert } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../context/AppContext';
import { cn, exportToCsv } from '../lib/utils';
import { TEACHING_SLOTS } from '../types/classrescue';
import { Button, Card, PageHeader, StatusText } from '../components/ui/Primitives';

export function AnalyticsPage() {
  const { data, pushToast } = useApp();
  const [tab, setTab] = useState<'overview' | 'risk'>('overview');

  const deptLectures = useMemo(() => {
    if (!data) return [];
    return data.departments.map((d) => ({
      dept: d.code,
      Hours: data.timetable
        .filter((e) => e.departmentId === d.id && e.status !== 'Cancelled')
        .reduce((a, b) => a + b.durationSlots, 0),
    }));
  }, [data]);

  const facultyLoad = useMemo(() => {
    if (!data) return [];
    return data.faculty
      .map((f) => ({
        name: f.shortName.replace('Prof. ', '').replace('Dr. ', ''),
        Assigned: data.timetable
          .filter((e) => e.facultyId === f.id && e.status !== 'Cancelled')
          .reduce((a, b) => a + b.durationSlots, 0),
        Limit: f.maxWeeklyHours,
      }))
      .sort((a, b) => b.Assigned - a.Assigned);
  }, [data]);

  const roomUtil = useMemo(() => {
    if (!data) return [];
    const total = Math.max(1, data.settings.workingDays.length * TEACHING_SLOTS.length);
    return data.rooms.map((r) => {
      const hrs = data.timetable
        .filter((e) => e.roomId === r.id && e.status !== 'Cancelled')
        .reduce((a, b) => a + b.durationSlots, 0);
      return {
        room: r.roomNumber,
        Utilization: Math.min(100, Math.round((hrs / total) * 100)),
        type: r.type,
      };
    });
  }, [data]);

  // Academic Risk Radar derived deterministically from real database state
  const risks = useMemo(() => {
    if (!data) return [];
    const items: Array<{ id: string; area: string; title: string; detail: string; severity: 'High' | 'Medium' | 'Low' }> = [];

    for (const s of data.subjects) {
      if (s.qualifiedFacultyIds.length <= 2) {
        items.push({
          id: `RSK-SUB-${s.id}`,
          area: 'Substitute Depth',
          title: `Limited qualified faculty for ${s.name}`,
          detail: `Only ${s.qualifiedFacultyIds.length} faculty member(s) can teach ${s.code}. Cross-training reduces absence risk.`,
          severity: s.qualifiedFacultyIds.length <= 1 ? 'High' : 'Medium',
        });
      }
    }

    for (const f of data.faculty) {
      const hrs = data.timetable.filter((e) => e.facultyId === f.id && e.status !== 'Cancelled').reduce((a, b) => a + b.durationSlots, 0);
      if (hrs >= f.maxWeeklyHours - 1) {
        items.push({
          id: `RSK-FAC-${f.id}`,
          area: 'Workload Balance',
          title: `${f.name} near weekly limit`,
          detail: `Assigned ${hrs} of ${f.maxWeeklyHours} allowed hrs/week, leaving little room for emergency substitution.`,
          severity: hrs > f.maxWeeklyHours ? 'High' : 'Medium',
        });
      }
    }

    for (const eq of data.equipment) {
      if (eq.maintenanceCount >= 4) {
        items.push({
          id: `RSK-EQ-${eq.id}`,
          area: 'Hardware Reliability',
          title: `Repeated maintenance on ${eq.name}`,
          detail: `${eq.maintenanceCount} service events logged in ${data.rooms.find((r) => r.id === eq.roomId)?.roomNumber || eq.roomId}. Consider preventive replacement.`,
          severity: 'Medium',
        });
      }
    }

    return items;
  }, [data]);

  if (!data) return null;

  const handleExportReport = () => {
    exportToCsv(
      'classrescue-faculty-workload-report.csv',
      ['Faculty', 'Assigned Weekly Hrs', 'Max Weekly Hrs', 'Substitute Duties'],
      data.faculty.map((f) => [
        f.name,
        data.timetable.filter((e) => e.facultyId === f.id && e.status !== 'Cancelled').reduce((a, b) => a + b.durationSlots, 0),
        f.maxWeeklyHours,
        f.substituteHistory.length,
      ])
    );
    pushToast({ type: 'success', title: 'Analytics report exported to CSV' });
  };

  return (
    <div>
      <PageHeader
        title="Analytics, Reports & Academic Risk Radar"
        subtitle="Real-time utilization, workload distribution, disruption metrics, and bottleneck detection."
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={handleExportReport}>
              <Download className="w-4 h-4" />
              Export CSV
            </Button>
            <Button variant="secondary" size="sm" onClick={() => window.print()}>
              <Printer className="w-4 h-4" />
              Print PDF
            </Button>
          </>
        }
      />

      <div className="flex items-center gap-1 p-1 bg-slate-200/60 rounded-lg w-fit mb-5 no-print">
        <button
          type="button"
          onClick={() => setTab('overview')}
          className={cn('px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer', tab === 'overview' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600')}
        >
          Utilization & Workload
        </button>
        <button
          type="button"
          onClick={() => setTab('risk')}
          className={cn('px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer', tab === 'risk' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600')}
        >
          Academic Risk Radar ({risks.length})
        </button>
      </div>

      {tab === 'overview' ? (
        <div className="grid lg:grid-cols-12 gap-5">
          <Card className="lg:col-span-5 p-5">
            <h2 className="text-sm font-semibold text-slate-900 mb-4">Department-wise Lecture Hours</h2>
            <div className="h-[240px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={deptLectures}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="dept" tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ borderRadius: 8, border: '1px solid #E2E8F0', fontSize: 12 }} />
                  <Bar dataKey="Hours" fill="#2563EB" radius={[6, 6, 0, 0]} maxBarSize={48} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card className="lg:col-span-7 p-5">
            <h2 className="text-sm font-semibold text-slate-900 mb-4">Room & Laboratory Utilization (%)</h2>
            <div className="h-[240px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={roomUtil}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="room" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ borderRadius: 8, border: '1px solid #E2E8F0', fontSize: 12 }} />
                  <Bar dataKey="Utilization" radius={[5, 5, 0, 0]} maxBarSize={32}>
                    {roomUtil.map((r, i) => <Cell key={i} fill={r.type === 'Laboratory' ? '#0D9488' : '#2563EB'} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card className="lg:col-span-12 p-5">
            <h2 className="text-sm font-semibold text-slate-900 mb-4">Faculty Workload vs. Maximum Weekly Limit</h2>
            <div className="h-[260px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={facultyLoad}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ borderRadius: 8, border: '1px solid #E2E8F0', fontSize: 12 }} />
                  <Bar dataKey="Assigned" fill="#2563EB" radius={[4, 4, 0, 0]} maxBarSize={24} />
                  <Bar dataKey="Limit" fill="#CBD5E1" radius={[4, 4, 0, 0]} maxBarSize={24} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </div>
      ) : (
        <div className="space-y-3">
          {risks.length === 0 ? (
            <Card className="py-12 text-center text-xs text-slate-500">
              No scheduling bottlenecks detected.
            </Card>
          ) : (
            risks.map((r) => (
              <Card key={r.id} className="p-4 flex items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className={cn('p-2 rounded-lg', r.severity === 'High' ? 'bg-red-50 text-red-600' : 'bg-amber-50 text-amber-600')}>
                    {r.severity === 'High' ? <ShieldAlert className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
                  </div>
                  <div>
                    <div className="text-[11px] font-medium text-slate-400">{r.area}</div>
                    <div className="text-sm font-semibold text-slate-900">{r.title}</div>
                    <p className="text-xs text-slate-600 mt-0.5">{r.detail}</p>
                  </div>
                </div>
                <StatusText label={`${r.severity} Risk`} tone={r.severity === 'High' ? 'red' : 'amber'} />
              </Card>
            ))
          )}
        </div>
      )}
    </div>
  );
}
