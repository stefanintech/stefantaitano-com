import {spawnSync} from 'node:child_process';

if (process.env.GITHUB_ACTIONS === 'true') {
  const {status, error} = spawnSync('npm', ['run', 'test:a11y'], {stdio: 'inherit'});
  if (error) throw error;
  process.exitCode = status ?? 1;
}
