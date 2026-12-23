# AI Log

- Added a demo-gated Volunteer / Supervisor dashboard view switcher for evaluator previews. It changes local UI presentation only; the authenticated Firebase role remains the source of truth for live subscriptions and privileged writes. Non-supervisor accounts see Preview only notices for supervisor-only actions.
- Added `npm run build:demo` to export a lecturer-ready web demo with the view switcher enabled; the standard production build still leaves the switcher disabled by default.
- Added the one-command `npm run demo` lecturer launcher. It installs locked dependencies when missing and starts Expo web with the evaluator switch enabled.
