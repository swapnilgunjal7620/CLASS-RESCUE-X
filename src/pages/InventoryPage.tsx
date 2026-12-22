import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Cpu, Monitor, Plus, Wrench } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import { cn, isAdminRole } from '../lib/utils';
import { Computer, ComputerStatus, EquipmentItem } from '../types/classrescue';
import { Button, Card, FormField, Modal, PageHeader, StatusText, inputClass, selectClass, textareaClass } from '../components/ui/Primitives';

export function InventoryPage() {
  const { user, data, pushToast, refreshData } = useApp();
  const canResolve = isAdminRole(user?.role);

  const labs = useMemo(() => (data?.rooms || []).filter((r) => r.type === 'Laboratory'), [data]);
  const [selectedLabId, setSelectedLabId] = useState<string>('');
  const [tab, setTab] = useState<'computers' | 'equipment' | 'maintenance' | 'predictive'>('computers');

  const [selectedPc, setSelectedPc] = useState<Computer | null>(null);
  const [pcStatus, setPcStatus] = useState<ComputerStatus>('Working');
  const [pcFault, setPcFault] = useState('');
  const [pcTech, setPcTech] = useState('Mahesh Sawant');
  const [saving, setSaving] = useState(false);

  const [addEqOpen, setAddEqOpen] = useState(false);
  const [newEq, setNewEq] = useState({
    name: '',
    category: 'Projector' as EquipmentItem['category'],
    roomId: '',
    assetCode: '',
  });

  if (!data) return null;

  const activeLabId = selectedLabId || labs[0]?.id || '';
  const labPcs = data.computers
    .filter((c) => c.labId === activeLabId)
    .sort((a, b) => a.numericOrder - b.numericOrder);
  const labWorking = labPcs.filter((c) => c.status === 'Working').length;
  const labFaulty = labPcs.filter((c) => c.status !== 'Working').length;
  const activeLab = labs.find((l) => l.id === activeLabId);

  // Predictive maintenance risk analysis from real maintenance counts
  const predictiveAlerts = useMemo(() => {
    const eqRisks = data.equipment
      .filter((e) => e.maintenanceCount >= 3 || e.status !== 'Working')
      .map((e) => ({
        id: e.id,
        asset: `${e.name} (${e.assetCode})`,
        room: data.rooms.find((r) => r.id === e.roomId)?.roomNumber || e.roomId,
        count: e.maintenanceCount,
        risk: e.maintenanceCount >= 4 || e.status !== 'Working' ? 'High' : 'Medium',
        recommendation:
          e.category === 'UPS / Power'
            ? 'Schedule preventive battery bank inspection before end-semester practicals.'
            : e.category === 'Projector'
              ? 'Keep spare lamp module ready; inspect thermal ventilation.'
              : 'Schedule preventive servicing during upcoming semester break.',
      }));
    return eqRisks.sort((a, b) => b.count - a.count);
  }, [data]);

  const openPcModal = (pc: Computer) => {
    setSelectedPc(pc);
    setPcStatus(pc.status);
    setPcFault(pc.faultDescription || '');
    setPcTech(pc.assignedTechnician || 'Mahesh Sawant');
  };

  const handleSavePc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPc) return;
    setSaving(true);
    try {
      const res = await apiRequest<{ impactAssessment?: { message: string; canContinue: boolean } }>(
        `/api/computers/${selectedPc.id}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            status: pcStatus,
            faultDescription: pcFault,
            assignedTechnician: pcTech,
          }),
        }
      );
      pushToast({
        type: res.impactAssessment?.canContinue === false ? 'warning' : 'success',
        title: `${selectedPc.pcNumber} updated to ${pcStatus}`,
        message: res.impactAssessment?.message || 'Inventory synced across all portals.',
      });
      setSelectedPc(null);
      await refreshData();
    } catch (err) {
      pushToast({ type: 'error', title: 'Update failed', message: err instanceof Error ? err.message : '' });
    } finally {
      setSaving(false);
    }
  };

  const handleEquipmentStatus = async (eq: EquipmentItem, status: EquipmentItem['status']) => {
    try {
      await apiRequest(`/api/equipment/${eq.id}`, {
        method: 'PUT',
        body: JSON.stringify({ status, faultDescription: status !== 'Working' ? `${eq.category} fault logged` : undefined }),
      });
      pushToast({ type: 'success', title: `${eq.name} marked ${status}` });
      await refreshData();
    } catch (err) {
      pushToast({ type: 'error', title: 'Update failed', message: err instanceof Error ? err.message : '' });
    }
  };

  const handleResolveMaintenance = async (id: string) => {
    try {
      await apiRequest(`/api/maintenance/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ status: 'Resolved' }),
      });
      pushToast({ type: 'success', title: 'Maintenance ticket resolved', message: 'Linked asset restored to Working.' });
      await refreshData();
    } catch (err) {
      pushToast({ type: 'error', title: 'Failed', message: err instanceof Error ? err.message : '' });
    }
  };

  const handleAddEquipment = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/equipment', {
        method: 'POST',
        body: JSON.stringify({ ...newEq, roomId: newEq.roomId || data.rooms[0]?.id }),
      });
      pushToast({ type: 'success', title: 'Equipment added to inventory' });
      setAddEqOpen(false);
      setNewEq({ name: '', category: 'Projector', roomId: '', assetCode: '' });
      await refreshData();
    } catch (err) {
      pushToast({ type: 'error', title: 'Failed to add equipment', message: err instanceof Error ? err.message : '' });
    }
  };

  return (
    <div>
      <PageHeader
        title="Computer & Equipment Inventory"
        subtitle="Track every individual lab computer, projector, UPS, and maintenance ticket with practical adequacy checks."
        actions={
          canResolve && (
            <Button onClick={() => setAddEqOpen(true)}>
              <Plus className="w-4 h-4" />
              Add Equipment
            </Button>
          )
        }
      />

      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/60 rounded-lg w-fit mb-5">
        {[
          { id: 'computers', label: `Lab Computers (${data.summary.workingComputers}/${data.computers.length})` },
          { id: 'equipment', label: `Equipment (${data.equipment.length})` },
          { id: 'maintenance', label: `Maintenance (${data.summary.pendingMaintenance} open)` },
          { id: 'predictive', label: `Predictive Maintenance (${predictiveAlerts.length})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as typeof tab)}
            className={cn(
              'px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer',
              tab === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* INDIVIDUAL COMPUTER GRID */}
      {tab === 'computers' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {labs.map((lab) => {
              const pcs = data.computers.filter((c) => c.labId === lab.id);
              const w = pcs.filter((c) => c.status === 'Working').length;
              const active = lab.id === activeLabId;
              return (
                <button
                  key={lab.id}
                  type="button"
                  onClick={() => setSelectedLabId(lab.id)}
                  className={cn(
                    'px-3.5 py-2 rounded-xl border text-left transition-colors cursor-pointer bg-white',
                    active ? 'border-blue-600 ring-2 ring-blue-500/15' : 'border-slate-200 hover:border-blue-300'
                  )}
                >
                  <div className="text-xs font-semibold text-slate-900">{lab.roomNumber}</div>
                  <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">{w}/{pcs.length} working</div>
                </button>
              );
            })}
          </div>

          <Card className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4 pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  {activeLab?.roomNumber} — {activeLab?.name}
                </h2>
                <p className="text-xs text-slate-500 tabular-nums mt-0.5">
                  {labWorking} Working · {labFaulty} Faulty / Under Repair · Click any PC to update status or log a fault
                </p>
              </div>
              <div className="flex items-center gap-3 text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-emerald-100 border border-emerald-300" /> Working</span>
                <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-amber-100 border border-amber-300" /> Repair</span>
                <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-red-100 border border-red-300" /> Faulty</span>
              </div>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-8 gap-2.5">
              {labPcs.map((pc) => {
                const tone =
                  pc.status === 'Working'
                    ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900 hover:border-emerald-400'
                    : pc.status === 'Under Repair'
                      ? 'bg-amber-50 border-amber-300 text-amber-900 hover:border-amber-500'
                      : 'bg-red-50 border-red-300 text-red-900 hover:border-red-500';
                return (
                  <button
                    key={pc.id}
                    type="button"
                    onClick={() => openPcModal(pc)}
                    className={cn('p-2.5 rounded-lg border text-center transition-colors cursor-pointer', tone)}
                  >
                    <Monitor className="w-4 h-4 mx-auto mb-1 opacity-80" />
                    <div className="text-xs font-mono font-semibold">{pc.pcNumber}</div>
                    <div className="text-[10px] opacity-80 truncate">{pc.status}</div>
                  </button>
                );
              })}
            </div>
          </Card>
        </div>
      )}

      {/* EQUIPMENT TABLE */}
      {tab === 'equipment' && (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-3 text-left font-medium">Asset</th>
                  <th className="px-4 py-3 text-left font-medium">Category</th>
                  <th className="px-4 py-3 text-left font-medium">Location</th>
                  <th className="px-4 py-3 text-right font-medium">Service Count</th>
                  <th className="px-4 py-3 text-left font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.equipment.map((eq) => (
                  <tr key={eq.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="text-xs font-semibold text-slate-900">{eq.name}</div>
                      <div className="text-[11px] font-mono text-slate-400">{eq.assetCode}</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{eq.category}</td>
                    <td className="px-4 py-3 text-xs font-mono text-slate-700">
                      {data.rooms.find((r) => r.id === eq.roomId)?.roomNumber || eq.roomId}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">{eq.maintenanceCount}</td>
                    <td className="px-4 py-3">
                      <select
                        value={eq.status}
                        onChange={(e) => handleEquipmentStatus(eq, e.target.value as EquipmentItem['status'])}
                        className="h-8 px-2 text-xs bg-white border border-slate-200 rounded-md"
                      >
                        <option value="Working">Working</option>
                        <option value="Under Repair">Under Repair</option>
                        <option value="Faulty">Faulty</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* MAINTENANCE REQUESTS */}
      {tab === 'maintenance' && (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-3 text-left font-medium">Asset</th>
                  <th className="px-4 py-3 text-left font-medium">Issue</th>
                  <th className="px-4 py-3 text-left font-medium">Technician</th>
                  <th className="px-4 py-3 text-left font-medium">Reported</th>
                  <th className="px-4 py-3 text-left font-medium">Status</th>
                  <th className="px-4 py-3 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.maintenanceRequests.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 text-xs font-semibold text-slate-900">{m.assetLabel}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{m.issue}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{m.assignedTechnician}</td>
                    <td className="px-4 py-3 text-xs text-slate-500 tabular-nums">{m.reportedDate}</td>
                    <td className="px-4 py-3">
                      <StatusText
                        label={m.status}
                        tone={m.status === 'Resolved' ? 'green' : m.status === 'In Progress' ? 'amber' : 'red'}
                      />
                    </td>
                    <td className="px-4 py-3 text-right">
                      {m.status !== 'Resolved' && canResolve ? (
                        <Button size="sm" variant="secondary" onClick={() => handleResolveMaintenance(m.id)}>
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          Mark Resolved
                        </Button>
                      ) : (
                        <span className="text-[11px] text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* PREDICTIVE MAINTENANCE */}
      {tab === 'predictive' && (
        <div className="space-y-3">
          {predictiveAlerts.length === 0 ? (
            <Card className="py-10 text-center text-xs text-slate-500">
              <Cpu className="w-6 h-6 text-emerald-600 mx-auto mb-2" />
              All lab equipment shows healthy maintenance intervals.
            </Card>
          ) : (
            predictiveAlerts.map((item) => (
              <Card key={item.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className={cn('p-2 rounded-lg', item.risk === 'High' ? 'bg-red-50 text-red-600' : 'bg-amber-50 text-amber-600')}>
                    {item.risk === 'High' ? <AlertTriangle className="w-4 h-4" /> : <Wrench className="w-4 h-4" />}
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      {item.asset} · {item.room}
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5">{item.recommendation}</p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <StatusText label={`${item.risk} Risk`} tone={item.risk === 'High' ? 'red' : 'amber'} />
                  <div className="text-[11px] text-slate-400 tabular-nums mt-0.5">{item.count} maintenance events</div>
                </div>
              </Card>
            ))
          )}
        </div>
      )}

      {/* Edit PC Modal */}
      <Modal
        open={Boolean(selectedPc)}
        onClose={() => setSelectedPc(null)}
        title={selectedPc ? `${selectedPc.pcNumber} — ${activeLab?.roomNumber}` : ''}
        subtitle={selectedPc?.specs}
      >
        <form onSubmit={handleSavePc} className="space-y-3.5">
          <FormField label="Current Status">
            <select className={selectClass} value={pcStatus} onChange={(e) => setPcStatus(e.target.value as ComputerStatus)}>
              <option value="Working">Working</option>
              <option value="Faulty">Faulty</option>
              <option value="Under Repair">Under Repair</option>
              <option value="Offline">Offline</option>
            </select>
          </FormField>
          {pcStatus !== 'Working' && (
            <>
              <FormField label="Fault Description">
                <textarea className={textareaClass} rows={2} required value={pcFault} onChange={(e) => setPcFault(e.target.value)} placeholder="Describe the hardware or software issue..." />
              </FormField>
              <FormField label="Assigned Technician">
                <input className={inputClass} value={pcTech} onChange={(e) => setPcTech(e.target.value)} />
              </FormField>
            </>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setSelectedPc(null)}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Updating...' : 'Update Status'}</Button>
          </div>
        </form>
      </Modal>

      {/* Add Equipment Modal */}
      <Modal open={addEqOpen} onClose={() => setAddEqOpen(false)} title="Add Equipment Asset">
        <form onSubmit={handleAddEquipment} className="space-y-3.5">
          <FormField label="Asset Name">
            <input className={inputClass} required placeholder="e.g. Epson Projector" value={newEq.name} onChange={(e) => setNewEq({ ...newEq, name: e.target.value })} />
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Category">
              <select className={selectClass} value={newEq.category} onChange={(e) => setNewEq({ ...newEq, category: e.target.value as EquipmentItem['category'] })}>
                {['Projector', 'Smartboard', 'Printer', 'Monitor', 'Keyboard', 'Mouse', 'UPS / Power', 'Air Conditioning', 'Network / Wi-Fi', 'Lab Instrument'].map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </FormField>
            <FormField label="Assigned Room">
              <select className={selectClass} value={newEq.roomId} onChange={(e) => setNewEq({ ...newEq, roomId: e.target.value })}>
                {data.rooms.map((r) => <option key={r.id} value={r.id}>{r.roomNumber}</option>)}
              </select>
            </FormField>
          </div>
          <FormField label="Asset Code">
            <input className={inputClass} placeholder="e.g. PRJ-302" value={newEq.assetCode} onChange={(e) => setNewEq({ ...newEq, assetCode: e.target.value })} />
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setAddEqOpen(false)}>Cancel</Button>
            <Button type="submit">Add Asset</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
