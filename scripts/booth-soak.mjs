import { spawn, execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { cpus, platform, release, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const TIME_SCALE = 20;
const SAMPLE_EVERY = 25;
const VIEWPORT = { width: 1440, height: 900 };

function parseRuns(args) {
  let runs = 200;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--runs') {
      runs = Number(args[++i]);
    } else if (arg.startsWith('--runs=')) {
      runs = Number(arg.slice('--runs='.length));
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }
  if (!Number.isSafeInteger(runs) || runs < 1 || runs > 10_000) {
    throw new Error('--runs must be a whole number between 1 and 10000.');
  }
  return runs;
}

function chromePath() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  if (platform() === 'darwin') return '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  if (platform() === 'linux') {
    for (const command of ['google-chrome', 'chromium', 'chromium-browser']) {
      try {
        return execFileSync('which', [command], { encoding: 'utf8' }).trim();
      } catch { /* Try the next common Chrome executable. */ }
    }
    for (const candidate of ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser']) {
      if (existsSync(candidate)) return candidate;
    }
  }
  throw new Error('Chrome was not found. Set CHROME_PATH to the Chrome or Chromium executable.');
}

class DevTools {
  constructor(socket) {
    this.socket = socket;
    this.nextId = 0;
    this.pending = new Map();
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(String(event.data));
      if (!message.id) return;
      const pending = this.pending.get(message.id);
      if (!pending) return;
      clearTimeout(pending.timeout);
      this.pending.delete(message.id);
      if (message.error) pending.reject(new Error(`${pending.method}: ${message.error.message}`));
      else pending.resolve(message.result ?? {});
    });
    socket.addEventListener('close', () => {
      for (const pending of this.pending.values()) {
        clearTimeout(pending.timeout);
        pending.reject(new Error('Chrome DevTools connection closed.'));
      }
      this.pending.clear();
    });
  }

  static async connect(url) {
    const socket = new WebSocket(url);
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true });
      socket.addEventListener('error', () => reject(new Error('Could not connect to Chrome DevTools.')), { once: true });
    });
    return new DevTools(socket);
  }

  call(method, params = {}) {
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Chrome DevTools call timed out: ${method}`));
      }, 30_000);
      this.pending.set(id, { method, resolve, reject, timeout });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(expression) {
    const response = await this.call('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (response.exceptionDetails) {
      throw new Error(response.exceptionDetails.exception?.description ?? response.exceptionDetails.text);
    }
    return response.result?.value;
  }

  close() {
    this.socket.close();
  }
}

async function waitForDevTools(portFile, chrome) {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    if (chrome.launchError) throw chrome.launchError;
    if (chrome.exitCode !== null) throw new Error(`Chrome exited before starting (code ${chrome.exitCode}).`);
    try {
      const [port] = (await readFile(portFile, 'utf8')).trim().split('\n');
      if (Number(port) > 0) return Number(port);
    } catch { /* Chrome has not written its DevTools port yet. */ }
    await sleep(50);
  }
  throw new Error('Timed out waiting for Chrome DevTools to start.');
}

async function waitForPage(port, chrome) {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    if (chrome.launchError) throw chrome.launchError;
    if (chrome.exitCode !== null) throw new Error(`Chrome exited while opening the soak build (code ${chrome.exitCode}).`);
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/list`);
      const targets = await response.json();
      const page = targets.find((target) => target.type === 'page' && target.url.startsWith('file://'));
      if (page?.webSocketDebuggerUrl) return page.webSocketDebuggerUrl;
    } catch { /* Chrome's local DevTools endpoint is not ready yet. */ }
    await sleep(50);
  }
  throw new Error('Timed out waiting for the local file page in Chrome.');
}

async function waitForState(devtools, predicate, description, timeoutMs = 5_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const state = await devtools.evaluate('window.skyshot?.state() ?? null');
    if (state && predicate(state)) return state;
    await sleep(8);
  }
  const current = await devtools.evaluate('window.skyshot?.state() ?? null').catch(() => null);
  throw new Error(`Timed out waiting for ${description}; last state: ${JSON.stringify(current)}`);
}

async function clientPoint(devtools, x, y) {
  return devtools.evaluate(`window.skyshot.toClient(${x}, ${y})`);
}

