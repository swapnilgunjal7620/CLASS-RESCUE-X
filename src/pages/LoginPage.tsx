import React, { useEffect, useState } from 'react';
import { CalendarClock, ChevronRight, Lock, Mail, ShieldCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import { ROLE_LABELS } from '../lib/utils';
import { AuthUser } from '../types/classrescue';
import { Button, FormField, inputClass } from '../components/ui/Primitives';

const CAMPUS_IMAGE = '/src/assets/images/campus_academic_block_1797930927274.jpg';

export function LoginPage() {
  const { login, demoSwitch, pushToast } = useApp();
  const [email, setEmail] = useState('admin@classrescue.edu');
  const [password, setPassword] = useState('admin123');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [demoAccounts, setDemoAccounts] = useState<AuthUser[]>([]);
  const [collegeName, setCollegeName] = useState('JSPM College of Engineering');
  const [demoMode, setDemoMode] = useState(true);

  useEffect(() => {
    apiRequest<{ accounts: AuthUser[]; collegeName: string; demoMode: boolean }>('/api/auth/demo-accounts')
      .then((res) => {
        setDemoAccounts(res.accounts);
        setCollegeName(res.collegeName);
        setDemoMode(res.demoMode);
      })
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login(email, password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in');
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickRole = async (userId: string) => {
    setError('');
    setSubmitting(true);
    try {
      await demoSwitch(userId);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Quick sign-in failed';
      setError(msg);
      pushToast({ type: 'error', title: 'Sign-In Failed', message: msg });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-white">
      {/* Left Brand / Campus Column */}
      <div className="hidden lg:flex lg:col-span-6 relative bg-[#0F1B2D] flex-col justify-between p-10 overflow-hidden">
        <img
          src={CAMPUS_IMAGE}
          alt="College campus academic block"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0F1B2D] via-[#0F1B2D]/75 to-[#0F1B2D]/55" />

        <div className="relative z-10 flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-blue-600 text-white flex items-center justify-center">
            <CalendarClock className="w-5 h-5" />
          </div>
          <span className="font-display text-xl font-bold text-white tracking-tight">ClassRescue</span>
        </div>

        <div className="relative z-10 max-w-md space-y-4">
          <h1 className="text-3xl font-semibold text-white leading-tight tracking-tight">
            Plan Smarter. Manage Better. Rescue Instantly.
          </h1>
          <p className="text-sm text-slate-300 leading-relaxed">
            Centralized college timetable generation, deterministic clash validation, lab equipment tracking, and approval-first emergency rescheduling for {collegeName}.
          </p>
          <div className="pt-4 border-t border-white/15 grid grid-cols-3 gap-4 text-xs text-slate-300">
            <div>
              <div className="text-white font-semibold mb-0.5">Plan</div>
              <div className="text-slate-400">Clash-free weekly schedules</div>
            </div>
            <div>
              <div className="text-white font-semibold mb-0.5">Rescue</div>
              <div className="text-slate-400">Multilingual AI disruption plans</div>
            </div>
            <div>
              <div className="text-white font-semibold mb-0.5">Inform</div>
              <div className="text-slate-400">Targeted live alerts</div>
            </div>
          </div>
        </div>

        <div className="relative z-10 flex items-center gap-2 text-xs text-slate-400">
          <ShieldCheck className="w-4 h-4 text-blue-400" />
          <span>Role-based access across Admin, Coordinator, HOD, Faculty & Student portals</span>
        </div>
      </div>

      {/* Right Sign-In Column */}
      <div className="lg:col-span-6 flex items-center justify-center p-6 sm:p-10 bg-[#F6F8FB]">
        <div className="w-full max-w-md space-y-6">
          <div className="lg:hidden flex items-center gap-2.5 mb-2">
            <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center">
              <CalendarClock className="w-4 h-4" />
            </div>
            <span className="font-display text-lg font-bold text-slate-900">ClassRescue</span>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-7">
            <h2 className="text-xl font-semibold text-slate-900">Sign in to ClassRescue</h2>
            <p className="text-xs text-slate-500 mt-1">
              Access your college timetable, disruption queue, or role portal.
            </p>

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <FormField label="Institutional Email">
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className={`${inputClass} pl-9`}
                    placeholder="name@classrescue.edu"
                  />
                </div>
              </FormField>

              <FormField label="Password">
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className={`${inputClass} pl-9`}
                    placeholder="Enter password"
                  />
                </div>
              </FormField>

              {error && (
                <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {error}
                </div>
              )}

              <Button type="submit" disabled={submitting} className="w-full">
                {submitting ? 'Signing in...' : 'Sign in'}
              </Button>
            </form>
          </div>

          {/* Demo Role Switcher */}
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-semibold text-slate-900">Quick Portal Access</h3>
              <span className="text-[11px] text-slate-400">
                {demoMode ? 'Local demo data' : 'Connected DB'}
              </span>
            </div>
            <div className="grid sm:grid-cols-2 gap-2">
              {demoAccounts.map((acc) => (
                <button
                  key={acc.id}
                  type="button"
                  disabled={submitting}
                  onClick={() => handleQuickRole(acc.id)}
                  className="text-left px-3 py-2.5 rounded-lg border border-slate-200 hover:border-blue-300 hover:bg-blue-50/40 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 truncate">
                      {ROLE_LABELS[acc.role]}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">{acc.name}</div>
                  </div>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
