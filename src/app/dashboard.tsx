import { useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { get, onValue, ref, serverTimestamp, set, update } from 'firebase/database';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { auth, database } from '../../firebaseConfig';
import { VolunteerAvatar } from '../components/volunteer-avatar';
import { OutdoorPalette } from '../constants/theme';
import { ShiftStatusDropdown } from '../components/shift-status-dropdown';
import { getNowTimestamp, type ShiftStatus } from '../lib/volunteer-profile';

type VolunteerStatus = 'Busy' | 'Helping' | 'No Task';
type Volunteer = { uid?: string; role?: 'volunteer' | 'manager' | 'supervisor'; name?: string; status?: VolunteerStatus; onShift?: boolean; shiftStatus?: ShiftStatus; shiftStartedAt?: number | null; shiftWorkedMs?: number; workPeriodStartedAt?: number | null; updatedAt?: number; avatarId?: string; workstation?: string };
type DashboardStats = { totalCount: number; helpingVolunteersCount: number; onShiftCount: number; onBreakCount: number };
const emptyStats: DashboardStats = { totalCount: 0, helpingVolunteersCount: 0, onShiftCount: 0, onBreakCount: 0 };
const statusColors: Record<VolunteerStatus, { background: string; text: string; dot: string }> = {
  Busy: { background: '#3B241D', text: '#FF8158', dot: OutdoorPalette.orange },
  Helping: { background: '#153326', text: OutdoorPalette.emerald, dot: OutdoorPalette.emerald },
  'No Task': { background: OutdoorPalette.shiftOffSurface, text: OutdoorPalette.secondaryText, dot: OutdoorPalette.mutedText },
};

function StatusBadge({ status }: { status: VolunteerStatus }) {
  const color = statusColors[status];
  return <View style={[styles.badge, { backgroundColor: color.background }]}><View style={[styles.badgeDot, { backgroundColor: color.dot }]} /><Text style={[styles.badgeText, { color: color.text }]}>{status}</Text></View>;
}

function getShiftStatus(volunteer: Volunteer): ShiftStatus {
  if (volunteer.shiftStatus === 'ON_SHIFT' || volunteer.shiftStatus === 'ON_BREAK' || volunteer.shiftStatus === 'OFF_SHIFT') return volunteer.shiftStatus;
  return volunteer.onShift === false ? 'OFF_SHIFT' : 'ON_SHIFT';
}

function getShiftStartedAt(volunteer: Volunteer, status: ShiftStatus) {
  if (status === 'OFF_SHIFT') return null;
  return typeof volunteer.shiftStartedAt === 'number' ? volunteer.shiftStartedAt : typeof volunteer.updatedAt === 'number' ? volunteer.updatedAt : null;
}

function formatShiftHours(volunteer: Volunteer, now: number) {
  const shiftStatus = getShiftStatus(volunteer);
  const startedAt = typeof volunteer.workPeriodStartedAt === 'number'
    ? volunteer.workPeriodStartedAt
    : shiftStatus === 'ON_SHIFT' ? getShiftStartedAt(volunteer, shiftStatus) : null;
  const workedMs = (typeof volunteer.shiftWorkedMs === 'number' ? volunteer.shiftWorkedMs : 0)
    + (shiftStatus === 'ON_SHIFT' && startedAt !== null ? Math.max(0, now - startedAt) : 0);
  if (workedMs === 0 && (shiftStatus === 'OFF_SHIFT' || startedAt === null)) return '—';
  const elapsedMinutes = Math.max(0, Math.floor(workedMs / 60_000));
  return `${Math.floor(elapsedMinutes / 60)}h ${String(elapsedMinutes % 60).padStart(2, '0')}m`;
}

export default function DashboardScreen() {
  const [userId, setUserId] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [volunteers, setVolunteers] = useState<Record<string, Volunteer>>({});
  const [ownRole, setOwnRole] = useState<Volunteer['role']>();
  const [viewAsRole, setViewAsRole] = useState<'manager' | 'volunteer' | null>(null);
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [statsError, setStatsError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savingShift, setSavingShift] = useState(false);
  const [search, setSearch] = useState('');
  const [availabilityOnly, setAvailabilityOnly] = useState(false);
  const [activeFirst, setActiveFirst] = useState(false);
  const [clockNow, setClockNow] = useState(getNowTimestamp());

  useEffect(() => onAuthStateChanged(auth, (user) => {
    setUserId(user?.uid ?? null);
    setOwnRole(undefined);
    setViewAsRole(null);
    setVolunteers({});
    setLoading(true);
    setAuthLoading(false);
  }), []);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    void get(ref(database, `volunteers/${userId}`)).then((snapshot) => {
      if (!active) return;
      const profile = snapshot.val() as Volunteer | null;
      setOwnRole(profile?.role === 'manager' || profile?.role === 'supervisor' ? profile.role : 'volunteer');
      setLoading(false);
      setError(null);
    }).catch((readError: unknown) => {
      if (!active) return;
      setError(readError instanceof Error ? readError.message : 'Could not load your role.');
      setLoading(false);
    });
    return () => { active = false; };
  }, [userId]);

  const hasManagerAccess = ownRole === 'manager' || ownRole === 'supervisor';
  const canManageRoster = hasManagerAccess && viewAsRole !== 'volunteer';

  useEffect(() => {
    if (!canManageRoster) return;
    const timer = setInterval(() => setClockNow(getNowTimestamp()), 60_000);
    return () => clearInterval(timer);
  }, [canManageRoster]);

  useEffect(() => {
    if (!userId || !hasManagerAccess) return;
    return onValue(ref(database, 'volunteers'), (snapshot) => {
      const rosterSnapshot = snapshot.exists() ? snapshot.val() as Record<string, Volunteer> : {};
      setVolunteers(rosterSnapshot);
      const validRoster = Object.entries(rosterSnapshot)
        .filter((entry): entry is [string, Volunteer] => !!entry[1] && typeof entry[1] === 'object' && entry[1].uid === entry[0]);
      const stats = {
        totalCount: validRoster.length,
        helpingVolunteersCount: validRoster.filter(([, volunteer]) => getShiftStatus(volunteer) === 'ON_SHIFT' && volunteer.status === 'Helping').length,
        onShiftCount: validRoster.filter(([, volunteer]) => getShiftStatus(volunteer) === 'ON_SHIFT').length,
        onBreakCount: validRoster.filter(([, volunteer]) => getShiftStatus(volunteer) === 'ON_BREAK').length,
      };
      void set(ref(database, 'stats'), stats).catch((writeError: unknown) => {
        setError(writeError instanceof Error ? writeError.message : 'Could not update team totals.');
      });
      setLoading(false);
      setError(null);
    }, (readError) => {
      setError(readError.message);
      setLoading(false);
    });
  }, [userId, hasManagerAccess]);

  useEffect(() => {
    if (!userId) return;
    return onValue(ref(database, 'stats'), (snapshot) => {
      setStats(snapshot.exists() ? { ...emptyStats, ...snapshot.val() } : null);
      setStatsError(null);
    }, (readError) => {
      setStatsError(readError.message);
    });
  }, [userId]);

  const rosterSource = canManageRoster ? volunteers : {};
  const roster = Object.entries(rosterSource)
    .filter((entry): entry is [string, Volunteer] => !!entry[1] && typeof entry[1] === 'object' && entry[1].uid === entry[0]);
  const entries = roster
    .filter(([, volunteer]) => {
      const query = search.trim().toLocaleLowerCase();
      const matchesSearch = !query || `${volunteer.name ?? ''} ${volunteer.workstation ?? ''}`.toLocaleLowerCase().includes(query);
      const matchesAvailability = !availabilityOnly || (getShiftStatus(volunteer) === 'ON_SHIFT' && volunteer.status === 'Helping');
      return matchesSearch && matchesAvailability;
    })
    .sort(([, left], [, right]) => activeFirst
      ? Number(getShiftStatus(right) === 'ON_SHIFT' && right.status === 'Helping') - Number(getShiftStatus(left) === 'ON_SHIFT' && left.status === 'Helping') || (left.name ?? '').localeCompare(right.name ?? '')
      : (left.name ?? '').localeCompare(right.name ?? ''));
  const helpingCount = stats?.helpingVolunteersCount;
  const onShiftCount = stats?.onShiftCount;
  const onBreakCount = roster.filter(([, volunteer]) => getShiftStatus(volunteer) === 'ON_BREAK').length;

  async function changeOwnShiftStatus(id: string, nextStatus: ShiftStatus) {
    if (!userId || id !== userId || savingShift) return;
    const currentVolunteer = volunteers[id];
    if (!currentVolunteer || getShiftStatus(currentVolunteer) === nextStatus) return;
    const previousVolunteer = volunteers[id];
    const now = getNowTimestamp();
    const currentWorkPeriodStartedAt = typeof currentVolunteer.workPeriodStartedAt === 'number'
      ? currentVolunteer.workPeriodStartedAt
      : getShiftStatus(currentVolunteer) === 'ON_SHIFT' ? getShiftStartedAt(currentVolunteer, getShiftStatus(currentVolunteer)) : null;
    const startingNewShift = getShiftStatus(currentVolunteer) === 'OFF_SHIFT' && nextStatus !== 'OFF_SHIFT';
    const shiftWorkedMs = startingNewShift
      ? 0
      : (currentVolunteer.shiftWorkedMs ?? 0) + (getShiftStatus(currentVolunteer) === 'ON_SHIFT' && currentWorkPeriodStartedAt !== null
        ? Math.max(0, now - currentWorkPeriodStartedAt)
        : 0);
    const shiftStartedAt = nextStatus === 'OFF_SHIFT'
      ? null
      : startingNewShift ? now : getShiftStartedAt(currentVolunteer, getShiftStatus(currentVolunteer)) ?? now;
    const nextFields = {
      shiftStatus: nextStatus,
      shiftStartedAt,
      shiftWorkedMs,
      workPeriodStartedAt: nextStatus === 'ON_SHIFT'
        ? getShiftStatus(currentVolunteer) === 'ON_SHIFT' ? currentVolunteer.workPeriodStartedAt ?? now : now
        : null,
      onShift: nextStatus !== 'OFF_SHIFT',
      ...((nextStatus === 'OFF_SHIFT' || nextStatus === 'ON_BREAK') ? { status: 'No Task' as const } : {}),
      ...(nextStatus === 'OFF_SHIFT' ? { workstation: 'Unassigned' } : {}),
    };
    setVolunteers((current) => ({ ...current, [id]: { ...current[id], ...nextFields } }));
    setSavingShift(true);
    try {
      await update(ref(database, `volunteers/${id}`), { ...nextFields, updatedAt: serverTimestamp() });
    } catch (writeError) {
      setVolunteers((current) => ({ ...current, [id]: previousVolunteer }));
      setError(writeError instanceof Error ? writeError.message : 'Could not update your shift status.');
    } finally {
      setSavingShift(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.headerRow}>
          <View style={styles.headerCopy}><Text style={styles.eyebrow}>VOLUNTEER NETWORK</Text><Text style={styles.title}>{canManageRoster ? 'Manager dashboard' : 'Team overview'}</Text></View>
        </View>
        <Text style={styles.subtitle}>{canManageRoster ? 'Live team activity and the full volunteer roster.' : 'Team totals update live while you focus on your shift.'}</Text>
        {userId ? <View style={styles.viewAsControl}>
          <Text style={styles.viewAsLabel}>View as</Text>
          <View style={styles.viewAsOptions}>
            <Pressable accessibilityRole="button" accessibilityLabel={hasManagerAccess ? 'View dashboard as manager' : 'Manager view requires manager access'} accessibilityState={{ selected: canManageRoster, disabled: !hasManagerAccess }} disabled={!hasManagerAccess} hitSlop={4} onPress={() => setViewAsRole('manager')} style={[styles.viewAsOption, canManageRoster && styles.viewAsOptionSelected, !hasManagerAccess && styles.viewAsOptionDisabled]}><Text style={[styles.viewAsText, canManageRoster && styles.viewAsTextSelected, !hasManagerAccess && styles.viewAsTextDisabled]}>Manager</Text></Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="View dashboard as volunteer" accessibilityState={{ selected: !canManageRoster }} hitSlop={4} onPress={() => setViewAsRole('volunteer')} style={[styles.viewAsOption, !canManageRoster && styles.viewAsOptionSelected]}><Text style={[styles.viewAsText, !canManageRoster && styles.viewAsTextSelected]}>Volunteer</Text></Pressable>
          </View>
        </View> : null}
        <View style={styles.statsGrid}>
          <View style={styles.statCard}><Text style={styles.statNumber}>{helpingCount ?? '—'}</Text><Text style={styles.summaryLabel}>total helping volunteers</Text></View>
          <View style={styles.statCard}><Text style={styles.statNumber}>{onShiftCount ?? '—'}</Text><Text style={styles.summaryLabel}>currently on-shift volunteers</Text></View>
          {canManageRoster ? <>
            <View style={styles.statCard}><Text style={styles.statNumber}>{roster.length}</Text><Text style={styles.summaryLabel}>total volunteers</Text></View>
            <View style={styles.statCard}><Text style={styles.statNumber}>{onBreakCount}</Text><Text style={styles.summaryLabel}>volunteers on break</Text></View>
          </> : null}
        </View>
        {!canManageRoster && !stats && !statsError ? (
          <View style={styles.messageCard}><Text style={styles.emptyTitle}>Team totals are not available yet</Text><Text style={styles.messageText}>Ask a manager or supervisor to open the updated dashboard while online. It will publish the latest team counts here.</Text></View>
        ) : null}
        {!canManageRoster && statsError ? (
          <View style={styles.messageCard}><Text style={styles.errorTitle}>Couldn’t load team totals</Text><Text style={styles.messageText}>{statsError}</Text></View>
        ) : null}
        {canManageRoster ? <View style={styles.supervisorBanner}><Text style={styles.supervisorBannerText}>{ownRole === 'manager' ? 'MANAGER' : 'SUPERVISOR'} VIEW</Text><Text style={styles.supervisorBannerHint}>You can see the full volunteer roster.</Text></View> : null}
        {canManageRoster ? <>
        <View style={styles.rosterTools}>
          <TextInput accessibilityLabel="Search volunteers" placeholder="Search name or workstation" placeholderTextColor={OutdoorPalette.mutedText} value={search} onChangeText={setSearch} style={styles.searchInput} returnKeyType="search" />
          <View style={styles.filterRow}>
            <Pressable accessibilityRole="button" accessibilityState={{ selected: availabilityOnly }} onPress={() => setAvailabilityOnly(!availabilityOnly)} style={[styles.filterChip, availabilityOnly && styles.filterChipSelected]}>
              <Text style={[styles.filterChipText, availabilityOnly && styles.filterChipTextSelected]}>{availabilityOnly ? '✓ Helping now' : 'Helping now'}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => setActiveFirst(!activeFirst)} style={styles.sortButton}>
              <Text style={styles.sortButtonText}>{activeFirst ? 'Sort: active first' : 'Sort: name'}</Text>
            </Pressable>
          </View>
        </View>
        <View style={styles.sectionHeader}><Text style={styles.sectionTitle}>{availabilityOnly ? 'Available volunteers' : 'All volunteers'}</Text><Text style={styles.countText}>{entries.length}</Text></View>
        </> : null}
        {authLoading || (userId && loading) ? (
          <View style={styles.messageCard}><ActivityIndicator color={OutdoorPalette.neon} /><Text style={styles.messageText}>Connecting to the live roster…</Text></View>
        ) : !userId ? (
          <View style={styles.messageCard}><Text style={styles.emptyTitle}>Sign in to view the roster</Text><Text style={styles.messageText}>Use the Volunteer tab to create an account or sign in.</Text></View>
        ) : error ? (
          <View style={styles.messageCard}><Text style={styles.errorTitle}>Couldn’t load volunteers</Text><Text style={styles.messageText}>{error}</Text></View>
        ) : !canManageRoster ? null : Object.keys(rosterSource).length > 0 && entries.length === 0 ? (
          <View style={styles.messageCard}><Text style={styles.emptyTitle}>No matches</Text><Text style={styles.messageText}>Try another name, workstation, or filter.</Text></View>
        ) : entries.length === 0 ? (
          <View style={styles.messageCard}><Text style={styles.emptyTitle}>No volunteer accounts yet</Text><Text style={styles.messageText}>Create a profile on the Volunteer tab to appear here.</Text></View>
        ) : (
          <View style={styles.listCard}>
            {entries.map(([id, volunteer], index) => {
              const status = volunteer.status && statusColors[volunteer.status] ? volunteer.status : 'No Task';
              const name = volunteer.name?.trim() || 'Volunteer';
              return <View key={id} style={[styles.volunteerRow, index > 0 && styles.rowDivider]}>
                <VolunteerAvatar avatarId={volunteer.avatarId} size={42} />
                <View style={styles.volunteerInfo}>
                  <Text style={styles.volunteerName}>{name}</Text>
                  <Text style={styles.volunteerMeta}>Station: {volunteer.workstation || 'Unassigned'}</Text>
                  <Text style={styles.volunteerMeta}>Hours worked this shift: {formatShiftHours(volunteer, clockNow)}</Text>
                </View>
                <View style={styles.volunteerBadges}>
                  <ShiftStatusDropdown status={getShiftStatus(volunteer)} startedAt={getShiftStartedAt(volunteer, getShiftStatus(volunteer))} editable={id === userId} onChange={(nextStatus) => changeOwnShiftStatus(id, nextStatus)} disabled={savingShift} />
                  <StatusBadge status={status} />
                </View>
              </View>;
            })}
          </View>
        )}
        <Text style={styles.footerNote}>Statuses update automatically as volunteers make changes.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: OutdoorPalette.asphalt },
  content: { paddingHorizontal: 22, paddingTop: 24, paddingBottom: 36, maxWidth: 720, width: '100%', alignSelf: 'center' },
  eyebrow: { color: OutdoorPalette.neon, fontSize: 11, fontWeight: '800', letterSpacing: 1.8, marginBottom: 10 },
  title: { color: OutdoorPalette.text, fontSize: 32, fontWeight: '800', letterSpacing: -1.1 },
  subtitle: { color: OutdoorPalette.secondaryText, fontSize: 15, marginTop: 8, marginBottom: 24 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  headerCopy: { flex: 1 },
  viewAsControl: { alignItems: 'flex-start', alignSelf: 'flex-start', gap: 6, marginTop: -12, marginBottom: 20 },
  viewAsLabel: { color: OutdoorPalette.mutedText, fontSize: 9, fontWeight: '800', letterSpacing: 1 },
  viewAsOptions: { flexDirection: 'row', padding: 4, borderWidth: 1, borderColor: OutdoorPalette.border, borderRadius: 16, backgroundColor: OutdoorPalette.charcoal },
  viewAsOption: { minWidth: 112, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12 },
  viewAsOptionSelected: { backgroundColor: OutdoorPalette.raised },
  viewAsOptionDisabled: { opacity: 0.5 },
  viewAsText: { color: OutdoorPalette.secondaryText, fontSize: 12, fontWeight: '700' },
  viewAsTextSelected: { color: OutdoorPalette.neon },
  viewAsTextDisabled: { color: OutdoorPalette.mutedText },
  summaryCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: OutdoorPalette.charcoal, borderWidth: 1, borderColor: OutdoorPalette.border, borderLeftColor: OutdoorPalette.neon, borderLeftWidth: 4, borderRadius: 22, padding: 20, marginBottom: 30 },
  summaryIcon: { width: 48, height: 48, borderRadius: 16, backgroundColor: OutdoorPalette.neon, alignItems: 'center', justifyContent: 'center', marginRight: 14 },
  summaryIconText: { color: OutdoorPalette.asphalt, fontSize: 26, fontWeight: '700' },
  summaryCopy: { flex: 1 },
  summaryNumber: { color: OutdoorPalette.neon, fontSize: 25, fontWeight: '800' },
  summaryLabel: { color: OutdoorPalette.secondaryText, fontSize: 12, marginTop: 2 },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 26 },
  statCard: { flex: 1, minHeight: 112, justifyContent: 'center', backgroundColor: OutdoorPalette.charcoal, borderWidth: 1, borderColor: OutdoorPalette.border, borderRadius: 20, padding: 18 },
  statNumber: { color: OutdoorPalette.neon, fontSize: 25, fontWeight: '800' },
  supervisorBanner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, backgroundColor: OutdoorPalette.raised, borderRadius: 14, padding: 13, marginBottom: 22 },
  supervisorBannerText: { color: OutdoorPalette.neon, fontSize: 10, fontWeight: '800', letterSpacing: 1.2 },
  supervisorBannerHint: { color: OutdoorPalette.secondaryText, fontSize: 11 },
  liveIndicator: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: OutdoorPalette.raised, borderRadius: 20, paddingHorizontal: 9, paddingVertical: 6 },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: OutdoorPalette.emerald },
  liveText: { color: OutdoorPalette.text, fontSize: 9, fontWeight: '800', letterSpacing: 1 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 9, marginBottom: 13 },
  rosterTools: { marginBottom: 20, gap: 10 },
  searchInput: { minHeight: 48, borderRadius: 14, borderWidth: 1, borderColor: OutdoorPalette.border, backgroundColor: OutdoorPalette.charcoal, color: OutdoorPalette.text, paddingHorizontal: 15, fontSize: 14 },
  filterRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  filterChip: { borderRadius: 18, borderWidth: 1, borderColor: OutdoorPalette.border, paddingHorizontal: 13, paddingVertical: 9, backgroundColor: OutdoorPalette.charcoal },
  filterChipSelected: { backgroundColor: '#153326', borderColor: OutdoorPalette.emerald },
  filterChipText: { color: OutdoorPalette.secondaryText, fontSize: 12, fontWeight: '700' },
  filterChipTextSelected: { color: OutdoorPalette.emerald },
  sortButton: { paddingVertical: 9, paddingHorizontal: 4 },
  sortButtonText: { color: OutdoorPalette.neon, fontSize: 12, fontWeight: '700' },
  sectionTitle: { color: OutdoorPalette.text, fontSize: 18, fontWeight: '700' },
  countText: { overflow: 'hidden', color: OutdoorPalette.asphalt, backgroundColor: OutdoorPalette.neon, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3, fontSize: 12, fontWeight: '800' },
  listCard: { backgroundColor: OutdoorPalette.charcoal, borderRadius: 20, paddingHorizontal: 16, borderWidth: 1, borderColor: OutdoorPalette.border },
  volunteerRow: { flexDirection: 'row', alignItems: 'center', minHeight: 76, gap: 12 },
  rowDivider: { borderTopWidth: 1, borderTopColor: OutdoorPalette.border },
  avatar: { width: 42, height: 42, borderRadius: 15, backgroundColor: '#E6F2EA', alignItems: 'center', justifyContent: 'center' },
  avatarEmoji: { fontSize: 21 },
  volunteerInfo: { flex: 1 },
  volunteerBadges: { alignItems: 'flex-end', gap: 6 },
  volunteerName: { color: OutdoorPalette.text, fontSize: 14, fontWeight: '700' },
  volunteerMeta: { color: OutdoorPalette.secondaryText, fontSize: 11, marginTop: 4 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 20, paddingHorizontal: 10, paddingVertical: 7 },
  badgePressed: { opacity: 0.76, transform: [{ scale: 0.97 }] },
  badgeDot: { height: 6, width: 6, borderRadius: 3 },
  badgeText: { fontSize: 11, fontWeight: '700' },
  messageCard: { minHeight: 110, backgroundColor: OutdoorPalette.charcoal, borderRadius: 20, padding: 22, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: OutdoorPalette.border, gap: 10 },
  messageText: { color: OutdoorPalette.secondaryText, fontSize: 13, textAlign: 'center', lineHeight: 19 },
  emptyTitle: { color: OutdoorPalette.text, fontSize: 15, fontWeight: '700' },
  errorTitle: { color: OutdoorPalette.orange, fontSize: 15, fontWeight: '700' },
  footerNote: { color: OutdoorPalette.mutedText, textAlign: 'center', fontSize: 11, lineHeight: 17, marginTop: 22 },
});
