# VolunteerSafe — User and Incident Flows

## Volunteer check-in and shift lifecycle

```mermaid
flowchart TD
  START([Launch VolunteerSafe]) --> AUTH{Signed in?}
  AUTH -- No --> SIGNIN[Create account or sign in]
  SIGNIN --> PROFILE
  AUTH -- Yes --> PROFILE{Volunteer profile exists?}
  PROFILE -- No --> CREATE[Enter name and choose avatar]
  CREATE --> DASH[Open dashboard]
  PROFILE -- Yes --> DASH
  DASH --> STATION[Choose workstation]
  STATION --> HELP[Choose Helping or Standby]
  HELP --> SHIFT{Shift action}
  SHIFT -- Take break --> BREAK[Set On Break and pause work timer]
  BREAK -- Resume --> ON[Set On Shift and start active work period]
  ON --> SHIFT
  SHIFT -- Clock out --> OFF[Set Off Shift and release workstation]
  SHIFT -- Report incident --> REPORT[Enter type, location, and description]
  REPORT --> FIREBASE[(Save real incident to Firebase)]
  FIREBASE --> DASH
  OFF --> END([Shift complete])
```

## Supervisor incident and CP2 chaos-test flow

```mermaid
flowchart TD
  SUP[Supervisor dashboard] --> LIVE[Subscribe to real Firebase incident reports]
  LIVE --> FEED[Merge and sort open alerts before resolved alerts]
  SUP --> RUN[Run Chaos Scenario]
  RUN --> ROUTINE[Create two local priority-3 telemetry alerts]
  ROUTINE --> EMERGENCY[Enqueue local CP2 medical emergency at priority 1]
  EMERGENCY --> ORDER[Sort open alerts by priority, then newest first]
  ORDER --> LOG[Log enqueue, preemption, and queue order]
  ORDER --> FEED
  FEED --> ACTION{Alert type and status?}
  ACTION -- Local demo alert --> RESOLVE[Resolve in local dashboard state]
  ACTION -- Firebase report --> ACK[Acknowledge in Firebase]
  RESOLVE --> LOGDONE[Log local resolution]
  ACK --> LIVE
  CLEAR[Clear Demo Alerts] --> LOCALONLY[Remove local generated alerts only]
```

The CP2 scenario models priority routing in application code. It does not create an operating-system interrupt or write generated alerts to Firebase.
