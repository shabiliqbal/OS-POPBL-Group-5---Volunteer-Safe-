/** Volunteer profile screen: handles account access, profile setup, shift state, and live status updates. */
import { useEffect, useState } from 'react';
import { createUserWithEmailAndPassword, onAuthStateChanged, signInWithEmailAndPassword, signOut, type User } from 'firebase/auth';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { auth } from '../../firebaseConfig';
import { AvatarPicker, VolunteerAvatar, type AvatarId } from '../components/volunteer-avatar';
import { ShiftStatusDropdown } from '../components/shift-status-dropdown';
import { OutdoorPalette } from '../constants/theme';
import {
  getNowTimestamp,
  saveVolunteerProfile,
  updateVolunteerAvatar,
  updateVolunteerStatus,
  updateVolunteerWorkstation,
  watchVolunteerProfile,
  WORKSTATIONS,
  type VolunteerProfile,
  type VolunteerStatus,
  type ShiftStatus,
  type Workstation,
} from '../lib/volunteer-profile';

// Volunteer availability options with matching accent and background tint colors
// The three availability cards match on phone and desktop; break and off-shift
// choices use the existing shift lifecycle so timers and station rules stay in sync.
const statusOptions: { label: string; value?: VolunteerStatus; shiftStatus?: ShiftStatus; detail: string; color: string; tint: string }[] = [
  { label: 'Helping', value: 'Helping', detail: 'Ready and available for assignments', color: OutdoorPalette.emerald, tint: '#2A3C14' },
  { label: 'On Break', shiftStatus: 'ON_BREAK', detail: 'Taking a quick rest', color: OutdoorPalette.amber, tint: '#3D2D12' },
  { label: 'Off Shift', shiftStatus: 'OFF_SHIFT', detail: 'Shift ended / not active', color: OutdoorPalette.secondaryText, tint: OutdoorPalette.shiftOffSurface },
];