async function moveLogical(devtools, x, y) {
  const [clientX, clientY] = await clientPoint(devtools, x, y);
  await devtools.call('Input.dispatchMouseEvent', {
    type: 'mouseMoved', x: clientX, y: clientY, button: 'none', buttons: 0, pointerType: 'mouse',
  });
}

async function clickLogical(devtools, x, y) {
  const [clientX, clientY] = await clientPoint(devtools, x, y);
  await devtools.call('Input.dispatchMouseEvent', {
    type: 'mouseMoved', x: clientX, y: clientY, button: 'none', buttons: 0, pointerType: 'mouse',
  });
  await devtools.call('Input.dispatchMouseEvent', {
    type: 'mousePressed', x: clientX, y: clientY, button: 'left', buttons: 1, clickCount: 1, pointerType: 'mouse',
  });
  await devtools.call('Input.dispatchMouseEvent', {
    type: 'mouseReleased', x: clientX, y: clientY, button: 'left', buttons: 0, clickCount: 1, pointerType: 'mouse',
  });
}

async function playFlick(devtools, visit, rng) {
  await waitForState(devtools, (state) => state.phase === 'play' && state.round?.kind === 'flick', 'Flick round');
  let attempts = 0;
  const deadline = Date.now() + 8_000;
  while (Date.now() < deadline) {
    const state = await devtools.evaluate('window.skyshot.state()');
    if (state.phase !== 'play' || state.round?.kind !== 'flick') return;
    const target = state.round.target;
    if (!target) { await sleep(5); continue; }
    const miss = attempts % 9 === 5;
    attempts++;
    const offsetX = miss ? 0 : (rng() * 2 - 1) * target.r * 0.3;
    const offsetY = miss ? -(target.r + 85) : (rng() * 2 - 1) * target.r * 0.3;
    await clickLogical(devtools, target.x + offsetX, target.y + offsetY);
  }
  throw new Error(`Visit ${visit}: Flick did not finish in time.`);
}

async function playTrack(devtools, visit, rng) {
  await waitForState(devtools, (state) => state.phase === 'play' && state.round?.kind === 'track', 'Track round');
  const deadline = Date.now() + 8_000;
  while (Date.now() < deadline) {
    const state = await devtools.evaluate('window.skyshot.state()');
    if (state.phase !== 'play' || state.round?.kind !== 'track') return;
    const error = state.round.r * 0.38;
    await moveLogical(devtools, state.round.x + (rng() * 2 - 1) * error, state.round.y + (rng() * 2 - 1) * error);
    await sleep(20);
  }
  throw new Error(`Visit ${visit}: Track did not finish in time.`);
}

async function dispatchKey(devtools, character) {
  const key = character.toLowerCase();
  const digit = /^[0-9]$/.test(character);
  const code = digit ? `Digit${character}` : `Key${character.toUpperCase()}`;
  const virtualKeyCode = character.toUpperCase().charCodeAt(0);
  await devtools.call('Input.dispatchKeyEvent', {
    type: 'keyDown', key, code, windowsVirtualKeyCode: virtualKeyCode,
    text: character, unmodifiedText: character,
  });
  await devtools.call('Input.dispatchKeyEvent', {
    type: 'keyUp', key, code, windowsVirtualKeyCode: virtualKeyCode,
  });
}

async function playReact(devtools, visit, rng) {
  await waitForState(devtools, (state) => state.phase === 'play' && state.round?.kind === 'react', 'React round');
  const earlyTrials = new Set();
  const addEarlyClick = visit % 5 === 2;
  const deadline = Date.now() + 8_000;
  while (Date.now() < deadline) {
    const state = await devtools.evaluate('window.skyshot.state()');
    if (state.phase !== 'play' || state.round?.kind !== 'react') return;
    if (state.round.phase === 'wait' && addEarlyClick && state.round.trial === 0 && !earlyTrials.has(0)) {
      earlyTrials.add(0);
      await clickLogical(devtools, 960, 540);
    } else if (state.round.phase === 'flash') {
      await sleep(7 + Math.floor(rng() * 9));
      const current = await devtools.evaluate('window.skyshot.state()');
      if (current.phase === 'play' && current.round?.kind === 'react' && current.round.phase === 'flash') {
        await clickLogical(devtools, 960, 540);
      }
    } else {
      await sleep(6);
    }
  }
  throw new Error(`Visit ${visit}: React did not finish in time.`);
}

