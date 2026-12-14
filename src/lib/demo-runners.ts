/** Deterministic, local-only runner fixtures for supervisor demonstrations. */
import type { ShiftStatus, VolunteerStatus, Workstation } from './volunteer-profile';

/** User-facing availability labels shown in demo runner rows. */
export type DemoAvailability = 'Helping' | 'On Break' | 'Off Shift' | 'Standby';

/** A generated runner follows the live roster shape and carries explicit demo markers. */
export type DemoRunner = {
  uid: string;
  role: 'volunteer';
  name: string;
  bibNumber: string;
  checkpoint: string;
  status: VolunteerStatus;
  demoAvailability: DemoAvailability;
  shiftStatus: ShiftStatus;
  onShift: boolean;
  shiftStartedAt: number | null;
  shiftWorkedMs: number;
  workPeriodStartedAt: number | null;
  updatedAt: number;
  workstation: Workstation;
  skill: string;
  avatarId: string;
  isDemo: true;
  lastUpdated: 'Demo Mode';
};

const FIRST_NAMES = [
  'Aiman', 'Shabil', 'Lum', 'Syahmi', 'Muhammad', 'Iqbal', 'Tasha', 'Nur', 'Daniel', 'Aisha',
  'Ravi', 'Mei', 'Farah', 'Adam', 'Siti', 'Arjun', 'Hana', 'Ryan', 'Amir', 'Jia',
] as const;

const LAST_NAMES = [
  'Rahman', 'Tan', 'Lim', 'Hassan', 'Ismail', 'Wong', 'Lee', 'Abdullah', 'Kumar', 'Ong',
  'Chen', 'Yusof', 'Ng', 'Singh', 'Ahmad', 'Chong', 'Goh', 'Teo', 'Ibrahim', 'Low',
  'Noor', 'Rao', 'Aziz', 'Ho', 'Nair',
] as const;

const STATIONS: readonly Workstation[] = [
  'Registration', 'Information Desk', 'Starting Point', 'Aid Station', 'Main Stage', 'Unassigned',
];

const CHECKPOINTS = ['Start Gate', 'North Checkpoint', 'Water Point 1', 'Aid Tent', 'Finish Line'] as const;

const AVATARS = ['sparkles', 'bolt', 'sun', 'flower', 'rocket', 'heart', 'lightbulb', 'leaf'] as const;

/**
 * Builds deterministic roster entries with valid shift and availability fields.
 * The requested size is rounded and clamped to 100–500; records stay in local view state.
 */
export function generateDemoRunners(count = 250): DemoRunner[] {
  const requested = Number.isFinite(count) ? count : 250;
  const size = Math.min(500, Math.max(100, Math.round(requested)));
  const now = Date.now();

  return Array.from({ length: size }, (_, index) => {
    const cycle = index % 12;
    const demoAvailability: DemoAvailability = cycle < 5
      ? 'Helping'
      : cycle < 8
        ? 'Standby'
        : cycle < 10
          ? 'On Break'
          : 'Off Shift';
    const shiftStatus: ShiftStatus = demoAvailability === 'On Break'
      ? 'ON_BREAK'
      : demoAvailability === 'Off Shift'
        ? 'OFF_SHIFT'
        : 'ON_SHIFT';
    const shiftStartedAt = shiftStatus === 'OFF_SHIFT'
      ? null
      : now - (1 + index % 10) * 60 * 60 * 1000;
    const workstation = STATIONS[index % STATIONS.length];

    return {
      uid: `demo-runner-${String(index + 1).padStart(3, '0')}`,
      role: 'volunteer',
      name: `${FIRST_NAMES[index % FIRST_NAMES.length]} ${LAST_NAMES[Math.floor(index / FIRST_NAMES.length) % LAST_NAMES.length]}`,
      bibNumber: String(1001 + index).padStart(4, '0'),
      checkpoint: CHECKPOINTS[index % CHECKPOINTS.length],
      status: demoAvailability === 'Helping' ? 'Helping' : 'Standby',
      demoAvailability,
      shiftStatus,
      onShift: shiftStatus !== 'OFF_SHIFT',
      shiftStartedAt,
      shiftWorkedMs: (index % 17) * 20 * 60 * 1000,
      workPeriodStartedAt: shiftStatus === 'ON_SHIFT' ? shiftStartedAt : null,
      updatedAt: now,
      workstation,
      skill: workstation === 'Unassigned' ? 'Standby' : `${workstation} Support`,
      avatarId: AVATARS[index % AVATARS.length],
      isDemo: true,
      lastUpdated: 'Demo Mode',
    };
  });
}
