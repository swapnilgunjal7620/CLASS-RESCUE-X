import React from 'react';
import { Bell, CalendarClock, CheckCheck, Mail, MessageSquare, Smartphone } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import { cn, timeAgo } from '../lib/utils';
import { Button, Card, PageHeader, StatusText } from '../components/ui/Primitives';

export function NotificationsPage() {
  const { user, data, pushToast, refreshData } = useApp();

  if (!data) return null;

  const handleMarkAllRead = async () => {
    try {
      await apiRequest('/api/notifications/read-all', { method: 'POST' });
      pushToast({ type: 'success', title: 'All notifications marked as read' });
      await refreshData();
    } catch {
      // ignore
    }
  };

  return (
    <div>
      <PageHeader
        title="Notifications"
        subtitle="Only approved timetable changes are dispatched here to affected students and faculty."
        actions={
          <Button variant="secondary" size="sm" onClick={handleMarkAllRead}>
            <CheckCheck className="w-4 h-4" />
            Mark all read
          </Button>
        }
      />

      <div className="grid lg:grid-cols-12 gap-5 items-start">
        {/* Clean chronological list inspired by mobile Notifications reference */}
        <Card className="lg:col-span-8 divide-y divide-slate-100 overflow-hidden">
          {data.notifications.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500">
              <Bell className="w-6 h-6 text-slate-300 mx-auto mb-2" />
              No approved change notifications yet.
            </div>
          ) : (
            data.notifications.map((n) => {
              const unread = user ? !n.readByUserIds.includes(user.id) : false;
              return (
                <div key={n.id} className={cn('p-4 sm:p-5 flex items-start gap-3.5', unread && 'bg-blue-50/35')}>
                  <div className="w-10 h-10 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                    <CalendarClock className="w-5 h-5" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-semibold text-slate-900 leading-snug">{n.title}</h3>
                      <span className="text-[11px] text-slate-400 whitespace-nowrap shrink-0">{timeAgo(n.createdAt)}</span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">{n.message}</p>
                    {(n.originalFaculty || n.replacementFaculty || n.originalRoom || n.newRoom || n.originalTime) && (
                      <div className="mt-2.5 pt-2.5 border-t border-slate-100 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500">
                        {n.originalFaculty && n.replacementFaculty && (
                          <span>Faculty: <strong className="text-slate-700">{n.originalFaculty}</strong> → <strong className="text-slate-900">{n.replacementFaculty}</strong></span>
                        )}
                        {n.originalRoom && n.newRoom && (
                          <span>Room: <strong className="text-slate-700">{n.originalRoom}</strong> → <strong className="text-slate-900">{n.newRoom}</strong></span>
                        )}
                        {n.originalTime && n.newTime && (
                          <span>Time: <strong className="text-slate-700">{n.originalTime}</strong> → <strong className="text-slate-900">{n.newTime}</strong></span>
                        )}
                      </div>
                    )}
                    <div className="mt-2 text-[11px] text-slate-400">
                      In-App: Delivered · Email: {n.channels.email} · SMS: {n.channels.sms} · WhatsApp: {n.channels.whatsapp}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </Card>

        {/* Channel Adapter Status (honest, never pretending external SMS/WhatsApp sent) */}
        <Card className="lg:col-span-4 p-5 space-y-3.5">
          <h2 className="text-sm font-semibold text-slate-900">Delivery Channels</h2>
          <p className="text-xs text-slate-500">
            In-app real-time notifications are live via Socket.IO. External channels require provider credentials in environment variables.
          </p>
          <div className="divide-y divide-slate-100 text-xs">
            {[
              { name: 'In-App (Real-Time)', active: true, icon: Bell },
              { name: 'Email (SMTP)', active: data.integrations.emailConfigured, icon: Mail },
              { name: 'SMS (Twilio)', active: data.integrations.smsConfigured, icon: Smartphone },
              { name: 'WhatsApp Business', active: data.integrations.whatsappConfigured, icon: MessageSquare },
            ].map((ch) => {
              const Icon = ch.icon;
              return (
                <div key={ch.name} className="py-2.5 flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-slate-700 font-medium">
                    <Icon className="w-3.5 h-3.5 text-slate-400" />
                    {ch.name}
                  </span>
                  <StatusText label={ch.active ? 'Active' : 'Not Configured'} tone={ch.active ? 'green' : 'slate'} />
                </div>
              );
            })}
          </div>
        </Card>
      </div>
    </div>
  );
}
