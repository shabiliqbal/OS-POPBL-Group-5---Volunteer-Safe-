// Build a downloadable web demo with the evaluator dashboard switch enabled.
// The environment override is scoped to this child process and is not written
// into the normal production build configuration.
const { spawn } = require('node:child_process');
const path = require('node:path');

const expoCli = path.resolve(__dirname, '../node_modules/expo/bin/cli');
const child = spawn(process.execPath, [expoCli, 'export', '--platform', 'web'], {
  env: { ...process.env, EXPO_PUBLIC_DEMO_VIEW_SWITCHER: 'true' },
  stdio: 'inherit',
});

child.on('error', (error) => {
  console.error('Could not start the demo web build:', error.message);
  process.exitCode = 1;
});

child.on('exit', (code, signal) => {
  process.exitCode = code ?? (signal ? 1 : 0);
});
