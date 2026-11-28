/** Firebase Realtime Database operations and domain types for volunteer profiles and shifts. */
import { onValue, ref, serverTimestamp, set, type Unsubscribe } from 'firebase/database';

import { database } from '../../firebaseConfig';
import { type AccessoryId, type AvatarId, getAccessoryOption, getAvatarOption } from '../components/volunteer-avatar';

export type VolunteerStatus = 'Busy' | 'Helping' | 'No Task';
export type ShiftStatus = 'ON_SHIFT' | 'ON_BREAK' | 'OFF_SHIFT';
export type VolunteerRole = 'volunteer' | 'manager' | 'supervisor';
export const WORKSTATIONS = ['Unassigned', 'Main Stage', 'Registration', 'Aid Station', 'Starting Point', 'Information Desk'] as const;
export type Workstation = (typeof WORKSTATIONS)[number];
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

export function getNowTimestamp() {
  return Date.now();
}

export function getWorkstation(value: unknown): Workstation {
  return WORKSTATIONS.find((workstation) => workstation === value) ?? 'Unassigned';
}

export function watchVolunteerProfile(
  uid: string,
  onProfile: (profile: VolunteerProfile | null) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onValue(ref(database, `volunteers/${uid}`), (snapshot) => {
    const value = snapshot.val();
    if (value && value.uid === uid && typeof value.name === 'string' &&
      (value.status === 'Busy' || value.status === 'Helping' || value.status === 'No Task')) {
      const shiftStatus: ShiftStatus = value.shiftStatus === 'ON_SHIFT' || value.shiftStatus === 'ON_BREAK' || value.shiftStatus === 'OFF_SHIFT'
        ? value.shiftStatus
        : value.onShift === false ? 'OFF_SHIFT' : 'ON_SHIFT';
      const shiftStartedAt = shiftStatus === 'OFF_SHIFT'
        ? null
        : typeof value.shiftStartedAt === 'number' ? value.shiftStartedAt : typeof value.updatedAt === 'number' ? value.updatedAt : getNowTimestamp();
      const shiftWorkedMs = typeof value.shiftWorkedMs === 'number' ? value.shiftWorkedMs : 0;
      const workPeriodStartedAt = shiftStatus === 'ON_SHIFT'
        ? (typeof value.workPeriodStartedAt === 'number' ? value.workPeriodStartedAt : shiftStartedAt)
        : null;
      const role: VolunteerRole = value.role === 'manager' || value.role === 'supervisor' ? value.role : 'volunteer';
      onProfile({ uid, role, name: value.name, status: value.status, onShift: shiftStatus !== 'OFF_SHIFT', shiftStatus, shiftStartedAt, shiftWorkedMs, workPeriodStartedAt, avatarId: getAvatarOption(value.avatarId).id, accessoryId: getAccessoryOption(value.accessoryId), workstation: getWorkstation(value.workstation) });
    } else {
      onProfile(null);
    }
  }, onError);
}

export async function saveVolunteerProfile(uid: string, name: string, avatarId: AvatarId, accessoryId: AccessoryId): Promise<VolunteerProfile> {
  const shiftStartedAt = getNowTimestamp();
  const profile: VolunteerProfile = { uid, role: 'volunteer', name, status: 'No Task', onShift: true, shiftStatus: 'ON_SHIFT', shiftStartedAt, shiftWorkedMs: 0, workPeriodStartedAt: shiftStartedAt, avatarId, accessoryId, workstation: 'Unassigned' };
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

export async function updateVolunteerAvatar(uid: string, role: VolunteerRole, name: string, avatarId: AvatarId, accessoryId: AccessoryId, status: VolunteerStatus, workstation: Workstation, shiftStatus: ShiftStatus, shiftStartedAt: number | null, shiftWorkedMs = 0, workPeriodStartedAt: number | null = null): Promise<void> {
  await updateVolunteerStatus(uid, role, name, avatarId, accessoryId, status, workstation, shiftStatus, shiftStartedAt, shiftWorkedMs, workPeriodStartedAt);
}

export async function updateVolunteerWorkstation(uid: string, role: VolunteerRole, name: string, avatarId: AvatarId, accessoryId: AccessoryId, status: VolunteerStatus, workstation: Workstation, shiftStatus: ShiftStatus, shiftStartedAt: number | null, shiftWorkedMs = 0, workPeriodStartedAt: number | null = null): Promise<void> {
  await updateVolunteerStatus(uid, role, name, avatarId, accessoryId, status, workstation, shiftStatus, shiftStartedAt, shiftWorkedMs, workPeriodStartedAt);
}

