#!/usr/bin/env node
/**
 * I10 / FLAS-11: the package check must fail when anything is missing. Takes
 * every shipped file away once, and empties it once, in a temporary copy.
 * Usage: node scripts/package-probe-test.cjs <extracted-zip-dir>
 */
const { execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const run = (script, args, env = {}) => new Promise((done) => execFile(process.execPath, [path.join(__dirname, script), ...args], { env: { ...process.env, ...env }, timeout: 60000 }, (error, out, err) => done({ code: error ? error.code || 1 : 0, out: out + err })));

(async () => {
  let failed = 0;
  const check = (name, ok, detail = '') => { if (!ok) failed++; console.log(`  ${ok ? '✓' : '✗'} ${name}${ok ? '' : ' ' + detail}`); };
  const intact = await run('validate-extension.cjs', [root, '--list-files']);
  check('the untouched package passes', intact.code === 0, intact.out);
  const files = intact.out.trim().split('\n');

  const accepted = [];
  const queue = files.flatMap((file) => [[file, 'missing'], [file, 'empty']]);
  await Promise.all(Array.from({ length: 4 }, async () => {
    const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'flashdoc-probe-'));
    for (const file of files) { fs.mkdirSync(path.dirname(path.join(copy, file)), { recursive: true }); fs.copyFileSync(path.join(root, file), path.join(copy, file)); }
    for (let job; (job = queue.shift());) {
      const [file, how] = job;
      const target = path.join(copy, file);
      if (how === 'missing') fs.rmSync(target); else fs.writeFileSync(target, '');
      if ((await run('validate-extension.cjs', [copy])).code === 0) accepted.push(`${file} ${how}`);
      fs.copyFileSync(path.join(root, file), target);
    }
    fs.rmSync(copy, { recursive: true, force: true });
  }));
  check(`each of ${files.length} files missing or empty is refused`, accepted.length === 0, accepted.join(', '));

  const without = await run('e2e-smoke.mjs', [root], { FLASHDOC_PW_CHANNEL: 'chrome-canary', PLAYWRIGHT_BROWSERS_PATH: path.join(os.tmpdir(), 'no-browsers-here') });
  check('without a browser the browser check fails', without.code !== 0, without.out);
  console.log(`\n${3 - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
