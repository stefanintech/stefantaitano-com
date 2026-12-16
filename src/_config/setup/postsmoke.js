import {spawnSync} from 'node:child_process';
import {existsSync} from 'node:fs';

if (process.env.GITHUB_ACTIONS === 'true') {
  const env = {...process.env};
  if (!env.PUPPETEER_EXECUTABLE_PATH) {
    const {default: puppeteer} = await import('puppeteer');
    const pinned = puppeteer.executablePath();
    const runner = '/usr/bin/google-chrome';
    if (!existsSync(pinned)) {
      if (!existsSync(runner)) throw new Error(`Chrome not found at ${pinned} or ${runner}`);
      env.PUPPETEER_EXECUTABLE_PATH = runner;
    }
  }
  const {status, error} = spawnSync('npm', ['run', 'test:a11y'], {stdio: 'inherit', env});
  if (error) throw error;
  process.exitCode = status ?? 1;
}
