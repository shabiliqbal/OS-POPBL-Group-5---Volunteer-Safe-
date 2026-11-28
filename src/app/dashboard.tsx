/** Live operations dashboard for monitoring volunteer shifts, stations, tasks, and incidents. */
import { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { onValue, push, ref, serverTimestamp, set, update } from 'firebase/database';
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { auth, database } from '../../firebaseConfig';
import { VolunteerAvatar } from '../components/volunteer-avatar';
import { getNowTimestamp, WORKSTATIONS, type ShiftStatus, type Workstation } from '../lib/volunteer-profile';

type VolunteerStatus = 'Busy' | 'Helping' | 'No Task';
type Volunteer = {
  uid?: string; role?: 'volunteer' | 'manager' | 'supervisor'; name?: string; status?: VolunteerStatus;
  onShift?: boolean; shiftStatus?: ShiftStatus; shiftStartedAt?: number | null; shiftWorkedMs?: number;
  workPeriodStartedAt?: number | null; updatedAt?: number; avatarId?: string; workstation?: string;
  skill?: string; phone?: string; emergencyContact?: string; certifications?: string[]; shiftHistory?: string[];
};
type Stats = { totalCount: number; helpingVolunteersCount: number; onShiftCount: number; onBreakCount: number };
type Filter = 'All' | 'On Shift' | 'Off Shift';
type Zone = { name: string; target: number };
type IncidentType = 'Injury / Medical' | 'Safety Hazard' | 'Lost Person' | 'Equipment Issue' | 'Other';
type IncidentReport = { reporterUid: string; reporterName: string; type: IncidentType; location: string; description: string; status: 'OPEN' | 'ACKNOWLEDGED'; createdAt: number; acknowledgedAt?: number; acknowledgedBy?: string };
const INCIDENT_TYPES: IncidentType[] = ['Injury / Medical', 'Safety Hazard', 'Lost Person', 'Equipment Issue', 'Other'];

const C = { bg: '#0F172A', panel: '#1E293B', lime: '#84CC16', amber: '#F59E0B', slate: '#64748B', muted: '#94A3B8', white: '#F8FAFC', line: '#334155', red: '#EF4444' };
const ZONES: Zone[] = [
  { name: 'Main Stage', target: 6 }, { name: 'Registration', target: 6 }, { name: 'Aid Station', target: 5 },
  { name: 'Starting Point', target: 4 }, { name: 'Information Desk', target: 3 },
];
const ZERO: Stats = { totalCount: 0, helpingVolunteersCount: 0, onShiftCount: 0, onBreakCount: 0 };

function shiftStatus(v: Volunteer): ShiftStatus {
  if (v.shiftStatus === 'ON_SHIFT' || v.shiftStatus === 'ON_BREAK' || v.shiftStatus === 'OFF_SHIFT') return v.shiftStatus;
  return v.onShift === false ? 'OFF_SHIFT' : 'ON_SHIFT';
}
function elapsed(v: Volunteer, now: number) {
  const state = shiftStatus(v);
  const started = typeof v.workPeriodStartedAt === 'number' ? v.workPeriodStartedAt : state === 'ON_SHIFT' ? v.shiftStartedAt ?? v.updatedAt ?? null : null;
  const total = (v.shiftWorkedMs ?? 0) + (state === 'ON_SHIFT' && started ? Math.max(0, now - started) : 0);
  const seconds = Math.floor(total / 1000);
  return `${String(Math.floor(seconds / 3600)).padStart(2, '0')}:${String(Math.floor(seconds / 60) % 60).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}
function currentShiftTimer(v: Volunteer, now: number) {
  const state = shiftStatus(v);
  const duration = state === 'OFF_SHIFT'
    ? v.shiftWorkedMs ?? 0
    : typeof v.shiftStartedAt === 'number'
      ? Math.max(0, now - v.shiftStartedAt)
      : (v.shiftWorkedMs ?? 0) + (state === 'ON_SHIFT' && typeof v.workPeriodStartedAt === 'number' ? Math.max(0, now - v.workPeriodStartedAt) : 0);
  const seconds = Math.floor(duration / 1000);
  return `${String(Math.floor(seconds / 3600)).padStart(2, '0')}:${String(Math.floor(seconds / 60) % 60).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}
function labelStatus(v: Volunteer) {
  const state = shiftStatus(v);
  return state === 'ON_BREAK' ? 'On Break' : state === 'OFF_SHIFT' ? 'Off Shift' : v.status === 'Helping' ? 'Helping' : v.status === 'Busy' ? 'Busy' : 'No Task';
}
function statusColor(v: Volunteer) { const state = shiftStatus(v); return state === 'ON_BREAK' ? C.amber : state === 'OFF_SHIFT' ? C.slate : v.status === 'Helping' ? C.lime : C.amber; }

function Badge({ children, color = C.lime, large = false }: { children: string; color?: string; large?: boolean }) {
  return <View style={[s.badge, large && s.badgeLarge, { borderColor: `${color}66`, backgroundColor: `${color}1A` }]}><View style={[s.dot, { backgroundColor: color }]} /><Text style={[s.badgeText, large && s.badgeTextLarge, { color }]}>{children}</Text></View>;
}
function Action({ title, onPress, secondary = false, disabled = false }: { title: string; onPress: () => void; secondary?: boolean; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={({ pressed }) => [s.action, secondary && s.actionSecondary, disabled && s.disabled, pressed && s.pressed]}><Text style={[s.actionText, secondary && s.actionTextSecondary]}>{title}</Text></Pressable>;
}

export default function DashboardScreen() {
  const [userId, setUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [ownRole, setOwnRole] = useState<Volunteer['role']>();
  const [own, setOwn] = useState<Volunteer | null>(null);
  const [roster, setRoster] = useState<Record<string, Volunteer>>({});
  const [stats, setStats] = useState<Stats | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('All');
  const [selected, setSelected] = useState<Volunteer | null>(null);
  const [taskChecks, setTaskChecks] = useState<Record<string, boolean>>({});
  const [incidentType, setIncidentType] = useState<IncidentType>('Injury / Medical');
  const [incidentLocation, setIncidentLocation] = useState('');
  const [incidentDescription, setIncidentDescription] = useState('');
  const [sendingIncident, setSendingIncident] = useState(false);
  const [incidents, setIncidents] = useState<{ id: string; report: IncidentReport }[]>([]);
  const [clockNow, setClockNow] = useState(getNowTimestamp());
  const [savingShift, setSavingShift] = useState(false);
  const [savingAction, setSavingAction] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => onAuthStateChanged(auth, (user) => {
    setUserId(user?.uid ?? null); setOwn(null); setRoster({}); setStats(null); setOwnRole(undefined); setLoading(!!user); setError('');
    if (!user) setOwnRole(undefined);
  }), []);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    const unsub = onValue(ref(database, `volunteers/${userId}`), (snap) => {
      if (!active) return;
      const data = snap.val() as Volunteer | null;
      setOwn(data);
      const role = data?.role === 'manager' || data?.role === 'supervisor' ? data.role : 'volunteer';
      setOwnRole(role);
      setLoading(false);
    }, (e) => { if (active) { setError(e.message); setLoading(false); } });
    return () => { active = false; unsub(); };
  }, [userId]);

  const isSupervisor = ownRole === 'manager' || ownRole === 'supervisor';
  const supervisorView = isSupervisor;

  useEffect(() => {
    if (!userId) return;
    return onValue(ref(database, 'stats'), (snap) => setStats(snap.exists() ? { ...ZERO, ...snap.val() } : null), (e) => setError(e.message));
  }, [userId]);

  useEffect(() => {
    if (!userId || !isSupervisor) return;
    return onValue(ref(database, 'volunteers'), (snap) => {
      const value = snap.exists() ? snap.val() as Record<string, Volunteer> : {};
      setRoster(value);
      const valid = Object.entries(value).filter(([id, v]) => v?.uid === id);
      const computed: Stats = {
        totalCount: valid.length,
        onShiftCount: valid.filter(([, v]) => shiftStatus(v) === 'ON_SHIFT').length,
        onBreakCount: valid.filter(([, v]) => shiftStatus(v) === 'ON_BREAK').length,
        helpingVolunteersCount: valid.filter(([, v]) => shiftStatus(v) === 'ON_SHIFT' && v.status === 'Helping').length,
      };
      setStats(computed);
      void set(ref(database, 'stats'), computed).catch((writeError: unknown) => {
        setError(writeError instanceof Error ? writeError.message : 'Could not update team totals.');
      });
      setLoading(false);
    }, (e) => { setError(e.message); setLoading(false); });
  }, [userId, isSupervisor]);

  useEffect(() => {
    if (!userId || !isSupervisor) return;
    return onValue(ref(database, 'incidents'), (snap) => {
      const value = snap.exists() ? snap.val() as Record<string, IncidentReport> : {};
      setIncidents(Object.entries(value).map(([id, report]) => ({ id, report })).sort((a, b) => b.report.createdAt - a.report.createdAt));
    }, (e) => setError(e.message));
  }, [userId, isSupervisor]);

  useEffect(() => {
    const id = setInterval(() => setClockNow(getNowTimestamp()), 1000);
    return () => clearInterval(id);
  }, []);

  const liveRoster = useMemo(() => Object.entries(roster).filter(([id, v]) => v?.uid === id), [roster]);
  const baseRoster = liveRoster;
  const counts = stats ?? ZERO;
  const shownRoster = baseRoster.filter(([, v]) => {
    const q = search.trim().toLocaleLowerCase();
    const found = !q || `${v.name ?? ''} ${v.workstation ?? ''} ${v.skill ?? ''}`.toLocaleLowerCase().includes(q);
    const state = shiftStatus(v);
    return found && (filter === 'All' || (filter === 'On Shift' ? state === 'ON_SHIFT' : state === 'OFF_SHIFT'));
  });
  const ownState = own ? shiftStatus(own) : 'OFF_SHIFT';
  const ownTimer = own ? currentShiftTimer(own, clockNow) : '00:00:00';
  const myStation = own?.workstation && own.workstation !== 'Unassigned' ? own.workstation : 'Unassigned';
  const stationTasks: Record<string, string[]> = {
    'Main Stage': ['Check radio and event schedule', 'Keep entry lanes clear', 'Report crowd changes'],
    Registration: ['Restock wristbands and maps', 'Keep check-in queue moving', 'Escalate registration issues'],
    'Aid Station': ['Check first-aid supplies', 'Keep water accessible', 'Notify lead of incidents'],
    'Starting Point': ['Confirm route markers', 'Keep start chute clear', 'Check in with course lead'],
    'Information Desk': ['Refresh event information', 'Help guests find their zone', 'Log common questions'],
  };
  const tasks = stationTasks[myStation] ?? ['Check in with your zone lead', 'Review event safety notes', 'Confirm your station assignment'];

  async function setOwnShift(next: ShiftStatus) {
    if (!userId || !own || savingShift || (isSupervisor && supervisorView)) return;
    const now = getNowTimestamp();
    const current = shiftStatus(own);
    const starting = current === 'OFF_SHIFT' && next !== 'OFF_SHIFT';
    const baseStarted = typeof own.workPeriodStartedAt === 'number' ? own.workPeriodStartedAt : current === 'ON_SHIFT' ? own.shiftStartedAt ?? null : null;
    const shiftWorkedMs = starting ? 0 : (own.shiftWorkedMs ?? 0) + (current === 'ON_SHIFT' && baseStarted ? Math.max(0, now - baseStarted) : 0);
    const shiftStartedAt = next === 'OFF_SHIFT' ? null : starting ? now : own.shiftStartedAt ?? now;
    const fields = {
      shiftStatus: next, shiftStartedAt, shiftWorkedMs,
      workPeriodStartedAt: next === 'ON_SHIFT' ? current === 'ON_SHIFT' ? own.workPeriodStartedAt ?? now : now : null,
      onShift: next !== 'OFF_SHIFT',
      ...((next === 'OFF_SHIFT' || next === 'ON_BREAK') ? { status: 'No Task' as const } : {}),
      ...(next === 'OFF_SHIFT' ? { workstation: 'Unassigned' } : {}), updatedAt: serverTimestamp(),
    };
    setSavingShift(true); setError('');
    try { await update(ref(database, `volunteers/${userId}`), fields); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not update your shift.'); }
    finally { setSavingShift(false); }
  }

  async function submitIncident() {
    if (!userId || !own || sendingIncident) return;
    const location = incidentLocation.trim();
    const description = incidentDescription.trim();
    if (!location || !description) { setError('Add the incident location and a short description.'); return; }
    setSendingIncident(true); setError(''); setNotice('');
    try {
      const report: IncidentReport = {
        reporterUid: userId, reporterName: own.name ?? 'Volunteer', type: incidentType,
        location, description, status: 'OPEN', createdAt: getNowTimestamp(),
      };
      await set(push(ref(database, 'incidents')), report);
      setIncidentLocation(''); setIncidentDescription('');
      setNotice('Incident report sent. A supervisor can see it in the live alert feed.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send the incident report.');
    } finally { setSendingIncident(false); }
  }

  async function acknowledgeIncident(id: string) {
    if (!userId || !isSupervisor) return;
    try {
      await update(ref(database, `incidents/${id}`), { status: 'ACKNOWLEDGED', acknowledgedAt: getNowTimestamp(), acknowledgedBy: userId });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not acknowledge the incident.');
    }
  }

  async function performSupervisorAction(action: 'reassign' | 'overrideShift') {
    if (!selected?.uid || !isSupervisor || savingAction) return;
    const currentStatus = shiftStatus(selected);
    const nextStation = WORKSTATIONS[(Math.max(0, WORKSTATIONS.indexOf((selected.workstation as Workstation) ?? 'Unassigned')) + 1) % WORKSTATIONS.length];
    const nextStatus: ShiftStatus = currentStatus === 'ON_SHIFT' ? 'ON_BREAK' : currentStatus === 'ON_BREAK' ? 'OFF_SHIFT' : 'ON_SHIFT';
    const changes = action === 'reassign' ? {
      workstation: nextStation,
      updatedAt: serverTimestamp(),
    } : (() => {
      const now = getNowTimestamp();
      const workPeriodStartedAt = typeof selected.workPeriodStartedAt === 'number'
        ? selected.workPeriodStartedAt
        : currentStatus === 'ON_SHIFT' ? selected.shiftStartedAt ?? null : null;
      const workedMs = (selected.shiftWorkedMs ?? 0)
        + (currentStatus === 'ON_SHIFT' && typeof workPeriodStartedAt === 'number' ? Math.max(0, now - workPeriodStartedAt) : 0);
      const startingNewShift = currentStatus === 'OFF_SHIFT' && nextStatus !== 'OFF_SHIFT';
      return {
        shiftStatus: nextStatus,
        onShift: nextStatus !== 'OFF_SHIFT',
        shiftStartedAt: nextStatus === 'OFF_SHIFT' ? null : startingNewShift ? now : selected.shiftStartedAt ?? now,
        shiftWorkedMs: startingNewShift ? 0 : workedMs,
        workPeriodStartedAt: nextStatus === 'ON_SHIFT' ? now : null,
        status: 'No Task' as const,
        ...(nextStatus === 'OFF_SHIFT' ? { workstation: 'Unassigned' } : {}),
        updatedAt: serverTimestamp(),
      };
    })();
    setSavingAction(true); setNotice(''); setError('');
    try {
      await update(ref(database, `volunteers/${selected.uid}`), changes);
      setSelected((current) => current?.uid === selected.uid ? { ...current, ...changes, updatedAt: getNowTimestamp() } : current);
      setNotice(action === 'reassign' ? `Station updated to ${nextStation}.` : `Shift status updated to ${nextStatus.replace('_', ' ')}.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Supervisor action failed.');
    } finally {
      setSavingAction(false);
    }
  }

  const zones = ZONES.map((zone) => ({ ...zone, count: baseRoster.filter(([, v]) => shiftStatus(v) === 'ON_SHIFT' && v.workstation === zone.name).length }));

  return <SafeAreaView style={s.safe}>
    <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      <View style={s.topline}><View style={s.brand}><View style={s.brandMark}><Image source={require('../../public/runner-bg.jpg')} style={s.brandLogo} /></View><Text style={s.brandName}>VOLUNTEER SAFE <Text style={s.brandAccent}>/ LIVE OPS</Text></Text></View><Badge color={isSupervisor ? C.lime : C.slate}>{isSupervisor ? 'SUPERVISOR' : 'VOLUNTEER'}</Badge></View>
      <View style={s.hero}><Text style={s.kicker}>{supervisorView ? 'LIVE EVENT CONTROL' : 'EVENT DAY / YOUR HUDDLE'}</Text><Text style={s.title}>{supervisorView ? 'LIVE OPS COMMAND' : 'TEAM PULSE'}</Text><Text style={s.sub}>{supervisorView ? 'Every zone. Every shift. One live view.' : 'Your shift, your station, your crew.'}</Text></View>


      {loading && userId ? <View style={s.loadingCard}><ActivityIndicator color={C.lime} /><Text style={s.muted}>Connecting to live operations…</Text></View> : !userId ? <View style={s.loadingCard}><Text style={s.cardTitle}>SIGN IN TO CHECK IN</Text><Text style={s.muted}>Use the Volunteer tab to sign in and view your shift dashboard.</Text></View> : null}
      {!!error ? <View style={s.errorCard}><Text style={s.errorText}>{error}</Text></View> : null}

      {userId && !loading && !supervisorView ? <>
        <View style={s.sectionHead}><Text style={s.sectionTitle}>MY SHIFT</Text><Badge color={ownState === 'ON_SHIFT' ? C.lime : ownState === 'ON_BREAK' ? C.amber : C.slate}>{ownState === 'ON_SHIFT' ? 'ON SHIFT' : ownState === 'ON_BREAK' ? 'ON BREAK' : 'OFF SHIFT'}</Badge></View>
        <View style={s.shiftCard}>
          <View style={s.shiftTop}><View><Text style={s.mutedCaps}>LIVE SHIFT TIMER</Text><Text style={s.timer}>{ownTimer}</Text></View><View style={s.station}><Text style={s.stationLabel}>ASSIGNED ZONE</Text><Text style={s.stationName}>{myStation}</Text></View></View>
          <View style={s.shiftBottom}><View><Text style={s.muted}>Signed in as</Text><Text style={s.name}>{own?.name ?? 'Volunteer'}</Text></View><Action title={savingShift ? 'UPDATING…' : ownState === 'OFF_SHIFT' ? 'CLOCK IN' : ownState === 'ON_BREAK' ? 'RESUME SHIFT' : 'CLOCK OUT'} onPress={() => void setOwnShift(ownState === 'OFF_SHIFT' || ownState === 'ON_BREAK' ? 'ON_SHIFT' : 'OFF_SHIFT')} disabled={savingShift || !own || (isSupervisor && supervisorView)} /></View>
        </View>
        <View style={s.sectionHead}><Text style={s.sectionTitle}>TEAM PULSE</Text><Text style={s.mutedCaps}>AGGREGATE ONLY</Text></View>
        <View style={s.kpiGrid}>
          <Kpi label="TOTAL ON SHIFT" value={stats ? counts.onShiftCount : '—'} color={C.lime} />
          <Kpi label="ACTIVELY HELPING" value={stats ? counts.helpingVolunteersCount : '—'} color={C.white} />
        </View>
        <View style={s.sectionHead}><Text style={s.sectionTitle}>MY STATION TASKS</Text><Text style={s.stationSmall}>{myStation.toUpperCase()}</Text></View>
        <View style={s.taskCard}>{tasks.map((task, i) => { const key = `${myStation}-${i}`; const checked = !!taskChecks[key]; return <Pressable key={key} accessibilityRole="checkbox" accessibilityState={{ checked }} onPress={() => setTaskChecks((v) => ({ ...v, [key]: !v[key] }))} style={s.taskRow}><View style={[s.checkbox, checked && s.checkboxOn]}>{checked ? <Text style={s.check}>✓</Text> : null}</View><Text style={[s.taskText, checked && s.taskDone]}>{task}</Text></Pressable>; })}</View>
        <View style={s.sectionHead}><Text style={s.sectionTitle}>REPORT AN INCIDENT OR INJURY</Text><Badge color={C.amber}>SUPERVISOR ALERT</Badge></View>
        <View style={s.incidentForm}>
          <Text style={s.fieldLabel}>INCIDENT TYPE</Text>
          <View style={s.incidentTypes}>{INCIDENT_TYPES.map((type) => <Pressable key={type} accessibilityRole="button" accessibilityState={{ selected: incidentType === type }} onPress={() => setIncidentType(type)} style={[s.incidentType, incidentType === type && s.incidentTypeSelected]}><Text style={[s.incidentTypeText, incidentType === type && s.incidentTypeTextSelected]}>{type}</Text></Pressable>)}</View>
          <Text style={s.fieldLabel}>LOCATION</Text>
          <TextInput accessibilityLabel="Incident location" placeholder="e.g. Main Stage north entrance" placeholderTextColor={C.slate} value={incidentLocation} onChangeText={setIncidentLocation} style={s.incidentInput} maxLength={100} />
          <Text style={s.fieldLabel}>WHAT HAPPENED?</Text>
          <TextInput accessibilityLabel="Incident description" placeholder="Describe the incident and any immediate help needed" placeholderTextColor={C.slate} value={incidentDescription} onChangeText={setIncidentDescription} style={[s.incidentInput, s.incidentDescription]} multiline textAlignVertical="top" maxLength={1000} />
          <Action title={sendingIncident ? 'SENDING REPORT…' : 'SEND INCIDENT ALERT'} onPress={() => void submitIncident()} disabled={sendingIncident} />
          <Text style={s.actionHint}>Your report and name will be visible to supervisors only.</Text>
        </View>
      </> : null}

      {userId && !loading && supervisorView ? <>
        <Text style={s.sectionTitle}>TEAM SNAPSHOT</Text>
        <View style={s.kpiGrid}>{[
          ['ON SHIFT', counts.onShiftCount, C.lime], ['ACTIVELY HELPING', counts.helpingVolunteersCount, C.white],
          ['ON BREAK', counts.onBreakCount, C.amber], ['OFF SHIFT', Math.max(0, counts.totalCount - counts.onShiftCount - counts.onBreakCount), C.slate],
        ].map(([label, value, color]) => <Kpi key={String(label)} label={String(label)} value={value as number} color={String(color)} />)}</View>
        <View style={s.sectionHead}><Text style={s.sectionTitle}>WHERE THEY AT</Text><Text style={s.mutedCaps}>HEADCOUNT / TARGET</Text></View>
        <View style={s.zoneGrid}>{zones.map((zone) => { const short = zone.count < zone.target; const color = short ? C.amber : C.lime; return <View key={zone.name} style={[s.zoneCard, short && s.zoneShort]}><View style={s.zoneHead}><Text style={s.zoneName}>{zone.name.toUpperCase()}</Text><Text style={[s.zoneCount, { color }]}>{zone.count}<Text style={s.zoneTarget}> / {zone.target}</Text></Text></View><View style={s.track}><View style={[s.fill, { backgroundColor: color, width: `${Math.min(100, zone.count / zone.target * 100)}%` }]} /></View><Text style={[s.zoneState, { color }]}>{short ? 'NEEDS COVERAGE' : 'STAFFING ON TARGET'}</Text></View>; })}</View>
        <View style={s.sectionHead}><Text style={s.sectionTitle}>INCIDENT ALERTS</Text><Badge color={incidents.some(({ report }) => report.status === 'OPEN') ? C.amber : C.lime}>{`${incidents.filter(({ report }) => report.status === 'OPEN').length} OPEN`}</Badge></View>
        {incidents.length === 0 ? <View style={s.loadingCard}><Text style={s.muted}>No incident reports yet. New reports appear here live.</Text></View> : <View style={s.incidentList}>{incidents.map(({ id, report }) => <View key={id} style={[s.incidentCard, report.status === 'OPEN' && s.incidentOpen]}>
          <View style={s.incidentAlertTop}><Text style={s.incidentTitle}>{report.type.toUpperCase()}</Text><Badge color={report.status === 'OPEN' ? C.amber : C.slate}>{report.status === 'OPEN' ? 'OPEN' : 'ACKNOWLEDGED'}</Badge></View>
          <Text style={s.incidentMeta}>{report.location} · {report.reporterName} · {new Date(report.createdAt).toLocaleString()}</Text>
          <Text style={s.incidentBody}>{report.description}</Text>
          {report.status === 'OPEN' ? <Action title="ACKNOWLEDGE ALERT" secondary onPress={() => void acknowledgeIncident(id)} /> : null}
        </View>)}</View>}
        <View style={s.rosterHead}><Text style={s.sectionTitle}>VOLUNTEER ROSTER</Text><Badge color={C.lime}>{`${shownRoster.length} SHOWN`}</Badge></View>
        <TextInput accessibilityLabel="Search volunteers by name or station" placeholder="Search name, skill, or station" placeholderTextColor={C.slate} value={search} onChangeText={setSearch} style={s.search} returnKeyType="search" />
        <View style={s.filters}>{(['All', 'On Shift', 'Off Shift'] as Filter[]).map((value) => <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: filter === value }} onPress={() => setFilter(value)} style={[s.filter, filter === value && s.filterOn]}><Text style={[s.filterText, filter === value && s.filterTextOn]}>{value.toUpperCase()}</Text></Pressable>)}</View>
        {shownRoster.length === 0 ? <View style={s.loadingCard}><Text style={s.muted}>No volunteers match this search.</Text></View> : <View style={s.rosterGrid}>{shownRoster.map(([id, volunteer]) => <RosterRow key={id} volunteer={volunteer} now={clockNow} onPress={() => setSelected(volunteer)} />)}</View>}
      </> : null}

      {!!notice ? <Pressable onPress={() => setNotice('')} style={s.notice}><Text style={s.noticeText}>{notice}  ×</Text></Pressable> : null}
      <Text style={s.footer}>LIVE EVENT DATA · Shift status updates as your team checks in.</Text>
    </ScrollView>

    <Modal visible={!!selected} transparent animationType="slide" onRequestClose={() => setSelected(null)}>
      <View style={s.modalShade}><ScrollView style={s.modal} contentContainerStyle={s.modalContent}>
        <View style={s.modalTop}><View style={s.modalHandle} /><Pressable accessibilityRole="button" onPress={() => setSelected(null)}><Text style={s.close}>CLOSE ×</Text></Pressable></View>
        {selected ? <>
          <View style={s.detailTitleRow}><VolunteerAvatar avatarId={selected.avatarId} size={56} /><View><Text style={s.kicker}>VOLUNTEER PROFILE</Text><Text style={s.modalName}>{selected.name ?? 'Volunteer'}</Text></View></View><View style={s.modalBadges}><Badge color={C.slate}>VOLUNTEER</Badge><Badge color={statusColor(selected)}>{labelStatus(selected).toUpperCase()}</Badge></View>
          <View style={s.detailGrid}><Detail label="STATION" value={shiftStatus(selected) === 'OFF_SHIFT' ? 'Off-site' : selected.workstation ?? 'Unassigned'} /><Detail label="SHIFT HOURS" value={`${elapsed(selected, clockNow)} elapsed`} /><Detail label="SKILL / ROLE" value={selected.skill ?? 'Not provided'} /><Detail label="PHONE" value={selected.phone ?? 'Not on file'} /><Detail label="EMERGENCY CONTACT" value={selected.emergencyContact ?? 'Not on file'} /><Detail label="CERTIFICATIONS" value={selected.certifications?.join(', ') ?? 'Not on file'} /><Detail label="SHIFT HISTORY" value={selected.shiftHistory?.join('\n') ?? 'No shift history available'} /></View>
          {isSupervisor ? <><Text style={s.mutedCaps}>LIVE SUPERVISOR ACTIONS</Text><View style={s.actionsRow}><Action title={savingAction ? 'UPDATING…' : 'REASSIGN STATION'} secondary disabled={savingAction || shiftStatus(selected) === 'OFF_SHIFT'} onPress={() => void performSupervisorAction('reassign')} /><Action title={savingAction ? 'UPDATING…' : 'OVERRIDE STATUS'} secondary disabled={savingAction} onPress={() => void performSupervisorAction('overrideShift')} /></View><Text style={s.actionHint}>Supervisor access is enforced by Realtime Database rules.</Text></> : <Text style={s.previewText}>Supervisor permission is required to manage a live volunteer record.</Text>}
        </> : null}
      </ScrollView></View>
    </Modal>
  </SafeAreaView>;
}

function Kpi({ label, value, color }: { label: string; value: number | string; color: string }) {
  return <View style={s.kpi}><Text style={[s.kpiValue, { color }]}>{value}</Text><Text style={s.kpiLabel}>{label}</Text></View>;
}
function RosterRow({ volunteer, now, onPress }: { volunteer: Volunteer; now: number; onPress: () => void }) {
  const state = shiftStatus(volunteer);
  const color = statusColor(volunteer);
  return <View style={s.rosterCard}>
    <View style={s.rosterLine}><VolunteerAvatar avatarId={volunteer.avatarId} size={44} /><Text numberOfLines={2} style={s.volunteerName}>{volunteer.name ?? 'Volunteer'}</Text></View>
    <View style={s.rosterPills}>
      <Badge color={color} large>{labelStatus(volunteer).toUpperCase()}</Badge>
      <Badge color={C.muted} large>{state === 'OFF_SHIFT' ? 'Off-site' : volunteer.workstation ?? 'Unassigned'}</Badge>
    </View>
    <View style={s.rosterFoot}><Text style={s.hours}>{elapsed(volunteer, now)} <Text style={s.hoursLabel}>SHIFT</Text></Text></View>
    <Action title="VIEW DETAILS" secondary onPress={onPress} />
  </View>;
}
function Detail({ label, value }: { label: string; value: string }) { return <View style={s.detail}><Text style={s.detailLabel}>{label}</Text><Text style={s.detailValue}>{value}</Text></View>; }

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg }, content: { width: '100%', maxWidth: 1020, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 18, paddingBottom: 38 },
  topline: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }, brand: { flexDirection: 'row', alignItems: 'center', gap: 9 }, brandMark: { width: 30, height: 30, borderRadius: 10, backgroundColor: C.bg, overflow: 'hidden' }, brandLogo: { width: '100%', height: '100%' }, brandName: { color: C.white, fontSize: 11, fontWeight: '900', letterSpacing: 1.1 }, brandAccent: { color: C.muted, fontSize: 9 },
  badge: { alignSelf: 'flex-start', borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 9, paddingVertical: 6, borderRadius: 99 }, badgeLarge: { paddingHorizontal: 11, paddingVertical: 7, gap: 7 }, dot: { width: 6, height: 6, borderRadius: 4 }, badgeText: { fontSize: 9, fontWeight: '900', letterSpacing: 0.7 }, badgeTextLarge: { fontSize: 11, letterSpacing: 0.5 },
  hero: { marginTop: 28, marginBottom: 18 }, kicker: { color: C.lime, fontSize: 10, fontWeight: '900', letterSpacing: 2 }, title: { color: C.white, fontSize: 32, lineHeight: 38, fontWeight: '900', letterSpacing: -0.6, marginTop: 6 }, sub: { color: C.muted, fontSize: 13, marginTop: 7 },
  roleSwitch: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: C.panel, borderColor: C.line, borderWidth: 1, borderRadius: 14, padding: 8, marginBottom: 20, gap: 8 }, switchLabel: { color: C.muted, fontSize: 9, fontWeight: '900', letterSpacing: 1.2, paddingLeft: 5 }, switchOptions: { flexDirection: 'row', gap: 4 }, switchOption: { borderRadius: 9, paddingHorizontal: 12, paddingVertical: 9 }, switchOptionActive: { backgroundColor: C.lime }, switchText: { color: C.muted, fontSize: 10, fontWeight: '900' }, switchTextActive: { color: C.bg }, previewNotice: { backgroundColor: '#78350F44', borderColor: `${C.amber}66`, borderWidth: 1, padding: 11, borderRadius: 11, marginBottom: 18 }, previewText: { color: '#FCD34D', fontSize: 11, lineHeight: 16 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 12, marginBottom: 10 }, sectionTitle: { color: C.white, fontSize: 14, fontWeight: '900', letterSpacing: 1.3 }, mutedCaps: { color: C.muted, fontSize: 9, fontWeight: '900', letterSpacing: 1 }, muted: { color: C.muted, fontSize: 12, lineHeight: 18 },
  shiftCard: { borderRadius: 18, borderWidth: 1, borderColor: C.line, backgroundColor: C.panel, borderLeftWidth: 4, borderLeftColor: C.lime, padding: 16, marginBottom: 20 }, shiftTop: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 }, timer: { color: C.lime, fontSize: 34, fontWeight: '900', fontVariant: ['tabular-nums'], letterSpacing: 0.5, marginTop: 4 }, station: { alignItems: 'flex-end', justifyContent: 'center' }, stationLabel: { color: C.muted, fontSize: 8, fontWeight: '900', letterSpacing: 1 }, stationName: { color: C.white, fontSize: 15, fontWeight: '900', marginTop: 5, textAlign: 'right' }, shiftBottom: { borderTopWidth: 1, borderTopColor: C.line, marginTop: 13, paddingTop: 13, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }, name: { color: C.white, fontSize: 13, fontWeight: '800', marginTop: 3 },
  action: { minHeight: 42, backgroundColor: C.lime, borderRadius: 11, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 15, paddingVertical: 11, flex: 1 }, actionSecondary: { backgroundColor: C.panel, borderWidth: 1, borderColor: C.line }, actionText: { color: C.bg, fontSize: 10, fontWeight: '900', letterSpacing: 0.6, textAlign: 'center' }, actionTextSecondary: { color: C.white }, disabled: { opacity: 0.5 }, pressed: { opacity: 0.8, transform: [{ scale: 0.99 }] }, actionsRow: { flexDirection: 'row', gap: 9, marginTop: 12 }, actionHint: { color: C.muted, fontSize: 10, lineHeight: 15, marginTop: 8 },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginVertical: 11 }, kpi: { flexGrow: 1, flexBasis: '46%', minHeight: 102, backgroundColor: C.panel, borderWidth: 1, borderColor: C.line, borderRadius: 15, padding: 14, justifyContent: 'center' }, kpiValue: { fontSize: 32, lineHeight: 38, fontWeight: '900', fontVariant: ['tabular-nums'] }, kpiLabel: { color: C.muted, fontSize: 9, lineHeight: 13, fontWeight: '900', letterSpacing: 1, marginTop: 6 }, track: { height: 7, backgroundColor: C.bg, overflow: 'hidden', borderRadius: 6, marginBottom: 9 }, fill: { height: '100%', backgroundColor: C.lime, borderRadius: 6 },
  stationSmall: { color: C.lime, fontSize: 9, fontWeight: '900', letterSpacing: 0.7 }, taskCard: { backgroundColor: C.panel, borderWidth: 1, borderColor: C.line, borderRadius: 15, paddingHorizontal: 14, marginBottom: 4 }, taskRow: { minHeight: 49, flexDirection: 'row', alignItems: 'center', gap: 11, borderBottomColor: C.line, borderBottomWidth: StyleSheet.hairlineWidth }, checkbox: { width: 20, height: 20, borderWidth: 1, borderColor: C.slate, borderRadius: 6, alignItems: 'center', justifyContent: 'center' }, checkboxOn: { borderColor: C.lime, backgroundColor: C.lime }, check: { color: C.bg, fontSize: 13, fontWeight: '900' }, taskText: { flex: 1, color: C.white, fontSize: 12 }, taskDone: { color: C.muted, textDecorationLine: 'line-through' },
  incidentForm: { backgroundColor: C.panel, borderWidth: 1, borderColor: C.line, borderRadius: 15, padding: 14, gap: 9, marginBottom: 18 }, fieldLabel: { color: C.muted, fontSize: 9, fontWeight: '900', letterSpacing: 1, marginTop: 4 }, incidentTypes: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginBottom: 4 }, incidentType: { borderWidth: 1, borderColor: C.line, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 8, backgroundColor: C.bg }, incidentTypeSelected: { borderColor: C.amber, backgroundColor: '#F59E0B1A' }, incidentTypeText: { color: C.muted, fontSize: 10, fontWeight: '800' }, incidentTypeTextSelected: { color: C.amber }, incidentInput: { minHeight: 44, borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingHorizontal: 12, color: C.white, backgroundColor: C.bg, fontSize: 12 }, incidentDescription: { minHeight: 96, paddingTop: 11 }, incidentList: { gap: 9, marginBottom: 16 }, incidentCard: { backgroundColor: C.panel, borderWidth: 1, borderColor: C.line, borderRadius: 14, padding: 13, gap: 8 }, incidentOpen: { borderColor: `${C.amber}99`, borderLeftWidth: 4, borderLeftColor: C.amber }, incidentAlertTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }, incidentTitle: { color: C.white, fontSize: 12, fontWeight: '900', flex: 1 }, incidentMeta: { color: C.muted, fontSize: 10, lineHeight: 15 }, incidentBody: { color: C.white, fontSize: 12, lineHeight: 18 },
  zoneGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 9, marginTop: 10, marginBottom: 20 }, zoneCard: { flexGrow: 1, flexBasis: '47%', backgroundColor: C.panel, borderWidth: 1, borderColor: C.line, borderRadius: 14, padding: 13 }, zoneShort: { borderColor: `${C.amber}88` }, zoneHead: { flexDirection: 'row', justifyContent: 'space-between', gap: 5, alignItems: 'center' }, zoneName: { color: C.white, flex: 1, fontSize: 9, fontWeight: '900', letterSpacing: 0.5 }, zoneCount: { fontSize: 18, fontWeight: '900', fontVariant: ['tabular-nums'] }, zoneTarget: { color: C.muted, fontSize: 11 }, zoneState: { fontSize: 8, fontWeight: '900', letterSpacing: 0.8, marginTop: 6 },
  rosterHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 7, marginBottom: 11 }, search: { height: 45, borderWidth: 1, borderColor: C.line, backgroundColor: C.panel, borderRadius: 11, paddingHorizontal: 13, color: C.white, fontSize: 13 }, filters: { flexDirection: 'row', gap: 7, marginVertical: 10 }, filter: { borderWidth: 1, borderColor: C.line, borderRadius: 99, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: C.panel }, filterOn: { borderColor: C.lime, backgroundColor: '#84CC161A' }, filterText: { color: C.muted, fontSize: 9, fontWeight: '900' }, filterTextOn: { color: C.lime }, rosterGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 }, rosterCard: { flexGrow: 1, flexBasis: '47%', minWidth: 165, backgroundColor: C.panel, borderWidth: 1, borderColor: C.line, borderRadius: 16, padding: 14 }, rosterLine: { flexDirection: 'row', alignItems: 'center', gap: 10 }, volunteerName: { flex: 1, color: C.white, fontSize: 15, lineHeight: 19, fontWeight: '900' }, rosterPills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10, marginBottom: 2 }, rosterFoot: { alignItems: 'flex-start', marginTop: 12, marginBottom: 11, paddingTop: 11, borderTopWidth: 1, borderTopColor: C.line }, hours: { color: C.white, fontSize: 16, fontWeight: '900', fontVariant: ['tabular-nums'] }, hoursLabel: { color: C.muted, fontSize: 10, letterSpacing: 0.7 },
  loadingCard: { backgroundColor: C.panel, borderWidth: 1, borderColor: C.line, borderRadius: 15, padding: 20, alignItems: 'center', gap: 9, marginVertical: 8 }, cardTitle: { color: C.white, fontSize: 14, fontWeight: '900' }, errorCard: { backgroundColor: '#7F1D1D44', borderRadius: 12, padding: 12, marginVertical: 8 }, errorText: { color: '#FCA5A5', fontSize: 12 }, notice: { backgroundColor: '#1E3A8A', padding: 12, borderRadius: 10, marginTop: 13 }, noticeText: { color: C.white, fontSize: 12 }, footer: { color: C.slate, fontSize: 9, lineHeight: 15, letterSpacing: 0.5, textAlign: 'center', marginTop: 24 },
  modalShade: { flex: 1, backgroundColor: '#020617CC', justifyContent: 'flex-end' }, modal: { maxHeight: '88%', backgroundColor: C.bg, borderTopLeftRadius: 22, borderTopRightRadius: 22, borderWidth: 1, borderColor: C.line }, modalContent: { padding: 20, paddingBottom: 34 }, modalTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }, modalHandle: { width: 40, height: 4, backgroundColor: C.slate, borderRadius: 4 }, close: { color: C.muted, fontSize: 10, fontWeight: '900' }, detailTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 13 }, modalName: { color: C.white, fontSize: 25, fontWeight: '900', marginTop: 5 }, modalBadges: { flexDirection: 'row', gap: 8, marginTop: 10, marginBottom: 17 }, detailGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 18 }, detail: { flexGrow: 1, flexBasis: '46%', backgroundColor: C.panel, borderWidth: 1, borderColor: C.line, borderRadius: 11, padding: 11 }, detailLabel: { color: C.muted, fontSize: 8, fontWeight: '900', letterSpacing: 0.9 }, detailValue: { color: C.white, fontSize: 12, fontWeight: '700', marginTop: 6, lineHeight: 17 },
});
