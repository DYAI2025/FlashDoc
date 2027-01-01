// Tiny contract runner with a ratchet for known-red cases.
// A case tagged { red: 'I04' } documents a reproduced defect that iteration I04
// must fix. It does not fail the suite while red, but it DOES fail the suite as
// soon as it turns green without the tag being removed, so a fix can never go
// unrecorded and a tag can never hide a passing case.
function createContract(title) {
  const cases = [];
  return {
    test(name, optionsOrFn, maybeFn) {
      const options = typeof optionsOrFn === 'function' ? {} : optionsOrFn;
      cases.push({ name, red: options.red || null, fn: maybeFn || optionsOrFn });
    },
    async run() {
      console.log(`\n=== ${title} ===`);
      let passed = 0, knownRed = 0, failed = 0;
      for (const c of cases) {
        let error = null;
        try { await c.fn(); } catch (e) { error = e; }
        const reason = error ? String(error.message).split('\n').slice(0, 6).join(' | ').slice(0, 400) : '';
        if (!error && !c.red) { passed++; console.log(`  ✓ ${c.name}`); }
        else if (error && c.red) { knownRed++; console.log(`  ○ KNOWN RED (${c.red}) ${c.name} -- ${reason}`); }
        else if (!error && c.red) { failed++; console.log(`  ✗ ${c.name} -- unexpectedly green: remove the red:'${c.red}' tag`); }
        else { failed++; console.log(`  ✗ ${c.name} -- ${reason}`); }
      }
      console.log(`\n${passed} passed, ${knownRed} known red, ${failed} failed (${cases.length} cases)`);
      return { passed, knownRed, failed, total: cases.length };
    }
  };
}
module.exports = { createContract };
