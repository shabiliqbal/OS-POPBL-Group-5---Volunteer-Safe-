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

// Volunteer availability options with matching accent and background tint colors
const statusOptions: { value: VolunteerStatus; detail: string; color: string; tint: string }[] = [
  { value: 'Busy', detail: 'I’m tied up right now', color: OutdoorPalette.orange, tint: '#3D2D12' },
  { value: 'Helping', detail: 'I’m ready to help', color: OutdoorPalette.emerald, tint: '#2A3C14' },
  { value: 'No Task', detail: 'I’m between tasks', color: OutdoorPalette.secondaryText, tint: OutdoorPalette.shiftOffSurface },
];

// Translate Firebase Auth error codes into clear user-facing messages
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
  const [busy, setBusy] = useState(false);
  const [savingStatus, setSavingStatus] = useState<VolunteerStatus | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // Listen to Firebase Auth session changes and reset profile state when switching users
  useEffect(() => onAuthStateChanged(auth, (currentUser) => {
    setUser(currentUser);
    setAuthLoading(false);
    setProfile(null);
    setProfileLoading(!!currentUser);
  }), []);

  // Subscribe to live profile updates once a user is authenticated
  useEffect(() => {
    if (!user) return;
    return watchVolunteerProfile(
      user.uid,
      (currentProfile) => { setProfile(currentProfile); setProfileLoading(false); },
      (readError) => { setMessage(readError.message); setProfileLoading(false); },
    );
  }, [user]);

  // Create a new account or sign in with email and password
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

  // Save initial volunteer profile (name and chosen avatar) after account creation/sign-in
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

  // Update task availability status while on shift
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
      await updateVolunteerStatus(nextProfile.uid, nextProfile.role, nextProfile.name, nextProfile.avatarId, nextProfile.accessoryId, nextProfile.status, next