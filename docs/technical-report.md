# VolunteerSafe — Technical Report

**Course:** BNF32303 Operating System
**Group:** 5
**Project:** Real-Time Volunteer Shift and Incident Coordination System

## 1. Problem and solution

Event teams need an accurate view of who is on shift, where volunteers are assigned, and which safety reports need attention. Paper rosters and informal messages make those updates difficult to coordinate. VolunteerSafe provides volunteer check-in, shift and station management, incident reporting, and a supervisor dashboard for live team status.

## 2. System architecture

The client is built with React Native, Expo Router, and TypeScript. Firebase Authentication identifies users. Firebase Realtime Database stores real volunteer profiles, aggregate statistics, and submitted incident reports. Realtime listeners update the volunteer and supervisor views when shared records change.

See [System Architecture](system-architecture.md) for the one-page component diagram, data boundaries, OS concept mapping, and chaos-test demonstration sequence. See [Flowcharts](flowcharts.md) for user and incident flows.

## 3. Operating-system concepts demonstrated

### Asynchronous work and responsiveness

The UI updates shift timers and responds to user input while Firebase operations are asynchronous. JavaScript promises and realtime listeners let the application await network results without synchronously blocking on each request. This is an application-level concurrency example; it does not claim that the app creates a dedicated OS thread for each Firebase operation.

### Inter-process communication and shared state

Separate volunteer and supervisor app instances communicate indirectly through Firebase Realtime Database. A volunteer publishes a profile update or incident report, and supervisor clients receive database changes through subscriptions. This is a distributed publish/subscribe pattern over a cloud service, rather than direct local IPC between two processes on one device.

### Priority interrupt simulation

The supervisor dashboard includes a local chaos scenario. It creates routine telemetry at priority 3, then a Checkpoint 2 medical emergency at priority 1. The queue sorts open items before resolved items, lower numeric priority first, and newest first for ties. The emergency therefore moves ahead of routine open alerts. `[ZONE-CP2]` and `[IPC-QUEUE]` logs expose enqueue, preemption, ordering, and resolution events. This demonstrates priority scheduling as application logic; it does not send a hardware interrupt or change the OS scheduler.

### State and race guards

The UI uses operation state to prevent duplicate submissions during ongoing writes. Shift accounting records completed work periods separately from breaks, and releases a volunteer's station on clock-out.

## 4. Data and safety boundaries

Firebase stores real volunteer records, aggregate statistics, and volunteer-submitted incidents. Demo runners and chaos-test alerts are marked generated data held in local dashboard state. They can be resolved or cleared without writing to Firebase. Demo runner records are view-only in supervisor actions.

Shift values are represented by `Helping`, `On Break`, `Off Shift`, and `Standby`. Legacy or unknown availability values fall back to `Standby`.

## 5. Lab demonstration checklist

1. Sign in with a supervisor account and open the dashboard.
2. Optionally turn on Demo Mode and choose 100, 250, or 500 simulated runners.
3. Open the development console and choose **Run Chaos Scenario**.
4. Point out two priority-3 routine heartbeats, the priority-1 emergency, and the `[IPC-QUEUE]` preemption/order events.
5. Resolve the emergency in the incident feed and show the resolution event.
6. Clear demo alerts. Confirm that generated records are local-only and real Firebase incident data is unaffected.

## 6. Team contributions

| Member | Matric number | Primary contribution |
| --- | --- | --- |
| Muhammad Shabil Iqbal bin Mohd Sharil | CN260051 | Firebase Authentication and Realtime Database integration, repository management, and debugging |
| Lum Pei Yee | CN250221 | Profile check-in and Live Ops dashboard UI, avatar picker, and styling |
| Muhammad Amirul Aiman bin Mohd Retha | CN260327 | Shift lifecycle, elapsed shift tracking, and workstation selection |
| Nor Sarina Tasha binti Mak Som | CN260056 | Incident reporting and supervisor acknowledgment workflow, architecture diagrams, and flowcharts |
| Muhammad Syahmi Iezamel bin Abd Aziz | CN260375 | Role-based testing, report compilation, and showcase assets |

## 7. Verification notes

TypeScript checking and Expo lint have passed for the current implementation. Before the live evaluation, rehearse the scenario on the target device and confirm the console is visible. This report distinguishes the application's queue simulation from OS-level interrupt handling so the demonstrated behavior can be explained accurately.