async function abandonMidRun(devtools, visit) {
  await waitForState(devtools, (state) => state.phase === 'play' && state.round?.kind === 'flick', 'Flick before mid-run walkaway');
  const state = await devtools.evaluate('window.skyshot.state()');
  if (state.round.target) await clickLogical(devtools, state.round.target.x, state.round.target.y);
  await waitForState(devtools, (current) => current.phase === 'attract', `mid-run idle reset for visit ${visit}`, 2_500);
}

async function saveScore(devtools, visit) {
  await waitForState(devtools, (state) => state.phase === 'results', 'score card');
  await clickLogical(devtools, 1295, 590);
  const initials = ['BOT', 'SKY', 'C9X'][visit % 3];
  for (const character of initials) await dispatchKey(devtools, character);
  await clickLogical(devtools, 1460, 846);
  await waitForState(devtools, (state) => state.phase === 'saved', 'saved score card');
  await waitForState(devtools, (state) => state.phase === 'attract', `saved reset for visit ${visit}`, 2_000);
}

function percentile(values, fraction) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * fraction) - 1)];
}

function roundTo(value, digits = 2) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

async function sample(devtools, run, cursor) {
  await devtools.call('HeapProfiler.collectGarbage');
  const performance = await devtools.call('Performance.getMetrics');
  const metrics = new Map(performance.metrics.map((metric) => [metric.name, metric.value]));
  const heapBytes = metrics.get('JSHeapUsedSize');
  const jsListeners = metrics.get('JSEventListeners');
  if (heapBytes === undefined || jsListeners === undefined) {
    throw new Error('Chrome did not provide JSHeapUsedSize and JSEventListeners metrics.');
  }
  const domNodes = await devtools.evaluate('document.getElementsByTagName("*").length');
  const state = await devtools.evaluate('window.skyshot.state()');
  const frameBatch = await devtools.evaluate(`window.skyshot.frameTimesSince(${cursor})`);
  if (frameBatch.dropped > 0) throw new Error(`Frame timing ring dropped ${frameBatch.dropped} samples before run ${run}.`);
  const times = frameBatch.times;
  return {
    run,
    heapMiB: roundTo(heapBytes / (1024 * 1024)),
    domNodes,
    jsListeners,
    frameP50: roundTo(percentile(times, 0.5), 3),
    frameP95: roundTo(percentile(times, 0.95), 3),
    frameMax: roundTo(times.reduce((max, time) => Math.max(max, time), 0), 3),
    frameCount: times.length,
    nextCursor: frameBatch.nextCursor,
    savedScores: state.savedScores,
    scoreStorageBytes: state.scoreStorageBytes,
    frames: times,
  };
}

function machineSummary() {
  if (platform() === 'darwin') {
    const version = execFileSync('sw_vers', ['-productVersion'], { encoding: 'utf8' }).trim();
    return `macOS ${version}; ${cpus()[0]?.model ?? 'CPU model unavailable'}`;
  }
  return `${platform()} ${release()}; ${cpus()[0]?.model ?? 'CPU model unavailable'}`;
}

