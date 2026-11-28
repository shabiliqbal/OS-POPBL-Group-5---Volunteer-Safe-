/** Volunteer profile screen: handles account access, profile setup, shift state, and live status updates. */
import { useEffect, useState } from 'react';
import { createUserWithEmailAndPassword, onAuthStateChanged, signInWithEmailAndPassword, signOut, type User } from 'firebase/auth';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { auth } from '../../firebaseConfig';
import { AvatarPicker, VolunteerAvatar } from '../components/volunteer-avatar';
import { ShiftStatusDropdown } from '../components/shift-status-dropdown';
import { OutdoorPalette } from '../constants/theme';
import { getNowTimestamp, saveVolunteerProfile, updateVolunteerAvatar, updateVolunteerStatus, updateVolunteerWorkstation, watchVolunteerProfile, WORKSTATIONS, type VolunteerProfile, type VolunteerStatus, type ShiftStatus, type Workstation } from '../lib/volunteer-profile';
import type { AvatarId } from '../components/volunteer-avatar';

const statusOptions: { value: VolunteerStatus; detail: string; color: string; tint: string }[] = [
  { value: 'Busy', detail: 'I’m tied up right now', color: OutdoorPalette.orange, tint: '#3D2D12' },
  { value: 'Helping', detail: 'I’m ready to help', color: OutdoorPalette.emerald, tint: '#2A3C14' },
  { value: 'No Task', detail: 'I’m between tasks', color: OutdoorPalette.secondaryText, tint: OutdoorPalette.shiftOffSurface },
];

