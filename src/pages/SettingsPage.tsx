import React, { useState } from 'react';
import { RefreshCcw, Save } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import { Button, Card, ConfirmDialog, FormField, PageHeader, StatusText, inputClass } from '../components/ui/Primitives';

export function SettingsPage() {
  const { user, data, pushToast, refreshData } = useApp();
  const canEdit = user?.role === 'SUPER_ADMIN' || user?.role === 'COLLEGE_ADMIN';

  const [collegeName, setCollegeName] = useState(data?.settings.collegeName || '');
  const [city, setCity] = useState(data?.settings.city || '');
  const [academicYear, setAcademicYear] = useState(data?.settings.academicYear || '');
  const [semester, setSemester] = useState(data?.settings.semester || '');
  const [saving, setSaving] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);

  if (!data) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({ collegeName, city, academicYear, semester }),
      });
      pushToast({ type: 'success', title: 'Institution settings saved' });
      await refreshData();
    } catch (err) {
      pushToast({ type: 'error', title: 'Save failed', message: err instanceof Error ? err.message : '' });
    } finally {
      setSaving(false);
    }
  };

  const handleResetDemo = async () => {
    try {
      await apiRequest('/api/admin/reset-demo-data', { method: 'POST' });
      pushToast({ type: 'success', title: 'Sample dataset restored' });
      setResetOpen(false);
      await refreshData();
    } catch (err) {
      pushToast({ type: 'error', title: 'Reset failed', message: err instanceof Error ? err.message : '' });
    }
  };

  return (
    <div>
      <PageHeader
        title="Settings & Integrations"
        subtitle="Configure college metadata, academic terms, and inspect backend service connectivity."
      />

      <div className="grid lg:grid-cols-12 gap-5 items-start">
        <Card className="lg:col-span-7 p-6">
          <h2 className="text-sm font-semibold text-slate-900 mb-4">Institution Profile</h2>
          <form onSubmit={handleSave} className="space-y-4">
            <FormField label="College Name">
              <input className={inputClass} value={collegeName} onChange={(e) => setCollegeName(e.target.value)} disabled={!canEdit} />
            </FormField>
            <FormField label="City / Campus">
              <input className={inputClass} value={city} onChange={(e) => setCity(e.target.value)} disabled={!canEdit} />
            </FormField>
            <div className="grid grid-cols-2 gap-3">
              <FormField label="Academic Year">
                <input className={inputClass} value={academicYear} onChange={(e) => setAcademicYear(e.target.value)} disabled={!canEdit} />
              </FormField>
              <FormField label="Active Semester">
                <input className={inputClass} value={semester} onChange={(e) => setSemester(e.target.value)} disabled={!canEdit} />
              </FormField>
            </div>
            {canEdit && (
              <div className="pt-2 flex justify-end">
                <Button type="submit" disabled={saving}>
                  <Save className="w-4 h-4" />
                  {saving ? 'Saving...' : 'Save Settings'}
                </Button>
              </div>
            )}
          </form>
        </Card>

        <div className="lg:col-span-5 space-y-5">
          <Card className="p-5">
            <h2 className="text-sm font-semibold text-slate-900 mb-3">Connected Services</h2>
            <div className="divide-y divide-slate-100 text-xs">
              {[
                { label: 'Database Mode', status: data.integrations.mongoConfigured ? 'MongoDB Connected' : 'Local Demo Store', tone: data.integrations.mongoConfigured ? 'green' as const : 'amber' as const },
                { label: 'AI Rescue (Gemini Server)', status: data.integrations.geminiConfigured ? 'Configured' : 'Key Missing', tone: data.integrations.geminiConfigured ? 'green' as const : 'amber' as const },
                { label: 'Email Alerts (SMTP)', status: data.integrations.emailConfigured ? 'Configured' : 'Not Configured', tone: data.integrations.emailConfigured ? 'green' as const : 'slate' as const },
                { label: 'SMS Alerts (Twilio)', status: data.integrations.smsConfigured ? 'Configured' : 'Not Configured', tone: data.integrations.smsConfigured ? 'green' as const : 'slate' as const },
                { label: 'WhatsApp Business API', status: data.integrations.whatsappConfigured ? 'Configured' : 'Not Configured', tone: data.integrations.whatsappConfigured ? 'green' as const : 'slate' as const },
              ].map((s) => (
                <div key={s.label} className="py-2.5 flex items-center justify-between gap-2">
                  <span className="text-slate-600">{s.label}</span>
                  <StatusText label={s.status} tone={s.tone} />
                </div>
              ))}
            </div>
          </Card>

          {canEdit && (
            <Card className="p-5">
              <h2 className="text-sm font-semibold text-slate-900 mb-1">Reset Sample College Data</h2>
              <p className="text-xs text-slate-500 mb-3">
                Restores the baseline conflict-free timetable, faculty, labs, PCs, and sample records.
              </p>
              <Button variant="secondary" size="sm" onClick={() => setResetOpen(true)}>
                <RefreshCcw className="w-3.5 h-3.5" />
                Restore Demo Baseline
              </Button>
            </Card>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={resetOpen}
        title="Restore sample dataset?"
        message="This will replace any custom changes with the original conflict-free ClassRescue demo college dataset."
        confirmLabel="Restore Baseline"
        danger
        onConfirm={handleResetDemo}
        onCancel={() => setResetOpen(false)}
      />
    </div>
  );
}
