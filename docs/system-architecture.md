# System Architecture — VolunteerSafe

\# System Architecture — VolunteerSafe

\## High-Level Architecture Diagram

\`\`\`mermaid

flowchart TB

subgraph Client\["Client App (React Native / Expo Router)"\]

direction TB

ProfileUI\["Volunteer Check-In Screen (src/app/index.tsx)\\n• Auth (Sign In / Register)\\n• Shift Dropdown (ON\_SHIFT / ON\_BREAK / OFF\_SHIFT)\\n• Workstation \& Availability Selector"\]

DashUI\["Live Ops Dashboard (src/app/dashboard.tsx)\\n• Volunteer View: Shift Timer, Tasks, Incident Form\\n• Supervisor View: KPIs, Zone Targets, Incident Feed, Roster"\]

DomainLib\["Domain \& Data Service (src/lib/volunteer-profile.ts)\\n• watchVolunteerProfile()\\n• updateVolunteerStatus() / updateVolunteerWorkstation()"\]

ProfileUI \<--\>\|"Optimistic State / Callbacks"\| DomainLib

DashUI \<--\>\|"Real-Time Subscriptions / Mutations"\| DomainLib

end

subgraph Runtime\["OS \& Native Bridge Layer"\]

MainThread\["Main UI Thread\\n(UI Rendering \& 1s Shift Clocks)"\]

AsyncPool\["Background Async I/O \& WebSocket Thread\\n(Firebase SDK \& AsyncStorage)"\]

MainThread \<-.-\>\|"Native Bridge IPC"\| AsyncPool

end

subgraph Firebase\["Firebase Cloud Backend (Distributed IPC Store)"\]

Auth\["Firebase Authentication\\n(Email / Password Sessions)"\]

RTDB\["Firebase Realtime Database\\n• /volunteers/{uid}\\n• /stats\\n• /incidents"\]

end

Client --- Runtime

DomainLib \<--\>\|"TLS Auth"\| Auth

DomainLib \<--\>\|"WebSocket Pub/Sub (onValue / set / update / push)"\| RTDB

\`\`\`

\## Architecture Layer Breakdown

1\. \*\*Presentation Layer (\`src/app/index.tsx\`, \`src/app/dashboard.tsx\`, \`src/components/\`):\*\* Renders role-specific interfaces for Volunteers and Supervisors on the main UI thread, including \`ShiftStatusDropdown\`, \`VolunteerAvatar\`, zone staffing bars, and incident modals.

2\. \*\*Domain \& State Layer (\`src/lib/volunteer-profile.ts\`):\*\* Validates workstation values (\`Main Stage\`, \`Registration\`, \`Aid Station\`, \`Starting Point\`, \`Information Desk\`), computes shift work durations (\`shiftWorkedMs\`), and manages optimistic state transitions.

3\. \*\*Cloud IPC Layer (\`firebaseConfig.ts\` \& Firebase Realtime Database):\*\* Synchronizes JSON state trees (\`/volunteers\`, \`/stats\`, \`/incidents\`) across all connected devices via persistent \`onValue\` listeners.
