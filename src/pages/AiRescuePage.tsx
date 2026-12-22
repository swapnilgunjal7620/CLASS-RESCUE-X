import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  GitBranch,
  Languages,
  Send,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import { cn, isManagerRole } from '../lib/utils';
import { Disruption, RescueChainNode } from '../types/classrescue';
import { Button, Card, PageHeader } from '../components/ui/Primitives';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  language?: string;
  isError?: boolean;
  disruption?: Disruption | null;
  parsedEntities?: Record<string, string[]>;
  subRecs?: Array<{
    facultyId: string;
    facultyName: string;
    subjectName: string;
    currentWeeklyHours: number;
    maxWeeklyHours: number;
    previousSubstitutes: number;
    availableForSlot: boolean;
    score: number;
  }>;
}

const EXAMPLE_PROMPTS = [
  'Patil Sir will be absent after 11 AM tomorrow.',
  'PC number 4 in Lab 1 is not working.',
  'Lab 2 is unavailable today for maintenance.',
  'पाटील सर उद्या सकाळी ११ नंतर गैरहजर राहतील.',
  'कल Lab 1 में केवल 20 कंप्यूटर काम कर रहे हैं।',
];

function RescueChainVisualizer({ chain }: { chain?: Disruption['chain'] }) {
  if (!chain || chain.nodes.length === 0) return null;

  const grouped: Record<string, RescueChainNode[]> = {
    disruption: chain.nodes.filter((n) => n.type === 'disruption'),
    lecture: chain.nodes.filter((n) => n.type === 'lecture'),
    class: chain.nodes.filter((n) => n.type === 'class'),
    resolution: chain.nodes.filter((n) => n.type === 'resolution'),
  };

  const renderNode = (node: RescueChainNode) => {
    const tone =
      node.status === 'alert'
        ? 'bg-red-50 border-red-200 text-red-900'
        : node.status === 'resolved'
          ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
          : 'bg-amber-50 border-amber-200 text-amber-900';
    return (
      <div key={node.id} className={cn('px-3 py-2 rounded-lg border text-xs min-w-[140px]', tone)}>
        <div className="font-semibold truncate">{node.label}</div>
        {node.sublabel && <div className="text-[11px] opacity-80 truncate mt-0.5">{node.sublabel}</div>}
      </div>
    );
  };

  return (
    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 overflow-x-auto">
      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-3">
        <GitBranch className="w-3.5 h-3.5 text-blue-600" />
        Rescue Chain Visualizer
      </div>
      <div className="flex items-center gap-3 min-w-[580px]">
        <div className="space-y-2">{grouped.disruption.map(renderNode)}</div>
        {grouped.lecture.length > 0 && (
          <>
            <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
            <div className="space-y-2">{grouped.lecture.map(renderNode)}</div>
          </>
        )}
        {grouped.class.length > 0 && (
          <>
            <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
            <div className="space-y-2">{grouped.class.map(renderNode)}</div>
          </>
        )}
        {grouped.resolution.length > 0 && (
          <>
            <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
            <div className="space-y-2">{grouped.resolution.map(renderNode)}</div>
          </>
        )}
      </div>
    </div>
  );
}

