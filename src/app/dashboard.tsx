/** Live operations dashboard for monitoring volunteer shifts, stations, tasks, and incidents. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { onValue, push, ref, serverTimestamp, set, update } from 'firebase/database';
import { ActivityIndicator, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { auth, database } from '../../firebaseConfig';
import { VolunteerAvatar } from '../components/volunteer-avatar';
import { generateDemoRunners } from '../lib/demo-runners';
import { createCheckpoint2Emergency, createRoutineTelemetry, resolveIncidentMessage, sortIncidentsByPriority, type IncidentMessage, type QueuedIncident } from '../lib/emergency-queue';
import { getNowTimestamp, WORKSTATIONS, type ShiftStatus, type VolunteerStatus, type Workstation } from '../lib/volunteer-profile';

// Firebase roster fields plus explicitly marked, local-only demo runner metadata.
type Volunteer = {
  uid?: string; role?: 'volunteer' | 'manager' | 'supervisor'; name?: string; status?: VolunteerStatus;
  onShift?: boolean; shiftStatus?: ShiftStatus; shiftStartedAt?: number | null; shiftWorkedMs?: number;
  workPeriodStartedAt?: number | null; updatedAt?: number; avatarId?: string; workstation?: string;
  skill?: string; phone?: string; emergencyContact?: string; certifications?: string[]; shiftHistory?: string[];
  bibNumber?: string; checkpoint?: string; demoAvailability?: 'Helping' | 'On Break' | 'Off Shift' | 'Standby'; isDemo?: boolean; lastUpdated?: string;
};

// Aggregate counts displayed in KPI summary cards
type Stats = { totalCount: number; helpingVolunteersCount: number; onShiftCount: number; onBreakCount: number };

// Filter options for narrowing the volunteer roster by shift state
type Filter = 'All' | 'On Shift' | 'Helping' | 'On Break' | 'Off Shift';
// Local dashboard presentation only; it never grants Firebase privileges.
type PreviewRole = 'volunteer' | 'supervisor';

// Event zone with a target volunteer staffing count
type Zone = { name: string; target: number };

// Supported incident categories for volunteer incident reports
type IncidentType = 'Injury / Medical' | 'Safety Hazard' | 'Lost Person' | 'Equipment Issue' | 'Other';

// Incident report payload stored under `/incidents` in Realtime Database
type IncidentReport = { reporterUid: string; reporterName: string; type: IncidentType; location: string; description: string; status: 'OPEN' | 'ACKNOWLEDGED'; createdAt: number; acknowledgedAt?: number; acknowledgedBy?: string };

const INCIDENT_TYPES: IncidentType[] = ['Injury / Medical', 'Safety Hazard', 'Lost Person', 'Equipment Issue', 'Other'];

// Development builds expose the evaluator switch by default. Production builds
// must opt in explicitly through EXPO_PUBLIC_DEMO_VIEW_SWITCHER=true.
const DEMO_VIEW_SWITCHER_ENABLED = __DEV__ || process.env.EXPO_PUBLIC_DEMO_VIEW_SWITCHER === 'true';

// Dark-mode color palette tokens used across the dashboard
const C = { bg: '#0F172A', panel: '#1E293B', lime: '#84CC16', amber: '#F59E0B', slate: '#64748B', muted: '#94A3B8', white: '#F8FAFC', line: '#334155', red: '#EF4444' };

// Monitored event zones and their target number of on-shift volunteers
const ZONES: Zone[] = [
  { name: 'Main Stage', target: 6 }, { name: 'Registration', target: 6 }, { name: 'Aid Station', target: 5 },
  { name: 'Starting Point', target: 4 }, { name: 'Information Desk', target: 3 },
];

// Fallback zeroed counters used before stats load or when empty
const ZERO: Stats = { totalCount: 0, helpingVolunteersCount: 0, onShiftCount: 0, onBreakCount: 0 };

// Resolve effective shift status, falling back to legacy `onShift` boolean if needed
function shiftStatus(v: Volunteer): ShiftStatus {
  if (v.shiftStatus === 'ON_SHIFT' || v.shiftStatus === 'ON_BREAK' || v.shiftStatus === 'OFF_SHIFT') return v.shiftStatus;
  return v.onShift === false ? 'OFF_SHIFT' : 'ON_SHIFT';
}

// Format total worked time (banked ms + active work period elapsed time) as HH:MM:SS
function elapsed(v: Volunteer, now: number) {
  const state = shiftStatus(v);
  const started = typeof v.workPeriodStartedAt === 'number' ? v.workPeriodStartedAt : state === 'ON_SHIFT' ? v.shiftStartedAt ?? v.updatedAt ?? null : null;
  const total = (v.shiftWorkedMs ?? 0) + (state === 'ON_SHIFT' && started ? Math.max(0, now - started) : 0);
  const seconds = Math.floor(total / 1000);
  return `${String(Math.floor(seconds / 3600)).padStart(2, '0')}:${String(Math.floor(seconds / 60) % 60).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

// Format current shift timer in HH:MM:SS based on shift start or banked worked duration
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

// Human-readable status label combining shift state and active task status
function labelStatus(v: Volunteer) {
  const state = shiftStatus(v);
  return state === 'ON_BREAK' ? 'On Break' : state === 'OFF_SHIFT' ? 'Off Shift' : v.status === 'Helping' ? 'Helping' : 'On Shift';
}

// Accent color corresponding to a volunteer's current shift/task status
function statusColor(v: Volunteer) { const state = shiftStatus(v); return state === 'ON_BREAK' ? C.amber : state === 'OFF_SHIFT' ? C.slate : v.status === 'Helping' ? C.lime : C.slate; }

// Pill badge component with status dot
function Badge({ children, color = C.lime, large = false }: { children: string; color?: string; large?: boolean }) {
  return <View style={[s.badge, large && s.badgeLarge, { borderColor: `${color}66`, backgroundColor: `${color}1A` }]}><View style={[s.dot, { backgroundColor: color }]} /><Text style={[s.badgeText, large && s.badgeTextLarge, { color }]}>{children}</Text></View>;
}

// Primary/secondary pressable button component
function Action({ title, onPress, secondary = false, disabled = false, fullWidth = false, compact = false, accent = false }: { title: string; onPress: () => void; secondary?: boolean; disabled?: boolean; fullWidth?: boolean; compact?: boolean; accent?: boolean }) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={({ pressed }) => [s.action, fullWidth && s.actionFullWidth, compact && s.actionCompact, secondary && s.actionSecondary, accent && s.actionAccent, disabled && s.disabled, pressed && s.pressed]}><Text style={[s.actionText, secondary && s.actionTextSecondary, accent && s.actionTextAccent]}>{title}</Text></Pressable>;
}

export default function DashboardScreen() {
  const { width } = useWindowDimensions();
  const isWideLayout = width >= 900;
  const isPhoneWeb = Platform.OS === 'web' && width < 560;

  // Auth, role, and profile state
  const [userId, setUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [ownRole, setOwnRole] = useState<Volunteer['role']>();
  const [previewRole, setPreviewRole] = useState<PreviewRole>('volunteer');
  const [own, setOwn] = useState<Volunteer | null>(null);

  // Live roster, stats, and search/filter controls
  const [roster, setRoster] = useState<Record<string, Volunteer>>({});
  const [stats, setStats] = useState<Stats | null>(null);
  const [demoMode, setDemoMode] = useState(false);
  const [demoCount, setDemoCount] = useState(250);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('All');
  const [selected, setSelected] = useState<Volunteer | null>(null);

  // Volunteer station checklist and incident reporting state
  const [taskChecks, setTaskChecks] = useState<Record<string, boolean>>({});
  const [incidentType, setIncidentType] = useState<IncidentType>('Injury / Medical');
  const [incidentLocation, setIncidentLocation] = useState('');
  const [incidentDescription, setIncidentDescription] = useState('');
  const [sendingIncident, setSendingIncident] = useState(false);
  const [incidents, setIncidents] = useState<{ id: string; report: IncidentReport }[]>([]);
  const [demoAlerts, setDemoAlerts] = useState<IncidentMessage[]>([]);
  const emergencySequence = useRef(0);
  // Normalize Firebase reports and merge local chaos-test alerts into one priority-sorted view.
  const queuedIncidents = useMemo<QueuedIncident[]>(() => sortIncidentsByPriority([
    ...incidents.map(({ id, report }): QueuedIncident => ({
      id,
      checkpoint: report.location,
      severity: report.type === 'Injury / Medical' || report.type === 'Safety Hazard' ? 'warning' : 'info',
      priority: report.status === 'OPEN' ? 2 : 3,
      status: report.status === 'OPEN' ? 'open' : 'resolved',
      sourceThread: 'firebase-incidents',
      message: report.description,
      createdAt: report.createdAt,
      reportType: report.type,
      reporterName: report.reporterName,
      firebaseId: id,
    })),
    ...demoAlerts.map((alert): QueuedIncident => ({ ...alert, isDemo: true })),
  ], false), [incidents, demoAlerts]);
  const openIncidentCount = queuedIncidents.filter((incident) => incident.status === 'open').length;

  // Live clock tick and async operation/feedback states
  const [clockNow, setClockNow] = useState(getNowTimestamp());
  const [savingShift, setSavingShift] = useState(false);
  const [savingAction, setSavingAction] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Track Firebase Auth sign-in state and reset local dashboard state on change
  useEffect(() => onAuthStateChanged(auth, (user) => {
    setUserId(user?.uid ?? null); setOwn(null); setRoster({}); setStats(null); setOwnRole(undefined); setPreviewRole('volunteer'); setDemoMode(false); setDemoAlerts([]); emergencySequence.current = 0; setLoading(!!user); setError('');
    if (!user) setOwnRole(undefined);
  }), []);

  // Subscribe to the signed-in user's volunteer record and resolve their role
  useEffect(() => {
    if (!userId) return;
    let active = true;
    const unsub = onValue(ref(database, `volunteers/${userId}`), (snap) => {
      if (!active) return;
      const data = snap.val() as Volunteer | null;
      setOwn(data);
      const role = data?.role === 'manager' || data?.role === 'supervisor' ? data.role : 'volunteer';
      setOwnRole(role);
      setPreviewRole(role === 'manager' || role === 'supervisor' ? 'supervisor' : 'volunteer');
      setLoading(false);
    }, (e) => { if (active) { setError(e.message); setLoading(false); } });
    return () => { active = false; unsub(); };
  }, [userId]);

  const isSupervisor = ownRole === 'manager' || ownRole === 'supervisor';
  const authenticatedViewRole: PreviewRole = isSupervisor ? 'supervisor' : 'volunteer';
  // The preview role selects components only. All Firebase subscriptions and
  // writes below continue to use `isSupervisor`, derived from the auth profile.
  const supervisorView = DEMO_VIEW_SWITCHER_ENABLED ? previewRole === 'supervisor' : isSupervisor;
  const isRolePreview = supervisorView !== (authenticatedViewRole === 'supervisor');

  // Subscribe to aggregate team stats from Realtime Database
  useEffect(() => {
    if (!userId) return;
    return onValue(ref(database, 'stats'), (snap) => setStats(snap.exists() ? { ...ZERO, ...snap.val() } : null), (e) => setError(e.message));
  }, [userId]);

  // Supervisors listen to all volunteers, recompute aggregate stats, and sync `/stats`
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

  // Supervisors subscribe to live incident reports with unacknowledged alerts first
  useEffect(() => {
    if (!userId || !isSupervisor) return;
    return onValue(ref(database, 'incidents'), (snap) => {
      const value = snap.exists() ? snap.val() as Record<string, IncidentReport> : {};
      setIncidents(Object.entries(value).map(([id, report]) => ({ id, report })).sort((a, b) => {
        if (a.report.status !== b.report.status) return a.report.status === 'OPEN' ? -1 : 1;
        return b.report.createdAt - a.report.createdAt;
      }));
    }, (e) => setError(e.message));
  }, [userId, isSupervisor]);

  // Update local timestamp every second so live shift timers tick smoothly
  useEffect(() => {
    const id = setInterval(() => setClockNow(getNowTimestamp()), 1000);
    return () => clearInterval(id);
  }, []);

  // Filter roster entries to records whose `uid` matches their database key
  const liveRoster = useMemo(() => Object.entries(roster).filter(([id, v]) => v?.uid === id), [roster]);
  // Generate fixtures only while the supervisor enables Demo Mode. They never enter `roster` or Firebase.
  const demoEntries = useMemo(() => demoMode
    ? generateDemoRunners(demoCount).map((runner) => [runner.uid, runner as Volunteer] as [string, Volunteer])
    : [], [demoMode, demoCount]);
  const baseRoster = useMemo(() => demoMode ? [...liveRoster, ...demoEntries] : liveRoster, [demoMode, liveRoster, demoEntries]);
  const demoCounts = useMemo<Stats>(() => ({
    totalCount: baseRoster.length,
    onShiftCount: baseRoster.filter(([, v]) => shiftStatus(v) === 'ON_SHIFT').length,
    onBreakCount: baseRoster.filter(([, v]) => shiftStatus(v) === 'ON_BREAK').length,
    helpingVolunteersCount: baseRoster.filter(([, v]) => shiftStatus(v) === 'ON_SHIFT' && v.status === 'Helping').length,
  }), [baseRoster]);
  const counts = demoMode ? demoCounts : stats ?? ZERO;

  // Apply search query and shift filter to the roster
  const shownRoster = baseRoster.filter(([, v]) => {
    const q = search.trim().toLocaleLowerCase();
    const found = !q || `${v.name ?? ''} ${v.workstation ?? ''} ${v.skill ?? ''} ${v.bibNumber ?? ''} ${v.checkpoint ?? ''}`.toLocaleLowerCase().includes(q);
    const state = shiftStatus(v);
    const statusMatches = filter === 'All'
      || (filter === 'On Shift' && state === 'ON_SHIFT')
      || (filter === 'Helping' && state === 'ON_SHIFT' && v.status === 'Helping')
      || (filter === 'On Break' && state === 'ON_BREAK')
      || (filter === 'Off Shift' && state === 'OFF_SHIFT');
    return found && statusMatches;
  });

  const filterOptions: { value: Filter; count: number }[] = [
    { value: 'All', count: baseRoster.length },
    { value: 'On Shift', count: counts.onShiftCount },
    { value: 'Helping', count: baseRoster.filter(([, v]) => shiftStatus(v) === 'ON_SHIFT' && v.status === 'Helping').length },
    { value: 'On Break', count: counts.onBreakCount },
    { value: 'Off Shift', count: Math.max(0, counts.totalCount - counts.onShiftCount - counts.onBreakCount) },
  ];

  const ownState = own ? shiftStatus(own) : 'OFF_SHIFT';
  const ownTimer = own ? currentShiftTimer(own, clockNow) : '00:00:00';
  const myStation = own?.workstation && own.workstation !== 'Unassigned' ? own.workstation : 'Unassigned';

  // Sign out through Firebase Auth; the existing auth listener resets dashboard subscriptions.
  async function handleSignOut() {
    try {
      await signOut(auth);
    } catch (signOutError) {
      setError(signOutError instanceof Error ? signOutError.message : 'Could not sign out.');
    }
  }

  // Turning Demo Mode off clears demo-only interactions before returning to live data.
  function toggleDemoMode() {
    if (demoMode) {
      setDemoMode(false);
      setSearch('');
      setFilter('All');
      setSelected((current) => current?.isDemo ? null : current);
      return;
    }
    setDemoMode(true);
  }

  // Station-specific checklist tasks for volunteers
  const stationTasks: Record<string, string[]> = {
    'Main Stage': ['Check radio and event schedule', 'Keep entry lanes clear', 'Report crowd changes'],
    Registration: ['Restock wristbands and maps', 'Keep check-in queue moving', 'Escalate registration issues'],
    'Aid Station': ['Check first-aid supplies', 'Keep water accessible', 'Notify lead of incidents'],
    'Starting Point': ['Confirm route markers', 'Keep start chute clear', 'Check in with course lead'],
    'Information Desk': ['Refresh event information', 'Help guests find their zone', 'Log common questions'],
  };
  const tasks = stationTasks[myStation] ?? ['Check in with your zone lead', 'Review event safety notes', 'Confirm your station assignment'];

  // Clock in, resume, or clock out the current volunteer and persist shift timestamps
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
      ...((next === 'OFF_SHIFT' || next === 'ON_BREAK') ? { status: 'Standby' as const } : {}),
      ...(next === 'OFF_SHIFT' ? { workstation: 'Unassigned' } : {}), updatedAt: serverTimestamp(),
    };
    setSavingShift(true); setError('');
    try { await update(ref(database, `volunteers/${userId}`), fields); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not update your shift.'); }
    finally { setSavingShift(false); }
  }

  // Validate and submit a new incident report to Realtime Database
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

  // Mark an open incident report as acknowledged by the current supervisor
  async function acknowledgeIncident(id: string) {
    if (!userId) return;
    if (!isSupervisor) {
      setNotice('Preview only — sign in with an authenticated supervisor account to acknowledge live incidents.');
      return;
    }
    try {
      await update(ref(database, `incidents/${id}`), { status: 'ACKNOWLEDGED', acknowledgedAt: getNowTimestamp(), acknowledgedBy: userId });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not acknowledge the incident.');
    }
  }

  // Inject the lab emergency into local state and record its priority ordering.
  function injectCheckpoint2Emergency() {
    const emergency = createCheckpoint2Emergency(++emergencySequence.current);
    const nextAlerts = [...demoAlerts, emergency];
    const mergedQueue = sortIncidentsByPriority([
      ...queuedIncidents,
      { ...emergency, isDemo: true },
    ]);
    setDemoAlerts(nextAlerts);
    console.log('[IPC-QUEUE]', {
      event: 'queue_state',
      count: mergedQueue.length,
      openCount: mergedQueue.filter((incident) => incident.status === 'open').length,
      orderedIncidents: mergedQueue.map(({ id, priority, status }) => ({ id, priority, status })),
    });
  }

  // Run a repeatable empty-feed scenario: routine queue traffic first, then the CP2 interrupt.
  function runCheckpoint2ChaosScenario() {
    const scenario = ++emergencySequence.current;
    if (demoAlerts.length > 0) {
      console.log('[IPC-QUEUE]', {
        event: 'previous_demo_scenario_reset',
        removedIds: demoAlerts.map(({ id }) => id),
      });
    }
    const routineAlerts = [
      createRoutineTelemetry(scenario * 2 - 1),
      createRoutineTelemetry(scenario * 2),
    ];
    const emergency = createCheckpoint2Emergency(scenario);
    const scenarioAlerts = [...routineAlerts, emergency];
    const mergedQueue = sortIncidentsByPriority([
      ...queuedIncidents.filter((incident) => !incident.isDemo),
      ...scenarioAlerts.map((incident) => ({ ...incident, isDemo: true })),
    ]);
    setDemoAlerts(scenarioAlerts);
    console.log('[IPC-QUEUE]', {
      event: 'chaos_scenario_started',
      routineCount: routineAlerts.length,
      interruptId: emergency.id,
      queueOrder: mergedQueue.map(({ id, priority, status }) => ({ id, priority, status })),
    });
  }

  // Demo incidents are resolved in memory only; they are never sent to Firebase.
  function resolveDemoAlert(id: string) {
    setDemoAlerts(resolveIncidentMessage(demoAlerts, id));
  }

  // Remove all injected lab alerts while preserving Firebase incident reports.
  function clearDemoAlerts() {
    if (demoAlerts.length === 0) return;
    console.log('[IPC-QUEUE]', { event: 'demo_alerts_cleared', count: demoAlerts.length, ids: demoAlerts.map(({ id }) => id) });
    setDemoAlerts([]);
  }

  // Cycle a selected volunteer's workstation or override their shift status as a supervisor
  async function performSupervisorAction(action: 'reassign' | 'overrideShift') {
    if (!selected?.uid || savingAction) return;
    if (!isSupervisor) {
      setNotice('Preview only — supervisor access is required to change a live volunteer record.');
      return;
    }
    // Demo records are strictly view-only and cannot reach the Firebase update below.
    if (selected.isDemo) { setNotice('Demo runners are local preview data and cannot be edited.'); return; }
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
        status: 'Standby' as const,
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

  // Count currently on-shift volunteers assigned to each monitored zone
  const zones = ZONES.map((zone) => ({ ...zone, count: baseRoster.filter(([, v]) => shiftStatus(v) === 'ON_SHIFT' && v.workstation === zone.name).length }));
  const incidentSection = <View><View style={s.sectionHead}><Text style={s.sectionTitle}>INCIDENT ALERTS</Text><Badge color={openIncidentCount > 0 ? C.red : C.lime}>{`${openIncidentCount} OPEN`}</Badge></View>
    {queuedIncidents.length === 0 ? <View style={s.incidentEmpty}><Text style={s.incidentEmptyTitle}>ALL CLEAR</Text><Text style={s.muted}>No incident reports yet. New reports appear here live.</Text></View> : <View style={s.incidentPanel}>{queuedIncidents.map((incident) => {
      const isOpen = incident.status === 'open';
      const title = incident.reportType ?? (incident.severity === 'emergency' ? 'MEDICAL EMERGENCY' : incident.severity.toUpperCase());
      return <View key={incident.id} style={[s.incidentCard, isWideLayout && s.incidentCardWide, isOpen && s.incidentOpen]}>
        <View style={s.incidentCopy}><View style={s.incidentAlertTop}><Text style={s.incidentTitle}>{title.toUpperCase()}</Text><Badge color={isOpen ? C.red : C.slate}>{isOpen ? 'OPEN' : incident.isDemo ? 'RESOLVED' : 'ACKNOWLEDGED'}</Badge></View>
          <Text style={s.incidentMeta}>{incident.checkpoint} · {incident.reporterName ?? incident.sourceThread} · {new Date(incident.createdAt).toLocaleString()}</Text><Text style={s.incidentBody}>{incident.message}</Text></View>
        {isOpen && incident.isDemo ? <Action title="RESOLVE" secondary compact accent fullWidth={!isWideLayout} onPress={() => resolveDemoAlert(incident.id)} /> : null}
        {isOpen && incident.firebaseId && isSupervisor ? <Action title="ACKNOWLEDGE" secondary compact accent fullWidth={!isWideLayout} onPress={() => void acknowledgeIncident(incident.firebaseId!)} /> : null}
        {isOpen && incident.firebaseId && !isSupervisor && supervisorView ? <Badge color={C.amber}>PREVIEW ONLY</Badge> : null}
      </View>;
    })}</View>}
  </View>;
  const coverageSection = <View><View style={s.sectionHead}><Text style={s.sectionTitle}>PROGRESS OVERVIEW</Text><Text style={s.mutedCaps}>HEADCOUNT / TARGET</Text></View>
    {width < 560 ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.zoneStrip}>{zones.map((zone) => <View key={zone.name} style={s.zoneMobileCard}><Text numberOfLines={1} style={s.zoneMobileName}>{zone.name === 'Information Desk' ? 'Info Desk' : zone.name}</Text><Text style={s.zoneMobileCount}>{zone.count}/{zone.target} staffed</Text><View style={s.zoneMobileTrack}><View style={[s.fill, { width: `${Math.min(100, zone.count / zone.target * 100)}%` }]} /></View><Text style={s.zoneMobilePercent}>{Math.round(Math.min(100, zone.count / zone.target * 100))}%</Text></View>)}</ScrollView> : <View style={s.coveragePanel}>{zones.map((zone) => <View key={zone.name} style={s.zoneRow}>
      <Text numberOfLines={1} style={s.zoneName}>{zone.name}</Text><View style={s.track}><View style={[s.fill, { width: `${Math.min(100, zone.count / zone.target * 100)}%` }]} /></View><Text style={s.zoneRatio}>{zone.count}/{zone.target}</Text>
    </View>)}</View>}
  </View>;

  return <SafeAreaView style={s.safe}>
    <ScrollView style={isPhoneWeb && s.scrollPhoneWeb} contentContainerStyle={[s.content, isPhoneWeb && s.contentPhoneWeb]} keyboardShouldPersistTaps="handled">
      {/* Dashboard title, current role, and compact session action */}
      <View style={[s.dashboardHeader, isPhoneWeb && s.dashboardHeaderPhone]}>
        <View style={s.headerCopy}>
          <Text style={s.kicker}>{supervisorView ? 'LIVE EVENT CONTROL' : 'VOLUNTEER SAFE / LIVE OPS'}</Text>
          <View style={s.headerTitleRow}>
            <Text style={[s.title, isPhoneWeb && s.titlePhone]}>{supervisorView ? 'LIVE OPS COMMAND' : 'TEAM PULSE'}</Text>
            <Badge color={isSupervisor ? C.lime : C.slate}>{isSupervisor ? 'AUTH SUPERVISOR' : 'AUTH VOLUNTEER'}</Badge>
          </View>
          <Text style={s.sub}>{supervisorView ? 'Every zone. Every shift. One live view.' : 'Your shift, your station, your crew.'}</Text>
        </View>
        {userId ? <Pressable accessibilityRole="button" accessibilityLabel="Sign out" onPress={() => void handleSignOut()} style={({ pressed }) => [s.signOutButton, pressed && s.pressed]}><Text style={s.signOutText}>SIGN OUT</Text></Pressable> : null}
      </View>

      {/* Evaluator switch changes the visible dashboard only, never auth privileges. */}
      {DEMO_VIEW_SWITCHER_ENABLED && userId && !loading ? <>
        <View style={s.roleSwitch}>
          <Text style={s.switchLabel}>DEMO VIEW</Text>
          <View style={s.switchOptions}>
            {(['volunteer', 'supervisor'] as const).map((role) => {
              const active = previewRole === role;
              return <Pressable key={role} accessibilityRole="button" accessibilityState={{ selected: active }} onPress={() => { setPreviewRole(role); setNotice(''); }} style={[s.switchOption, active && s.switchOptionActive]}>
                <Text style={[s.switchText, active && s.switchTextActive]}>{role === 'volunteer' ? 'VOLUNTEER' : 'SUPERVISOR'}</Text>
              </Pressable>;
            })}
          </View>
        </View>
        {isRolePreview ? <View style={s.previewNotice}>
          <Text style={s.previewText}><Text style={s.demoReadOnlyTitle}>PREVIEW ONLY · </Text>{isSupervisor
            ? 'Showing the volunteer interface. Your authenticated supervisor access remains unchanged.'
            : 'Showing the supervisor interface. Live supervisor data and privileged actions remain unavailable to this account.'}</Text>
        </View> : null}
      </> : null}

      {/* Connection loading, sign-in prompt, and error banner */}
      {loading && userId ? <View style={s.loadingCard}><ActivityIndicator color={C.lime} /><Text style={s.muted}>Connecting to live operations…</Text></View> : !userId ? <View style={s.loadingCard}><Text style={s.cardTitle}>SIGN IN TO CHECK IN</Text><Text style={s.muted}>Use the Volunteer tab to sign in and view your shift dashboard.</Text></View> : null}
      {!!error ? <View style={s.errorCard}><Text style={s.errorText}>{error}</Text></View> : null}

      {/* Volunteer view: personal shift controls, aggregate pulse, tasks, and incident form */}
      {userId && !loading && !supervisorView ? <>
        <View style={s.sectionHead}><Text style={s.sectionTitle}>MY SHIFT</Text><Badge color={ownState === 'ON_SHIFT' ? C.lime : ownState === 'ON_BREAK' ? C.amber : C.slate}>{ownState === 'ON_SHIFT' ? 'ON SHIFT' : ownState === 'ON_BREAK' ? 'ON BREAK' : 'OFF SHIFT'}</Badge></View>
        <View style={s.shiftCard}>
          <View style={[s.shiftTop, isPhoneWeb && s.shiftTopPhone]}><View><Text style={s.mutedCaps}>LIVE SHIFT TIMER</Text><Text style={s.timer}>{ownTimer}</Text></View><View style={[s.station, isPhoneWeb && s.stationPhone]}><Text style={s.stationLabel}>ASSIGNED ZONE</Text><Text style={[s.stationName, isPhoneWeb && s.stationNamePhone]}>{myStation}</Text></View></View>
          <View style={[s.shiftBottom, isPhoneWeb && s.shiftBottomPhone]}><View><Text style={s.muted}>Signed in as</Text><Text style={s.name}>{own?.name ?? 'Volunteer'}</Text></View><Action fullWidth={isPhoneWeb} title={savingShift ? 'UPDATING…' : ownState === 'OFF_SHIFT' ? 'CLOCK IN' : ownState === 'ON_BREAK' ? 'RESUME SHIFT' : 'CLOCK OUT'} onPress={() => void setOwnShift(ownState === 'OFF_SHIFT' || ownState === 'ON_BREAK' ? 'ON_SHIFT' : 'OFF_SHIFT')} disabled={savingShift || !own || (isSupervisor && supervisorView)} /></View>
        </View>
        <View style={s.sectionHead}><Text style={s.sectionTitle}>TEAM PULSE</Text><Text style={s.mutedCaps}>AGGREGATE ONLY</Text></View>
        <View style={s.kpiGrid}>
          <Kpi label="TOTAL ON SHIFT" value={stats ? counts.onShiftCount : '—'} color={C.lime} />
          <Kpi label="ACTIVELY HELPING" value={stats ? counts.helpingVolunteersCount : '—'} color={C.lime} />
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

      {/* Supervisor view: team snapshot, zone coverage, live incidents, and filterable roster */}
      {userId && !loading && supervisorView ? <>
        <View style={s.demoPanel}>
          <View style={s.demoPanelHeading}><View><Text style={s.sectionTitle}>DEMO MODE</Text><Text style={s.muted}>Generate a local-only runner roster for evaluation.</Text></View><Badge color={demoMode ? C.lime : C.slate}>{demoMode ? 'ON' : 'OFF'}</Badge></View>
          <View style={s.demoControls}>
            <Pressable accessibilityRole="button" accessibilityState={{ selected: demoMode }} onPress={toggleDemoMode} style={[s.demoToggle, demoMode && s.demoToggleOn]}><Text style={[s.demoToggleText, demoMode && s.demoToggleTextOn]}>{demoMode ? 'TURN DEMO OFF' : 'TURN DEMO ON'}</Text></Pressable>
            <View style={s.demoPresets}>{([100, 250, 500] as const).map((count) => <Pressable key={count} accessibilityRole="button" accessibilityState={{ selected: demoCount === count }} onPress={() => { setDemoCount(count); setSelected((current) => current?.isDemo ? null : current); }} style={[s.demoPreset, demoCount === count && s.demoPresetSelected]}><Text style={[s.demoPresetText, demoCount === count && s.demoPresetTextSelected]}>{count} RUNNERS</Text></Pressable>)}</View>
            <View style={s.demoIncidentActions}>
              <Pressable accessibilityRole="button" accessibilityLabel="Run repeatable Checkpoint 2 chaos scenario" onPress={runCheckpoint2ChaosScenario} style={s.demoInject}><Text style={s.demoInjectText}>RUN CHAOS SCENARIO</Text></Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Inject Checkpoint 2 emergency" onPress={injectCheckpoint2Emergency} style={s.demoInject}><Text style={s.demoInjectText}>INJECT CP2 EMERGENCY</Text></Pressable>
              {demoAlerts.length > 0 ? <Pressable accessibilityRole="button" accessibilityLabel="Clear demo alerts" onPress={clearDemoAlerts} style={s.demoClear}><Text style={s.demoClearText}>CLEAR DEMO ALERTS</Text></Pressable> : null}
            </View>
          </View>
          {demoMode ? <Text style={s.demoNote}>Showing {demoCount} generated runners alongside {liveRoster.length} live volunteers. Turning Demo Mode off restores the live roster.</Text> : null}
          <Text style={s.demoNote}>Run Chaos Scenario seeds two local routine alerts, then injects the CP2 emergency to show priority preemption. Resolve it in Incident Alerts; Clear Demo Alerts resets the scenario.</Text>
        </View>
        <View style={s.sectionHead}><Text style={s.sectionTitle}>TEAM SNAPSHOT</Text></View>
        {width < 560 ? <View style={[s.kpiGrid, s.kpiGridMobile]}>{[
          ['TOTAL VOLUNTEERS', counts.totalCount], ['ON SHIFT', counts.onShiftCount], ['ACTIVELY HELPING', counts.helpingVolunteersCount], ['ON BREAK', counts.onBreakCount],
        ].map(([label, value]) => <Kpi key={String(label)} label={String(label)} value={value as number} color={label === 'ON BREAK' ? C.amber : C.lime} mobile />)}</View> : <View style={[s.kpiGrid, isWideLayout && s.kpiGridWide]}>{[
          ['TOTAL VOLUNTEERS', counts.totalCount], ['ON SHIFT', counts.onShiftCount], ['ACTIVELY HELPING', counts.helpingVolunteersCount], ['ON BREAK', counts.onBreakCount],
        ].map(([label, value]) => <Kpi key={String(label)} label={String(label)} value={value as number} color={label === 'ON BREAK' ? C.amber : C.lime} wide={isWideLayout} />)}</View>}

        {isWideLayout ? <View style={s.overviewGridWide}><View style={s.overviewBlock}>{incidentSection}</View><View style={s.overviewBlock}>{coverageSection}</View></View> : <View style={s.overviewGridStack}>{incidentSection}{coverageSection}</View>}

        <View style={s.rosterPanel}>
          <View style={s.rosterToolbar}>
            <View style={s.rosterTitleBlock}><View style={s.rosterTitleLine}><Text style={s.sectionTitle}>{width < 560 ? 'ACTIVE ROSTER' : 'VOLUNTEER ROSTER'}</Text><Badge color={C.slate}>{`${baseRoster.length} VOLUNTEERS`}</Badge></View>
              {width >= 560 ? <View style={s.rosterSummary}><Badge color={C.slate}>{`${counts.onShiftCount} ON SHIFT`}</Badge><Badge color={C.lime}>{`${counts.helpingVolunteersCount} HELPING`}</Badge><Badge color={C.amber}>{`${counts.onBreakCount} ON BREAK`}</Badge><Badge color={C.slate}>{`${Math.max(0, counts.totalCount - counts.onShiftCount - counts.onBreakCount)} OFF SHIFT`}</Badge></View> : null}
            </View>
            <View style={[s.rosterControls, width < 700 && s.rosterControlsMobile]}><TextInput accessibilityLabel="Search volunteers by name or station" placeholder="Search / filter volunteers…" placeholderTextColor={C.slate} value={search} onChangeText={setSearch} style={s.search} returnKeyType="search" />{width < 560 ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.filtersMobile}>{filterOptions.map(({ value, count }) => <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: filter === value }} onPress={() => setFilter(value)} style={[s.filter, filter === value && s.filterOn]}><Text style={[s.filterText, filter === value && s.filterTextOn]}>{value} ({count})</Text></Pressable>)}</ScrollView> : <View style={s.filters}>{filterOptions.map(({ value, count }) => <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: filter === value }} onPress={() => setFilter(value)} style={[s.filter, filter === value && s.filterOn]}><Text style={[s.filterText, filter === value && s.filterTextOn]}>{value} ({count})</Text></Pressable>)}</View>}</View>
          </View>
          {isWideLayout ? <View style={s.rosterColumns}><Text style={[s.rosterColumn, s.colPerson]}>AVATAR & NAME</Text><Text style={[s.rosterColumn, s.colStatus]}>STATUS</Text><Text style={[s.rosterColumn, s.colStation]}>STATION / SKILL</Text><Text style={[s.rosterColumn, s.colShift]}>SHIFT</Text><Text style={[s.rosterColumn, s.colActivity]}>ACTIVITY / TASK</Text><Text style={[s.rosterColumn, s.colTime]}>TIME ON SHIFT</Text><Text style={[s.rosterColumn, s.colAction]}>VIEW</Text></View> : null}
          {shownRoster.length === 0 ? <View style={s.loadingCard}><Text style={s.muted}>No volunteers match this search.</Text></View> : <View style={s.rosterGrid}>{shownRoster.map(([id, volunteer]) => <RosterRow key={id} volunteer={volunteer} now={clockNow} wide={isWideLayout} onPress={() => setSelected(volunteer)} />)}</View>}
        </View>
      </> : null}

      {/* Dismissible status notice banner and footer */}
      {!!notice ? <Pressable onPress={() => setNotice('')} style={s.notice}><Text style={s.noticeText}>{notice}  ×</Text></Pressable> : null}
      <Text style={s.footer}>LIVE EVENT DATA · Shift status updates as your team checks in.</Text>
    </ScrollView>

    {/* Volunteer detail and supervisor management modal */}
    <Modal visible={!!selected} transparent animationType="slide" onRequestClose={() => setSelected(null)}>
      <View style={s.modalShade}><ScrollView style={s.modal} contentContainerStyle={s.modalContent}>
        <View style={s.modalTop}><View style={s.modalHandle} /><Pressable accessibilityRole="button" onPress={() => setSelected(null)}><Text style={s.close}>CLOSE ×</Text></Pressable></View>
        {selected ? <>
          <View style={s.detailTitleRow}><VolunteerAvatar avatarId={selected.avatarId} size={56} /><View><Text style={s.kicker}>VOLUNTEER PROFILE</Text><Text style={s.modalName}>{selected.name ?? 'Volunteer'}</Text></View></View><View style={s.modalBadges}><Badge color={C.slate}>VOLUNTEER</Badge><Badge color={statusColor(selected)}>{labelStatus(selected).toUpperCase()}</Badge></View>
          <View style={s.detailGrid}>{selected.isDemo ? <><Detail label="BIB NUMBER" value={selected.bibNumber ?? 'Demo runner'} /><Detail label="CHECKPOINT" value={selected.checkpoint ?? 'Demo checkpoint'} /></> : null}<Detail label="STATION" value={shiftStatus(selected) === 'OFF_SHIFT' ? 'Off-site' : selected.workstation ?? 'Unassigned'} /><Detail label="SHIFT HOURS" value={`${elapsed(selected, clockNow)} elapsed`} /><Detail label="SKILL / ROLE" value={selected.skill ?? 'Not provided'} /><Detail label="PHONE" value={selected.isDemo ? 'Demo data' : selected.phone ?? 'Not on file'} /><Detail label="EMERGENCY CONTACT" value={selected.isDemo ? 'Demo data' : selected.emergencyContact ?? 'Not on file'} /><Detail label="CERTIFICATIONS" value={selected.certifications?.join(', ') ?? 'Not on file'} /><Detail label="SHIFT HISTORY" value={selected.shiftHistory?.join('\n') ?? 'No shift history available'} /></View>
          {selected.isDemo ? <View style={s.demoReadOnly}><Text style={s.demoReadOnlyTitle}>DEMO RUNNER · LOCAL ONLY</Text><Text style={s.actionHint}>This generated record is not saved to Firebase and cannot be edited.</Text></View> : isSupervisor ? <><Text style={s.mutedCaps}>LIVE SUPERVISOR ACTIONS</Text><View style={s.actionsRow}><Action title={savingAction ? 'UPDATING…' : 'REASSIGN STATION'} secondary disabled={savingAction || shiftStatus(selected) === 'OFF_SHIFT'} onPress={() => void performSupervisorAction('reassign')} /><Action title={savingAction ? 'UPDATING…' : 'OVERRIDE STATUS'} secondary disabled={savingAction} onPress={() => void performSupervisorAction('overrideShift')} /></View><Text style={s.actionHint}>Supervisor access is enforced by Realtime Database rules.</Text></> : <View style={s.demoReadOnly}><Text style={s.demoReadOnlyTitle}>PREVIEW ONLY · SUPERVISOR ACTIONS</Text><Text style={s.actionHint}>This account does not have supervisor privileges. Live records cannot be changed from this preview.</Text></View>}
        </> : null}
      </ScrollView></View>
    </Modal>
  </SafeAreaView>;
}

