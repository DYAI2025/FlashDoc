#!/usr/bin/env node
/**
 * I10 / FLAS-11: checks one built package, and nothing else. Unpacks the given
 * ZIP once, runs every suite against that folder and writes a report that
 * names commit, version, browser and hash. Any failure, any missing tool and
 * any suite without a passed check makes the package "not acceptable".
 *
 * Usage: bash scripts/build-zip.sh
 *        node scripts/accept.mjs FlashDoc-v3.3.zip <new-report-dir> [parallel]
 * Needs: FLASHDOC_TEST_DEPS (scripts/install-test-deps.sh), Playwright with
 *        Chromium, xvfb-run, xdotool, ImageMagick, mount rights (full disk).
 */
import { execFile, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const here = import.meta.dirname || path.dirname(new URL(import.meta.url).pathname);
const repo = path.join(here, '..');
const [zipArg, outArg, parallel = '4'] = process.argv.slice(2);
if (!zipArg || !outArg) { console.error('usage: accept.mjs <zip> <report-dir> [parallel]'); process.exit(2); }
const zip = path.resolve(zipArg);
const out = path.resolve(outArg);
if (fs.existsSync(out) && fs.readdirSync(out).length) { console.error('The report folder is not empty: ' + out); process.exit(2); }
fs.mkdirSync(path.join(out, 'logs'), { recursive: true });

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'flashdoc-candidate-'));
execFileSync('unzip', ['-q', zip, '-d', root]);
const git = (...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' }).trim();
const { chromium } = await import('./lib/browser.mjs');
const browser = await chromium.launch({ channel: process.env.FLASHDOC_PW_CHANNEL || 'chromium' });
const report = {
  createdAt: new Date().toISOString(), commit: git('rev-parse', 'HEAD'), uncommittedFiles: git('status', '--porcelain').split('\n').filter(Boolean).length,
  version: JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8')).version,
  zip: path.basename(zip), bytes: fs.statSync(zip).size, sha256: createHash('sha256').update(fs.readFileSync(zip)).digest('hex'),
  browser: 'Chromium ' + browser.version(), node: process.version, system: `${os.platform()} ${os.arch()}`, suites: []
};
await browser.close();

const XVFB = ['xvfb-run', '-a', '-s', '-screen 0 1280x900x24', 'node'];
const parts = (count, file) => Array.from({ length: count }, (_, i) => [`${file} ${i + 1}/${count}`, 'browser', [file, root, `${i + 1}/${count}`]]);
// "source": reads the repository, whose files are compared with the package.
const suites = [
  ['package', 'package', ['validate-extension.cjs', root]],
  ['package-probe-test.cjs', 'package', ['package-probe-test.cjs', root]],
  ...['detection-check.js', 'v3-features-test.cjs', 'format-quality-test.cjs'].map((f) => [f, 'source', [f]]),
  ...['flas-6-contract-test.cjs', 'document-model-test.cjs', 'export-contract-test.cjs', 'markdown-contract-test.cjs', 'markdown-roundtrip-contract-test.cjs', 'pdf-contract-test.cjs', 'json-contract-test.cjs', 'file-name-contract-test.cjs', 'source-contract-test.cjs', 'locale-contract-test.cjs', 'menu-contract-test.cjs', 'ai-context-contract-test.cjs'].map((f) => [f, 'produced data', [f, root]]),
  ...['e2e-smoke.mjs', 'flas-6-e2e.mjs', 'selection-e2e.mjs', 'capture-cases-e2e.mjs', 'html-document-e2e.mjs', 'json-e2e.mjs', 'privacy-e2e.mjs', 'names-source-e2e.mjs', 'content-edge-e2e.mjs', 'settings-reach-e2e.mjs', 'clipboard-e2e.mjs', 'expand-e2e.mjs', 'ai-context-e2e.mjs', 'counters-e2e.mjs'].map((f) => [f, 'browser', [f, root]]),
  ...parts(2, 'save-states-e2e.mjs'), ...parts(10, 'ui-e2e.mjs'),
  ...['native-menu-e2e.mjs', 'on-click-access-e2e.mjs', 'tab-change-e2e.mjs'].map((f) => [f, 'browser, real mouse and menus', [f, root], XVFB])
];
const forgotten = fs.readdirSync(here).filter((f) => /(test\.cjs|e2e.*\.mjs|check\.js)$/.test(f) && !suites.some(([, , [file]]) => file === f));
if (forgotten.length) { console.error('Suites without a place in accept.mjs: ' + forgotten); process.exit(2); }

const packed = fs.readdirSync(root, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.relative(root, path.join(e.parentPath || e.path, e.name)));
const different = packed.filter((f) => !fs.existsSync(path.join(repo, f)) || !fs.readFileSync(path.join(repo, f)).equals(fs.readFileSync(path.join(root, f))));
report.suites.push({ name: 'package equals repository', evidence: 'package', exit: different.length ? 1 : 0, passed: packed.length - different.length, seconds: 0 });
if (different.length) console.error('Different from the repository: ' + different.join(', '));

const run = ([name, evidence, [file, ...args], prefix = [process.execPath]]) => new Promise((done) => {
  const start = Date.now();
  execFile(prefix[0], [...prefix.slice(1), path.join(here, file), ...args], { cwd: repo, timeout: 240000, maxBuffer: 1 << 27, killSignal: 'SIGKILL' }, (error, stdout, stderr) => {
    const log = stdout + stderr;
    fs.writeFileSync(path.join(out, 'logs', name.replace(/[ /]+/g, '-') + '.log'), log);
    const text = log.replace(/\x1b\[\d+m/g, '');
    const passed = Number(text.match(/(\d+) passed/)?.[1] || text.match(/Passed: (\d+)/)?.[1] || (text.match(/[✓✔]|\bOK\b|\bPASS\b/g) || []).length);
    const suite = { name, evidence, exit: error ? (Number.isInteger(error.code) ? error.code : 1) : 0, passed, seconds: Math.round((Date.now() - start) / 100) / 10 };
    if (!passed) suite.exit ||= 1; // nothing checked is not a pass
    report.suites.push(suite);
    console.log(`${suite.exit ? 'FAIL' : 'ok  '} ${name} (${passed}, ${suite.seconds} s)`);
    if (suite.exit) console.log(text.split('\n').filter((l) => /✗|rror/.test(l)).slice(0, 8).join('\n'));
    done();
  });
});
const queue = [...suites];
await Promise.all(Array.from({ length: Number(parallel) }, async () => { while (queue.length) await run(queue.shift()); }));
fs.rmSync(root, { recursive: true, force: true });

report.accepted = report.suites.every((s) => s.exit === 0);
fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 2) + '\n');
fs.writeFileSync(path.join(out, 'report.md'), `# FlashDoc ${report.version}: package check

| | |
|---|---|
| Result | ${report.accepted ? 'all checks passed' : '**not acceptable**'} |
| Commit | \`${report.commit}\`${report.uncommittedFiles ? ` and ${report.uncommittedFiles} uncommitted files` : ''} |
| Package | \`${report.zip}\`, ${report.bytes} bytes, SHA-256 \`${report.sha256}\` |
| Browser | ${report.browser}, ${report.system}, Node ${report.node} |
| Time | ${report.createdAt} |

| Suite | Evidence | Exit | Passed checks | Seconds |
|---|---|---|---|---|
${report.suites.map((s) => `| ${s.name} | ${s.evidence} | ${s.exit} | ${s.passed} | ${s.seconds} |`).join('\n')}

Only the suites marked "real mouse and menus" use the real right-click menu. The others call the same handler as the menu.
This report says nothing about the version in the Chrome Web Store.
`);
console.log(`\n${report.accepted ? 'ACCEPTED' : 'NOT ACCEPTED'} ${report.sha256}\n${path.join(out, 'report.md')}`);
process.exit(report.accepted ? 0 : 1);
