import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppProvider, useApp } from './context/AppContext';
import { AppShell } from './components/layout/AppShell';
import { LoginPage } from './pages/LoginPage';
import { OverviewPage } from './pages/OverviewPage';
import { TimetablePage } from './pages/TimetablePage';
import { GenerateTimetablePage } from './pages/GenerateTimetablePage';
import { DepartmentsPage } from './pages/DepartmentsPage';
import { FacultyPage } from './pages/FacultyPage';
import { StudentsPage } from './pages/StudentsPage';
import { SubjectsPage } from './pages/SubjectsPage';
import { RoomsPage } from './pages/RoomsPage';
import { InventoryPage } from './pages/InventoryPage';
import { AiRescuePage } from './pages/AiRescuePage';
import { DisruptionsPage } from './pages/DisruptionsPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { CalendarPage } from './pages/CalendarPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { SettingsPage } from './pages/SettingsPage';

function AppRoutes() {
  const { user, authLoading } = useApp();

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F6F8FB]">
        <div className="text-sm text-slate-500">Loading ClassRescue workspace...</div>
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  return (
    <AppShell>
      <Routes>
        <Route path="/" element={<OverviewPage />} />
        <Route path="/timetable" element={<TimetablePage />} />
        <Route path="/generate" element={<GenerateTimetablePage />} />
        <Route path="/departments" element={<DepartmentsPage />} />
        <Route path="/faculty" element={<FacultyPage />} />
        <Route path="/students" element={<StudentsPage />} />
        <Route path="/subjects" element={<SubjectsPage />} />
        <Route path="/rooms" element={<RoomsPage />} />
        <Route path="/inventory" element={<InventoryPage />} />
        <Route path="/ai-rescue" element={<AiRescuePage />} />
        <Route path="/disruptions" element={<DisruptionsPage />} />
        <Route path="/notifications" element={<NotificationsPage />} />
        <Route path="/calendar" element={<CalendarPage />} />
        <Route path="/analytics" element={<AnalyticsPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppShell>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppProvider>
        <AppRoutes />
      </AppProvider>
    </BrowserRouter>
  );
}
