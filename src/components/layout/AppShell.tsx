import React, { useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  Calendar,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Cpu,
  DoorOpen,
  GraduationCap,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Users,
  Wand2,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiRequest } from '../../lib/api';
import { ROLE_LABELS, cn, isAdminRole, isManagerRole, timeAgo } from '../../lib/utils';
import { AuthUser } from '../../types/classrescue';
import { Modal, ToastContainer } from '../ui/Primitives';

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

export function ClassRescueMark({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5 min-w-0">
      <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
        <CalendarClock className="w-4.5 h-4.5" />
      </div>
      {!compact && (
        <span className="font-display text-[17px] font-bold tracking-tight text-white whitespace-nowrap">
          ClassRescue
        </span>
      )}
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, data, toasts, dismissToast, demoSwitch, logout } = useApp();
  const navigate = useNavigate();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<
    Array<{ type: string; id: string; title: string; subtitle: string; route: string }>
  >([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [demoAccounts, setDemoAccounts] = useState<AuthUser[]>([]);

  const searchRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    apiRequest<{ accounts: AuthUser[] }>('/api/auth/demo-accounts')
      .then((res) => setDemoAccounts(res.accounts))
      .catch(() => {});
  }, []);

  // Click outside dropdowns
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) setSearchOpen(false);
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) setNotifOpen(false);
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) setProfileOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  // Debounced global search
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await apiRequest<{
          results: Array<{ type: string; id: string; title: string; subtitle: string; route: string }>;
        }>(`/api/search?q=${encodeURIComponent(q)}`);
        setSearchResults(res.results);
      } catch {
        setSearchResults([]);
      }
    }, 200);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const unreadCount = useMemo(() => {
    if (!data || !user) return 0;
    return data.notifications.filter((n) => !n.readByUserIds.includes(user.id)).length;
  }, [data, user]);

  const navGroups: Array<{ label?: string; items: NavItem[] }> = useMemo(() => {
    const role = user?.role;
    const pendingDisruptions = data?.summary.activeDisruptions || 0;

    if (role === 'STUDENT') {
      return [
        {
          items: [
            { to: '/', label: 'Overview', icon: LayoutDashboard },
            { to: '/timetable', label: 'My Timetable', icon: CalendarClock },
            { to: '/notifications', label: 'Notifications', icon: Bell, badge: unreadCount || undefined },
            { to: '/calendar', label: 'Calendar', icon: Calendar },
          ],
        },
      ];
    }

    if (role === 'FACULTY') {
      return [
        {
          items: [
            { to: '/', label: 'Overview', icon: LayoutDashboard },
            { to: '/timetable', label: 'My Timetable', icon: CalendarClock },
            { to: '/ai-rescue', label: 'AI Rescue', icon: Sparkles },
            { to: '/disruptions', label: 'Leave & Alerts', icon: AlertTriangle, badge: pendingDisruptions || undefined },
          ],
        },
        {
          label: 'Campus',
          items: [
            { to: '/rooms', label: 'Rooms & Labs', icon: DoorOpen },
            { to: '/inventory', label: 'Computers', icon: Cpu },
            { to: '/notifications', label: 'Notifications', icon: Bell, badge: unreadCount || undefined },
            { to: '/calendar', label: 'Calendar', icon: Calendar },
          ],
        },
      ];
    }

    return [
      {
        items: [
          { to: '/', label: 'Overview', icon: LayoutDashboard },
          { to: '/timetable', label: 'Timetable', icon: CalendarClock },
          { to: '/ai-rescue', label: 'AI Rescue', icon: Sparkles },
          { to: '/disruptions', label: 'Disruptions', icon: AlertTriangle, badge: pendingDisruptions || undefined },
        ],
      },
      {
        label: 'College',
        items: [
          { to: '/faculty', label: 'Faculty', icon: Users },
          { to: '/students', label: 'Students', icon: GraduationCap },
          { to: '/departments', label: 'Departments', icon: Building2 },
          { to: '/subjects', label: 'Subjects', icon: BookOpen },
          { to: '/rooms', label: 'Rooms & Labs', icon: DoorOpen },
          { to: '/inventory', label: 'Computers', icon: Cpu },
        ],
      },
      {
        label: 'Tools',
        items: [
          { to: '/generate', label: 'Auto Generate', icon: Wand2 },
          { to: '/notifications', label: 'Notifications', icon: Bell, badge: unreadCount || undefined },
          { to: '/calendar', label: 'Calendar', icon: Calendar },
          { to: '/analytics', label: 'Reports', icon: BarChart3 },
          { to: '/settings', label: 'Settings', icon: Settings },
        ],
      },
    ];
  }, [user?.role, data?.summary.activeDisruptions, unreadCount]);

  const handleMarkRead = async (id: string) => {
    try {
      await apiRequest(`/api/notifications/${id}/read`, { method: 'POST' });
    } catch {
      // ignore
    }
  };

  const SidebarContent = (
    <div className="flex flex-col h-full bg-[#0F1B2D] text-slate-300 select-none">
      {/* Brand Header */}
      <div className={cn('h-16 flex items-center border-b border-white/10 shrink-0', collapsed ? 'justify-center px-2' : 'justify-between px-4')}>
        <button
          type="button"
          onClick={() => navigate('/')}
          className="cursor-pointer focus:outline-none"
        >
          <ClassRescueMark compact={collapsed} />
        </button>
        {!collapsed && (
          <button
            type="button"
            onClick={() => setCollapsed(true)}
            className="hidden lg:flex p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
            aria-label="Collapse sidebar"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
        )}
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {collapsed && (
        <div className="hidden lg:flex justify-center py-2 border-b border-white/10">
          <button
            type="button"
            onClick={() => setCollapsed(false)}
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
            aria-label="Expand sidebar"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Navigation Links */}
      <nav className="flex-1 overflow-y-auto py-3 px-2.5 space-y-4">
        {navGroups.map((group, gIdx) => (
          <div key={gIdx} className="space-y-0.5">
            {group.label && !collapsed && (
              <div className="px-3 pb-1 text-[11px] font-medium text-slate-400/70">
                {group.label}
              </div>
            )}
            {group.label && collapsed && (
              <div className="my-2 mx-2 border-t border-white/10" />
            )}
            {group.items.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  onClick={() => setMobileOpen(false)}
                  title={collapsed ? item.label : undefined}
                  className={({ isActive }) =>
                    cn(
                      'group flex items-center gap-2.5 rounded-lg text-[13px] font-medium transition-colors whitespace-nowrap',
                      collapsed ? 'justify-center px-2 py-2.5' : 'px-3 py-2',
                      isActive
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-300/90 hover:text-white hover:bg-white/[0.07]'
                    )
                  }
                >
                  <Icon className="w-4 h-4 shrink-0 opacity-90" />
                  {!collapsed && <span className="truncate flex-1">{item.label}</span>}
                  {!collapsed && item.badge && item.badge > 0 ? (
                    <span className="text-[11px] font-semibold tabular-nums px-1.5 py-0.5 rounded-md bg-white/15 text-white">
                      {item.badge}
                    </span>
                  ) : null}
                </NavLink>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Subtle footer profile card */}
      <div className="p-3 border-t border-white/10 shrink-0">
        {!collapsed ? (
          <div className="flex items-center gap-2.5 px-1.5">
            {user?.avatarUrl ? (
              <img
                src={user.avatarUrl}
                alt={user.name}
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-full object-cover border border-white/15 shrink-0"
              />
            ) : (
              <div className="w-8 h-8 rounded-full bg-blue-500/25 text-blue-200 flex items-center justify-center text-xs font-semibold shrink-0">
                {user?.name?.split(' ').map((n) => n[0]).join('').slice(0, 2) || 'CR'}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-white truncate">{user?.name}</div>
              <div className="text-[11px] text-slate-400 truncate">
                {user?.role ? ROLE_LABELS[user.role] : ''}
              </div>
            </div>
          </div>
        ) : (
          <div className="flex justify-center">
            <button
              type="button"
              onClick={logout}
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
              title="Sign out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F6F8FB]">
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          'hidden lg:block shrink-0 sticky top-0 h-screen transition-all duration-200 z-30',
          collapsed ? 'w-[68px]' : 'w-[244px]'
        )}
      >
        {SidebarContent}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative w-[260px] max-w-[82vw] h-full z-10 shadow-2xl">
            {SidebarContent}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="sticky top-0 z-20 h-16 bg-white border-b border-slate-200/90 px-4 lg:px-6 flex items-center justify-between gap-4 no-print">
          {/* Left: Mobile toggle + College Name */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="hidden sm:flex items-center gap-2 min-w-0">
              <span className="font-display font-semibold text-sm text-slate-900 truncate">
                {data?.settings.collegeName || 'ClassRescue'}
              </span>
              {data?.settings.demoMode && (
                <span className="text-[11px] font-medium text-amber-700 whitespace-nowrap">
                  · Demo Data
                </span>
              )}
            </div>
          </div>

          {/* Center: Global Search */}
          <div ref={searchRef} className="relative flex-1 max-w-md hidden md:block">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onFocus={() => setSearchOpen(true)}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchOpen(true);
              }}
              placeholder="Search faculty, subjects, rooms, students..."
              className="w-full h-9 pl-9 pr-3 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            />
            {searchOpen && searchQuery.trim().length > 0 && (
              <div className="absolute left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden z-40">
                {searchResults.length === 0 ? (
                  <div className="px-4 py-3 text-xs text-slate-500">
                    No matching records for &ldquo;{searchQuery}&rdquo;
                  </div>
                ) : (
                  <ul className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
                    {searchResults.map((r) => (
                      <li key={`${r.type}-${r.id}`}>
                        <button
                          type="button"
                          onClick={() => {
                            setSearchOpen(false);
                            setSearchQuery('');
                            navigate(r.route);
                          }}
                          className="w-full text-left px-4 py-2.5 hover:bg-slate-50 flex items-center justify-between gap-3 cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-slate-900 truncate">{r.title}</div>
                            <div className="text-xs text-slate-500 truncate">{r.subtitle}</div>
                          </div>
                          <span className="text-[11px] font-medium text-slate-400 shrink-0">{r.type}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          {/* Right: Notifications + Help + User */}
          <div className="flex items-center gap-2 shrink-0">

            {/* Notifications popover */}
            <div ref={notifRef} className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                className="relative p-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                aria-label="Notifications"
              >
                <Bell className="w-[18px] h-[18px]" />
                {unreadCount > 0 && (
                  <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[10px] font-semibold flex items-center justify-center tabular-nums">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden z-40">
                  <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                    <span className="text-sm font-semibold text-slate-900">Notifications</span>
                    <button
                      type="button"
                      onClick={() => {
                        setNotifOpen(false);
                        navigate('/notifications');
                      }}
                      className="text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
                    >
                      View all
                    </button>
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                    {(data?.notifications || []).slice(0, 5).map((n) => {
                      const isUnread = user ? !n.readByUserIds.includes(user.id) : false;
                      return (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            handleMarkRead(n.id);
                            setNotifOpen(false);
                            navigate('/notifications');
                          }}
                          className={cn(
                            'w-full text-left px-4 py-3 hover:bg-slate-50 cursor-pointer',
                            isUnread && 'bg-blue-50/40'
                          )}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-900 leading-snug">{n.title}</span>
                            <span className="text-[11px] text-slate-400 whitespace-nowrap shrink-0">
                              {timeAgo(n.createdAt)}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 mt-1 line-clamp-2">{n.message}</p>
                        </button>
                      );
                    })}
                    {(data?.notifications || []).length === 0 && (
                      <div className="px-4 py-6 text-center text-xs text-slate-500">
                        No approved timetable notifications yet.
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
              aria-label="Help"
            >
              <HelpCircle className="w-[18px] h-[18px]" />
            </button>

            {/* User Profile + Role Switcher */}
            <div ref={profileRef} className="relative pl-2 border-l border-slate-200">
              <button
                type="button"
                onClick={() => setProfileOpen((o) => !o)}
                className="flex items-center gap-2 py-1 px-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                {user?.avatarUrl ? (
                  <img
                    src={user.avatarUrl}
                    alt={user.name}
                    referrerPolicy="no-referrer"
                    className="w-8 h-8 rounded-full object-cover border border-slate-200"
                  />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-blue-600 text-white text-xs font-semibold flex items-center justify-center">
                    {user?.name?.split(' ').map((n) => n[0]).join('').slice(0, 2) || 'CR'}
                  </div>
                )}
                <div className="hidden sm:block text-left leading-tight">
                  <div className="text-xs font-semibold text-slate-900 whitespace-nowrap">{user?.name}</div>
                  <div className="text-[11px] text-slate-500 whitespace-nowrap">
                    {user?.role ? ROLE_LABELS[user.role] : ''}
                  </div>
                </div>
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-64 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden z-40">
                  <div className="px-4 py-3 border-b border-slate-100">
                    <div className="text-sm font-semibold text-slate-900">{user?.name}</div>
                    <div className="text-xs text-slate-500 truncate">{user?.email}</div>
                    <div className="text-[11px] text-blue-700 font-medium mt-1">
                      {user?.designation || (user?.role ? ROLE_LABELS[user.role] : '')}
                    </div>
                  </div>
                  <div className="p-2 border-b border-slate-100">
                    <div className="px-2 py-1 text-[11px] font-medium text-slate-400">
                      Switch Role Portal (Demo)
                    </div>
                    <div className="space-y-0.5 max-h-52 overflow-y-auto">
                      {demoAccounts.map((acc) => (
                        <button
                          key={acc.id}
                          type="button"
                          onClick={async () => {
                            setProfileOpen(false);
                            await demoSwitch(acc.id);
                            navigate('/');
                          }}
                          className={cn(
                            'w-full text-left px-2 py-1.5 rounded-lg text-xs flex items-center justify-between gap-2 cursor-pointer',
                            acc.id === user?.id
                              ? 'bg-blue-50 text-blue-700 font-medium'
                              : 'text-slate-700 hover:bg-slate-50'
                          )}
                        >
                          <span className="truncate">{ROLE_LABELS[acc.role]}</span>
                          <span className="text-[11px] text-slate-400 truncate max-w-[95px]">
                            {acc.name.split(' ')[0]}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="p-2">
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        logout();
                      }}
                      className="w-full text-left px-2.5 py-2 rounded-lg text-xs font-medium text-red-600 hover:bg-red-50 flex items-center gap-2 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Sign out
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Help Modal */}
      <Modal
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        title="ClassRescue Workflow Guide"
        subtitle="Plan Smarter. Manage Better. Rescue Instantly."
        maxWidth="max-w-xl"
      >
        <div className="space-y-4 text-sm text-slate-600">
          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200/80">
            <div className="flex items-center gap-2 font-semibold text-slate-900 mb-1">
              <ShieldCheck className="w-4 h-4 text-blue-600" />
              Approval-First Timetable Safety
            </div>
            <p className="text-xs leading-relaxed">
              Every change — whether generated automatically or proposed by the AI Rescue Assistant — passes through the independent clash validation engine and requires coordinator approval before modifying the live timetable or notifying students and faculty.
            </p>
          </div>
          <div className="grid sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-lg border border-slate-200">
              <p className="font-semibold text-slate-900 mb-1">AI Rescue Prompts</p>
              <p className="text-slate-500">Type in English, Hindi, or Marathi — e.g. &ldquo;Patil Sir is absent after 11 AM&rdquo; or &ldquo;PC number 4 in Lab 1 is not working&rdquo;.</p>
            </div>
            <div className="p-3 rounded-lg border border-slate-200">
              <p className="font-semibold text-slate-900 mb-1">Computer Adequacy</p>
              <p className="text-slate-500">A single faulty PC never cancels a practical unless remaining working PCs fall below the subject&rsquo;s minimum requirement.</p>
            </div>
          </div>
          <div className="text-xs text-slate-500 pt-2 border-t border-slate-100">
            Current Role: <span className="font-medium text-slate-800">{user?.role ? ROLE_LABELS[user.role] : ''}</span>
            {' · '}
            {isManagerRole(user?.role)
              ? 'You can approve rescue plans, edit timetables, and publish versions.'
              : isAdminRole(user?.role)
                ? 'You can manage department data and propose disruptions.'
                : user?.role === 'FACULTY'
                  ? 'You can view your schedule, submit leave requests, and report room/PC faults.'
                  : 'You have read-only access to your assigned class timetable and notifications.'}
          </div>
        </div>
      </Modal>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
