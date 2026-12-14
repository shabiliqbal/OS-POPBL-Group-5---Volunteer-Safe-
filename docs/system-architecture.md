# VolunteerSafe System Architecture

## One-page architecture and OS concept mapping

```mermaid
flowchart LR
  subgraph DEVICE[Volunteer or supervisor device]
    UI[React Native screens<br/>Profile and Live Ops Dashboard]
    STATE[App state and domain logic<br/>Shift lifecycle, roster filters, incident queue]
    TIMER[Shift clock\n1-second UI refresh]
    UI <--> STATE
    TIMER --> UI
    STATE -->|Async Firebase SDK calls| NETWORK[Platform networking runtime]
  end

  NETWORK <-->|Authenticated realtime sync| RTDB[(Firebase Realtime Database)]
  AUTH[Firebase Authentication] -->|Session| UI
  RTDB -->|onValue subscriptions| STATE

  subgraph CHAOS[Local Checkpoint 2 chaos-test queue]
    ROUTINE[Routine telemetry<br/>Priority 3]
    WARNING[Existing open reports<br/>Priority 2]
    EMERGENCY[CP2 medical emergency<br/>Priority 1]
    SORT[Stable rule: open first,<br/>priority ascending, newest first]
    ROUTINE --> SORT
    WARNING --> SORT
    EMERGENCY -->|Preempts lower priority in display order| SORT
  end
  STATE -->|Local-only demo records| CHAOS
```

> **OS concept boundary:** VolunteerSafe demonstrates scheduling and interrupt ideas in an application-level queue. It does not create OS threads, send native IPC messages, or change the operating system scheduler. React Native JavaScript handles application state and asynchronous Firebase SDK calls; the platform networking stack performs network I/O. Firebase subscriptions provide distributed publish/subscribe synchronization between separate app clients.

## Component responsibilities

| Component | Responsibility | Data boundary |
| --- | --- | --- |
| `src/app/index.tsx` | Authentication, volunteer profile, shift and station controls | Writes the signed-in volunteer profile to Firebase |
| `src/app/dashboard.tsx` | Volunteer and supervisor views, roster filters, incident display, demo controls | Live data comes from Firebase; generated runners and chaos-test incidents stay in local state |
| `src/lib/volunteer-profile.ts` | Shift status types, validation, timers, and profile updates | Real volunteer records only |
| `src/lib/demo-runners.ts` | Deterministic 100–500 runner fixtures | In-memory demo roster only |
| `src/lib/emergency-queue.ts` | Incident model, priority ordering, CP2 emergency and routine telemetry helpers | In-memory alerts only; no Firebase imports or writes |
| Firebase Realtime Database | Shared volunteer profiles, aggregate statistics, and submitted incident reports | Authenticated cloud data paths: `/volunteers`, `/stats`, and `/incidents` |

## Queue rule

The supervisor incident view sorts open incidents before resolved incidents, then by priority (`1` emergency, `2` warning, `3` routine information), then by newest timestamp. The chaos scenario creates two priority-3 heartbeats and a priority-1 Checkpoint 2 medical emergency. The emergency becomes the first open item and emits structured `[ZONE-CP2]` and `[IPC-QUEUE]` console events. Resolving or clearing these generated records changes local state only.

## Live demonstration sequence

1. Open the supervisor dashboard and the browser or development console.
2. Choose **Run Chaos Scenario**. The app seeds two routine Checkpoint 2 heartbeats, then enqueues the emergency. Show the priority-preemption and queue-order logs.
3. Resolve the emergency from **Incident Alerts**. Show the resolved event and the routine items remaining open.
4. Choose **Clear Demo Alerts** to reset local test data. Firebase incident reports remain unchanged.

## Verified application behavior

- Firebase `onValue` listeners are cleaned up when their screen or user subscription changes.
- Shift duration separates total shift time from active work periods so breaks do not accrue work time.
- Clocking out releases the station and normalizes availability to `Standby`.
- Demo runner edits are blocked from the Firebase supervisor mutation path.