function buildReport({ runs, version, machine, startedAt, endedAt, endings, samples }) {
  const allFrames = samples.flatMap((entry) => entry.frames);
  const first = samples[0];
  const last = samples.at(-1);
  const heapDelta = last.heapMiB - first.heapMiB;
  const memoryThreshold = Math.max(5, first.heapMiB * 0.2);
  const memoryFlat = Math.abs(heapDelta) <= memoryThreshold;
  const p50 = percentile(allFrames, 0.5);
  const p95 = percentile(allFrames, 0.95);
  const max = allFrames.reduce((value, time) => Math.max(value, time), 0);
  const timeMs = endedAt - startedAt;
  const rows = samples.map((entry) => `| ${entry.run} | ${entry.heapMiB.toFixed(2)} | ${entry.domNodes} | ${entry.jsListeners} | ${entry.frameP50.toFixed(3)} / ${entry.frameP95.toFixed(3)} / ${entry.frameMax.toFixed(3)} (${entry.frameCount.toLocaleString('en-US')}) | ${entry.savedScores} | ${entry.scoreStorageBytes.toLocaleString('en-US')} |`).join('\n');
  const memoryVerdict = memoryFlat
    ? `Memory stayed broadly flat after forced garbage collection: ${first.heapMiB.toFixed(2)} MiB at the first sample and ${last.heapMiB.toFixed(2)} MiB at the last (change ${heapDelta >= 0 ? '+' : ''}${heapDelta.toFixed(2)} MiB; the flat threshold is the larger of 5 MiB or 20%).`
    : `Memory did not stay flat after forced garbage collection: ${first.heapMiB.toFixed(2)} MiB at the first sample and ${last.heapMiB.toFixed(2)} MiB at the last (change ${heapDelta >= 0 ? '+' : ''}${heapDelta.toFixed(2)} MiB).`;
  const frameVerdict = p95 <= 16.7
    ? `Frame work p50/p95/max was ${p50.toFixed(3)} / ${p95.toFixed(3)} / ${max.toFixed(3)} ms; the p95 stayed within the 16.7 ms 60 fps budget${max > 16.7 ? ', with an occasional peak over budget' : ', including the peak'}.`
    : `Frame work p50/p95/max was ${p50.toFixed(3)} / ${p95.toFixed(3)} / ${max.toFixed(3)} ms; p95 exceeded the 16.7 ms 60 fps budget.`;
  const resetVerdict = endings.completedCleanly === runs
    ? `Every visit reset cleanly to the attract screen (${endings.completedCleanly}/${runs}).`
    : `Only ${endings.completedCleanly}/${runs} visits reset cleanly.`;

  return `# Booth soak report

- **Date:** ${new Date().toISOString().slice(0, 10)}
- **Chrome:** ${version}
- **Machine:** ${machine}
- **Runs played:** ${runs} (${(timeMs / 60_000).toFixed(2)} minutes)
- **Game time scale:** ${TIME_SCALE}× (passed to the soak build in the local file URL)
- **Endings:** ${endings.saved} saved initials, ${endings.cardWalkaways} score-card walkaways, ${endings.midRunWalkaways} mid-run walkaways

Samples are taken every ${SAMPLE_EVERY} visits, with a final partial batch when needed; each sample follows a forced garbage collection. Frame measurements are the work time inside the game loop, not headless Chrome's reported frame rate; lower is better against the 16.7 ms budget.

| Runs | JS heap after GC (MiB) | DOM nodes | JS listeners | Frame work p50 / p95 / max (ms) (frames) | Saved scores | Score storage (bytes) |
|---:|---:|---:|---:|---:|---:|---:|
${rows}

## Verdict

${memoryVerdict} ${frameVerdict} ${resetVerdict}
`;
}

