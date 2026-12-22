import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import {
  AcademicClass,
  AcademicEvent,
  AuthUser,
  CollegeSettings,
  Computer,
  DashboardSummary,
  Department,
  Disruption,
  EquipmentItem,
  Faculty,
  LeaveRequest,
  MaintenanceRequest,
  NotificationRecord,
  Room,
  Student,
  Subject,
  TimetableEntry,
  TimetableVersion,
  ValidationReport,
} from '../types/classrescue';
import { API_BASE_URL, apiRequest, setStoredToken } from '../lib/api';

export interface IntegrationsStatus {
  geminiConfigured: boolean;
  mongoConfigured: boolean;
  emailConfigured: boolean;
  smsConfigured: boolean;
  whatsappConfigured: boolean;
  pushConfigured: boolean;
}

export interface AppData {
  settings: CollegeSettings;
  departments: Department[];
  classes: AcademicClass[];
  subjects: Subject[];
  faculty: Faculty[];
  students: Student[];
  rooms: Room[];
  computers: Computer[];
  equipment: EquipmentItem[];
  maintenanceRequests: MaintenanceRequest[];
  timetable: TimetableEntry[];
  disruptions: Disruption[];
  leaveRequests: LeaveRequest[];
  notifications: NotificationRecord[];
  academicEvents: AcademicEvent[];
  versions: TimetableVersion[];
  summary: DashboardSummary;
  validation: ValidationReport;
  isDemoData: boolean;
  integrations: IntegrationsStatus;
}

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  title: string;
  message?: string;
}

interface AppContextValue {
  user: AuthUser | null;
  authLoading: boolean;
  data: AppData | null;
  dataLoading: boolean;
  realtimeConnected: boolean;
  toasts: ToastItem[];
  pushToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;
  refreshData: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  demoSwitch: (userId: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [data, setData] = useState<AppData | null>(null);
  const [dataLoading, setDataLoading] = useState(false);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const socketRef = useRef<Socket | null>(null);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (toast: Omit<ToastItem, 'id'>) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-4), { ...toast, id }]);
      setTimeout(() => dismissToast(id), 4500);
    },
    [dismissToast]
  );

  const refreshData = useCallback(async () => {
    try {
      setDataLoading(true);
      const bootstrap = await apiRequest<AppData>('/api/bootstrap');
      setData(bootstrap);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load workspace data';
      pushToast({ type: 'error', title: 'Sync Error', message: msg });
    } finally {
      setDataLoading(false);
    }
  }, [pushToast]);

  // Initial session check
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await apiRequest<{ user: AuthUser | null }>('/api/auth/me');
        if (!active) return;
        setUser(res.user);
      } catch {
        if (!active) return;
        setUser(null);
      } finally {
        if (active) setAuthLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Load workspace data & connect Socket.IO when authenticated
  useEffect(() => {
    if (!user) {
      setData(null);
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
      setRealtimeConnected(false);
      return;
    }

    refreshData();

    const isVercelServerless =
      !API_BASE_URL &&
      typeof window !== 'undefined' &&
      window.location.hostname.endsWith('.vercel.app');

    if (isVercelServerless) {
      setRealtimeConnected(false);
      return;
    }

    const socket = io(API_BASE_URL || window.location.origin, {
      withCredentials: true,
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 3,
    });
    socketRef.current = socket;

    socket.on('connect', () => setRealtimeConnected(true));
    socket.on('disconnect', () => setRealtimeConnected(false));

    const handleSync = () => {
      refreshData();
    };
    socket.on('timetable:updated', handleSync);
    socket.on('disruption:updated', handleSync);
    socket.on('equipment:updated', handleSync);
    socket.on('notification:created', handleSync);
    socket.on('data:synced', handleSync);

    return () => {
      socket.off('timetable:updated', handleSync);
      socket.off('disruption:updated', handleSync);
      socket.off('equipment:updated', handleSync);
      socket.off('notification:created', handleSync);
      socket.off('data:synced', handleSync);
      socket.disconnect();
      socketRef.current = null;
    };
  }, [user, refreshData]);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await apiRequest<{ user: AuthUser; token: string }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setStoredToken(res.token);
      setUser(res.user);
      pushToast({ type: 'success', title: `Welcome back, ${res.user.name}` });
    },
    [pushToast]
  );

  const demoSwitch = useCallback(
    async (userId: string) => {
      const res = await apiRequest<{ user: AuthUser; token: string }>('/api/auth/demo-switch', {
        method: 'POST',
        body: JSON.stringify({ userId }),
      });
      setStoredToken(res.token);
      setUser(res.user);
      pushToast({
        type: 'info',
        title: `Switched workspace to ${res.user.name}`,
        message: res.user.designation,
      });
    },
    [pushToast]
  );

  const logout = useCallback(async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setStoredToken(null);
    setUser(null);
    setData(null);
  }, []);

  return (
    <AppContext.Provider
      value={{
        user,
        authLoading,
        data,
        dataLoading,
        realtimeConnected,
        toasts,
        pushToast,
        dismissToast,
        refreshData,
        login,
        demoSwitch,
        logout,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
