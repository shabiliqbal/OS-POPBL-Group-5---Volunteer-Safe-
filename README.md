# Volunteer Safe — \[**Group 5** — **Command Center \& Safety Monitoring**\]

## Team members

- \[MUHAMMAD SHABIL IQBAL BIN MOHD SHARIL\] — \[CN260051\]
- \[LUM PEI YEE\] — \[CN250221\]
- \[MUHAMMAD AMIRUL AIMAN BIN MOHD RETHA\] — \[ CN260327\]
- \[NOR SARINA TASHA BINTI MAK SOM\] — \[CN260056\]
- \[MUHAMMAD SYAHMI IEZAMEL BIN ABD AZIZ\] — \[CN260375\]

## Assigned theme and core OS concepts

**Theme:** Volunteer coordination and event operations. The app gives volunteers a shared way to check in, set availability, select a workstation, and track shift or break time. Managers can use the operations dashboard to view the live roster, staffing by station, tasks, and incident information. This addresses the coordination problems of knowing who is available, where help is assigned, and how the event is progressing.

**System mechanisms visible in the codebase:**

- **Asynchronous I/O:** Firebase Authentication and Realtime Database operations are awaited without blocking UI rendering. Realtime listeners deliver profile and roster updates as data changes.
- **Concurrency and event-driven updates:** React effects subscribe to authentication and database events; cleanup functions release live subscriptions when relevant screens or users change.
- **State and memory management:** React state tracks account/profile data, loading and saving states, selected filters, and form values. Shift elapsed time is derived from timestamps and accumulated work duration rather than repeatedly storing a changing counter.
- **Persistent shared state:** Firebase stores account-linked volunteer profile, status, station, and shift data so devices can observe shared updates.
- **Platform resource handling:** Expo Router selects platform-appropriate navigation and UI implementations, with safe-area-aware layouts for mobile devices.

The repository does not implement operating-system process management or general-purpose local file handling; those concepts should not be claimed in the report.

## Requirements

- Node.js and npm
- Firebase project configuration for authentication and Realtime Database (see `firebaseConfig.js`)
- An Android emulator/device, iOS simulator/device, or a modern web browser for running the app

## Install, build, and run

Run these commands from the repository root. `package-lock.json` is committed, so `npm ci` installs the locked dependency versions.

```
npm ci
npm run lint
npx tsc --noEmit
npm run build
npm start
```

`npm run build` exports the web build using the `build` script in `package.json`. `npm start` starts Expo's development server; use its terminal shortcuts or run a target directly:

```
npm run web
npm run android
npm run ios
```

The iOS command requires macOS with an available iOS simulator. The Android command requires an Android emulator or connected device. Configure valid Firebase credentials and enable the required Firebase services before testing sign-in and shared data.

## Evaluator dashboard view toggle

The Volunteer / Supervisor dashboard preview switch is enabled in development builds. Normal production builds keep it off. For your lecturer, download or clone the GitHub project, open a terminal in its folder, and run this one command:

```
npm run demo
```

It installs the locked dependencies automatically when needed, then starts the web demo with the optional Volunteer / Supervisor view switch enabled. It works on Windows, macOS, and Linux and requires Node.js with npm installed. Sign in and use the **DEMO VIEW** buttons above the dashboard to switch views. Stop the demo with Ctrl+C.

For a static demo export instead, run `npm run build:demo`; this creates the web build in `dist/` with the switch enabled.

The switch changes the dashboard UI only: the authenticated Firebase profile role continues to control live data subscriptions and supervisor actions. A volunteer previewing the supervisor dashboard sees a clear Preview only notice and cannot acknowledge or modify live records. The normal `npm run build` command leaves the switch off; production hosting builds can opt in by setting `EXPO_PUBLIC_DEMO_VIEW_SWITCHER=true` before building.

## Presentation Video
[Watch our VolunteerSafe Presentation Video](https://youtu.be/04NrvF3EKfo?si=xg7aAMTJa1MIN1NF)


