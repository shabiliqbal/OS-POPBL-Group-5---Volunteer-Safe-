// One-command lecturer demo launcher: install locked dependencies if needed,
// then start Expo web with the evaluator view switcher enabled.
const { existsSync } = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const projectRoot = path.resolve(__dirname, '..');
const expoCli = path.join(projectRoot, 'node_modules', 'expo', 'bin', 'cli');

if (!existsSync(expoCli)) {
  const npmCli = process.env.npm_execpath;
  if (!npmCli) {
    console.error('Run this launcher with `npm run demo` so npm can install dependencies.');
    process.exit(1);
  }

  console.log('Installing the locked project dependencies for the demo…');
  const install = spawnSync(process.execPath, [npmCli, 'ci'], {
    cwd: projectRoot,
    stdio: 'inherit',
    env: process.env,
  });
  if (install.status !== 0) process.exit(install.status ?? 1);
}

const demo = spawn(process.execPath, [expoCli, 'start', '--web'], {
  cwd: projectRoot,
  stdio: 'inherit',
  env: { ...process.env, EXPO_PUBLIC_DEMO_VIEW_SWITCHER: 'true' },
});

demo.on('error', (error) => {
  console.error('Could not start the VolunteerSafe demo:', error.message);
  process.exitCode = 1;
});

demo.on('exit', (code, signal) => {
  process.exitCode = code ?? (signal ? 1 : 0);
});
