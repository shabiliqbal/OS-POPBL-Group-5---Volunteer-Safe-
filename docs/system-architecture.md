# VolunteerSafe System Architecture

## One-page architecture and OS concept mapping

![VolunteerSafe system architecture](volunteersafe-system-architecture.svg)

If your document viewer does not display the image above, open [the standalone SVG diagram](volunteersafe-system-architecture.svg) in a browser or insert that file into Word or PowerPoint. The SVG is vector artwork and stays sharp when resized.

## OS concept boundary

VolunteerSafe demonstrates scheduling and interrupt ideas in an application-level queue. It does not create OS threads, send native IPC messages, or change the operating-system scheduler. React Native JavaScript handles application state and asynchronous Firebase SDK calls; the platform networking stack performs network I/O. Firebase subscriptions provide distributed publish/subscribe synchronization between separate app clients.

## Component responsibilities

| Component | Responsibility | Data boundary |
| --- | --- | --- |
| `src/app/index.tsx` | Authentication, volunteer profile, shift and station controls | Writes the signed-in volunteer profile to Firebase |
| `src/app/dashboard.tsx` | Volunteer and supervisor views, roster filters, incident display, demo controls | Live data comes from Firebase; generated runners and chaos-test incidents stay in local state |
| `src/lib/volunteer-profile.ts` | Shift status types, validation, timers, and profile updates | Real volunteer records only |
| `src/lib/demo-runners.ts` | Deterministic 100–500 runner fixtures | In-memory demo roster only |
| `src/lib/emergency-queue.ts` | Incident model, priority ordering, CP2 emergency and routine update helpers | In-memory alerts only; no Firebase imports or writes |
| Firebase Realtime Database | Shared volunteer profiles, aggregate statistics, and submitted incident reports | Authenticated cloud data paths: `/volunteers`, `/stats`, and `/incidents` |

## Queue rule

The supervisor incident view sorts open incidents before resolved incidents, then by priority (`1` emergency, `2` warning, `3` routine information), then by newest timestamp. The chaos scenario creates two priority-3 Checkpoint 2 updates and a priority-1 medical emergency. The emergency becomes the first open item and emits structured `[ZONE-CP2]` and `[IPC-QUEUE]` console events. Resolving or clearing generated records changes local state only.

## Live demonstration sequence

1. Open the supervisor dashboard and development console.
2. Choose **Run Chaos Scenario**. Show the routine alerts, the CP2 emergency at the top, and the priority-preemption and queue-order logs.
3. Resolve the emergency from **Incident Alerts**. Show the resolved event and routine updates remaining open.
4. Choose **Clear Demo Alerts** to reset local test data. Firebase incident reports remain unchanged.
