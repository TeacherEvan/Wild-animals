/**
 * Four-angle diagnostic renders for the surgical-building QA gate.
 *
 * Creative brief has no reference mask, so the IoU gate is skipped; mesh/vertex
 * and bounds checks plus these renders remain mandatory. Run with:
 *   node demos/capture-diagnostics.mjs
 */

import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';

const PORT = 8123;
const BASE = `http://127.0.0.1:${PORT}`;
const OUT = 'artifacts/3d-qa';
const ANGLES = ['front_0', 'right_90', 'top_ortho', 'iso_45'];
const HABITATS = ['savanna', 'forest', 'ocean', 'jungle'];
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

mkdirSync(OUT, { recursive: true });
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], {
  stdio: 'ignore',
});

// Watchdog: a hung browser must not leave the QA loop running forever.
setTimeout(() => {
  console.error('[diagnostics] watchdog timeout');
  server.kill();
  process.exit(1);
}, 150000).unref();

let browser = null;

async function main() {
  console.log('[diagnostics] starting static server');
  await wait(700);
  console.log('[diagnostics] launching chromium');
  browser = await chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  console.log('[diagnostics] chromium ready');
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  page.setDefaultTimeout(12000);
  page.on('console', (message) => {
    if (message.type() === 'error') console.log(`[browser] ${message.text()}`);
  });
  page.on('pageerror', (error) => console.log(`[pageerror] ${error.message}`));

  const jobs = [];
  for (const habitat of HABITATS) {
    for (const angle of ANGLES) {
      if (habitat !== 'savanna' && angle !== 'front_0') continue;
      jobs.push({ habitat, angle });
    }
  }

  for (const { habitat, angle } of jobs) {
    const url = `${BASE}/demos/habitat-3d.html?habitat=${habitat}&angle=${angle}`;
    console.log(`[diagnostics] ${habitat}/${angle}`);
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.__viewer), null, { timeout: 12000 });
    await page.waitForTimeout(300);
    const stats = await page.evaluate(() => window.__viewer.stats());
    const file = `${OUT}/${habitat}_${angle}.png`;
    await page.screenshot({ path: file });
    console.log(`${file} — ${stats.triangles} tris, supported=${stats.supported}`);
  }
}

main()
  .then(() => {
    console.log('[diagnostics] complete');
  })
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await browser?.close().catch(() => {});
    server.kill();
  });