// KPI summary card
function Kpi({ label, value, color, wide = false, mobile = false }: { label: string; value: number | string; color: string; wide?: boolean; mobile?: boolean }) {
  return <View style={[s.kpi, wide && s.kpiWide, mobile && s.kpiMobile]}><Text style={[s.kpiValue, { color }]}>{value}</Text><Text style={s.kpiLabel}>{label}</Text></View>;
}

// Volunteer summary card shown in the supervisor roster
function RosterRow({ volunteer, now, wide = false, onPress }: { volunteer: Volunteer; now: number; wide?: boolean; onPress: () => void }) {
  const state = shiftStatus(volunteer);
  const color = statusColor(volunteer);
  return <Pressable accessibilityRole="button" accessibilityLabel={`View ${volunteer.name ?? 'volunteer'} details`} onPress={onPress} style={({ pressed }) => [s.rosterCard, wide && s.rosterCardWide, pressed && s.pressed]}>
    <View style={[s.rosterPerson, wide && s.colPerson]}><VolunteerAvatar avatarId={volunteer.avatarId} size={wide ? 40 : 34} /><View style={s.rosterIdentity}><Text numberOfLines={1} style={s.volunteerName}>{volunteer.name ?? 'Volunteer'}</Text><Text numberOfLines={1} style={s.rosterStation}>{volunteer.isDemo ? `DEMO · BIB ${volunteer.bibNumber ?? '—'} · ` : ''}{volunteer.skill ?? volunteer.workstation ?? 'Volunteer'}</Text></View></View>
    {wide ? <><View style={s.colStatus}><Badge color={color}>{labelStatus(volunteer).toUpperCase()}</Badge></View><Text numberOfLines={1} style={[s.rosterValue, s.colStation]}>{state === 'OFF_SHIFT' ? 'Off-site' : volunteer.workstation ?? 'Unassigned'}</Text><Text style={[s.rosterValue, s.colShift]}>{state === 'ON_SHIFT' ? 'On Shift' : state === 'ON_BREAK' ? 'On Break' : 'Off Shift'}</Text><View style={[s.colActivity, s.rosterActivity]}><Text style={s.rosterHours}>{elapsed(volunteer, now)}</Text><Text numberOfLines={1} style={s.rosterStation}>{volunteer.status === 'Helping' ? 'Available to help' : state === 'ON_BREAK' ? 'Resting' : 'Standby'}</Text></View><View style={[s.colTime, s.rosterActivity]}><Text style={s.rosterHours}>{currentShiftTimer(volunteer, now)}</Text><View style={s.timeTrack}><View style={s.timeFill} /></View></View><Text style={[s.rosterValue, s.colAction]}>›</Text></> : <><Badge color={color}>{labelStatus(volunteer).toUpperCase()}</Badge><Text style={s.rosterHours}>{elapsed(volunteer, now)}</Text></>}
  </Pressable>;
}