async function main() {
  const runs = parseRuns(process.argv.slice(2));
  const browser = chromePath();
  if (!existsSync(browser)) throw new Error(`Chrome executable not found: ${browser}`);

  const temporaryDirectory = await mkdtemp(join(tmpdir(), 'skyshot-booth-soak-'));
  const outputDirectory = join(temporaryDirectory, 'build');
  const profileDirectory = join(temporaryDirectory, 'chrome-profile');
  let devtools;
  let chrome;
  let chromeExit;
  try {
    execFileSync(process.execPath, [join(ROOT, 'node_modules/vite/bin/vite.js'), 'build', '--mode', 'soak', '--outDir', outputDirectory, '--emptyOutDir'], {
      cwd: ROOT,
      stdio: 'inherit',
      env: process.env,
    });
    const outputFiles = await readdir(outputDirectory);
    if (outputFiles.length !== 1 || outputFiles[0] !== 'index.html') {
      throw new Error(`Soak build is not self-contained: ${outputFiles.join(', ')}`);
    }

    const pageUrl = new URL(pathToFileURL(join(outputDirectory, 'index.html')));
    pageUrl.searchParams.set('timeScale', String(TIME_SCALE));
    const args = [
      '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
      '--disable-background-networking', '--disable-default-apps', '--disable-extensions', '--disable-sync',
      '--mute-audio', `--window-size=${VIEWPORT.width},${VIEWPORT.height}`,
      '--remote-debugging-port=0', `--user-data-dir=${profileDirectory}`, pageUrl.href,
    ];
    if (typeof process.getuid === 'function' && process.getuid() === 0) args.unshift('--no-sandbox');
    chrome = spawn(browser, args, { stdio: 'ignore' });
    chrome.launchError = null;
    chrome.once('error', (error) => { chrome.launchError = error; });
    chromeExit = new Promise((resolveExit) => chrome.once('close', (code, signal) => resolveExit({ code, signal })));

    const port = await waitForDevTools(join(profileDirectory, 'DevToolsActivePort'), chrome);
    const versionResponse = await fetch(`http://127.0.0.1:${port}/json/version`);
    if (!versionResponse.ok) throw new Error(`Chrome DevTools version endpoint returned ${versionResponse.status}.`);
    const versionInfo = await versionResponse.json();
    const pageSocket = await waitForPage(port, chrome);
    devtools = await DevTools.connect(pageSocket);
    await devtools.call('Page.enable');
    await devtools.call('Runtime.enable');
    await devtools.call('Performance.enable');
    await devtools.call('HeapProfiler.enable');
    await devtools.call('Emulation.setDeviceMetricsOverride', {
      ...VIEWPORT, deviceScaleFactor: 1, mobile: false,
    });
    await devtools.call('Page.bringToFront');
    await waitForState(devtools, (state) => state.phase === 'attract', 'game startup', 10_000);
    const initial = await devtools.evaluate('window.skyshot.timeScale');
    if (initial !== TIME_SCALE) throw new Error(`Expected ${TIME_SCALE}× game clock, got ${initial}.`);

    const startedAt = Date.now();
    let frameCursor = 0;
    const endings = { saved: 0, cardWalkaways: 0, midRunWalkaways: 0, completedCleanly: 0 };
    const samples = [];
    let randomState = 0x51a7;
    const rng = () => {
      randomState ^= randomState << 13;
      randomState ^= randomState >>> 17;
      randomState ^= randomState << 5;
      return (randomState >>> 0) / 0x1_0000_0000;
    };

    for (let visit = 1; visit <= runs; visit++) {
      const endingSlot = (visit - 1) % 10;
      const ending = endingSlot === 4 ? 'midRunWalkaways' : endingSlot === 9 ? 'cardWalkaways' : 'saved';
      const before = await devtools.evaluate('window.skyshot.state()');
      if (before.phase !== 'attract') throw new Error(`Visit ${visit} started in ${before.phase}, not attract.`);
      await clickLogical(devtools, 960, 540);

      if (ending === 'midRunWalkaways') {
        await abandonMidRun(devtools, visit);
      } else {
        await playFlick(devtools, visit, rng);
        await playTrack(devtools, visit, rng);
        await playReact(devtools, visit, rng);
        await waitForState(devtools, (state) => state.phase === 'results', `score card for visit ${visit}`);
        if (ending === 'saved') await saveScore(devtools, visit);
        else await waitForState(devtools, (state) => state.phase === 'attract', `score-card idle reset for visit ${visit}`, 2_500);
      }

      const clean = await waitForState(devtools, (state) => state.phase === 'attract', `clean attract screen after visit ${visit}`, 2_500);
      if (clean.round !== null || clean.roundIndex !== 0 || clean.score !== 0 || clean.initials !== 'AAA'
        || clean.effects.active !== 0 || clean.queuedEvents !== 0
        || clean.effects.sparks !== 360 || clean.effects.labels !== 32 || clean.effects.rings !== 24) {
        throw new Error(`Visit ${visit} did not reset cleanly: ${JSON.stringify(clean)}`);
      }
      endings[ending]++;
      endings.completedCleanly++;

      if (visit % SAMPLE_EVERY === 0 || visit === runs) {
        const row = await sample(devtools, visit, frameCursor);
        frameCursor = row.nextCursor;
        samples.push(row);
        console.log(`Run ${visit}/${runs}: heap ${row.heapMiB.toFixed(2)} MiB, frame p95 ${row.frameP95.toFixed(3)} ms, ${row.savedScores} scores saved.`);
      }
    }

    const endedAt = Date.now();
    const report = buildReport({
      runs,
      version: versionInfo.Browser ?? versionInfo['User-Agent'] ?? 'Chrome version unavailable',
      machine: machineSummary(),
      startedAt,
      endedAt,
      endings,
      samples,
    });
    const reportPath = join(ROOT, 'docs/booth-soak.md');
    const { writeFile } = await import('node:fs/promises');
    await writeFile(reportPath, report, 'utf8');
    console.log(`\nSoak complete in ${((endedAt - startedAt) / 60_000).toFixed(2)} minutes. Report written to docs/booth-soak.md.`);
  } finally {
    devtools?.close();
    if (chrome && chrome.exitCode === null) {
      chrome.kill('SIGTERM');
      const closed = await Promise.race([chromeExit, sleep(3_000).then(() => null)]);
      if (!closed && chrome.exitCode === null) {
        chrome.kill('SIGKILL');
        await chromeExit;
      }
    }
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});