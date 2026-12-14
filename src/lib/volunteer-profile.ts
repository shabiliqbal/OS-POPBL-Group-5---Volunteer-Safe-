/** Firebase Realtime Database operations and domain types for volunteer profiles and shifts. */
import { onValue, ref, serverTimestamp, set, type Unsubscribe } from 'firebase/database';

import { database } from '../../firebaseConfig';
import { type AccessoryId, type AvatarId, getAccessoryOption, getAvatarOption } from '../components/volunteer-avatar';

// Task availability saved to Firebase; shift lifecycle states stay in ShiftStatus.
export type VolunteerStatus = 'Helping' | 'Standby';

// Shift lifecycle states for tracking active work, breaks, and off-shift status
export type ShiftStatus = 'ON_SHIFT' | 'ON_BREAK' | 'OFF_SHIFT';

// Access roles controlling dashboard and management permissions
export type VolunteerRole = 'volunteer' | 'manager' | 'supervisor';

// Allowed event stations; first entry is the default when unassigned
export const WORKSTATIONS = ['Unassigned', 'Main Stage', 'Registration', 'Aid Station', 'Starting Point', 'Information Desk'] as const;
export type Workstation = (typeof WORKSTATIONS)[number];

// Normalized volunteer profile and shift state used across UI screens
export type VolunteerProfile = {
  uid: string;
  role: VolunteerRole;
  name: string;
  status: VolunteerStatus;
  onShift: boolean;
  shiftStatus: ShiftStatus;
  shiftStartedAt: number | null;
  shiftWorkedMs: number;
  workPeriodStartedAt: number | null;
  avatarId: AvatarId;
  accessoryId: AccessoryId;
  workstation: Workstation;
};

/** Returns the current epoch timestamp in milliseconds. */
export function getNowTimestamp() {
  return Date.now();
}

/** Validates an unknown value against WORKSTATIONS, falling back to 'Unassigned'. */
export function getWorkstation(value: unknown): Workstation {
  return WORKSTATIONS.find((workstation) => workstation === value) ?? 'Unassigned';
}

/**
 * Subscribes to live updates at `volunteers/{uid}` in Realtime Database.
 * Normalizes legacy fields (`onShift`, `updatedAt`) and invalid values into a `VolunteerProfile`,
 * or emits `null` when the record is missing or malformed.
 */
export function watchVolunteerProfile(
  uid: string,
  onProfile: (profile: VolunteerProfile | null) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onValue(ref(database, `volunteers/${uid}`), (snapshot) => {
    const value = snapshot.val();
    // Keep older records readable while normalizing retired or unknown task states to standby.
    if (value && value.uid === uid && typeof value.name === 'string' && typeof value.status === 'string') {
      const status: VolunteerStatus = value.status === 'Helping' ? 'Helping' : 'Standby';
      // Derive shiftStatus from explicit shiftStatus or fall back to legacy `onShift` boolean
      const shiftStatus: ShiftStatus = value.shiftStatus === 'ON_SHIFT' || value.shiftStatus === 'ON_BREAK' || value.shiftStatus === 'OFF_SHIFT'
        ? value.shiftStatus
        : value.onShift === false ? 'OFF_SHIFT' : 'ON_SHIFT';
      // Off-shift profiles have no active shift start timestamp
      const shiftStartedAt = shiftStatus === 'OFF_SHIFT'
        ? null
        : typeof value.shiftStartedAt === 'number' ? value.shiftStartedAt : typeof value.updatedAt === 'number' ? value.updatedAt : getNowTimestamp();
      const shiftWorkedMs = typeof value.shiftWorkedMs === 'number' ? value.shiftWorkedMs : 0;
      // Track when the current continuous ON_SHIFT stretch began so elapsed time can be calculated
      const workPeriodStartedAt = shiftStatus === 'ON_SHIFT'
        ? (typeof value.workPeriodStartedAt === 'number' ? value.workPeriodStartedAt : shiftStartedAt)
        : null;
      const role: VolunteerRole = value.role === 'manager' || value.role === 'supervisor' ? value.role : 'volunteer';
      onProfile({ uid, role, name: value.name, status, onShift: shiftStatus !== 'OFF_SHIFT', shiftStatus, shiftStartedAt, shiftWorkedMs, workPeriodStartedAt, avatarId: getAvatarOption(value.avatarId).id, accessoryId: getAccessoryOption(value.accessoryId), workstation: getWorkstation(value.workstation) });
    } else {
      onProfile(null);
    }
  }, onError);
}