function friendlyAuthError(error: unknown) {
  const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
  if (code === 'auth/operation-not-allowed') return 'Email/password sign-in is not enabled in Firebase. Enable it under Authentication → Sign-in method.';
  if (code === 'auth/email-already-in-use') return 'That email already has an account. Choose Sign in instead.';
  if (code === 'auth/invalid-email') return 'Enter a valid email address.';
  if (code === 'auth/weak-password') return 'Choose a password with at least 6 characters.';
  if (code === 'auth/invalid-credential' || code === 'auth/user-not-found' || code === 'auth/wrong-password') return 'Email or password is incorrect.';
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export default function VolunteerScreen() {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [profile, setProfile] = useState<VolunteerProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [creatingAccount, setCreatingAccount] = useState(true);
  const [name, setName] = useState('');
  const [newAvatarId, setNewAvatarId] = useState<AvatarId>('sparkles');
  const [avatarPickerOpen, setAvatarPickerOpen] = useState(false);
  const [savingAvatar, setSavingAvatar] = useState(false);
  const [savingWorkstation, setSavingWorkstation] = useState(false);
  const [savingShift, setSavingShift] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [savingStatus, setSavingStatus] = useState<VolunteerStatus | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => onAuthStateChanged(auth, (currentUser) => {
    setUser(currentUser);
    setAuthLoading(false);
    setProfile(null);
    setProfileLoading(!!currentUser);
  }), []);

  useEffect(() => {
    if (!user) return;
    return watchVolunteerProfile(
      user.uid,
      (currentProfile) => { setProfile(currentProfile); setProfileLoading(false); },
      (readError) => { setMessage(readError.message); setProfileLoading(false); },
    );
  }, [user]);

  async function submitAccount() {
    setBusy(true);
    setMessage(null);
    try {
      if (!email.trim() || !password) throw new Error('Enter your email and password.');
      if (creatingAccount) await createUserWithEmailAndPassword(auth, email.trim(), password);
      else await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (error) {
      setMessage(friendlyAuthError(error));
    } finally {
      setBusy(false);
    }
  }

  async function submitProfile() {
    if (!user) return;
    const cleanName = name.trim();
    if (!cleanName) { setMessage('Enter your name to continue.'); return; }
    setBusy(true);
    setMessage(null);
    try {
      setProfile(await saveVolunteerProfile(user.uid, cleanName, newAvatarId, 'none'));
    } catch (error) {
      setMessage(friendlyAuthError(error));
    } finally {
      setBusy(false);
    }
  }

  async function updateStatus(nextStatus: VolunteerStatus) {
    if (!profile || profile.shiftStatus !== 'ON_SHIFT' || savingShift) return;
    setProfile({ ...profile, status: nextStatus });
    setSavingStatus(nextStatus);
    setMessage(null);
    try {
      await updateVolunteerStatus(profile.uid, profile.role, profile.name, profile.avatarId, profile.accessoryId, nextStatus, profile.workstation, profile.shiftStatus, profile.shiftStartedAt, profile.shiftWorkedMs, profile.workPeriodStartedAt);
    } catch (error) {
      setMessage(friendlyAuthError(error));
    } finally {
      setSavingStatus(null);
    }
  }

  async function updateShiftState(nextShiftStatus: ShiftStatus) {
    if (!profile || profile.shiftStatus === nextShiftStatus || savingShift) return;
    const previousProfile = profile;
    const now = getNowTimestamp();
    const startingNewShift = profile.shiftStatus === 'OFF_SHIFT' && nextShiftStatus !== 'OFF_SHIFT';
    const shiftWorkedMs = startingNewShift
      ? 0
      : profile.shiftWorkedMs + (profile.shiftStatus === 'ON_SHIFT' && profile.workPeriodStartedAt !== null ? Math.max(0, now - profile.workPeriodStartedAt) : 0);
    const shiftStartedAt = nextShiftStatus === 'OFF_SHIFT'
      ? null
      : startingNewShift ? now : profile.shiftStartedAt ?? now;
    const nextProfile = {
      ...profile,
      shiftStatus: nextShiftStatus,
      shiftStartedAt,
      shiftWorkedMs,
      workPeriodStartedAt: nextShiftStatus === 'ON_SHIFT'
        ? profile.shiftStatus === 'ON_SHIFT' ? profile.workPeriodStartedAt ?? now : now
        : null,
      onShift: nextShiftStatus !== 'OFF_SHIFT',
      ...(nextShiftStatus === 'OFF_SHIFT' || nextShiftStatus === 'ON_BREAK'
        ? { status: 'No Task' as const }
        : {}),
      ...(nextShiftStatus === 'OFF_SHIFT' ? { workstation: 'Unassigned' as const } : {}),
    };
    setProfile(nextProfile);
    setSavingShift(true);
    setMessage(null);
    try {
      await updateVolunteerStatus(nextProfile.uid, nextProfile.role, nextProfile.name, nextProfile.avatarId, nextProfile.accessoryId, nextProfile.status, nextProfile.workstation, nextProfile.shiftStatus, nextProfile.shiftStartedAt, nextProfile.shiftWorkedMs, nextProfile.workPeriodStartedAt);
    } catch (error) {
      setProfile(previousProfile);
      setMessage(friendlyAuthError(error));
    } finally {
      setSavingShift(false);
    }
  }

  async function changeAvatar(avatarId: AvatarId) {
    if (!profile) return;
    if (avatarId === profile.avatarId) return;
    const previousProfile = profile;
    setProfile({ ...profile, avatarId });
    setSavingAvatar(true);
    setMessage(null);
    try {
      await updateVolunteerAvatar(profile.uid, profile.role, profile.name, avatarId, profile.accessoryId, profile.status, profile.workstation, profile.shiftStatus, profile.shiftStartedAt, profile.shiftWorkedMs, profile.workPeriodStartedAt);
    } catch (error) {
      setProfile(previousProfile);
      setMessage(friendlyAuthError(error));
    } finally {
      setSavingAvatar(false);
    }
  }
  async function changeWorkstation(workstation: Workstation) {
    if (!profile || !profile.onShift || savingShift || workstation === profile.workstation) return;
    const previousProfile = profile;
    setProfile({ ...profile, workstation });
    setSavingWorkstation(true);
    setMessage(null);
    try {
      await updateVolunteerWorkstation(profile.uid, profile.role, profile.name, profile.avatarId, profile.accessoryId, profile.status, workstation, profile.shiftStatus, profile.shiftStartedAt, profile.shiftWorkedMs, profile.workPeriodStartedAt);
    } catch (error) {
      setProfile(previousProfile);
      setMessage(friendlyAuthError(error));
    } finally {
      setSavingWorkstation(false);
    }
  }
  async function leaveAccount() {
    setMessage(null);
    try { await signOut(auth); }
    catch (error) { setMessage(friendlyAuthError(error)); }
  }

  if (authLoading || (user && profileLoading)) {
    return <SafeAreaView style={styles.safeArea}><View style={styles.loading}><ActivityIndicator color={OutdoorPalette.neon} /><Text style={styles.syncText}>Loading your account…</Text></View></SafeAreaView>;
  }

  if (!user) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.loginBrand}>
            <View style={styles.loginBrandMark}><Image source={require('../../public/runner-bg.jpg')} style={styles.brandLogo} /></View>
            <Text style={styles.loginBrandName}>VOLUNTEER SAFE</Text>
          </View>
          <View style={styles.loginIntro}>
            <Text style={styles.eyebrow}>YOUR TEAM, IN SYNC</Text>
            <Text style={styles.title}>{creatingAccount ? 'Good things start\nwith showing up.' : 'Welcome\nback.'}</Text>
            <Text style={styles.subtitle}>{creatingAccount ? 'Join your volunteer crew and make every helping hand count.' : 'Your crew is counting on you. Sign in to check in.'}</Text>
          </View>
          <View style={styles.setupCard}>
            <View style={styles.authSwitch}>
              <Pressable accessibilityRole="button" accessibilityState={{ selected: creatingAccount }} onPress={() => { setCreatingAccount(true); setMessage(null); }} style={[styles.authSwitchButton, creatingAccount && styles.authSwitchSelected]}><Text style={[styles.authSwitchText, creatingAccount && styles.authSwitchTextSelected]}>Create account</Text></Pressable>
              <Pressable accessibilityRole="button" accessibilityState={{ selected: !creatingAccount }} onPress={() => { setCreatingAccount(false); setMessage(null); }} style={[styles.authSwitchButton, !creatingAccount && styles.authSwitchSelected]}><Text style={[styles.authSwitchText, !creatingAccount && styles.authSwitchTextSelected]}>Sign in</Text></Pressable>
            </View>
            <Text style={styles.inputLabel}>EMAIL ADDRESS</Text>
            <TextInput accessibilityLabel="Email" autoCapitalize="none" autoComplete="email" keyboardType="email-address" onChangeText={(value) => { setEmail(value); setMessage(null); }} placeholder="you@example.com" placeholderTextColor="#77818D" style={styles.nameInput} value={email} />
            <Text style={[styles.inputLabel, styles.secondLabel]}>PASSWORD</Text>
            <TextInput accessibilityLabel="Password" autoCapitalize="none" autoComplete={creatingAccount ? 'new-password' : 'current-password'} onChangeText={(value) => { setPassword(value); setMessage(null); }} onSubmitEditing={submitAccount} placeholder={creatingAccount ? 'At least 6 characters' : 'Enter your password'} placeholderTextColor="#77818D" secureTextEntry style={styles.nameInput} value={password} />
            <Pressable accessibilityRole="button" disabled={busy} onPress={submitAccount} style={({ pressed }) => [styles.continueButton, pressed && styles.pressed, busy && styles.disabledButton]}>
              {busy ? <ActivityIndicator color={OutdoorPalette.asphalt} /> : <Text style={styles.continueButtonText}>{creatingAccount ? 'Create account' : 'Sign in'}</Text>}
            </Pressable>
            <Text style={styles.secureNote}><Text style={styles.secureDot}>●</Text> Your account keeps your team connected</Text>
          </View>
          {message ? <Text accessibilityRole="alert" style={styles.errorMessage}>{message}</Text> : null}
        </ScrollView>
      </SafeAreaView>
    );
  }

  if (!profile) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.eyebrow}>ACCOUNT READY</Text>
          <Text style={styles.title}>What should the team call you?</Text>
          <Text style={styles.subtitle}>This name appears beside your status on the live dashboard.</Text>
          <View style={styles.setupCard}>
            <Text style={styles.inputLabel}>Your name</Text>
            <TextInput accessibilityLabel="Your name" autoCapitalize="words" maxLength={40} onChangeText={(value) => { setName(value); setMessage(null); }} onSubmitEditing={submitProfile} placeholder="e.g. Alex" placeholderTextColor="#9AA59E" returnKeyType="done" style={styles.nameInput} value={name} />
            <Text style={[styles.inputLabel, styles.avatarSectionTitle]}>Choose your character</Text>
            <AvatarPicker selected={newAvatarId} onSelect={setNewAvatarId} />
            <Pressable accessibilityRole="button" disabled={busy} onPress={submitProfile} style={({ pressed }) => [styles.continueButton, pressed && styles.pressed, busy && styles.disabledButton]}>
              {busy ? <ActivityIndicator color={OutdoorPalette.asphalt} /> : <Text style={styles.continueButtonText}>Save my profile</Text>}
            </Pressable>
          </View>
          <Pressable onPress={leaveAccount} style={styles.switchMode}><Text style={styles.switchModeText}>Sign out</Text></Pressable>
          {message ? <Text accessibilityRole="alert" style={styles.errorMessage}>{message}</Text> : null}
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.topRow}>
          <View style={styles.profileBrand}>
            <View style={styles.profileBrandMark}><Image source={require('../../public/runner-bg.jpg')} style={styles.brandLogo} /></View>
            <Text style={styles.profileBrandName}>VOLUNTEER SAFE<Text style={styles.profileBrandSub}> / PROFILE</Text></Text>
          </View>
          <Pressable onPress={leaveAccount} accessibilityRole="button" style={styles.signOutButton}><Text style={styles.signOutText}>Sign out</Text></Pressable>
        </View>
        <View style={styles.profileIntro}><Text style={styles.eyebrow}>YOUR GAME DAY ACCOUNT</Text><Text style={styles.title}>PROFILE CHECK-IN</Text></View>
        <Text style={styles.subtitle}>Keep your station and availability up to date.</Text>
        <View style={styles.profileCard}>
          <VolunteerAvatar avatarId={profile.avatarId} size={52} />
          <View style={styles.profileCopy}><Text style={styles.profileName}>{profile.name}</Text><Text style={styles.profileCaption}>{user.email}</Text></View>
          <ShiftStatusDropdown status={profile.shiftStatus} startedAt={profile.shiftStartedAt} onChange={updateShiftState} disabled={savingShift} />
        </View>
        <View style={styles.avatarControls}>
          <View style={styles.avatarControlCopy}>
            <Text style={styles.avatarControlTitle}>YOUR AVATAR</Text>
            <Text style={styles.avatarControlHint}>Choose the portrait that feels like you.</Text>
          </View>
          <Pressable accessibilityRole="button" onPress={() => setAvatarPickerOpen(!avatarPickerOpen)} style={styles.changeAvatarButton}>
            <Text style={styles.changeAvatarText}>{avatarPickerOpen ? 'Close' : 'Change'}</Text>
          </Pressable>
        </View>
        {avatarPickerOpen ? (
          <View style={styles.avatarPickerCard}>
            <AvatarPicker selected={profile.avatarId} onSelect={changeAvatar} />
            {savingAvatar ? <View style={styles.avatarSaving}><ActivityIndicator size="small" color={OutdoorPalette.neon} /><Text style={styles.syncText}>Saving avatar…</Text></View> : null}
          </View>
        ) : null}
        <View style={styles.workstationHeading}>
          <View style={styles.workstationHeadingCopy}>
            <Text style={styles.sectionTitle}>YOUR STATION</Text>
            <Text style={styles.sectionSubtitle}>{profile.onShift ? 'Choose where you are helping today.' : 'Go on shift to choose a workstation.'}</Text>
          </View>
          {savingWorkstation ? <ActivityIndicator size="small" color={OutdoorPalette.neon} /> : null}
        </View>
        <View style={styles.workstationGrid}>
          {WORKSTATIONS.map((workstation) => {
            const selected = profile.workstation === workstation;
            return (
              <Pressable key={workstation} accessibilityRole="button" accessibilityLabel={`${workstation}${selected ? ', selected' : ''}`} accessibilityState={{ selected, disabled: !profile.onShift || savingShift }} disabled={!profile.onShift || savingShift} onPress={() => changeWorkstation(workstation)} style={({ pressed }) => [styles.workstationOption, selected && styles.workstationSelected, (!profile.onShift || savingShift) && styles.disabledOption, pressed && styles.pressed]}>
                <Text style={[styles.workstationText, selected && styles.workstationSelectedText]}>{workstation}</Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={styles.sectionTitle}>SET YOUR STATUS</Text>
        <Text style={styles.sectionSubtitle}>{profile.shiftStatus === 'ON_SHIFT' ? 'Your choice appears on the live team dashboard.' : profile.shiftStatus === 'ON_BREAK' ? 'Resume your shift to update your availability.' : 'Go on shift to update your availability.'}</Text>
        <View style={styles.options}>
          {statusOptions.map((option) => {
            const selected = profile.status === option.value;
            const saving = savingStatus === option.value;
            const disabled = profile.shiftStatus !== 'ON_SHIFT' || savingShift || savingStatus !== null;
            return (
              <Pressable key={option.value} accessibilityRole="button" accessibilityLabel={`${option.value}${selected ? ', selected' : ''}`} accessibilityState={{ selected, disabled }} disabled={disabled} onPress={() => updateStatus(option.value)} style={({ pressed }) => [styles.option, selected && { borderColor: option.color, backgroundColor: option.tint }, disabled && styles.disabledOption, pressed && styles.pressed]}>
                <View style={[styles.optionIcon, { backgroundColor: option.tint }]}><View style={[styles.optionDot, { backgroundColor: option.color }]} /></View>
                <View style={styles.optionCopy}><Text style={styles.optionTitle}>{option.value}</Text><Text style={styles.optionDetail}>{option.detail}</Text></View>
                {saving ? <ActivityIndicator color={option.color} /> : selected ? <View style={[styles.selectedMark, { backgroundColor: option.color }]}><Text style={styles.check}>✓</Text></View> : <View style={styles.radio} />}
              </Pressable>
            );
          })}
        </View>
        {savingStatus ? <View style={styles.syncMessage}><ActivityIndicator size="small" color={OutdoorPalette.neon} /><Text style={styles.syncText}>Saving your status…</Text></View> : <View style={styles.syncMessage}><View style={styles.syncDot} /><Text style={styles.syncText}>Your status syncs with the team instantly.</Text></View>}
        {message ? <Text accessibilityRole="alert" style={styles.errorMessage}>{message}</Text> : null}
        <View style={styles.tipCard}><Text style={styles.tipIcon}>✦</Text><View style={styles.tipCopy}><Text style={styles.tipTitle}>A little update goes a long way</Text><Text style={styles.tipBody}>Keep your status current so coordinators can match tasks with available hands.</Text></View></View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: OutdoorPalette.asphalt },
  content: { paddingHorizontal: 22, paddingTop: 24, paddingBottom: 36, maxWidth: 720, width: '100%', alignSelf: 'center' },
  loginBrand: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 42 },
  loginBrandMark: { width: 34, height: 34, borderRadius: 12, backgroundColor: OutdoorPalette.asphalt, overflow: 'hidden' },
  brandLogo: { width: '100%', height: '100%' },
  loginBrandName: { color: OutdoorPalette.text, fontSize: 13, fontWeight: '900', letterSpacing: 2 },
  loginIntro: { marginBottom: 24 },
  authSwitch: { flexDirection: 'row', padding: 4, backgroundColor: OutdoorPalette.asphalt, borderRadius: 14, marginBottom: 24 },
  authSwitchButton: { flex: 1, minHeight: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 11 },
  authSwitchSelected: { backgroundColor: OutdoorPalette.raised },
  authSwitchText: { color: OutdoorPalette.mutedText, fontSize: 12, fontWeight: '700' },
  authSwitchTextSelected: { color: OutdoorPalette.text },
  secureNote: { color: OutdoorPalette.mutedText, fontSize: 11, textAlign: 'center', marginTop: 16 },
  secureDot: { color: OutdoorPalette.emerald, fontSize: 9 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  topCopy: { flex: 1 },
  profileBrand: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 9 },
  profileBrandMark: { width: 30, height: 30, borderRadius: 10, backgroundColor: OutdoorPalette.asphalt, overflow: 'hidden' },
  profileBrandName: { color: OutdoorPalette.text, fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  profileBrandSub: { color: OutdoorPalette.secondaryText, fontSize: 8, fontWeight: '700' },
  profileIntro: { marginTop: 26, marginBottom: 3 },
  eyebrow: { color: OutdoorPalette.neon, fontSize: 11, fontWeight: '800', letterSpacing: 1.8, marginBottom: 10 },
  title: { color: OutdoorPalette.text, fontSize: 30, fontWeight: '900', letterSpacing: -0.6, lineHeight: 36 },
  subtitle: { color: OutdoorPalette.secondaryText, fontSize: 15, marginTop: 8, marginBottom: 25 },
  setupCard: { backgroundColor: OutdoorPalette.charcoal, borderRadius: 20, borderWidth: 1, borderColor: OutdoorPalette.border, padding: 18 },
  inputLabel: { color: OutdoorPalette.text, fontSize: 12, fontWeight: '700', marginBottom: 8 },
  secondLabel: { marginTop: 14 },
  nameInput: { borderWidth: 1, borderColor: OutdoorPalette.border, borderRadius: 13, paddingHorizontal: 14, paddingVertical: 13, color: OutdoorPalette.text, fontSize: 15, backgroundColor: OutdoorPalette.raised },
  continueButton: { minHeight: 48, marginTop: 14, borderRadius: 14, backgroundColor: OutdoorPalette.neon, alignItems: 'center', justifyContent: 'center' },
  continueButtonText: { color: OutdoorPalette.asphalt, fontSize: 14, fontWeight: '800' },
  disabledButton: { opacity: 0.65 },
  switchMode: { alignSelf: 'center', padding: 14, marginTop: 6 },
  switchModeText: { color: OutdoorPalette.neon, fontSize: 12, fontWeight: '700' },
  signOutButton: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, backgroundColor: OutdoorPalette.raised },
  signOutText: { color: OutdoorPalette.neon, fontSize: 11, fontWeight: '700' },
  profileCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: OutdoorPalette.charcoal, borderRadius: 20, padding: 16, borderWidth: 1, borderColor: OutdoorPalette.border, marginBottom: 30 },
  avatar: { width: 48, height: 48, borderRadius: 17, backgroundColor: OutdoorPalette.raised, alignItems: 'center', justifyContent: 'center' },
  avatarEmoji: { fontSize: 25 },
  avatarSectionTitle: { marginTop: 18 },
  avatarControls: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  avatarControlCopy: { flex: 1 },
  avatarControlTitle: { color: OutdoorPalette.text, fontSize: 13, fontWeight: '700' },
  avatarControlHint: { color: OutdoorPalette.secondaryText, fontSize: 11, marginTop: 3 },
  changeAvatarButton: { backgroundColor: OutdoorPalette.raised, borderRadius: 12, paddingHorizontal: 13, paddingVertical: 8 },
  changeAvatarText: { color: OutdoorPalette.neon, fontSize: 11, fontWeight: '700' },
  avatarPickerCard: { backgroundColor: OutdoorPalette.charcoal, borderWidth: 1, borderColor: OutdoorPalette.border, borderRadius: 18, padding: 12, marginBottom: 22 },
  workstationHeading: { flexDirection: 'row', alignItems: 'center', marginBottom: 13 },
  workstationHeadingCopy: { flex: 1 },
  workstationGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 24 },
  workstationOption: { minHeight: 40, paddingHorizontal: 12, paddingVertical: 9, borderWidth: 1, borderColor: OutdoorPalette.border, borderRadius: 13, backgroundColor: OutdoorPalette.charcoal, justifyContent: 'center' },
  disabledOption: { opacity: 0.55 },
  workstationSelected: { backgroundColor: OutdoorPalette.neon, borderColor: OutdoorPalette.neon },
  workstationText: { color: OutdoorPalette.secondaryText, fontSize: 11, fontWeight: '700' },
  workstationSelectedText: { color: OutdoorPalette.asphalt },
  avatarSaving: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, marginTop: 10 },  profileCopy: { flex: 1, marginLeft: 13 },
  profileName: { color: OutdoorPalette.text, fontSize: 15, fontWeight: '700' },
  profileCaption: { color: OutdoorPalette.mutedText, fontSize: 12, marginTop: 4 },
  sectionTitle: { color: OutdoorPalette.text, fontSize: 18, fontWeight: '700' },
  sectionSubtitle: { color: OutdoorPalette.secondaryText, fontSize: 12, marginTop: 5, marginBottom: 14 },
  options: { gap: 10 },
  option: { flexDirection: 'row', alignItems: 'center', minHeight: 78, backgroundColor: OutdoorPalette.charcoal, borderRadius: 18, borderWidth: 1.5, borderColor: OutdoorPalette.border, paddingHorizontal: 14, gap: 12 },
  pressed: { opacity: 0.82, transform: [{ scale: 0.99 }] },
  optionIcon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  optionDot: { height: 12, width: 12, borderRadius: 6 },
  optionCopy: { flex: 1 },
  optionTitle: { color: OutdoorPalette.text, fontSize: 14, fontWeight: '700' },
  optionDetail: { color: OutdoorPalette.secondaryText, fontSize: 11, marginTop: 4 },
  selectedMark: { height: 22, width: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  check: { color: OutdoorPalette.asphalt, fontSize: 13, fontWeight: '900', lineHeight: 16 },
  radio: { height: 20, width: 20, borderRadius: 10, borderWidth: 1.5, borderColor: OutdoorPalette.mutedText },
  syncMessage: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 18 },
  syncDot: { height: 7, width: 7, borderRadius: 4, backgroundColor: OutdoorPalette.emerald },
  syncText: { color: OutdoorPalette.secondaryText, fontSize: 11 },
  errorMessage: { color: OutdoorPalette.orange, fontSize: 12, lineHeight: 18, marginTop: 10, textAlign: 'center' },
  tipCard: { flexDirection: 'row', gap: 12, backgroundColor: OutdoorPalette.charcoal, borderWidth: 1, borderColor: OutdoorPalette.border, borderRadius: 17, padding: 16, marginTop: 28 },
  tipIcon: { color: OutdoorPalette.neon, fontSize: 19, fontWeight: '800' },
  tipCopy: { flex: 1 },
  tipTitle: { color: OutdoorPalette.neon, fontSize: 12, fontWeight: '700' },
  tipBody: { color: OutdoorPalette.secondaryText, fontSize: 11, lineHeight: 17, marginTop: 5 },
});