// Translate Firebase Auth and database error codes into clear user-facing messages
function friendlyAuthError(error: unknown) {
  const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
  if (code === 'auth/operation-not-allowed') return 'Email/password sign-in is not enabled in Firebase. Enable it under Authentication → Sign-in method.';
  if (code === 'auth/email-already-in-use') return 'That email already has an account. Choose Sign in instead.';
  if (code === 'auth/invalid-email') return 'Enter a valid email address.';
  if (code === 'auth/weak-password') return 'Choose a password with at least 6 characters.';
  if (code === 'auth/invalid-credential' || code === 'auth/user-not-found' || code === 'auth/wrong-password') return 'Email or password is incorrect.';
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

// Profile creation is separate from Firebase Auth account creation, so explain a denied profile write clearly.
function friendlyProfileSaveError(error: unknown) {
  const code = error && typeof error === 'object' && 'code' in error ? String(error.code).toLowerCase() : '';
  const message = error instanceof Error ? error.message.toLowerCase() : '';
  if (code.includes('permission_denied') || code.includes('permission-denied') || message.includes('permission denied')) {
    return 'Your account was created, but Firebase blocked saving your volunteer profile. The Realtime Database rules for this project need to be published, then you can retry Start Shift with this account.';
  }
  return friendlyAuthError(error);
}

export default function VolunteerScreen() {
  const { width } = useWindowDimensions();
  const desktopLayout = width >= 900;
  // Authentication and volunteer profile state
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [profile, setProfile] = useState<VolunteerProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);

  // Sign-in / sign-up form state
  const [creatingAccount, setCreatingAccount] = useState(true);
  const [name, setName] = useState('');
  const [newAvatarId, setNewAvatarId] = useState<AvatarId>('sparkles');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // UI toggles and async saving flags
  const [avatarPickerOpen, setAvatarPickerOpen] = useState(false);
  const [savingAvatar, setSavingAvatar] = useState(false);
  const [savingWorkstation, setSavingWorkstation] = useState(false);
  const [savingShift, setSavingShift] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [savingStatus, setSavingStatus] = useState<VolunteerStatus | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // Listen to Firebase Auth session changes and reset profile state when switching users
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthLoading(false);
      setProfile(null);
      setProfileLoading(!!currentUser);
    });
    return unsubscribe;
  }, []);

  // Subscribe to live profile updates once a user is authenticated
  useEffect(() => {
    if (!user) return;
    return watchVolunteerProfile(
      user.uid,
      (currentProfile) => {
        setProfile(currentProfile);
        setProfileLoading(false);
      },
      (readError) => {
        setMessage(friendlyAuthError(readError));
        setProfileLoading(false);
      },
    );
  }, [user]);

  // Create a new account or sign in with email and password
  async function submitAccount() {
    setIsSubmitting(true);
    setMessage(null);
    try {
      if (!email.trim() || !password) throw new Error('Enter your email and password.');
      if (creatingAccount) await createUserWithEmailAndPassword(auth, email.trim(), password);
      else await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (error) {
      setMessage(friendlyAuthError(error));
    } finally {
      setIsSubmitting(false);
    }
  }

  // Save initial volunteer profile (name and chosen avatar) after account creation/sign-in
  async function submitProfile() {
    if (!user) return;
    const cleanName = name.trim();
    if (!cleanName) {
      setMessage('Enter your name to continue.');
      return;
    }
    setIsSubmitting(true);
    setMessage(null);
    try {
      setProfile(await saveVolunteerProfile(user.uid, cleanName, newAvatarId, 'none'));
    } catch (error) {
      setMessage(friendlyProfileSaveError(error));
    } finally {
      setIsSubmitting(false);
    }
  }

  // Update task availability status while on shift
  async function updateStatus(nextStatus: VolunteerStatus) {
    if (!profile || profile.shiftStatus !== 'ON_SHIFT' || savingShift) return;
    const previousProfile = profile;
    setProfile({ ...profile, status: nextStatus });
    setSavingStatus(nextStatus);
    setMessage(null);
    try {
      await updateVolunteerStatus(
        profile.uid,
        profile.role,
        profile.name,
        profile.avatarId,
        profile.accessoryId,
        nextStatus,
        profile.workstation,
        profile.shiftStatus,
        profile.shiftStartedAt,
        profile.shiftWorkedMs,
        profile.workPeriodStartedAt,
      );
    } catch (error) {
      setProfile(previousProfile);
      setMessage(friendlyAuthError(error));
    } finally {
      setSavingStatus(null);
    }
  }

  // Transition shift state (ON_SHIFT, ON_BREAK, OFF_SHIFT), accumulating worked ms and resetting station/task when off shift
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
    const nextProfile: VolunteerProfile = {
      ...profile,
      shiftStatus: nextShiftStatus,
      shiftStartedAt,
      shiftWorkedMs,
      workPeriodStartedAt: nextShiftStatus === 'ON_SHIFT'
        ? profile.shiftStatus === 'ON_SHIFT' ? profile.workPeriodStartedAt ?? now : now
        : null,
      onShift: nextShiftStatus !== 'OFF_SHIFT',
      ...(nextShiftStatus === 'OFF_SHIFT' || nextShiftStatus === 'ON_BREAK'
        ? { status: 'Standby' as const }
        : {}),
      ...(nextShiftStatus === 'OFF_SHIFT' ? { workstation: 'Unassigned' as const } : {}),
    };
    setProfile(nextProfile);
    setSavingShift(true);
    setMessage(null);
    try {
      await updateVolunteerStatus(
        nextProfile.uid,
        nextProfile.role,
        nextProfile.name,
        nextProfile.avatarId,
        nextProfile.accessoryId,
        nextProfile.status,
        nextProfile.workstation,
        nextProfile.shiftStatus,
        nextProfile.shiftStartedAt,
        nextProfile.shiftWorkedMs,
        nextProfile.workPeriodStartedAt,
      );
    } catch (error) {
      setProfile(previousProfile);
      setMessage(friendlyAuthError(error));
    } finally {
      setSavingShift(false);
    }
  }

  // Update the volunteer's selected avatar portrait
  async function handleSelectAvatar(nextAvatarId: AvatarId) {
    if (!profile || nextAvatarId === profile.avatarId || savingAvatar) return;
    const previousProfile = profile;
    setProfile({ ...profile, avatarId: nextAvatarId });
    setSavingAvatar(true);
    setMessage(null);
    try {
      await updateVolunteerAvatar(
        profile.uid,
        profile.role,
        profile.name,
        nextAvatarId,
        profile.accessoryId,
        profile.status,
        profile.workstation,
        profile.shiftStatus,
        profile.shiftStartedAt,
        profile.shiftWorkedMs,
        profile.workPeriodStartedAt,
      );
    } catch (error) {
      setProfile(previousProfile);
      setMessage(friendlyAuthError(error));
    } finally {
      setSavingAvatar(false);
    }
  }

  // Update assigned workstation while active on shift
  async function handleSelectWorkstation(nextWorkstation: Workstation) {
    if (!profile || profile.shiftStatus !== 'ON_SHIFT' || nextWorkstation === profile.workstation || savingWorkstation) return;
    const previousProfile = profile;
    setProfile({ ...profile, workstation: nextWorkstation });
    setSavingWorkstation(true);
    setMessage(null);
    try {
      await updateVolunteerWorkstation(
        profile.uid,
        profile.role,
        profile.name,
        profile.avatarId,
        profile.accessoryId,
        profile.status,
        nextWorkstation,
        profile.shiftStatus,
        profile.shiftStartedAt,
        profile.shiftWorkedMs,
        profile.workPeriodStartedAt,
      );
    } catch (error) {
      setProfile(previousProfile);
      setMessage(friendlyAuthError(error));
    } finally {
      setSavingWorkstation(false);
    }
  }

  // Sign out of Firebase Auth and reset local UI state
  async function handleSignOut() {
    setIsSubmitting(true);
    setMessage(null);
    try {
      await signOut(auth);
      setProfile(null);
      setAvatarPickerOpen(false);
    } catch (error) {
      setMessage(friendlyAuthError(error));
    } finally {
      setIsSubmitting(false);
    }
  }

  const canAssignWorkstation = profile?.shiftStatus === 'ON_SHIFT';
  const canUpdateTask = profile?.shiftStatus === 'ON_SHIFT';

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={[styles.container, desktopLayout && styles.containerDesktop]}>
          <View style={[styles.banner, desktopLayout && styles.bannerDesktop]}>
          <Image source={require('../../assets/images/splash-icon.png')} style={styles.bannerLogo} resizeMode="contain" />
          <View style={styles.bannerCopy}>
            <Text style={styles.eyebrow}>VOLUNTEER SAFE</Text>
            <Text style={styles.title}>Volunteer Check-In</Text>
          </View>
        </View>

        {message ? (
          <View style={styles.messageBox}>
            <Text style={styles.messageText}>{message}</Text>
          </View>
        ) : null}

        {authLoading || profileLoading ? (
          <View style={styles.card}>
            <ActivityIndicator color={OutdoorPalette.neon} />
            <Text style={styles.helperText}>Loading session…</Text>
          </View>
        ) : !user ? (
          <View style={styles.card}>
            <View style={styles.modeRow}>
              <Pressable
                onPress={() => setCreatingAccount(true)}
                style={[styles.modeButton, creatingAccount && styles.modeButtonActive]}
              >
                <Text style={[styles.modeText, creatingAccount && styles.modeTextActive]}>Create Account</Text>
              </Pressable>
              <Pressable
                onPress={() => setCreatingAccount(false)}
                style={[styles.modeButton, !creatingAccount && styles.modeButtonActive]}
              >
                <Text style={[styles.modeText, !creatingAccount && styles.modeTextActive]}>Sign In</Text>
              </Pressable>
            </View>

            <Text style={styles.label}>Email</Text>
            <TextInput
              autoCapitalize="none"
              keyboardType="email-address"
              value={email}
              onChangeText={setEmail}
              placeholder="volunteer@example.com"
              placeholderTextColor={OutdoorPalette.mutedText}
              style={styles.input}
            />

            <Text style={styles.label}>Password</Text>
            <TextInput
              secureTextEntry
              value={password}
              onChangeText={setPassword}
              placeholder="At least 6 characters"
              placeholderTextColor={OutdoorPalette.mutedText}
              style={styles.input}
            />

            <Pressable disabled={isSubmitting} onPress={submitAccount} style={styles.primaryButton}>
              <Text style={styles.primaryButtonText}>
                {isSubmitting ? 'Please wait…' : creatingAccount ? 'Create Account' : 'Sign In'}
              </Text>
            </Pressable>
          </View>
        ) : !profile ? (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Complete Your Volunteer Profile</Text>
            <Text style={styles.label}>Display Name</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Enter your name"
              placeholderTextColor={OutdoorPalette.mutedText}
              maxLength={40}
              style={styles.input}
            />
            <AvatarPicker selected={newAvatarId} onSelect={setNewAvatarId} />
            <Pressable disabled={isSubmitting} onPress={submitProfile} style={styles.primaryButton}>
              <Text style={styles.primaryButtonText}>{isSubmitting ? 'Saving…' : 'Start Shift'}</Text>
            </Pressable>
            <Pressable disabled={isSubmitting} onPress={handleSignOut} style={styles.secondaryButton}>
              <Text style={styles.secondaryButtonText}>Sign Out</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <View style={[styles.card, desktopLayout && styles.profileCardDesktop]}>
              <View style={[styles.profileHeader, desktopLayout && styles.profileHeaderDesktop]}>
                <VolunteerAvatar avatarId={profile.avatarId} size={desktopLayout ? 82 : 56} />
                <View style={styles.profileMeta}>
                  <Text style={styles.volunteerName}>{profile.name}</Text>
                  <Text style={styles.roleText}>Role: {profile.role} • Station: {profile.workstation}</Text>
                </View>
                <ShiftStatusDropdown
                  status={profile.shiftStatus}
                  startedAt={profile.workPeriodStartedAt ?? profile.shiftStartedAt}
                  onChange={updateShiftState}
                  disabled={savingShift}
                />
              </View>

              <Pressable onPress={() => setAvatarPickerOpen((prev) => !prev)} style={styles.secondaryButton}>
                <Text style={styles.secondaryButtonText}>
                  {avatarPickerOpen ? 'Hide Avatar Picker' : savingAvatar ? 'Saving Avatar…' : 'Change Avatar'}
                </Text>
              </Pressable>

              {avatarPickerOpen ? (
                <View style={styles.pickerWrap}>
                  <AvatarPicker selected={profile.avatarId} onSelect={handleSelectAvatar} />
                </View>
              ) : null}
            </View>

            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Availability &amp; Shift Status</Text>
              <View style={[styles.optionList, desktopLayout && styles.optionListDesktop]}>
                {statusOptions.map((option) => {
                  const selected = option.shiftStatus ? profile.shiftStatus === option.shiftStatus : profile.status === option.value;
                  const disabled = option.shiftStatus
                    ? savingShift || profile.shiftStatus === option.shiftStatus || (option.shiftStatus === 'ON_BREAK' && profile.shiftStatus !== 'ON_SHIFT')
                    : !canUpdateTask || savingStatus !== null || savingShift;
                  return (
                    <Pressable
                      key={option.label}
                      disabled={disabled}
                      onPress={() => option.shiftStatus ? void updateShiftState(option.shiftStatus) : option.value ? void updateStatus(option.value) : undefined}
                      style={[
                        styles.optionCard,
                        desktopLayout && styles.optionCardDesktop,
                        selected && { borderColor: option.color, backgroundColor: option.tint },
                        disabled && styles.disabledCard,
                      ]}
                    >
                      <Text style={[styles.optionTitle, { color: option.color }]}>{option.label}</Text>
                      <Text style={styles.optionDetail}>{option.detail}</Text>
                    </Pressable>
                  );
                })}
              </View>
              {!canUpdateTask && profile.shiftStatus === 'OFF_SHIFT' ? (
                <Text style={styles.helperText}>Use the shift control above to clock in before choosing Helping.</Text>
              ) : null}
            </View>

            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Workstation Assignment</Text>
              <View style={[styles.chipWrap, desktopLayout && styles.chipWrapDesktop]}>
                {WORKSTATIONS.map((station) => {
                  const selected = profile.workstation === station;
                  const disabled = !canAssignWorkstation || savingWorkstation || savingShift;
                  return (
                    <Pressable
                      key={station}
                      disabled={disabled}
                      onPress={() => handleSelectWorkstation(station)}
                      style={[
                        styles.chip,
                        selected && styles.chipSelected,
                        !canAssignWorkstation && styles.disabledCard,
                      ]}
                    >
                      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{station}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <Pressable disabled={isSubmitting} onPress={handleSignOut} style={styles.secondaryButton}>
              <Text style={styles.secondaryButtonText}>Sign Out</Text>
            </Pressable>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: OutdoorPalette.asphalt },
  container: { width: '100%', maxWidth: 1180, alignSelf: 'center', padding: 16, gap: 14, paddingBottom: 96 },
  containerDesktop: { padding: 24, gap: 16 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: OutdoorPalette.border },
  bannerDesktop: { minHeight: 52, paddingBottom: 16, marginBottom: 0 },
  bannerLogo: { width: 42, height: 42, borderRadius: 12 },
  bannerCopy: { flex: 1 },
  eyebrow: { color: OutdoorPalette.neon, fontSize: 11, fontWeight: '900', letterSpacing: 1.2 },
  title: { color: OutdoorPalette.text, fontSize: 22, fontWeight: '900' },
  card: { backgroundColor: OutdoorPalette.charcoal, borderColor: OutdoorPalette.border, borderWidth: 1, borderRadius: 18, padding: 16, gap: 12 },
  profileCardDesktop: { padding: 22, borderRadius: 20 },
  messageBox: { backgroundColor: '#3B1D1D', borderColor: '#EF4444', borderWidth: 1, borderRadius: 14, padding: 12 },
  messageText: { color: '#FECACA', fontSize: 13, fontWeight: '600' },
  helperText: { color: OutdoorPalette.secondaryText, fontSize: 12 },
  modeRow: { flexDirection: 'row', gap: 8 },
  modeButton: { flex: 1, paddingVertical: 10, borderRadius: 12, backgroundColor: OutdoorPalette.raised, alignItems: 'center' },
  modeButtonActive: { backgroundColor: OutdoorPalette.neon },
  modeText: { color: OutdoorPalette.secondaryText, fontSize: 13, fontWeight: '800' },
  modeTextActive: { color: OutdoorPalette.asphalt },
  label: { color: OutdoorPalette.secondaryText, fontSize: 12, fontWeight: '700' },
  input: { backgroundColor: OutdoorPalette.raised, color: OutdoorPalette.text, borderColor: OutdoorPalette.border, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 },
  primaryButton: { backgroundColor: OutdoorPalette.neon, paddingVertical: 13, borderRadius: 14, alignItems: 'center' },
  primaryButtonText: { color: OutdoorPalette.asphalt, fontSize: 14, fontWeight: '900' },
  secondaryButton: { backgroundColor: OutdoorPalette.raised, borderColor: OutdoorPalette.border, borderWidth: 1, paddingVertical: 12, borderRadius: 14, alignItems: 'center' },
  secondaryButtonText: { color: OutdoorPalette.text, fontSize: 13, fontWeight: '800' },
  sectionTitle: { color: OutdoorPalette.text, fontSize: 16, fontWeight: '800' },
  profileHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  profileHeaderDesktop: { minHeight: 100, flexWrap: 'nowrap', gap: 18 },
  profileMeta: { flex: 1, gap: 2 },
  volunteerName: { color: OutdoorPalette.text, fontSize: 17, fontWeight: '800' },
  roleText: { color: OutdoorPalette.secondaryText, fontSize: 12 },
  pickerWrap: { marginTop: 4 },
  optionList: { gap: 8 },
  optionListDesktop: { flexDirection: 'row' },
  optionCard: { flex: 1, backgroundColor: OutdoorPalette.raised, borderColor: OutdoorPalette.border, borderWidth: 1.5, borderRadius: 14, padding: 12, gap: 3 },
  optionCardDesktop: { minHeight: 112, justifyContent: 'center', padding: 16 },
  optionTitle: { fontSize: 14, fontWeight: '900' },
  optionDetail: { color: OutdoorPalette.secondaryText, fontSize: 12 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chipWrapDesktop: { gap: 10 },
  chip: { backgroundColor: OutdoorPalette.raised, borderColor: OutdoorPalette.border, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 },
  chipSelected: { backgroundColor: OutdoorPalette.neon, borderColor: OutdoorPalette.neon },
  chipText: { color: OutdoorPalette.text, fontSize: 12, fontWeight: '700' },
  chipTextSelected: { color: OutdoorPalette.asphalt, fontWeight: '900' },
  disabledCard: { opacity: 0.5 },
});