/**
 * Creates and persists an initial `'volunteer'` profile starting `'ON_SHIFT'` in `'Standby'`
 * and an `'Unassigned'` workstation, then returns the created profile.
 */
export async function saveVolunteerProfile(uid: string, name: string, avatarId: AvatarId, accessoryId: AccessoryId): Promise<VolunteerProfile> {
  const shiftStartedAt = getNowTimestamp();
  const profile: VolunteerProfile = { uid, role: 'volunteer', name, status: 'Standby', onShift: true, shiftStatus: 'ON_SHIFT', shiftStartedAt, shiftWorkedMs: 0, workPeriodStartedAt: shiftStartedAt, avatarId, accessoryId, workstation: 'Unassigned' };
  await set(ref(database, `volunteers/${uid}`), {
    uid,
    role: profile.role,
    name,
    status: profile.status,
    onShift: profile.onShift,
    shiftStatus: profile.shiftStatus,
    shiftStartedAt,
    shiftWorkedMs: profile.shiftWorkedMs,
    workPeriodStartedAt: profile.workPeriodStartedAt,
    avatarId,
    accessoryId,
    workstation: profile.workstation,
    updatedAt: serverTimestamp(),
  });
  return profile;
}

/** Writes the full volunteer profile and shift fields to `volunteers/{uid}` with a server timestamp. */
export async function updateVolunteerStatus(uid: string, role: VolunteerRole, name: string, avatarId: AvatarId, accessoryId: AccessoryId, status: VolunteerStatus, workstation: Workstation, shiftStatus: ShiftStatus, shiftStartedAt: number | null, shiftWorkedMs = 0, workPeriodStartedAt: number | null = null): Promise<void> {
  await set(ref(database, `volunteers/${uid}`), {
    uid,
    role,
    name,
    status,
    onShift: shiftStatus !== 'OFF_SHIFT',
    shiftStatus,
    shiftStartedAt,
    shiftWorkedMs,
    workPeriodStartedAt,
    avatarId,
    accessoryId,
    workstation,
    updatedAt: serverTimestamp(),
  });
}

/** Persists an updated avatar selection by saving the full volunteer record. */
export async function updateVolunteerAvatar(uid: string, role: VolunteerRole, name: string, avatarId: AvatarId, accessoryId: AccessoryId, status: VolunteerStatus, workstation: Workstation, shiftStatus: ShiftStatus, shiftStartedAt: number | null, shiftWorkedMs = 0, workPeriodStartedAt: number | null = null): Promise<void> {
  await updateVolunteerStatus(uid, role, name, avatarId, accessoryId, status, workstation, shiftStatus, shiftStartedAt, shiftWorkedMs, workPeriodStartedAt);
}

/** Persists an updated workstation assignment by saving the full volunteer record. */
export async function updateVolunteerWorkstation(uid: string, role: VolunteerRole, name: string, avatarId: AvatarId, accessoryId: AccessoryId, status: VolunteerStatus, workstation: Workstation, shiftStatus: ShiftStatus, shiftStartedAt: number | null, shiftWorkedMs = 0, workPeriodStartedAt: number | null = null): Promise<void> {
  await updateVolunteerStatus(uid, role, name, avatarId, accessoryId, status, workstation, shiftStatus, shiftStartedAt, shiftWorkedMs, workPeriodStartedAt);
}
