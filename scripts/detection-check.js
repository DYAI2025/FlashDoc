const { detectContentType } = require('../detection-utils');

const samples = [
  {
    label: 'Full HTML document', expected: 'html',
    content: `<!DOCTYPE html>
<html lang="en">
  <head><title>Sample</title></head>
  <body><div id="app">Hello</div></body>
</html>`
  },
  {
    label: 'HTML snippet', expected: 'html',
    content: '<section><h1>Headline</h1><p>Paragraph.</p></section>'
  },
  {
    label: 'TypeScript interface', expected: 'ts',
    content: 'interface User { id: number; name: string; }\nconst anon: User = { id: 1, name: "A" };'
  },
  {
    label: 'JavaScript function', expected: 'js',
    content: 'function greet(name) { console.log(name); }\nconst arrow = () => ({ ok: true });'
  },
  {
    label: 'Markdown doc', expected: 'md',
    content: '# Title\n\nSome **bold** text with a [link](https://example.com).'
  },
  { label: 'Prose', expected: 'txt', content: 'Morgen treffen wir uns um neun Uhr im Büro.' },
  { label: 'JSON data', expected: 'json', content: '{"a": [1, 2], "b": null}' },
  { label: 'Python function', expected: 'py', content: 'import os\n\ndef main():\n    print(os.getcwd())\n' },
  { label: 'YAML settings', expected: 'yaml', content: 'name: test\nversion: 1\nitems:\n  - a\n  - b\n' },
  { label: 'SQL query', expected: 'sql', content: 'SELECT id, name FROM users WHERE id = 1;' },
  { label: 'CSV table', expected: 'csv', content: 'name,age,city\nAnna,30,Bonn\nBen,41,Kiel' }
];

console.log('\nFormat detection sanity check');
let failed = 0;
for (const { label, content, expected } of samples) {
  const detected = detectContentType(content);
  if (detected !== expected) failed++;
  console.log(`  ${detected === expected ? '✓' : '✗'} ${label}: ${detected}${detected === expected ? '' : ', expected ' + expected}`);
}
console.log(`\n${samples.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
