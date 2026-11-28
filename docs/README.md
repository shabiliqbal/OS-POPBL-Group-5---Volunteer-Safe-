# # VolunteerSafe — Real-Time Volunteer Shift \& Incident Coordination System

\# VolunteerSafe — Real-Time Volunteer Shift \& Incident Coordination System

\*\*Course:\*\* BNF32303 Operating System  

\*\*Group Number:\*\* Group 5 (VolunteerSafe)  

\---

\## Team Members

\* \*\*MUHAMMAD SHABIL IQBAL BIN MOHD SHARIL\*\* (\`CN260051\`) — Firebase Realtime Database \& Auth Integration (\`src/lib/volunteer-profile.ts\`), Git Repository Management \& Debugging

\* \*\*LUM PEI YEE\*\* (\`CN250221\`) — Profile Check-In \& Live Ops UI Screens (\`src/app/index.tsx\`, \`src/app/dashboard.tsx\`), Custom Avatars \& Styling

\* \*\*MUHAMMAD AMIRUL AIMAN BIN MOHD RETHA\*\* (\`CN260327\`) — Shift Lifecycle State Machine (\`ON\_SHIFT\`, \`ON\_BREAK\`, \`OFF\_SHIFT\`), Live Shift Timers \& Workstation Assignment

\* \*\*NOR SARINA TASHA BINTI MAK SOM\*\* (\`CN260056\`) — Incident Reporting \& Supervisor Acknowledgment Workflow, System Architecture \& Flowcharts (\`docs/\`)

\* \*\*MUHAMMAD SYAHMI IEZAMEL BIN ABD AZIZ\*\* (\`CN260375\`) — Role-Based Access Testing (Volunteer vs. Supervisor), Technical Report (\`docs/\`) \& Showcase Media (\`assets/\`)

\---

\## Assigned Theme \& Core OS Concepts

\*\*Problem Solved:\*\* Event volunteer teams often rely on manual check-ins and fragmented group chats, causing blind spots in zone staffing and delayed incident response. \*\*VolunteerSafe\*\* provides a dual-role mobile and web application (Volunteer Check-In \& Supervisor Live Ops Command) where volunteers select workstations (\`Main Stage\`, \`Registration\`, \`Aid Station\`, \`Starting Point\`, \`Information Desk\`), manage shift states (\`ON\_SHIFT\`, \`ON\_BREAK\`, \`OFF\_SHIFT\`), broadcast live availability (\`Helping\`, \`Busy\`, \`No Task\`), and submit real-time incident alerts synchronized through \*\*Firebase Realtime Database\*\*.

\* \*\*Multithreading \& Concurrent Execution:\*\* Separates the main UI rendering thread (60fps React Native / Expo UI \& live 1-second shift clocks) from asynchronous background Firebase Realtime Database I/O (\`set\`, \`update\`, \`push\`) and WebSocket listeners (\`onValue\`), using optimistic local state updates with automatic rollback on network failure.

\* \*\*Inter-Process Communication (IPC):\*\* Implements a distributed publish-subscribe shared-state architecture over Firebase Realtime Database (\`volunteers/{uid}\`, \`stats\`, \`incidents\`), enabling independent client processes (volunteers and supervisors) to synchronize shift states, zone headcounts, and emergency alerts in real time.

\---

\## Repository Structure

\`\`\`text

volunteer-app/

├── src/

│   ├── app/          # Screens (index.tsx Profile Check-In, dashboard.tsx Live Ops, explore.tsx)

│   ├── components/   # Reusable UI (shift-status-dropdown.tsx, volunteer-avatar.tsx, tabs)

│   ├── constants/    # Color palettes and theme tokens (theme.ts)

│   ├── hooks/        # Platform theme \& color-scheme hooks

│   └── lib/          # Firebase Realtime Database operations \& domain types (volunteer-profile.ts)

├── functions/        # Firebase Cloud Functions backend

├── docs/             # Project proposal, technical report, architecture diagram, flowcharts

├── assets/           # Custom volunteer avatars, app icons, and showcase media

└── README.md         # Project overview and setup instructions

\`\`\`

\---

\## Installation \& Run Instructions

1\. \*\*Clone the repository:\*\*

\`\`\`bash

git clone https://github.com/shabiliqbal/OS-POPBL-Group-5---Volunteer-Safe-.git

cd volunteer-app

\`\`\`

2\. \*\*Install dependencies:\*\*

\`\`\`bash

npm install

\`\`\`

3\. \*\*Start the Expo development server:\*\*

\`\`\`bash

npm start

\`\`\`

\*(Or run directly on a specific target: \`npm run web\`, \`npm run android\`, or \`npm run ios\`.)\*