// Labeled metadata row inside the volunteer detail modal
function Detail({ label, value }: { label: string; value: string }) { return <View style={s.detail}><Text style={s.detailLabel}>{label}</Text><Text style={s.detailValue}>{value}</Text></View>; }

// Component stylesheet
const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg }, content: { width: '100%', maxWidth: 1440, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 18, paddingBottom: 38 }, scrollPhoneWeb: { marginBottom: 100 }, contentPhoneWeb: { paddingHorizontal: 12, paddingTop: 12, paddingBottom: 32 },
  topline: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }, brand: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 9 }, brandMark: { width: 30, height: 30, borderRadius: 10, backgroundColor: C.bg, overflow: 'hidden' }, brandLogo: { width: '100%', height: '100%' }, brandName: { flexShrink: 1, color: C.white, fontSize: 11, fontWeight: '900', letterSpacing: 1.1 }, brandAccent: { color: C.muted, fontSize: 9 },
  badge: { alignSelf: 'flex-start', borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 9, paddingVertical: 6, borderRadius: 99 }, badgeLarge: { paddingHorizontal: 11, paddingVertical: 7, gap: 7 }, dot: { width: 6, height: 6, borderRadius: 4 }, badgeText: { fontSize: 9, fontWeight: '900', letterSpacing: 0.7 }, badgeTextLarge: { fontSize: 11, letterSpacing: 0.5 },
  dashboardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16, paddingHorizontal: 18, paddingVertical: 14, marginBottom: 14, borderWidth: 1, borderColor: C.line, borderRadius: 16, backgroundColor: C.panel }, dashboardHeaderPhone: { paddingHorizontal: 12, paddingVertical: 11, gap: 8 }, headerCopy: { flex: 1, minWidth: 0 }, headerTitleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12, marginTop: 5 }, kicker: { color: C.lime, fontSize: 10, fontWeight: '900', letterSpacing: 2 }, title: { color: C.white, fontSize: 30, lineHeight: 36, fontWeight: '900', letterSpacing: -0.5 }, titlePhone: { fontSize: 23, lineHeight: 29 }, sub: { color: C.muted, fontSize: 13, marginTop: 5 }, signOutButton: { minHeight: 38, justifyContent: 'center', paddingHorizontal: 15, borderRadius: 99, borderWidth: 1, borderColor: C.lime }, signOutText: { color: C.lime, fontSize: 10, fontWeight: '900', letterSpacing: 0.7 },
  roleSwitch: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: C.panel, borderColor: C.line, borderWidth: 1, borderRadius: 14, padding: 8, marginBottom: 20, gap: 8 }, switchLabel: { color: C.muted, fontSize: 9, fontWeight: '900', letterSpacing: 1.2, paddingLeft: 5 }, switchOptions: { flexDirection: 'row', gap: 4 }, switchOption: { borderRadius: 9, paddingHorizontal: 12, paddingVertical: 9 }, switchOptionActive: { backgroundColor: C.lime }, switchText: { color: C.muted, fontSize: 10, fontWeight: '900' }, switchTextActive: { color: C.bg }, previewNotice: { backgroundColor: '#78350F44', borderColor: `${C.amber}66`, borderWidth: 1, padding: 11, borderRadius: 11, marginBottom: 18 }, previewText: { color: '#FCD34D', fontSize: 11, lineHeight: 16 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 12, marginBottom: 10 }, sectionTitle: { color: C.white, fontSize: 14, fontWeight: '900', letterSpacing: 1.3 }, mutedCaps: { color: C.muted, fontSize: 9, fontWeight: '900', letterSpacing: 1 }, muted: { color: C.muted, fontSize: 12, lineHeight: 18 },
  shiftCard: { borderRadius: 18, borderWidth: 1, borderColor: C.line, backgroundColor: C.panel, borderLeftWidth: 4, borderLeftColor: C.lime, padding: 16, marginBottom: 20 }, shiftTop: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 }, shiftTopPhone: { flexWrap: 'wrap', alignItems: 'flex-start' }, timer: { color: C.lime, fontSize: 34, fontWeight: '900', fontVariant: ['tabular-nums'], letterSpacing: 0.5, marginTop: 4 }, station: { alignItems: 'flex-end', justifyContent: 'center' }, stationPhone: { alignItems: 'flex-start', marginTop: 4 }, stationLabel: { color: C.muted, fontSize: 8, fontWeight: '900', letterSpacing: 1 }, stationName: { color: C.white, fontSize: 15, fontWeight: '900', marginTop: 5, textAlign: 'right' }, stationNamePhone: { textAlign: 'left' }, shiftBottom: { borderTopWidth: 1, borderTopColor: C.line, marginTop: 13, paddingTop: 13, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }, shiftBottomPhone: { flexDirection: 'column', alignItems: 'stretch' }, name: { color: C.white, fontSize: 13, fontWeight: '800', marginTop: 3 },
  action: { minHeight: 42, backgroundColor: C.lime, borderRadius: 11, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 15, paddingVertical: 11, flex: 1 }, actionFullWidth: { flex: 0, alignSelf: 'stretch', minHeight: 44 }, actionCompact: { flex: 0, minWidth: 148, minHeight: 40, paddingHorizontal: 13, paddingVertical: 8 }, actionSecondary: { backgroundColor: C.panel, borderWidth: 1, borderColor: C.line }, actionAccent: { borderColor: C.lime }, actionText: { color: C.bg, fontSize: 10, fontWeight: '900', letterSpacing: 0.6, textAlign: 'center' }, actionTextSecondary: { color: C.white }, actionTextAccent: { color: C.lime }, disabled: { opacity: 0.5 }, pressed: { opacity: 0.8, transform: [{ scale: 0.99 }] }, actionsRow: { flexDirection: 'row', gap: 9, marginTop: 12 }, actionHint: { color: C.muted, fontSize: 10, lineHeight: 15 },
  demoPanel: { gap: 12, padding: 14, borderWidth: 1, borderColor: C.line, borderRadius: 14, backgroundColor: C.panel }, demoPanelHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }, demoControls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 9 }, demoControlsWide: { flexWrap: 'nowrap' }, demoToggle: { minHeight: 40, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg }, demoToggleOn: { borderColor: C.lime, backgroundColor: `${C.lime}22` }, demoToggleText: { color: C.white, fontSize: 10, fontWeight: '900', letterSpacing: 0.6 }, demoToggleTextOn: { color: C.lime }, demoPresets: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 }, demoPreset: { minHeight: 36, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 9, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg }, demoPresetSelected: { borderColor: C.lime, backgroundColor: `${C.lime}22` }, demoPresetText: { color: C.muted, fontSize: 9, fontWeight: '800' }, demoPresetTextSelected: { color: C.lime }, demoIncidentActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 }, demoInject: { minHeight: 36, justifyContent: 'center', paddingHorizontal: 11, borderRadius: 9, borderWidth: 1, borderColor: `${C.red}99`, backgroundColor: `${C.red}18` }, demoInjectText: { color: '#FCA5A5', fontSize: 9, fontWeight: '900', letterSpacing: 0.35 }, demoClear: { minHeight: 36, justifyContent: 'center', paddingHorizontal: 11, borderRadius: 9, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg }, demoClearText: { color: C.muted, fontSize: 9, fontWeight: '900', letterSpacing: 0.35 }, demoNote: { color: C.muted, fontSize: 10, lineHeight: 15 }, demoReadOnly: { gap: 6, marginTop: 4, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: `${C.lime}55`, backgroundColor: `${C.lime}12` }, demoReadOnlyTitle: { color: C.lime, fontSize: 10, fontWeight: '900', letterSpacing: 0.7 },
  loadingCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: 14, borderWidth: 1, borderColor: C.line, backgroundColor: C.panel, marginBottom: 14 }, cardTitle: { color: C.white, fontSize: 12, fontWeight: '900', letterSpacing: 0.7 }, errorCard: { padding: 12, borderRadius: 12, borderWidth: 1, borderColor: `${C.red}88`, backgroundColor: `${C.red}1A`, marginBottom: 14 }, errorText: { color: '#FCA5A5', fontSize: 12, lineHeight: 18 },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 8 }, kpiGridWide: { flexWrap: 'nowrap' }, kpiGridMobile: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, kpi: { flexGrow: 1, flexBasis: '46%', minWidth: 0, minHeight: 116, justifyContent: 'space-between', padding: 16, borderRadius: 14, borderWidth: 1, borderColor: '#3F4B5A', backgroundColor: '#1A2029' }, kpiWide: { flexBasis: '23%', minHeight: 90, padding: 13 }, kpiMobile: { flexGrow: 1, flexBasis: '46%', minWidth: 0, minHeight: 100, padding: 12 }, kpiValue: { fontSize: 34, lineHeight: 40, fontWeight: '900', fontVariant: ['tabular-nums'] }, kpiLabel: { color: C.white, fontSize: 10, fontWeight: '900', letterSpacing: 0.8, marginTop: 5 }, stationSmall: { color: C.muted, fontSize: 9, fontWeight: '900', letterSpacing: 0.8 },
  taskCard: { borderWidth: 1, borderColor: C.line, borderRadius: 14, backgroundColor: C.panel, paddingHorizontal: 13, marginBottom: 16 }, taskRow: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 11, borderBottomWidth: 1, borderBottomColor: C.line }, checkbox: { width: 22, height: 22, borderRadius: 6, borderWidth: 1, borderColor: C.slate, alignItems: 'center', justifyContent: 'center' }, checkboxOn: { backgroundColor: C.lime, borderColor: C.lime }, check: { color: C.bg, fontSize: 14, fontWeight: '900' }, taskText: { color: C.white, fontSize: 12, flex: 1 }, taskDone: { color: C.muted, textDecorationLine: 'line-through' },
  incidentForm: { gap: 10, padding: 14, borderWidth: 1, borderColor: C.line, borderRadius: 14, backgroundColor: C.panel }, fieldLabel: { color: C.muted, fontSize: 9, fontWeight: '900', letterSpacing: 0.9, marginTop: 4 }, incidentTypes: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 }, incidentType: { paddingHorizontal: 10, paddingVertical: 9, borderRadius: 10, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg }, incidentTypeSelected: { borderColor: C.lime, backgroundColor: `${C.lime}22` }, incidentTypeText: { color: C.muted, fontSize: 10, fontWeight: '700' }, incidentTypeTextSelected: { color: C.lime }, incidentInput: { minHeight: 44, borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, color: C.white, backgroundColor: C.bg, fontSize: 12 }, incidentDescription: { minHeight: 100 },
  coveragePanel: { paddingHorizontal: 15, paddingVertical: 5, borderWidth: 1, borderColor: '#3F4B5A', borderRadius: 15, backgroundColor: '#1A2029' }, zoneStrip: { gap: 8, paddingBottom: 4 }, zoneMobileCard: { width: 126, minHeight: 78, padding: 10, justifyContent: 'center', gap: 5, borderWidth: 1, borderColor: C.line, borderRadius: 11, backgroundColor: C.panel }, zoneMobileName: { color: C.white, fontSize: 11, fontWeight: '800' }, zoneMobileCount: { color: C.muted, fontSize: 9 }, zoneMobileTrack: { height: 6, overflow: 'hidden', borderRadius: 99, backgroundColor: '#303945' }, zoneMobilePercent: { alignSelf: 'flex-end', color: C.lime, fontSize: 9, fontWeight: '800' }, zoneRow: { minHeight: 49, flexDirection: 'row', alignItems: 'center', gap: 14, borderBottomWidth: 1, borderBottomColor: '#303945' }, zoneName: { width: 132, color: C.white, fontSize: 12, fontWeight: '700' }, zoneNameCompact: { width: 94 }, track: { flex: 1, height: 8, overflow: 'hidden', borderRadius: 99, backgroundColor: '#303945' }, fill: { height: '100%', borderRadius: 99, backgroundColor: C.lime }, zoneRatio: { width: 54, color: C.lime, fontSize: 13, fontWeight: '800', textAlign: 'right', fontVariant: ['tabular-nums'] },
  overviewGrid: { gap: 8 }, overviewGridWide: { flexDirection: 'row', alignItems: 'stretch', gap: 16 }, overviewGridStack: { flexDirection: 'column', alignItems: 'stretch' }, overviewBlock: { flex: 1, minWidth: 0 }, overviewBlockStack: { flex: 0, width: '100%', minWidth: 0 }, incidentPanel: { overflow: 'hidden', borderRadius: 15, borderWidth: 1, borderColor: '#713B43', backgroundColor: '#221B20' }, incidentEmpty: { gap: 5, padding: 15, borderRadius: 15, borderWidth: 1, borderColor: '#35513B', backgroundColor: '#17221B' }, incidentEmptyTitle: { color: C.lime, fontSize: 11, fontWeight: '900', letterSpacing: 1 }, incidentCard: { flexDirection: 'column', gap: 12, padding: 14, borderBottomWidth: 1, borderBottomColor: '#49343A' }, incidentCardWide: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 18 }, incidentOpen: { borderLeftWidth: 4, borderLeftColor: C.red, backgroundColor: '#351F25' }, incidentCopy: { flex: 1, minWidth: 0, gap: 7 }, incidentList: { gap: 10, marginBottom: 12 }, incidentAlertTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }, incidentTitle: { color: C.white, fontSize: 12, fontWeight: '900', flex: 1, minWidth: 0 }, incidentMeta: { color: C.muted, fontSize: 10, lineHeight: 16 }, incidentBody: { color: C.white, fontSize: 12, lineHeight: 19 },
  rosterHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 10, marginBottom: 10 }, rosterPanel: { marginTop: 16, borderWidth: 1, borderColor: '#3F4B5A', borderRadius: 15, overflow: 'hidden', backgroundColor: '#1A2029' }, rosterToolbar: { padding: 14, gap: 12, borderBottomWidth: 1, borderBottomColor: C.line }, rosterTitleBlock: { gap: 10 }, rosterTitleLine: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10 }, rosterSummary: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 }, rosterControls: { flexDirection: 'row', alignItems: 'center', gap: 10 }, rosterControlsMobile: { flexDirection: 'column', alignItems: 'stretch' }, search: { flex: 1, minWidth: 140, minHeight: 42, borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingHorizontal: 12, color: C.white, backgroundColor: C.panel, fontSize: 12 }, filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 }, filtersMobile: { gap: 5, paddingVertical: 2 }, filter: { paddingHorizontal: 9, paddingVertical: 9, borderRadius: 9, borderWidth: 1, borderColor: C.line, backgroundColor: C.panel }, filterOn: { borderColor: C.lime, backgroundColor: `${C.lime}22` }, filterText: { color: C.muted, fontSize: 9, fontWeight: '900' }, filterTextOn: { color: C.lime }, rosterColumns: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, backgroundColor: '#263449', borderBottomWidth: 1, borderBottomColor: C.line }, rosterColumn: { color: C.muted, fontSize: 9, fontWeight: '800' }, colPerson: { flex: 1.35, minWidth: 0 }, colStatus: { flex: 0.95, minWidth: 0 }, colStation: { flex: 1.05, minWidth: 0 }, colShift: { flex: 0.85, minWidth: 0 }, colActivity: { flex: 1, minWidth: 0 }, colTime: { flex: 0.9, minWidth: 0 }, colAction: { width: 32, textAlign: 'center' }, rosterGrid: {}, rosterCard: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: C.line, backgroundColor: C.panel }, rosterCardWide: { minHeight: 66, gap: 8, paddingHorizontal: 12, borderRadius: 0 }, rosterPerson: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 9 }, rosterIdentity: { flex: 1, minWidth: 0, gap: 3 }, volunteerName: { color: C.white, fontSize: 12, fontWeight: '800' }, rosterStation: { color: C.muted, fontSize: 10 }, rosterHours: { color: C.white, fontSize: 11, fontWeight: '800', fontVariant: ['tabular-nums'] }, rosterValue: { color: C.white, fontSize: 11 }, rosterActivity: { gap: 3 }, timeTrack: { width: '80%', maxWidth: 86, height: 5, borderRadius: 9, overflow: 'hidden', backgroundColor: '#344256' }, timeFill: { width: '70%', height: '100%', borderRadius: 9, backgroundColor: '#52657D' },
  notice: { marginTop: 13, padding: 11, borderRadius: 10, backgroundColor: `${C.lime}22`, borderWidth: 1, borderColor: `${C.lime}66` }, noticeText: { color: C.lime, fontSize: 11, lineHeight: 16 }, footer: { color: C.slate, fontSize: 9, textAlign: 'center', letterSpacing: 0.6, marginTop: 18 },
  modalShade: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#0009' }, modal: { maxHeight: '88%', borderTopLeftRadius: 22, borderTopRightRadius: 22, backgroundColor: C.bg }, modalContent: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 32 }, modalTop: { minHeight: 30, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }, modalHandle: { width: 38, height: 4, borderRadius: 3, backgroundColor: C.slate }, close: { color: C.muted, fontSize: 10, fontWeight: '900' }, detailTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 }, modalName: { color: C.white, fontSize: 20, fontWeight: '900', marginTop: 3 }, modalBadges: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14, marginBottom: 16 }, detailGrid: { gap: 0, marginBottom: 18 }, detail: { paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: C.line }, detailLabel: { color: C.muted, fontSize: 9, fontWeight: '900', letterSpacing: 0.7, marginBottom: 4 }, detailValue: { color: C.white, fontSize: 12, lineHeight: 18 },
});
