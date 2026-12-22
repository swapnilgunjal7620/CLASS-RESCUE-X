import React, { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  CalendarClock,
  CheckCircle2,
  Cpu,
  GraduationCap,
  Sparkles,
  Users,
  Wand2,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../context/AppContext';
import { DAYS_OF_WEEK } from '../types/classrescue';
import { cn, formatSlotTime, getEntryCardStyle, timeAgo } from '../lib/utils';
import { Button, Card, KpiCard, PageHeader } from '../components/ui/Primitives';

export function OverviewPage() {
  const { user, data } = useApp();
  const navigate = useNavigate();

  const todayDay = data?.summary.todayDay || 'Monday';
  const todayFormatted = new Date().toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  const maps = useMemo(() => {
    const subj = new Map((data?.subjects || []).map((s) => [s.id, s]));
    const fac = new Map((data?.faculty || []).map((f) => [f.id, f]));
    const room = new Map((data?.rooms || []).map((r) => [r.id, r]));
    const cls = new Map((data?.classes || []).map((c) => [c.id, c]));
    return { subj, fac, room, cls };
  }, [data]);

  const roleEntries = useMemo(() => {
    if (!data) return [];
    if (user?.role === 'STUDENT' && user.classId) {
      return data.timetable.filter((e) => e.classId === user.classId);
    }
    if (user?.role === 'FACULTY' && user.facultyId) {
      return data.timetable.filter((e) => e.facultyId === user.facultyId);
    }
    return data.timetable;
  }, [data, user]);

  const todayLectures = useMemo(() => {
    return roleEntries
      .filter((e) => e.day === todayDay)
      .sort((a, b) => a.slotId.localeCompare(b.slotId));
  }, [roleEntries, todayDay]);

  const weeklyDistribution = useMemo(() => {
    return DAYS_OF_WEEK.map((day) => ({
      day: day.slice(0, 3),
      Classes: roleEntries
        .filter((e) => e.day === day && e.status !== 'Cancelled')
        .reduce((acc, e) => acc + e.durationSlots, 0),
    }));
  }, [roleEntries]);

  if (!data) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-8 w-56 bg-slate-200 rounded-lg" />
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 bg-white border border-slate-200 rounded-xl" />
          ))}
        </div>
      </div>
    );
  }

  // Student Overview — super clean
  if (user?.role === 'STUDENT') {
    const myClass = data.classes.find((c) => c.id === user.classId);
    return (
      <div className="space-y-6">
        <PageHeader
          title={`Hi, ${user.name.split(' ')[0]}`}
          subtitle={`${todayFormatted} · ${myClass?.name || 'Student Portal'}`}
          actions={
            <Button onClick={() => navigate('/timetable')}>
              <CalendarClock className="w-4 h-4" />
              Weekly Timetable
            </Button>
          }
        />
        <div className="grid sm:grid-cols-3 gap-4">
          <KpiCard label="Today's Classes" value={todayLectures.length} sublabel={todayDay} icon={CalendarClock} tone="blue" />
          <KpiCard label="Your Class" value={myClass?.name || '—'} sublabel={`Division ${user.division || myClass?.division || '—'}`} icon={GraduationCap} tone="slate" />
          <KpiCard label="Updates" value={data.notifications.length} sublabel="Approved changes" icon={Bell} tone="green" onClick={() => navigate('/notifications')} />
        </div>
        <Card className="p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-4">Today&rsquo;s Schedule</h2>
          {todayLectures.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">No lectures scheduled today.</p>
          ) : (
            <div className="space-y-2.5">
              {todayLectures.map((e) => {
                const s = maps.subj.get(e.subjectId);
                const f = maps.fac.get(e.facultyId);
                const r = maps.room.get(e.roomId);
                const tint = getEntryCardStyle(e.subjectId, e.status, e.type);
                return (
                  <div key={e.id} className={cn('p-3.5 rounded-xl border flex items-center justify-between gap-3', tint.bg, tint.border)}>
                    <div>
                      <div className={cn('text-sm font-semibold', tint.title)}>{s?.name || e.subjectId}</div>
                      <div className="text-xs text-slate-600 mt-0.5">{f?.name || e.facultyId} · {r?.roomNumber || e.roomId}</div>
                    </div>
                    <span className="text-xs font-mono text-slate-700 tabular-nums">{formatSlotTime(e.slotId, e.durationSlots)}</span>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>
    );
  }

  // Faculty Overview — super clean
  if (user?.role === 'FACULTY') {
    const myFac = data.faculty.find((f) => f.id === user.facultyId);
    const weeklyHrs = roleEntries.filter((e) => e.status !== 'Cancelled').reduce((a, b) => a + b.durationSlots, 0);
    return (
      <div className="space-y-6">
        <PageHeader
          title={`Hi, ${user.name.split(' ').slice(-1)[0]}`}
          subtitle={`${todayFormatted} · ${myFac?.designation || 'Faculty'}`}
          actions={
            <Button onClick={() => navigate('/ai-rescue')}>
              <Sparkles className="w-4 h-4" />
              Report Absence / Issue
            </Button>
          }
        />
        <div className="grid sm:grid-cols-3 gap-4">
          <KpiCard label="Today's Classes" value={todayLectures.length} sublabel={todayDay} icon={CalendarClock} tone="blue" />
          <KpiCard label="Weekly Load" value={`${weeklyHrs} hrs`} sublabel={`Limit ${myFac?.maxWeeklyHours || 18} hrs`} icon={Users} tone="slate" />
          <KpiCard label="Leave Requests" value={data.leaveRequests.filter((l) => l.status === 'Pending').length} sublabel="Pending review" icon={AlertTriangle} tone="amber" onClick={() => navigate('/disruptions')} />
        </div>
        <Card className="p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-4">Today&rsquo;s Classes</h2>
          <div className="space-y-2.5">
            {todayLectures.length === 0 ? (
              <p className="text-sm text-slate-500 py-8 text-center">No lectures scheduled today.</p>
            ) : (
              todayLectures.map((e) => {
                const s = maps.subj.get(e.subjectId);
                const r = maps.room.get(e.roomId);
                const c = maps.cls.get(e.classId);
                const tint = getEntryCardStyle(e.subjectId, e.status, e.type);
                return (
                  <div key={e.id} className={cn('p-3.5 rounded-xl border flex items-center justify-between gap-3', tint.bg, tint.border)}>
                    <div>
                      <div className={cn('text-sm font-semibold', tint.title)}>{s?.name || e.subjectId} · {c?.name || e.classId}</div>
                      <div className="text-xs text-slate-600 mt-0.5">{r?.roomNumber || e.roomId} · {e.type}</div>
                    </div>
                    <span className="text-xs font-mono text-slate-700 tabular-nums">{formatSlotTime(e.slotId, e.durationSlots)}</span>
                  </div>
                );
              })
            )}
          </div>
        </Card>
      </div>
    );
  }

  // Admin / Coordinator Overview — calm, airy, effortless
  const activeDisruptions = data.disruptions.filter((d) => d.status === 'Pending Review' || d.status === 'Proposed');

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome, ${user?.name?.split(' ')[0] || 'Admin'}`}
        subtitle={`${todayFormatted} · ${data.settings.academicYear} ${data.settings.semester}`}
        actions={
          <Button onClick={() => navigate('/ai-rescue')}>
            <Sparkles className="w-4 h-4" />
            AI Rescue
          </Button>
        }
      />

      {/* Just 4 clean summary cards */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          label="Students"
          value={data.summary.totalStudents}
          sublabel={`${data.summary.totalClasses} classes`}
          icon={GraduationCap}
          tone="blue"
          onClick={() => navigate('/students')}
        />
        <KpiCard
          label="Faculty"
          value={data.summary.totalFaculty}
          sublabel={`${data.faculty.filter((f) => f.status === 'Available').length} available`}
          icon={Users}
          tone="green"
          onClick={() => navigate('/faculty')}
        />
        <KpiCard
          label="Today's Lectures"
          value={data.summary.todaysLectures}
          sublabel={todayDay}
          icon={CalendarClock}
          tone="slate"
          onClick={() => navigate('/timetable')}
        />
        <KpiCard
          label="Active Alerts"
          value={data.summary.activeDisruptions}
          sublabel={data.summary.activeDisruptions > 0 ? 'Needs approval' : 'All clear'}
          icon={AlertTriangle}
          tone={data.summary.activeDisruptions > 0 ? 'red' : 'green'}
          onClick={() => navigate('/disruptions')}
        />
      </div>

      {/* Main 2-column focus: Today's Schedule + Needs Attention */}
      <div className="grid lg:grid-cols-12 gap-5 items-start">
        <Card className="lg:col-span-8 p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-slate-900">Today&rsquo;s Schedule ({todayDay})</h2>
            <button
              type="button"
              onClick={() => navigate('/timetable')}
              className="text-xs font-medium text-blue-600 hover:text-blue-700 inline-flex items-center gap-1 cursor-pointer"
            >
              Full timetable <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {todayLectures.length === 0 ? (
            <p className="text-sm text-slate-500 py-10 text-center">No lectures scheduled for {todayDay}.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {todayLectures.slice(0, 6).map((e) => {
                const s = maps.subj.get(e.subjectId);
                const f = maps.fac.get(e.facultyId);
                const r = maps.room.get(e.roomId);
                const c = maps.cls.get(e.classId);
                return (
                  <div key={e.id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 truncate">
                        {s?.name || e.subjectId} <span className="text-slate-400 font-normal">· {c?.name}</span>
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 truncate">
                        {f?.name || e.facultyId} · {r?.roomNumber || e.roomId} · {e.type}
                      </div>
                    </div>
                    <span className="text-xs font-mono text-slate-600 tabular-nums shrink-0">
                      {formatSlotTime(e.slotId, e.durationSlots)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <div className="lg:col-span-4 space-y-5">
          <Card className="p-5">
            <h2 className="text-sm font-semibold text-slate-900 mb-3">Needs Attention</h2>
            {activeDisruptions.length === 0 ? (
              <div className="py-4 text-xs text-slate-500 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                Everything is running smoothly.
              </div>
            ) : (
              <div className="space-y-3">
                {activeDisruptions.slice(0, 2).map((d) => (
                  <div key={d.id} className="p-3 rounded-lg bg-slate-50 border border-slate-200/80 space-y-2">
                    <div className="text-xs font-semibold text-slate-900">{d.title}</div>
                    <div className="text-[11px] text-slate-500">
                      {d.affectedEntryIds.length} class(es) affected · {d.targetDay}
                    </div>
                    <Button size="sm" className="w-full" onClick={() => navigate('/disruptions')}>
                      Review Plan
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="p-5">
            <h2 className="text-sm font-semibold text-slate-900 mb-3">Quick Links</h2>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => navigate('/generate')}
                className="w-full text-left px-3 py-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 flex items-center justify-between text-xs font-medium text-slate-800 cursor-pointer"
              >
                <span className="inline-flex items-center gap-2"><Wand2 className="w-4 h-4 text-blue-600" /> Auto Generate Timetable</span>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
              </button>
              <button
                type="button"
                onClick={() => navigate('/inventory')}
                className="w-full text-left px-3 py-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 flex items-center justify-between text-xs font-medium text-slate-800 cursor-pointer"
              >
                <span className="inline-flex items-center gap-2"><Cpu className="w-4 h-4 text-slate-600" /> Lab PCs ({data.summary.workingComputers}/{data.computers.length} working)</span>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
              </button>
            </div>
          </Card>
        </div>
      </div>

      {/* Simple bottom row: 1 chart + recent updates */}
      <div className="grid lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-7 p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-4">Weekly Classes</h2>
          <div className="h-[200px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weeklyDistribution} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: 8, border: '1px solid #E2E8F0', fontSize: 12 }} />
                <Bar dataKey="Classes" fill="#2563EB" radius={[5, 5, 0, 0]} maxBarSize={38} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="lg:col-span-5 p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-slate-900">Recent Updates</h2>
            <button onClick={() => navigate('/notifications')} className="text-xs font-medium text-blue-600 cursor-pointer">
              See all
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {data.notifications.slice(0, 4).map((n) => (
              <div key={n.id} className="py-2.5 first:pt-0 last:pb-0">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-medium text-slate-900 truncate">{n.title}</span>
                  <span className="text-[11px] text-slate-400 shrink-0">{timeAgo(n.createdAt)}</span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5 line-clamp-1">{n.message}</p>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
