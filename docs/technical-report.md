# # Technical Report: VolunteerSafe

\# Technical Report: VolunteerSafe

\*\*Course:\*\* BNF32303 Operating System

\*\*Group Number:\*\* Group 5

\*\*Project Title:\*\* VolunteerSafe — Real-Time Volunteer Shift \& Incident Coordination System

\---

\## 1. Introduction \& Problem Statement

Large event operations depend on accurate personnel placement across multiple physical stations and rapid escalation when safety or medical incidents occur. Paper sign-in sheets and informal messaging channels leave supervisors without real-time headcount visibility and slow down emergency coordination.

\*\*VolunteerSafe\*\* addresses this challenge with a real-time cross-platform application (built with React Native, Expo Router, and Firebase Realtime Database) featuring two role-driven views:

1. \*\*Volunteer View (\`src/app/index.tsx\` \& \`src/app/dashboard.tsx\`):\*\* Allows volunteers to authenticate via Firebase Auth, configure their profile and avatar, choose from \`Helping\`, \`On Break\`, and \`Off Shift\`, assign themselves to a workstation, and submit incident alerts.
2. \*\*Supervisor / Manager Command View (\`src/app/dashboard.tsx\`):\*\* Displays live team KPIs, zone staffing progress against target headcounts, an active incident alert feed with acknowledgment controls, and live roster overrides (reassigning stations or overriding shift statuses).

\---

\## 2. Team Members \& Equitable Contribution

\| Name \| Matric Number \| Primary Responsibilities \|

\| :--- \| :--- \| :--- \|

\| \*\*MUHAMMAD SHABIL IQBAL BIN MOHD SHARIL\*\* \| \*\*CN260051\*\* \| Firebase Authentication \& Realtime Database integration (\`src/lib/volunteer-profile.ts\`), Git repository management, and system debugging \|

\| \*\*LUM PEI YEE\*\* \| \*\*CN250221\*\* \| Profile check-in and Live Ops dashboard UI (\`src/app/index.tsx\`, \`src/app/dashboard.tsx\`), avatar picker components, and styling (\`theme.ts\`) \|

\| \*\*MUHAMMAD AMIRUL AIMAN BIN MOHD RETHA\*\* \| \*\*CN260327\*\* \| Shift lifecycle state machine (\`ON\_SHIFT\`, \`ON\_BREAK\`, \`OFF\_SHIFT\`), elapsed shift time tracking (\`shiftStartedAt\`, \`shiftWorkedMs\`), and workstation selector \|

\| \*\*NOR SARINA TASHA BINTI MAK SOM\*\* \| \*\*CN260056\*\* \| Incident reporting and supervisor acknowledgment workflow (\`incidents\` node), system architecture diagrams, and flowcharts (\`docs/\`) \|

\| \*\*MUHAMMAD SYAHMI IEZAMEL BIN ABD AZIZ\*\* \| \*\*CN260375\*\* \| End-to-end multi-user testing (Volunteer vs. Supervisor roles), technical report compilation (\`docs/\`), and showcase assets (\`assets/\`) \|

\*Development Note: During the development phase, team members collaborated through local pairing, module division, and iterative testing prior to consolidating verified modules into the main GitHub repository.\*

\---

\## 3. System Architecture \& Technology Stack

- \*\*Frontend \& Routing:\*\* React 19, React Native (\`0.88.1\`), Expo (\`\~58.0\`), and Expo Router (\`src/app/\_layout.tsx\`, \`index.tsx\`, \`dashboard.tsx\`, \`explore.tsx\`).
- \*\*Backend \& Real-Time Sync:\*\* Google Firebase Authentication (Email/Password) and \*\*Firebase Realtime Database\*\* (\`firebase/database\`) with persistent WebSocket subscriptions (\`onValue\`) and server-side timestamps (\`serverTimestamp()\`).
- \*\*Domain \& Data Layer (\`src/lib/volunteer-profile.ts\`):\*\* Centralizes type definitions (\`VolunteerProfile\`, \`ShiftStatus\`, \`Workstation\`), real-time watchers (\`watchVolunteerProfile\`), and atomic database mutations (\`saveVolunteerProfile\`, \`updateVolunteerStatus\`, \`updateVolunteerWorkstation\`, \`updateVolunteerAvatar\`).

\---

\## 4. Core Operating System Concepts Implemented

\### 4.1 Multithreading \& Concurrent Execution

VolunteerSafe decouples user interface rendering from asynchronous network I/O and background timers to prevent UI blocking:

- \*\*Main UI Thread vs. Background Async I/O:\*\* Touch events, modal transitions, and live 1-second elapsed shift timers (\`setInterval\` updating \`clockNow\` in \`dashboard.tsx\`) execute on the UI thread, while Firebase Realtime Database read/write operations (\`set\`, \`update\`, \`push\`) execute asynchronously via non-blocking JavaScript Promises on background network threads.
- \*\*Optimistic Concurrency \& Rollback:\*\* When a volunteer changes their shift state (\`updateShiftState\`), workstation (\`changeWorkstation\`), or availability (\`updateStatus\`), the UI updates immediately on the main thread while the asynchronous write commits to Firebase in the background. If the network write fails, \`catch\` restores \`previousProfile\` to maintain state integrity.

\### 4.2 Inter-Process Communication (IPC)

VolunteerSafe applies IPC principles across both local runtime layers and distributed client processes:

- \*\*Distributed Shared-State IPC (Publish-Subscribe Model):\*\* Independent client instances running on volunteer and supervisor devices share state through Firebase Realtime Database paths (\`volunteers/{uid}\`, \`stats\`, and \`incidents\`). When a volunteer pushes a new incident via \`push(ref(database, 'incidents'))\` or updates their shift status, subscribed supervisor processes receive the event immediately via \`onValue\` WebSocket callbacks.
- \*\*Native-to-JS Bridge IPC:\*\* Inside the Expo / React Native runtime, JavaScript application logic communicates with native OS networking sockets and \`AsyncStorage\` persistence across asynchronous serialized message queues.
- \*\*Mutual Exclusion \& Race Condition Guards:\*\* State lock flags (\`savingShift\`, \`savingWorkstation\`, \`savingStatus\`, \`sendingIncident\`, \`savingAction\`) prevent duplicate concurrent writes caused by rapid user taps while an IPC database transaction is in flight.

\---

\## 5. Key Functional Modules \& Realtime Database Schema

1. \*\*\`volunteers/{uid}\` Node:\*\* Stores \`uid\`, \`role\` (\`volunteer\` \| \`supervisor\` \| \`manager\`), \`name\`, \`shiftStatus\` (\`ON\_SHIFT\` \| \`ON\_BREAK\` \| \`OFF\_SHIFT\`), task availability (\`Helping\` or the internal standby value \`Standby\`), \`workstation\` (\`Main Stage\`, \`Registration\`, \`Aid Station\`, \`Starting Point\`, \`Information Desk\`, \`Unassigned\`), and shift timing fields (\`shiftStartedAt\`, \`shiftWorkedMs\`, \`workPeriodStartedAt\`). Legacy or unrecognized string statuses normalize to \`Standby\` when read.
2. \*\*\`stats\` Node:\*\* Aggregates live team metrics (\`totalCount\`, \`onShiftCount\`, \`onBreakCount\`, \`helpingVolunteersCount\`) computed from active volunteer records and shared with the volunteer Team Pulse view.
3. \*\*\`incidents\` Node:\*\* Stores incident reports (\`reporterUid\`, \`reporterName\`, \`type\`, \`location\`, \`description\`, \`status\`: \`'OPEN'\` \| \`'ACKNOWLEDGED'\`, \`createdAt\`, \`acknowledgedBy\`) pushed by volunteers and acknowledged in real time by supervisors.

\---

\## 6. Debugging \& Verification

Key bugs identified and resolved during development:

- \*\*WebSocket Listener Cleanup on Auth Transitions:\*\* Prevented stale listener leaks when signing out or switching accounts by returning unsubscribe callbacks (\`return () =\> { active = false; unsub(); }\`) inside \`useEffect\` hooks watching \`onAuthStateChanged\` and \`onValue\`.
- \*\*Shift Timer Drift Across Breaks:\*\* Fixed inaccurate shift duration calculations when volunteers toggled between \`ON\_SHIFT\` and \`ON\_BREAK\` by separating \`shiftStartedAt\` (overall shift start) from \`workPeriodStartedAt\` (active work segment start) and accumulating completed work intervals in \`shiftWorkedMs\`.
- \*\*Automatic Station Release on Clock-Out:\*\* Enforced automatic reset of \`workstation\` to \`'Unassigned'\` and \`status\` to \`'Standby'\` whenever \`shiftStatus\` transitions to \`'OFF\_SHIFT'\` (both via volunteer clock-out and supervisor override).
