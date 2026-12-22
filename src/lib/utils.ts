import { DayOfWeek, TEACHING_SLOTS, UserRole } from '../types/classrescue';

export const ROLE_LABELS: Record<UserRole, string> = {
  SUPER_ADMIN: 'Super Admin',
  COLLEGE_ADMIN: 'College Admin',
  TIMETABLE_COORDINATOR: 'Timetable Coordinator',
  DEPARTMENT_HEAD: 'Department Head',
  FACULTY: 'Faculty',
  STUDENT: 'Student',
};

export function isManagerRole(role?: UserRole): boolean {
  return role === 'SUPER_ADMIN' || role === 'COLLEGE_ADMIN' || role === 'TIMETABLE_COORDINATOR';
}

export function isAdminRole(role?: UserRole): boolean {
  return (
    role === 'SUPER_ADMIN' ||
    role === 'COLLEGE_ADMIN' ||
    role === 'TIMETABLE_COORDINATOR' ||
    role === 'DEPARTMENT_HEAD'
  );
}

export function formatSlotTime(slotId: string, durationSlots = 1): string {
  const idx = TEACHING_SLOTS.findIndex((s) => s.id === slotId);
  if (idx < 0) return slotId;
  const start = TEACHING_SLOTS[idx];
  const end = TEACHING_SLOTS[Math.min(idx + Math.max(1, durationSlots) - 1, TEACHING_SLOTS.length - 1)];
  return `${start.start} – ${end.end}`;
}

export function timeAgo(iso?: string): string {
  if (!iso) return '';
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.max(0, Math.floor(diffMs / 60000));
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

// Calm, restrained pastel tints inspired by the Timetable Builder reference
const SUBJECT_PALETTES = [
  { bg: 'bg-[#EFF6FF]', border: 'border-[#BFDBFE]', title: 'text-[#1E3A8A]', accent: 'text-[#2563EB]' }, // soft blue
  { bg: 'bg-[#ECFDF5]', border: 'border-[#A7F3D0]', title: 'text-[#065F46]', accent: 'text-[#059669]' }, // soft mint
  { bg: 'bg-[#F5F3FF]', border: 'border-[#DDD6FE]', title: 'text-[#4C1D95]', accent: 'text-[#7C3AED]' }, // soft lavender
  { bg: 'bg-[#FFFBEB]', border: 'border-[#FDE68A]', title: 'text-[#78350F]', accent: 'text-[#D97706]' }, // soft amber
  { bg: 'bg-[#F0F9FF]', border: 'border-[#BAE6FD]', title: 'text-[#0C4A6E]', accent: 'text-[#0284C7]' }, // soft sky
  { bg: 'bg-[#F8FAFC]', border: 'border-[#CBD5E1]', title: 'text-[#1E293B]', accent: 'text-[#475569]' }, // soft slate
];

export function getEntryCardStyle(subjectId: string, status: string, type: string) {
  if (status === 'Cancelled') {
    return {
      bg: 'bg-[#FEF2F2]',
      border: 'border-[#FECACA]',
      title: 'text-[#991B1B] line-through',
      accent: 'text-[#DC2626]',
    };
  }
  if (status === 'Substituted' || status === 'Relocated' || status === 'Changed') {
    return {
      bg: 'bg-[#FFF7ED]',
      border: 'border-[#FDBA74]',
      title: 'text-[#9A3412]',
      accent: 'text-[#EA580C]',
    };
  }
  if (type === 'Practical') {
    return SUBJECT_PALETTES[1]; // subtle green tint for labs/practicals
  }
  let hash = 0;
  for (let i = 0; i < subjectId.length; i++) {
    hash = (hash * 31 + subjectId.charCodeAt(i)) | 0;
  }
  return SUBJECT_PALETTES[Math.abs(hash) % SUBJECT_PALETTES.length];
}

export function exportToCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const escape = (v: string | number) => {
    const s = String(v ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function getTodayDayName(): DayOfWeek {
  const idx = new Date().getDay();
  const map: DayOfWeek[] = ['Monday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  return map[idx] || 'Monday';
}

export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ');
}
