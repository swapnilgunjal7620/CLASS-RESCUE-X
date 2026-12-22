import React, { useMemo, useState } from 'react';
import { DoorOpen, FlaskConical, MapPin, Plus } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import { cn, isAdminRole } from '../lib/utils';
import { DAYS_OF_WEEK, Room, RoomStatus, TEACHING_SLOTS } from '../types/classrescue';
import { Button, Card, FormField, Modal, PageHeader, SearchInput, StatusText, inputClass, selectClass } from '../components/ui/Primitives';

const CAMPUS_IMAGE = '/src/assets/images/campus_academic_block_1797930927274.jpg';

export function RoomsPage() {
  const { user, data, pushToast, refreshData } = useApp();
  const canEdit = isAdminRole(user?.role);

  const [tab, setTab] = useState<'map' | 'directory' | 'matrix'>('map');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'All' | 'Classroom' | 'Laboratory' | 'Seminar Hall'>('All');
  const [buildingFilter, setBuildingFilter] = useState('All');
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const [selectedRoomId, setSelectedRoomId] = useState<string>('');
  const [matrixDay, setMatrixDay] = useState(DAYS_OF_WEEK[0]);
  const [addOpen, setAddOpen] = useState(false);

  const [newRoom, setNewRoom] = useState({
    roomNumber: '',
    name: '',
    building: 'Innovation Block A',
    floor: 'Floor 1',
    type: 'Classroom' as Room['type'],
    capacity: 64,
    totalComputers: 0,
  });

  const buildings = useMemo(
    () => Array.from(new Set((data?.rooms || []).map((r) => r.building))),
    [data]
  );

  const filteredRooms = useMemo(() => {
    if (!data) return [];
    return data.rooms.filter((r) => {
      if (typeFilter !== 'All' && r.type !== typeFilter) return false;
      if (buildingFilter !== 'All' && r.building !== buildingFilter) return false;
      if (onlyAvailable && r.status !== 'Available') return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return r.roomNumber.toLowerCase().includes(q) || r.name.toLowerCase().includes(q) || r.building.toLowerCase().includes(q);
      }
      return true;
    });
  }, [data, typeFilter, buildingFilter, onlyAvailable, search]);

  if (!data) return null;

  const workingPcs = (labId: string) => {
    const pcs = data.computers.filter((c) => c.labId === labId);
    return {
      working: pcs.filter((c) => c.status === 'Working').length,
      total: pcs.length,
    };
  };

  const occupiedCount = data.rooms.filter((r) => r.status !== 'Available').length;
  const availablePct = data.rooms.length > 0 ? Math.round(((data.rooms.length - occupiedCount) / data.rooms.length) * 100) : 100;

  const selectedRoom = data.rooms.find((r) => r.id === selectedRoomId) || filteredRooms[0] || null;

  const handleStatusChange = async (room: Room, status: RoomStatus) => {
    try {
      await apiRequest(`/api/rooms/${room.id}`, {
        method: 'PUT',
        body: JSON.stringify({ status }),
      });
      pushToast({ type: 'success', title: `${room.roomNumber} marked ${status}` });
      await refreshData();
    } catch (err) {
      pushToast({ type: 'error', title: 'Update failed', message: err instanceof Error ? err.message : '' });
    }
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/rooms', { method: 'POST', body: JSON.stringify(newRoom) });
      pushToast({ type: 'success', title: `${newRoom.roomNumber} added` });
      setAddOpen(false);
      setNewRoom({ roomNumber: '', name: '', building: 'Innovation Block A', floor: 'Floor 1', type: 'Classroom', capacity: 64, totalComputers: 0 });
      await refreshData();
    } catch (err) {
      pushToast({ type: 'error', title: 'Failed to add room', message: err instanceof Error ? err.message : '' });
    }
  };

  return (
    <div>
      <PageHeader
        title="Classrooms, Labs & Digital Campus Map"
        subtitle="Inspect room capacity, lab computer availability, live occupancy, and hourly free-room matrix."
        actions={
          canEdit && (
            <Button onClick={() => setAddOpen(true)}>
              <Plus className="w-4 h-4" />
              Add Room / Lab
            </Button>
          )
        }
      />

      <div className="flex items-center gap-1 p-1 bg-slate-200/60 rounded-lg w-fit mb-5">
        {[
          { id: 'map', label: 'Digital Campus Map' },
          { id: 'directory', label: 'Directory & Controls' },
          { id: 'matrix', label: 'Hourly Free Matrix' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as 'map' | 'directory' | 'matrix')}
            className={cn(
              'px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer',
              tab === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* DIGITAL CAMPUS MAP (modeled after Chalmers University Room Booking reference!) */}
      {tab === 'map' && (
        <div className="grid lg:grid-cols-12 gap-5 items-start">
          {/* Left Search & Filter List */}
          <div className="lg:col-span-5 space-y-4">
            <Card className="p-4 space-y-3">
              <SearchInput value={search} onChange={setSearch} placeholder="Find a room or laboratory..." />
              <div className="flex flex-wrap gap-1.5">
                {['All', ...buildings].map((b) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => setBuildingFilter(b)}
                    className={cn(
                      'px-2.5 py-1 text-xs font-medium rounded-lg border cursor-pointer',
                      buildingFilter === b
                        ? 'bg-[#0F1B2D] text-white border-[#0F1B2D]'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    )}
                  >
                    {b === 'All' ? 'All Wings' : b}
                  </button>
                ))}
              </div>
              <div className="flex items-center justify-between gap-3 pt-1">
                <select
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value as typeof typeFilter)}
                  className="h-8 px-2.5 text-xs bg-white border border-slate-200 rounded-lg"
                >
                  <option value="All">All Types</option>
                  <option value="Classroom">Classrooms</option>
                  <option value="Laboratory">Laboratories</option>
                  <option value="Seminar Hall">Seminar Hall</option>
                </select>
                <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                  <input type="checkbox" checked={onlyAvailable} onChange={(e) => setOnlyAvailable(e.target.checked)} className="rounded text-blue-600" />
                  Available only
                </label>
              </div>
            </Card>

            <div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-1">
              {filteredRooms.map((room) => {
                const pcs = room.type === 'Laboratory' ? workingPcs(room.id) : null;
                const active = selectedRoom?.id === room.id;
                return (
                  <button
                    key={room.id}
                    type="button"
                    onClick={() => setSelectedRoomId(room.id)}
                    className={cn(
                      'w-full text-left bg-white p-4 rounded-xl border transition-all cursor-pointer',
                      active ? 'border-blue-600 ring-2 ring-blue-500/15' : 'border-slate-200 hover:border-blue-300'
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold text-slate-900">
                          {room.roomNumber} · {room.name}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {room.building} · {room.floor}
                        </div>
                      </div>
                      <StatusText
                        label={room.status}
                        tone={room.status === 'Available' ? 'green' : room.status === 'Maintenance' ? 'amber' : 'red'}
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-3 mt-2.5 text-xs text-slate-600 tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        {room.type === 'Laboratory' ? <FlaskConical className="w-3.5 h-3.5 text-teal-600" /> : <DoorOpen className="w-3.5 h-3.5 text-blue-600" />}
                        {room.type}
                      </span>
                      <span>Seats: {room.capacity}</span>
                      {pcs && <span>PCs: {pcs.working}/{pcs.total} working</span>}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Interactive Floor Map */}
          <div className="lg:col-span-7 space-y-4">
            <Card className="overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-semibold text-slate-900">Campus Room Availability</div>
                  <div className="text-[11px] text-slate-500">{data.rooms.length - occupiedCount} of {data.rooms.length} spaces operational</div>
                </div>
                <div className="flex items-center gap-2.5 w-44">
                  <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full bg-emerald-600 rounded-full" style={{ width: `${availablePct}%` }} />
                  </div>
                  <span className="text-xs font-mono font-semibold text-slate-800 tabular-nums">{availablePct}%</span>
                </div>
              </div>

              <div className="relative h-[360px] bg-slate-100 overflow-hidden">
                <img
                  src={CAMPUS_IMAGE}
                  alt="Digital campus map background"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover opacity-20"
                />
                {/* Subtle blueprint grid */}
                <div
                  className="absolute inset-0 opacity-40"
                  style={{
                    backgroundImage: 'linear-gradient(to right, #CBD5E1 1px, transparent 1px), linear-gradient(to bottom, #CBD5E1 1px, transparent 1px)',
                    backgroundSize: '40px 40px',
                  }}
                />
                {filteredRooms.map((room) => {
                  const selected = selectedRoom?.id === room.id;
                  const tone =
                    room.status === 'Available'
                      ? room.type === 'Laboratory'
                        ? 'bg-teal-600 text-white border-white'
                        : 'bg-blue-600 text-white border-white'
                      : 'bg-red-600 text-white border-white';
                  return (
                    <button
                      key={room.id}
                      type="button"
                      onClick={() => setSelectedRoomId(room.id)}
                      style={{ left: `${room.mapX || 50}%`, top: `${room.mapY || 50}%` }}
                      className={cn(
                        'absolute -translate-x-1/2 -translate-y-1/2 px-2.5 py-1 rounded-lg border-2 text-[11px] font-mono font-semibold shadow-sm transition-transform cursor-pointer flex items-center gap-1 whitespace-nowrap',
                        tone,
                        selected && 'scale-110 ring-4 ring-blue-500/30 z-10'
                      )}
                    >
                      <MapPin className="w-3 h-3" />
                      {room.roomNumber}
                    </button>
                  );
                })}
              </div>

              {selectedRoom && (
                <div className="p-5 bg-white border-t border-slate-100 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      {selectedRoom.roomNumber} — {selectedRoom.name}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {selectedRoom.building} · {selectedRoom.floor} · Capacity {selectedRoom.capacity}
                      {selectedRoom.equipment.length > 0 && ` · ${selectedRoom.equipment.join(', ')}`}
                    </p>
                  </div>
                  {canEdit && (
                    <select
                      value={selectedRoom.status}
                      onChange={(e) => handleStatusChange(selectedRoom, e.target.value as RoomStatus)}
                      className="h-9 px-3 text-xs font-medium bg-white border border-slate-200 rounded-lg"
                    >
                      <option value="Available">Available</option>
                      <option value="Maintenance">Under Maintenance</option>
                      <option value="Closed">Closed</option>
                      <option value="Reserved">Reserved</option>
                    </select>
                  )}
                </div>
              )}
            </Card>
          </div>
        </div>
      )}

      {/* DIRECTORY TABLE */}
      {tab === 'directory' && (
        <Card className="overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <SearchInput value={search} onChange={setSearch} placeholder="Search rooms..." className="w-64" />
            <span className="text-xs text-slate-500 tabular-nums">{filteredRooms.length} room(s)</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-3 text-left font-medium">Room</th>
                  <th className="px-4 py-3 text-left font-medium">Type</th>
                  <th className="px-4 py-3 text-left font-medium">Location</th>
                  <th className="px-4 py-3 text-right font-medium">Capacity</th>
                  <th className="px-4 py-3 text-right font-medium">Working PCs</th>
                  <th className="px-4 py-3 text-left font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRooms.map((r) => {
                  const pcs = r.type === 'Laboratory' ? workingPcs(r.id) : null;
                  return (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900 font-mono text-xs">{r.roomNumber}</div>
                        <div className="text-xs text-slate-500">{r.name}</div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">{r.type}</td>
                      <td className="px-4 py-3 text-xs text-slate-600">{r.building} · {r.floor}</td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">{r.capacity}</td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                        {pcs ? `${pcs.working}/${pcs.total}` : '—'}
                      </td>
                      <td className="px-4 py-3">
                        {canEdit ? (
                          <select
                            value={r.status}
                            onChange={(e) => handleStatusChange(r, e.target.value as RoomStatus)}
                            className="h-8 px-2 text-xs bg-white border border-slate-200 rounded-md"
                          >
                            <option value="Available">Available</option>
                            <option value="Maintenance">Maintenance</option>
                            <option value="Closed">Closed</option>
                            <option value="Reserved">Reserved</option>
                          </select>
                        ) : (
                          <StatusText label={r.status} tone={r.status === 'Available' ? 'green' : 'amber'} />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* HOURLY AVAILABILITY MATRIX (inspired by green/rose room grid reference!) */}
      {tab === 'matrix' && (
        <Card className="overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1">
              {DAYS_OF_WEEK.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setMatrixDay(d)}
                  className={cn(
                    'px-2.5 py-1 text-xs font-medium rounded-lg cursor-pointer',
                    matrixDay === d ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                  )}
                >
                  {d.slice(0, 3)}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-3 text-[11px] text-slate-500">
              <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-emerald-100 border border-emerald-200" /> Free</span>
              <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-rose-100 border border-rose-200" /> Occupied</span>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200">
                  <th className="px-4 py-2.5 text-left font-semibold text-slate-600 border-r border-slate-200 w-36">Room</th>
                  {TEACHING_SLOTS.map((s) => (
                    <th key={s.id} className="px-2 py-2.5 text-center font-mono text-[11px] text-slate-600 border-r last:border-r-0 border-slate-200">
                      {s.start}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.rooms.map((r) => (
                  <tr key={r.id} className="border-b last:border-b-0 border-slate-100">
                    <td className="px-4 py-2.5 font-mono font-semibold text-slate-800 border-r border-slate-200 bg-white">
                      {r.roomNumber}
                    </td>
                    {TEACHING_SLOTS.map((s) => {
                      const slotIdx = TEACHING_SLOTS.findIndex((x) => x.id === s.id);
                      const busyEntry = data.timetable.find((e) => {
                        if (e.roomId !== r.id || e.day !== matrixDay || e.status === 'Cancelled') return false;
                        const stIdx = TEACHING_SLOTS.findIndex((x) => x.id === e.slotId);
                        return slotIdx >= stIdx && slotIdx < stIdx + e.durationSlots;
                      });
                      const closed = r.status !== 'Available';
                      const clsName = busyEntry ? data.classes.find((c) => c.id === busyEntry.classId)?.name : '';
                      return (
                        <td
                          key={s.id}
                          className={cn(
                            'px-2 py-2.5 text-center border-r last:border-r-0 border-slate-100',
                            closed
                              ? 'bg-slate-100 text-slate-400'
                              : busyEntry
                                ? 'bg-rose-50 text-rose-800 font-medium'
                                : 'bg-emerald-50/80 text-emerald-700'
                          )}
                        >
                          {closed ? 'Closed' : busyEntry ? clsName : 'Free'}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Add Classroom or Laboratory">
        <form onSubmit={handleCreateRoom} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Room Number">
              <input className={inputClass} required placeholder="e.g. CR-401" value={newRoom.roomNumber} onChange={(e) => setNewRoom({ ...newRoom, roomNumber: e.target.value })} />
            </FormField>
            <FormField label="Type">
              <select className={selectClass} value={newRoom.type} onChange={(e) => setNewRoom({ ...newRoom, type: e.target.value as Room['type'] })}>
                <option value="Classroom">Classroom</option>
                <option value="Laboratory">Laboratory</option>
                <option value="Seminar Hall">Seminar Hall</option>
              </select>
            </FormField>
          </div>
          <FormField label="Room Name">
            <input className={inputClass} required placeholder="e.g. Cloud Systems Lab" value={newRoom.name} onChange={(e) => setNewRoom({ ...newRoom, name: e.target.value })} />
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Building">
              <input className={inputClass} value={newRoom.building} onChange={(e) => setNewRoom({ ...newRoom, building: e.target.value })} />
            </FormField>
            <FormField label="Floor">
              <input className={inputClass} value={newRoom.floor} onChange={(e) => setNewRoom({ ...newRoom, floor: e.target.value })} />
            </FormField>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Seating Capacity">
              <input type="number" className={inputClass} value={newRoom.capacity} onChange={(e) => setNewRoom({ ...newRoom, capacity: Number(e.target.value) })} />
            </FormField>
            {newRoom.type === 'Laboratory' && (
              <FormField label="Computer Count">
                <input type="number" className={inputClass} value={newRoom.totalComputers} onChange={(e) => setNewRoom({ ...newRoom, totalComputers: Number(e.target.value) })} />
              </FormField>
            )}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button type="submit">Save Room</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
