// Independent readers for produced artifacts. None of them share code with the
// extension, so agreement between writer and reader is real evidence.
// Dev-only packages are resolved from FLASHDOC_TEST_DEPS (see
// scripts/install-test-deps.sh); they are never shipped.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { createRequire } = require('module');
const { pathToFileURL } = require('url');

const depsRoot = process.env.FLASHDOC_TEST_DEPS || path.join(__dirname, '..', '..', 'node_modules');
const depsRequire = createRequire(path.join(depsRoot, 'noop.js'));

function esmEntry(name, sub) {
  const dir = path.join(depsRoot, ...name.split('/'));
  if (!fs.existsSync(dir)) {
    console.error(`FATAL: test dependency "${name}" not found in ${depsRoot}. Run scripts/install-test-deps.sh and set FLASHDOC_TEST_DEPS.`);
    process.exit(2);
  }
  return pathToFileURL(path.join(dir, sub)).href;
}

async function parseMarkdown(source) {
  const [{ fromMarkdown }, { gfm }, { gfmFromMarkdown }] = await Promise.all([
    import(esmEntry('mdast-util-from-markdown', 'index.js')),
    import(esmEntry('micromark-extension-gfm', 'index.js')),
    import(esmEntry('mdast-util-gfm', 'index.js'))
  ]);
  return fromMarkdown(source, { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] });
}

const nodeText = (node) => node.type === 'break' ? '\n' : (node.value !== undefined ? node.value : (node.children || []).map(nodeText).join(''));

function findAll(node, type, out = []) {
  if (node.type === type) out.push(node);
  for (const child of node.children || []) findAll(child, type, out);
  return out;
}

// Returns pages with positioned text items, reconstructed visual lines and
// link annotations, read by pdf.js.
async function parsePdf(bytes) {
  const pdfjs = await import(esmEntry('pdfjs-dist', 'legacy/build/pdf.mjs'));
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(bytes), verbosity: 0, useSystemFonts: false, disableFontFace: true
  }).promise;
  const pages = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const content = await page.getTextContent();
    const items = content.items.filter((i) => i.str !== undefined && i.str !== '').map((i) => ({
      str: i.str, x: i.transform[4], y: i.transform[5], width: i.width, height: i.height, font: i.fontName, dir: i.dir
    }));
    const rows = [];
    for (const item of items) {
      let row = rows.find((r) => Math.abs(r.y - item.y) < 2);
      if (!row) { row = { y: item.y, items: [] }; rows.push(row); }
      row.items.push(item);
    }
    rows.sort((a, b) => b.y - a.y);
    for (const row of rows) {
      row.items.sort((a, b) => a.x - b.x);
      row.text = row.items.map((i) => i.str).join(' ').replace(/\s+/g, ' ').trim();
    }
    const annotations = (await page.getAnnotations()).filter((a) => a.subtype === 'Link');
    pages.push({
      items, rows, lines: rows.map((r) => r.text),
      links: annotations.map((a) => ({ url: a.unsafeUrl || a.url || null, dest: a.dest || null, rect: a.rect })),
      size: page.view
    });
  }
  await doc.destroy();
  return { pages, lines: pages.flatMap((p) => p.lines), links: pages.flatMap((p) => p.links), text: pages.flatMap((p) => p.lines).join('\n') };
}

// Minimal ZIP reader (central directory), enough for DOCX and store ZIPs.
function readZip(buffer) {
  const buf = Buffer.from(buffer);
  let end = buf.length - 22;
  while (end >= 0 && buf.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw new Error('Not a ZIP file');
  const count = buf.readUInt16LE(end + 10);
  let pos = buf.readUInt32LE(end + 16);
  const files = {};
  for (let i = 0; i < count; i++) {
    const method = buf.readUInt16LE(pos + 10);
    const size = buf.readUInt32LE(pos + 20);
    const nameLen = buf.readUInt16LE(pos + 28);
    const skip = buf.readUInt16LE(pos + 30) + buf.readUInt16LE(pos + 32);
    const local = buf.readUInt32LE(pos + 42);
    const name = buf.toString('utf8', pos + 46, pos + 46 + nameLen);
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(start, start + size);
    files[name] = method === 0 ? raw : zlib.inflateRawSync(raw);
    pos += 46 + nameLen + skip;
  }
  return files;
}

function readDocx(bytes) {
  const files = readZip(bytes);
  const xml = files['word/document.xml'].toString('utf8');
  const decode = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  const paragraphs = [...xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)].map((m) =>
    decode([...m[0].matchAll(/<w:t(?: [^>]*)?>([\s\S]*?)<\/w:t>|<w:(?:br|cr)\/>|<w:tab\/>/g)]
      .map((t) => t[1] !== undefined ? t[1] : t[0].includes('tab') ? '\t' : '\n').join('')));
  return { files, xml, paragraphs, text: paragraphs.join('\n'), rels: (files['word/_rels/document.xml.rels'] || '').toString('utf8') };
}

module.exports = { parseMarkdown, nodeText, findAll, parsePdf, readZip, readDocx, depsRequire, depsRoot };