export function AiRescuePage() {
  const { user, data, pushToast, refreshData } = useApp();
  const canApprove = isManagerRole(user?.role);

  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Describe any teacher absence, room closure, lab failure, or faulty computer in English, Hindi, or Marathi. I will retrieve the live timetable, check all constraints deterministically, and prepare a rescue plan for approval.',
    },
  ]);
  const [activeDisruption, setActiveDisruption] = useState<Disruption | null>(null);
  const [activeSubRecs, setActiveSubRecs] = useState<ChatMessage['subRecs']>([]);
  const [approving, setApproving] = useState(false);

  const handleSend = async (promptText?: string) => {
    const text = (promptText ?? input).trim();
    if (!text || sending) return;
    setInput('');
    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: 'user', text }]);
    setSending(true);

    try {
      const res = await apiRequest<{
        needsClarification: boolean;
        language: string;
        assistantMessage: string;
        parsedEntities?: Record<string, string[]>;
        disruption: Disruption | null;
        substituteRecommendations?: ChatMessage['subRecs'];
      }>('/api/ai/rescue', {
        method: 'POST',
        body: JSON.stringify({ message: text }),
      });

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: res.assistantMessage,
          language: res.language,
          disruption: res.disruption,
          parsedEntities: res.parsedEntities,
          subRecs: res.substituteRecommendations,
        },
      ]);

      if (res.disruption) {
        setActiveDisruption(res.disruption);
        setActiveSubRecs(res.substituteRecommendations || []);
        await refreshData();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach AI Rescue Assistant.';
      setMessages((prev) => [
        ...prev,
        { id: `e-${Date.now()}`, role: 'assistant', text: msg, isError: true },
      ]);
      pushToast({ type: 'error', title: 'AI Rescue Request Failed', message: msg });
    } finally {
      setSending(false);
    }
  };

  const handleApprove = async (dis: Disruption) => {
    setApproving(true);
    try {
      const res = await apiRequest<{ notificationsSent: number }>(`/api/disruptions/${dis.id}/approve`, {
        method: 'POST',
        body: JSON.stringify({ selectedActionIds: dis.selectedActionIds }),
      });
      pushToast({
        type: 'success',
        title: 'Rescue plan approved & published',
        message: `Central timetable updated and ${res.notificationsSent} targeted notification(s) dispatched.`,
      });
      setActiveDisruption({ ...dis, status: 'Approved' });
      setMessages((prev) =>
        prev.map((m) =>
          m.disruption?.id === dis.id ? { ...m, disruption: { ...m.disruption, status: 'Approved' } } : m
        )
      );
      await refreshData();
    } catch (err) {
      pushToast({ type: 'error', title: 'Approval blocked', message: err instanceof Error ? err.message : '' });
    } finally {
      setApproving(false);
    }
  };

  const handleReject = async (dis: Disruption) => {
    try {
      await apiRequest(`/api/disruptions/${dis.id}/reject`, { method: 'POST' });
      pushToast({ type: 'info', title: 'Proposal cancelled', message: 'Live timetable remains unchanged.' });
      setActiveDisruption({ ...dis, status: 'Rejected' });
      setMessages((prev) =>
        prev.map((m) =>
          m.disruption?.id === dis.id ? { ...m, disruption: { ...m.disruption, status: 'Rejected' } } : m
        )
      );
      await refreshData();
    } catch (err) {
      pushToast({ type: 'error', title: 'Reject failed', message: err instanceof Error ? err.message : '' });
    }
  };

  return (
    <div>
      <PageHeader
        title="AI Rescue Assistant"
        subtitle="Grounded natural-language rescheduling in English, Hindi, and Marathi — validated by our deterministic engine."
        actions={
          <div className="inline-flex items-center gap-1.5 text-xs text-slate-500 px-3 py-1.5 bg-white border border-slate-200 rounded-lg">
            <Languages className="w-3.5 h-3.5 text-blue-600" />
            English · हिंदी · मराठी
          </div>
        }
      />

      {data && !data.integrations.geminiConfigured && (
        <div className="mb-4 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
          <div>
            Gemini server key is not currently active. Add <span className="font-mono font-medium">GEMINI_API_KEY</span> in Settings &gt; Secrets to enable live AI parsing, or use the structured disruption form on the Disruptions page.
          </div>
        </div>
      )}

      {/* Clean AI Chat matching reference — side panel only appears once a disruption is analyzed */}
      <div className={cn('grid gap-5 items-start', activeDisruption ? 'lg:grid-cols-12' : 'max-w-3xl mx-auto')}>
        {/* Chat Thread */}
        <Card className={cn('flex flex-col h-[calc(100vh-225px)] min-h-[500px] overflow-hidden', activeDisruption ? 'lg:col-span-7' : '')}>
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={cn('flex flex-col', msg.role === 'user' ? 'items-end' : 'items-start')}
              >
                {msg.role === 'user' ? (
                  <div className="max-w-[85%] bg-[#EFF6FF] border border-[#BFDBFE]/60 text-slate-900 px-4 py-2.5 rounded-2xl rounded-tr-sm text-sm leading-relaxed">
                    {msg.text}
                  </div>
                ) : (
                  <div className="max-w-[95%] w-full space-y-3">
                    <div className="flex items-start gap-2.5">
                      <div className={cn('w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5', msg.isError ? 'bg-red-50 text-red-600' : 'bg-blue-50 text-blue-600')}>
                        {msg.isError ? <AlertCircle className="w-4 h-4" /> : <Sparkles className="w-4 h-4" />}
                      </div>
                      <div className={cn('text-sm leading-relaxed whitespace-pre-line', msg.isError ? 'text-red-700' : 'text-slate-700')}>
                        {msg.text}
                      </div>
                    </div>

                    {/* Inline Proposal Card (modeled cleanly after AI Scheduler reference!) */}
                    {msg.disruption && (
                      <div className="ml-9 bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-sm font-semibold text-slate-900">{msg.disruption.title}</div>
                            <div className="text-xs text-slate-500 mt-0.5">
                              {msg.disruption.type} · {msg.disruption.targetDay} · {msg.disruption.proposedActions.length} proposal(s)
                            </div>
                          </div>
                          <span
                            className={cn(
                              'text-xs font-medium',
                              msg.disruption.status === 'Approved'
                                ? 'text-emerald-700'
                                : msg.disruption.status === 'Rejected'
                                  ? 'text-slate-400'
                                  : 'text-amber-700'
                            )}
                          >
                            {msg.disruption.status}
                          </span>
                        </div>

                        {msg.disruption.proposedActions.length === 0 ? (
                          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600">
                            No scheduled lectures are affected. No timetable update required.
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {msg.disruption.proposedActions.map((act) => (
                              <div
                                key={act.id}
                                className={cn(
                                  'p-3 rounded-lg border text-xs',
                                  act.isValid
                                    ? 'bg-slate-50 border-slate-200'
                                    : 'bg-red-50/50 border-red-200'
                                )}
                              >
                                <div className="font-semibold text-slate-900 flex items-center justify-between gap-2">
                                  <span>{act.title}</span>
                                  <span className={act.isValid ? 'text-emerald-700' : 'text-red-700'}>
                                    {act.isValid ? 'Valid' : 'Conflict'}
                                  </span>
                                </div>
                                <p className="text-slate-600 mt-1">{act.rationale}</p>
                                <div className="text-[11px] text-slate-500 mt-1.5 font-mono">
                                  {act.before.facultyName} / {act.before.roomNumber} / {act.before.slotLabel}
                                  {' → '}
                                  {act.after.facultyName} / {act.after.roomNumber} / {act.after.slotLabel}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}

                        {msg.disruption.status === 'Proposed' && msg.disruption.proposedActions.length > 0 && canApprove && (
                          <div className="flex items-center gap-2 pt-1">
                            <Button
                              size="sm"
                              disabled={approving}
                              onClick={() => handleApprove(msg.disruption!)}
                            >
                              Confirm & Approve
                            </Button>
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => setActiveDisruption(msg.disruption!)}
                            >
                              Inspect Chain
                            </Button>
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => handleReject(msg.disruption!)}
                            >
                              Cancel
                            </Button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
            {sending && (
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Sparkles className="w-4 h-4 text-blue-600 animate-pulse" />
                Analyzing timetable constraints and computing valid alternatives...
              </div>
            )}
          </div>

          {/* Prompt Suggestions */}
          <div className="px-4 py-2.5 border-t border-slate-100 bg-slate-50/70 flex items-center gap-1.5 overflow-x-auto">
            {EXAMPLE_PROMPTS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => handleSend(p)}
                disabled={sending}
                className="px-2.5 py-1 text-[11px] font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:border-blue-300 hover:text-blue-700 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {p}
              </button>
            ))}
          </div>

          {/* Composer */}
          <div className="p-3.5 border-t border-slate-200 bg-white">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSend();
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Describe an absence, room closure, or faulty PC..."
                className="flex-1 h-10 px-3.5 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
              <Button type="submit" disabled={sending || !input.trim()}>
                <Send className="w-4 h-4" />
                Analyze
              </Button>
            </form>
            <p className="text-[11px] text-slate-400 text-center mt-2">
              Nothing will change on the live timetable until a coordinator explicitly approves it.
            </p>
          </div>
        </Card>

        {/* Right Inspection Panel: shown only once a disruption is analyzed */}
        {activeDisruption && (
          <div className="lg:col-span-5 space-y-5">
            <Card className="p-5">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h2 className="text-sm font-semibold text-slate-900">Impact & Rescue Chain</h2>
                <button
                  type="button"
                  onClick={() => setActiveDisruption(null)}
                  className="text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  Close
                </button>
              </div>
              {activeDisruption.chain ? (
                <RescueChainVisualizer chain={activeDisruption.chain} />
              ) : (
                <p className="py-6 text-center text-xs text-slate-500">
                  No affected lectures found for this request.
                </p>
              )}
            </Card>

            {(activeSubRecs || []).length > 0 && (
              <Card className="p-5">
                <div className="flex items-center gap-2 mb-3">
                  <UserCheck className="w-4 h-4 text-blue-600" />
                  <h2 className="text-sm font-semibold text-slate-900">Smart Substitute Recommendations</h2>
                </div>
                <div className="divide-y divide-slate-100">
                  {(activeSubRecs || []).map((rec) => (
                    <div key={`${rec.facultyId}-${rec.subjectName}`} className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 truncate">{rec.facultyName}</div>
                        <div className="text-[11px] text-slate-500">
                          {rec.currentWeeklyHours}/{rec.maxWeeklyHours} hrs · {rec.previousSubstitutes} prior subs
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className={cn('font-semibold tabular-nums', rec.availableForSlot ? 'text-emerald-700' : 'text-red-600')}>
                          {rec.availableForSlot ? 'Available' : 'Busy'}
                        </div>
                        <div className="text-[11px] text-slate-400 tabular-nums">Match {rec.score}%</div>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
