# System \& User Flowcharts — VolunteerSafe

\# System \& User Flowcharts — VolunteerSafe

\## 1. Volunteer Check-In, Shift Lifecycle \& Incident Reporting Flow

\`\`\`mermaid

flowchart TD

Start(\[Launch VolunteerSafe\]) --\> AuthCheck{Firebase Auth\\nSigned In?}

AuthCheck -- No --\> AuthForm\[Create Account or Sign In\\nsrc/app/index.tsx\]

AuthForm --\> ProfileCheck

AuthCheck -- Yes --\> ProfileCheck{Profile Exists in\\n/volunteers/uid?}

ProfileCheck -- No --\> CreateProfile\[Enter Name \& Choose Avatar\\nsaveVolunteerProfile\]

CreateProfile --\> ProfileScreen

ProfileCheck -- Yes --\> ProfileScreen\[Profile Check-In Screen\\nDefault: ON\_SHIFT / Unassigned\]

ProfileScreen --\> AssignStation\[Select Workstation\\nMain Stage, Registration, Aid Station,\\nStarting Point, Information Desk\]

AssignStation --\> SetAvail\[Set Availability Status\\nHelping / Busy / No Task\]

SetAvail --\> LiveOps\[Open Live Ops Dashboard\\nsrc/app/dashboard.tsx\]

LiveOps --\> ActiveDuty{Active Duty Actions}

ActiveDuty -- "Take Break" --\> OnBreak\[Set shiftStatus = ON\_BREAK\\nPause workPeriodStartedAt \& accumulate shiftWorkedMs\]

OnBreak -- "Resume Shift" --\> OnShift\[Set shiftStatus = ON\_SHIFT\\nStart new workPeriodStartedAt\]

OnShift --\> ActiveDuty

ActiveDuty -- "Report Incident" --\> IncidentForm\[Select Type, Location \& Description\\npush to /incidents\]

IncidentForm --\> ActiveDuty

ActiveDuty -- "Clock Out" --\> OffShift\[Set shiftStatus = OFF\_SHIFT\\nReset workstation = Unassigned \& status = No Task\]

OffShift --\> End(\[Shift Completed\])

\`\`\`

\---

\## 2. Multithreading \& IPC Data Flow (Incident Alert \& Supervisor Override)

\`\`\`mermaid

sequenceDiagram

actor Volunteer

participant UI as Main UI Thread (dashboard.tsx)

participant Guard as Concurrency Lock (sendingIncident)

participant Worker as Background Thread / Firebase SDK

participant RTDB as Firebase Realtime Database (/incidents)

participant Supervisor as Supervisor Client (Subscribed Process)

Volunteer-\>\>UI: Fill Incident Form \& Tap "SEND INCIDENT ALERT"

UI-\>\>Guard: Check !sendingIncident \& set sendingIncident = true

Guard-\>\>Worker: Dispatch async push(ref(database, "incidents"), report)

Note over UI,Worker: Main UI thread continues ticking 1s shift clock without blocking

Worker-\>\>RTDB: Write new incident node (status: "OPEN")

RTDB--\>\>Supervisor: Push real-time snapshot via onValue(ref("incidents"))

Supervisor-\>\>Supervisor: Update OPEN alert badge \& render incident card

RTDB--\>\>Worker: Resolve Promise

Worker--\>\>Guard: Clear sendingIncident = false \& display confirmation notice

\`\`\`
