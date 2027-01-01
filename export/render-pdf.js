/**
 * FlashDocPdf: document model v1 -> PDF (A4), with jsPDF as the file writer.
 *
 * Three steps: text becomes measured clusters and lines, blocks become a flat
 * flow of items, and the paginator places the items on pages. All fonts are
 * local. A character that no font covers is printed as [U+XXXX] and announced
 * at the top of the document; nothing is replaced or dropped silently.
 */
(() => {
  const { runsOf, blocksOf, gridOf, textOf } = globalThis.FlashDocDocument;

  const PAGE = { width: 595.28, height: 841.89, left: 56.7, right: 56.7, top: 56.7, bottom: 62 };
  const WIDTH = PAGE.width - PAGE.left - PAGE.right;
  const BOTTOM = PAGE.height - PAGE.bottom;
  const BODY = BOTTOM - PAGE.top;
  const TEXT = 10.5;
  const LEADING = 1.45;
  const HEADING = [0, 22, 17, 14, 12, 11, 10.5];
  const INK = [23, 38, 57];
  const ACCENT = [0, 107, 91];
  const MUTED = [84, 98, 115];
  const LINE = [200, 211, 214];
  const TINT = [228, 244, 238];
  const CODE = [243, 246, 248];
  const NOTICE = [255, 246, 219];

  // ---- Fonts ---------------------------------------------------------------
  const FILES = {
    sans: { normal: 'NotoSans-Regular.ttf', bold: 'NotoSans-Bold.ttf', italic: 'NotoSans-Italic.ttf', bolditalic: 'NotoSans-BoldItalic.ttf' },
    mono: { normal: 'NotoSansMono-Regular.ttf', bold: 'NotoSansMono-Bold.ttf' },
    symbols: { normal: 'DejaVuSans-Symbols.ttf' },
    japanese: { normal: 'MPLUS1p-Japanese.ttf' },
    emoji: { normal: 'NotoEmoji-Remapped.ttf' }
  };
  const FALLBACK = ['symbols', 'emoji', 'japanese'];
  const cache = new Map();

  function readFont(file) {
    if (!cache.has(file)) {
      const loading = fetch(chrome.runtime.getURL('lib/fonts/' + file)).then(async (response) => {
        if (!response.ok) throw new Error('Font not available: ' + file);
        const bytes = new Uint8Array(await response.arrayBuffer());
        const parts = [];
        for (let i = 0; i < bytes.length; i += 0x8000) parts.push(String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)));
        return parts.join('');
      });
      loading.catch(() => cache.delete(file));
      cache.set(file, loading);
    }
    return cache.get(file);
  }

  // jsPDF knows only UTF-16 units. The emoji font therefore holds U+1F000 to
  // U+1FBFF at U+E000 to U+EBFF, and the text layer gets the real characters.
  const isEmoji = (code) => code >= 0x1F000 && code < 0x1FC00;
  const glyphCode = (code) => (isEmoji(code) ? code - 0x1F000 + 0xE000 : code >= 0xE000 && code < 0xF900 ? -1 : code);
  function restoreEmoji(event) {
    if (!event.font.metadata?.flashdocEmoji) return;
    const { putStream } = event;
    event.putStream = (options) => {
      if (!options.data.startsWith('/CIDInit')) return putStream(options);
      const data = options.data.replace(/><(e[0-9a-b][0-9a-f]{2})>/g, (_, hex) => {
        const char = String.fromCodePoint(parseInt(hex, 16) - 0xE000 + 0x1F000);
        return `><${char.charCodeAt(0).toString(16)}${char.charCodeAt(1).toString(16)}>`;
      });
      return putStream({ ...options, data });
    };
  }

  async function openFonts(doc, blocks, extra) {
    const fonts = {};
    const add = async (family) => {
      fonts[family] = {};
      const files = Object.entries(FILES[family]);
      const data = await Promise.all(files.map(([, file]) => readFont(file)));
      files.forEach(([style, file], index) => {
        doc.addFileToVFS(file, data[index]);
        doc.addFont(file, family, style, 'Identity-H');
        doc.setFont(family, style);
        fonts[family][style] = doc.internal.getFont().metadata;
      });
    };
    await Promise.all([add('sans'), add('mono')]);
    // The larger fonts are read only for documents that need them.
    const text = [...(textOf(blocks) + extra).normalize('NFC')];
    let open = new Set(text.filter((char) => char !== '\n' && char !== '\t' && !INVISIBLE.test(char)).map((char) => char.codePointAt(0)));
    const cover = (family) => { open = new Set([...open].filter((code) => !fonts[family].normal.characterToGlyph(glyphCode(code)))); };
    cover('sans');
    cover('mono');
    for (const family of FALLBACK) {
      if (!open.size) break;
      await add(family);
      cover(family);
    }
    if (fonts.emoji) fonts.emoji.normal.flashdocEmoji = true;
    return { fonts, missing: text.map((char) => char.codePointAt(0)).filter((code) => open.has(code)) };
  }

  const nameOf = (code) => `[U+${code.toString(16).toUpperCase().padStart(4, '0')}]`;

  // ---- Characters ----------------------------------------------------------
  const INVISIBLE = /^[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u00AD\u034F\u061C\u180E\u200B-\u200F\u2028-\u202E\u2060-\u206F\uFE00-\uFE0F\uFEFF\u{1F3FB}-\u{1F3FF}\u{E0000}-\u{E0FFF}]$/u;
  const BREAK_HINT = new Set(['\u200B', '\u00AD']);
  const MARK = /^\p{M}$/u;
  const WORD = /^[\p{L}\p{N}]$/u;
  const CJK = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\u3000-\u303F\uFF00-\uFFEF]$/u;
  const NOT_AT_START = /^[、。，．・：；？！゛゜ヽヾゝゞ々ー’”）〕］｝〉》」』】ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ)\],.:;?!%]$/u;
  const NOT_AT_END = /^[‘“（〔［｛〈《「『【([]$/u;
  const SOFT = /^[/?&=.,_:;#%+@|\\-]$/;
  const RTL = /^[\u0590-\u05FF\uFB1D-\uFB4F]$/;

  function createTypesetter(fonts) {
    const chains = new Map();
    const chain = (family) => {
      if (!chains.has(family)) chains.set(family, [...new Set([family, 'sans', ...FALLBACK, 'mono'])].filter((name) => fonts[name]));
      return chains.get(family);
    };

    function find(code, families, bold, italic) {
      const key = glyphCode(code);
      for (const family of families) {
        const styles = fonts[family];
        const style = bold && italic && styles.bolditalic ? 'bolditalic' : bold && styles.bold ? 'bold' : italic && styles.italic ? 'italic' : 'normal';
        const metadata = styles[style];
        const glyph = metadata.characterToGlyph(key);
        // The reader advances by whole units, so the layout has to as well.
        if (glyph) return { family, style, text: String.fromCharCode(key), width: Math.trunc(metadata.widthOfGlyph(glyph)), glyph, metadata, stroke: bold && !style.startsWith('bold') };
      }
      return null;
    }

    // Where a combining mark goes relative to the left edge of its letter. The
    // fonts' own anchor tables are not available, the outlines are.
    function placeMark(letter, mark, char, scale) {
      const box = ({ metadata, glyph }) => metadata.glyf.glyphFor(glyph) || { xMin: 0, xMax: 0, yMin: 0, yMax: 0 };
      const units = scale * 1000 / letter.metadata.head.unitsPerEm;
      const own = scale * 1000 / mark.metadata.head.unitsPerEm;
      const base = box(letter);
      const shape = box(mark);
      const [left, right] = base.xMax > base.xMin ? [base.xMin * units, base.xMax * units] : [0, letter.width];
      let dx = (left + right) / 2 - (shape.xMin + shape.xMax) / 2 * own;
      if (char === '\u05C1') dx = right - shape.xMax * own; // shin dot
      if (char === '\u05C2' || char === '\u05B9') dx = left - shape.xMin * own; // sin dot, holam
      let dy = 0;
      if (!RTL.test(letter.char) && shape.yMin > 0) {
        // Above the letter, or above the mark that is already there.
        const top = letter.top ?? base.yMax * units;
        dy = Math.max(0, top + 0.03 * scale * 1000 - shape.yMin * own);
        if (shape.yMin * own > 0.4 * scale * 1000) letter.top = dy + shape.yMax * own; else dy = 0;
      }
      return { dx, dy };
    }

    // Runs -> clusters: one visible character with its marks, font and width.
    function clusters(runs, base) {
      const result = [];
      for (const run of runs) {
        const script = run.superscript || run.subscript;
        const look = {
          size: base.size * (script ? 0.72 : 1), rise: run.superscript ? base.size * 0.34 : run.subscript ? -base.size * 0.14 : 0,
          color: run.href || run.image ? ACCENT : base.color || INK, href: run.href || run.image || null,
          underline: Boolean(run.underline || run.href), strike: Boolean(run.strikethrough), chip: Boolean(run.code && !base.plainCode)
        };
        const bold = Boolean(run.bold || base.bold);
        const italic = Boolean(run.italic || base.italic || run.image);
        const families = chain(run.code || base.mono ? 'mono' : 'sans');
        for (const char of run.text.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').normalize('NFC')) {
          const last = result[result.length - 1];
          if (char === '\n') { result.push({ newline: true, text: '', width: 0, look }); continue; }
          if (INVISIBLE.test(char)) { if (last && BREAK_HINT.has(char)) last.hint = true; continue; }
          const space = char === ' ' || char === '\u00A0' || char === '\u202F' || /^[\u2000-\u200A]$/.test(char);
          const code = char === '\u00A0' ? 32 : char.codePointAt(0);
          const mark = MARK.test(char) && last && !last.newline;
          const glyph = find(code, mark ? [...new Set([last.family, ...families])] : families, bold, italic);
          if (!glyph) {
            for (const sign of nameOf(code)) {
              const part = find(sign.codePointAt(0), families, bold, italic);
              result.push({ ...part, char: sign, width: part.width * look.size / 1000, look });
            }
            continue;
          }
          const width = glyph.width * look.size / 1000;
          if (mark) { (last.marks ||= []).push({ ...glyph, ...placeMark(last, glyph, char, look.size / 1000) }); continue; }
          result.push({ ...glyph, char, width, look, space, fixed: char === '\u00A0' || char === '\u202F' });
        }
      }
      return result;
    }

    function canBreak(list, i) {
      const here = list[i];
      const next = list[i + 1];
      if (!next || next.newline) return true;
      if (here.space) return !here.fixed && !next.space;
      if (here.hint) return true;
      if (next.space) return false;
      if (/^[-\u2010\u2013\u2014]$/.test(here.char)) return i > 0 && WORD.test(list[i - 1].char || '') && /^\p{L}$/u.test(next.char || '');
      if (CJK.test(here.char) || CJK.test(next.char || '')) return !NOT_AT_START.test(next.char || '') && !NOT_AT_END.test(here.char);
      return isEmoji(here.char.codePointAt(0)) && isEmoji(next.char.codePointAt(0));
    }

    // Greedy lines. A word that is wider than the line breaks after a
    // separator (addresses) and otherwise between two characters.
    function wrap(list, width) {
      const lines = [];
      let start = 0;
      const push = (end) => { lines.push(list.slice(start, end)); start = end; };
      let x = 0;
      let good = 0;
      let soft = 0;
      for (let i = 0; i < list.length; i++) {
        const item = list[i];
        if (item.newline) { push(i); start = i + 1; x = good = soft = 0; continue; }
        if (!item.space && x + item.width > width + 0.01 && i > start) {
          push(good > start ? good : soft > start ? soft : i);
          i = start - 1;
          x = good = soft = 0;
          continue;
        }
        x += item.width;
        if (canBreak(list, i)) good = i + 1;
        else if (SOFT.test(item.char) && !SOFT.test(list[i + 1].char || '')) soft = i + 1;
      }
      if (start < list.length || !lines.length || list[list.length - 1]?.newline) push(list.length);
      return lines;
    }

    // Widest part that should stay together, and the width without wrapping.
    function measure(list) {
      let min = 0; let max = 0; let part = 0; let line = 0;
      list.forEach((item, i) => {
        if (item.newline) { part = line = 0; return; }
        line += item.width;
        max = Math.max(max, line);
        if (!item.space) { part += item.width; min = Math.max(min, part); }
        if (canBreak(list, i)) part = 0;
      });
      return { min, max };
    }

    return { clusters, wrap, measure };
  }

  // ---- Writing direction ---------------------------------------------------
  // Unicode bidirectional algorithm for left-to-right text and Hebrew, without
  // explicit embeddings. Scripts that need more are not covered by the fonts.
  const MIRROR = new Map([...'()[]{}<>«»‹›≤≥'].map((char, i, all) => [char, all[i ^ 1]]));
  const direction = (char) => {
    if (RTL.test(char)) return 'R';
    if (/^\p{Nd}$/u.test(char)) return 'EN';
    if (/^\p{L}$/u.test(char)) return 'L';
    if (/^[+\-\u2212]$/.test(char)) return 'ES';
    if (/^[,.:/\u00A0\u202F]$/.test(char)) return 'CS';
    if (/^[#$%\u00A2-\u00A5\u00B0\u00B1\u2030-\u2034\u20A0-\u20CF]$/.test(char)) return 'ET';
    return 'ON';
  };
  const isRightToLeft = (list) => {
    for (const item of list) { const type = direction(item.char || ''); if (type === 'L') return false; if (type === 'R') return true; }
    return false;
  };

  function levelsOf(chars, rtl) {
    const base = rtl ? 'R' : 'L';
    const types = chars.map(direction);
    for (let i = 1; i < types.length - 1; i++) {
      if ((types[i] === 'ES' || types[i] === 'CS') && types[i - 1] === 'EN' && types[i + 1] === 'EN') types[i] = 'EN';
    }
    for (let i = 0; i < types.length; i++) {
      if (types[i] !== 'ET') continue;
      let end = i;
      while (types[end] === 'ET') end++;
      if (types[i - 1] === 'EN' || types[end] === 'EN') types.fill('EN', i, end);
      i = end - 1;
    }
    let strong = base;
    for (let i = 0; i < types.length; i++) {
      if (types[i] === 'L' || types[i] === 'R') strong = types[i];
      else if (types[i] === 'EN') { if (strong === 'L') types[i] = 'L'; } else types[i] = 'ON';
    }
    for (let i = 0; i < types.length; i++) {
      if (types[i] !== 'ON') continue;
      let end = i;
      while (types[end] === 'ON') end++;
      const side = (type) => (type === undefined ? base : type === 'EN' ? 'R' : type);
      const before = side(types[i - 1]);
      types.fill(before === side(types[end]) ? before : base, i, end);
      i = end - 1;
    }
    const levels = types.map((type) => (rtl ? (type === 'R' ? 1 : 2) : type === 'R' ? 1 : type === 'EN' ? 2 : 0));
    for (let i = chars.length - 1; i >= 0 && /^\s$/.test(chars[i]); i--) levels[i] = rtl ? 1 : 0;
    return levels;
  }

  function visualOrder(chars, rtl) {
    const levels = levelsOf(chars, rtl);
    const order = chars.map((_, i) => i);
    for (let level = Math.max(0, ...levels); level > 0; level--) {
      for (let i = 0; i < order.length; i++) {
        if (levels[order[i]] < level) continue;
        let end = i;
        while (end < order.length && levels[order[end]] >= level) end++;
        order.splice(i, end - i, ...order.slice(i, end).reverse());
        i = end;
      }
    }
    return { order, levels };
  }

  // ---- Drawing -------------------------------------------------------------
  function createPen(doc) {
    const fill = (color, x, y, width, height) => { doc.setFillColor(...color); doc.rect(x, y, width, height, 'F'); };
    const stroke = (color, weight, x1, y1, x2, y2) => { doc.setDrawColor(...color); doc.setLineWidth(weight); doc.line(x1, y1, x2, y2); };

    function text(line, x, y, width, rtl) {
      let items = line;
      // Blanks at the end may reach over the edge; they are not needed there.
      let total = items.reduce((sum, item) => sum + item.width, 0);
      while (items.length && items[items.length - 1].space && (total > width || rtl)) { total -= items[items.length - 1].width; items = items.slice(0, -1); }
      if (rtl || items.some((item) => RTL.test(item.char))) {
        const { order, levels } = visualOrder(items.map((item) => item.char), rtl);
        items = order.map((i) => ({ ...items[i], at: i, turned: levels[i] % 2 === 1, ...(levels[i] % 2 && MIRROR.has(items[i].char) ? { text: MIRROR.get(items[i].char) } : {}) }));
      }
      let left = rtl ? x + width - total : x;
      const groups = [];
      for (const item of items) {
        const last = groups[groups.length - 1];
        if (last && last.look === item.look && last.family === item.family && last.style === item.style && last.stroke === item.stroke && last.turned === item.turned && !last.marks && !item.marks && !(item.turned && (item.space || last.space))) { last.text += item.text; last.width += item.width; last.at = Math.min(last.at, item.at); }
        else groups.push({ ...item, left });
        left += item.width;
      }
      for (const { look, left: at, width: w } of groups) if (look.chip) fill(CODE, at - 1, y - look.size * 0.98, w + 2, look.size * 1.3);
      // Hebrew words are written in reading order, so that copying them works.
      for (const group of [...groups].sort((a, b) => a.at - b.at || 0)) {
        const { look } = group;
        doc.setFont(group.family, group.style);
        doc.setFontSize(look.size);
        doc.setTextColor(...look.color);
        const options = { isInputVisual: true, isOutputVisual: true, isInputRtl: false, isOutputRtl: false };
        if (group.stroke) { options.renderingMode = 'fillThenStroke'; doc.setDrawColor(...look.color); doc.setLineWidth(look.size * 0.035); }
        doc.text(group.text, group.left, y - look.rise, options);
        for (const mark of group.marks || []) {
          doc.setFont(mark.family, mark.style);
          doc.text(mark.text, group.left + mark.dx, y - look.rise - mark.dy, options);
        }
        if (look.underline) stroke(look.color, look.size * 0.05, group.left, y + look.size * 0.14, group.left + group.width, y + look.size * 0.14);
        if (look.strike) stroke(look.color, look.size * 0.06, group.left, y - look.size * 0.28, group.left + group.width, y - look.size * 0.28);
      }
      for (let i = 0; i < groups.length;) {
        const { href } = groups[i].look;
        let end = i + 1;
        while (end < groups.length && groups[end].look.href === href) end++;
        if (href) doc.link(groups[i].left, y - groups[i].look.size, groups[end - 1].left + groups[end - 1].width - groups[i].left, groups[i].look.size * 1.3, { url: asciiUrl(href) });
        i = end;
      }
    }
    return { fill, stroke, text };
  }
  // An address in a PDF may only contain ASCII characters.
  const asciiUrl = (url) => url.replace(/[^\x21-\x7E]+/g, (part) => encodeURIComponent(part.toWellFormed ? part.toWellFormed() : part));

  // ---- Blocks -> flow ------------------------------------------------------
  // Flow item: {height, gap, draw(top), keep, areas}. `keep` ties an item to
  // the next one, `areas` are bars and backgrounds behind several items.
  const NARROW = 170; // narrower places are not indented any further
  function createFlow(typesetter, pen, labels) {
    const { clusters, wrap, measure } = typesetter;
    const flow = [];

    function push(item, place) {
      flow.push({ gap: 0, keep: false, areas: place.areas, ...item });
      return flow[flow.length - 1];
    }

    function textLines(runs, look, place, gap, options = {}) {
      const list = clusters(runs, look);
      const lines = wrap(list, place.width);
      const height = look.size * (options.leading || LEADING);
      const rtl = isRightToLeft(list);
      return lines.map((line, i) => push({
        height, gap: i ? 0 : gap,
        // Two lines at least stay together at both ends of a page.
        keep: Boolean(options.keepAll || (lines.length > 1 && (i === 0 || i === lines.length - 2))),
        baseline: height / 2 + look.size * 0.36,
        draw(top) { pen.text(line, place.x, top + this.baseline, place.width, rtl); }
      }, place));
    }

    function code(block, place, gap) {
      const area = { x: place.x, width: place.width, color: CODE };
      const inner = { x: place.x + 10, width: place.width - 24, areas: [...place.areas, area] };
      const size = 9;
      const pad = () => push({ height: 7, draw() {} }, inner);
      Object.assign(pad(), { gap, keep: true });
      const lines = block.text.split('\n');
      lines.forEach((line) => {
        const parts = clusters([{ text: line }], { size, mono: true, plainCode: true });
        const wrapped = wrap(parts, inner.width);
        wrapped.forEach((part, i) => push({
          height: size * 1.45,
          draw(top) {
            const y = top + size * 1.45 / 2 + size * 0.36;
            pen.text(part, inner.x, y, inner.width, false);
            // A hook at the edge says: this line continues, it is no new line.
            if (i < wrapped.length - 1) {
              const x = inner.x + inner.width + 7;
              pen.stroke(MUTED, 0.6, x, y - 5, x, y - 1.5);
              pen.stroke(MUTED, 0.6, x, y - 1.5, x - 4, y - 1.5);
              pen.stroke(MUTED, 0.6, x - 4, y - 1.5, x - 2.5, y - 3);
              pen.stroke(MUTED, 0.6, x - 4, y - 1.5, x - 2.5, y);
            }
          }
        }, inner));
      });
      const first = flow.length - 1;
      flow[first].keep = true;
      pad();
    }

    function list(block, place, gap, depth) {
      // Too little width left: the list starts where the one around it does.
      if (place.width < NARROW && place.outer) place = { ...place.outer, areas: place.areas, italic: place.italic, color: place.color };
      const ordered = block.type === 'orderedList';
      const bullet = ['•', '◦', '▪'][Math.min(depth, 2)];
      const marks = block.items.map((item, i) => (ordered ? `${block.start + i}.` : '') + (item && typeof item === 'object' && 'checked' in item ? (ordered ? ' ' : '') + (item.checked ? '☑' : '☐') : ordered ? '' : bullet));
      const look = { size: TEXT, bold: ordered, color: ACCENT };
      const markers = marks.map((mark) => clusters([{ text: mark }], look));
      const widths = markers.map((marker) => marker.reduce((sum, item) => sum + item.width, 0));
      const indent = Math.min(Math.max(18, Math.max(0, ...widths) + 7), place.width / 2);
      block.items.forEach((item, i) => {
        const start = flow.length;
        // A Hebrew item has its marker on the right and its text to the left.
        const right = isRightToLeft(clusters(runsOf(item), look));
        const inner = { ...place, x: right ? place.x : place.x + indent, width: Math.max(place.width - indent, 60), outer: place };
        const blocks = blocksOf(item);
        if (blocks.length) blocks.forEach((child, n) => layout(child, inner, n ? 4 : 0, depth + 1));
        else textLines([], { size: TEXT }, inner, 0);
        const first = flow[start];
        first.gap = i ? 3 : gap;
        const { draw } = first;
        let marked = false; // a table row may be drawn again on the next page
        first.draw = function drawWithMarker(top, part) {
          const y = top + (this.baseline || TEXT * LEADING / 2 + TEXT * 0.36);
          if (!marked) pen.text(markers[i], right ? place.x + place.width - widths[i] : place.x, y, widths[i] + 1, false);
          marked = true;
          draw.call(this, top, part);
        };
      });
    }

    function quote(block, place, gap) {
      const area = { x: place.x, width: 3, color: ACCENT };
      const inner = place.width < NARROW ? { ...place, italic: true }
        : { x: place.x + 14, width: place.width - 14, areas: [...place.areas, area], italic: true };
      const start = flow.length;
      blocksOf(block).forEach((child, i) => layout(child, inner, i ? 6 : 0, 0));
      if (flow[start]) flow[start].gap = gap;
    }

    // ---- Tables ------------------------------------------------------------
    const PAD = { x: 7, y: 5 };

    function columnWidths(rows, count, width) {
      const min = Array(count).fill(0);
      const max = Array(count).fill(0);
      const spans = [];
      for (const row of rows) for (const cell of row) {
        if (!cell.list) continue;
        const size = measure(cell.list);
        if (cell.span > 1) { spans.push([cell, size]); continue; }
        min[cell.column] = Math.max(min[cell.column], Math.min(size.min, width * 0.45));
        max[cell.column] = Math.max(max[cell.column], size.max);
      }
      for (const [cell, size] of spans) {
        for (const [target, wanted] of [[min, Math.min(size.min, width * 0.45)], [max, size.max]]) {
          const parts = target.slice(cell.column, cell.column + cell.span);
          const lack = wanted - parts.reduce((a, b) => a + b, 0) - PAD.x * 2 * (cell.span - 1);
          if (lack > 0) for (let i = 0; i < cell.span; i++) target[cell.column + i] += lack / cell.span;
        }
      }
      const sum = (values) => values.reduce((a, b) => a + b, 0);
      const free = width - PAD.x * 2 * count;
      const total = sum(max);
      if (total <= free) return { fits: true, widths: max.map((w) => w + PAD.x * 2 + (free - total) * (w + 20) / (total + 20 * count)) };
      const least = sum(min);
      if (least <= free) {
        // Short columns keep their full width, the long ones share the rest.
        const long = new Set(max.keys());
        const rest = () => free - sum(max.filter((_, i) => !long.has(i)));
        for (const i of [...long].sort((a, b) => max[a] - max[b])) {
          if (max[i] > rest() / long.size || rest() - max[i] < sum([...long].filter((n) => n !== i).map((n) => min[n]))) break;
          long.delete(i);
        }
        const spare = rest() - sum([...long].map((i) => min[i]));
        const flexible = sum([...long].map((i) => max[i] - min[i]));
        return { fits: true, widths: max.map((w, i) => PAD.x * 2 + (long.has(i) ? min[i] + spare * (w - min[i]) / flexible : w)) };
      }
      return { fits: false, widths: min.map((w) => PAD.x * 2 + free * (w + 8) / (least + 8 * count)) };
    }

    function table(block, place, gap) {
      const grid = gridOf(block);
      const source = [...(grid.headed ? [grid.columns] : []), ...grid.rows];
      const count = grid.columns.length;
      let chosen = null;
      for (const size of [10, 9, 8, 7]) {
        const rows = source.map((row, y) => row.map((cell, column) => {
          if (cell === null) return { column, covered: true };
          const header = grid.headed && y === 0;
          const span = Math.min((typeof cell === 'object' && cell.colspan) || 1, count - column);
          return { column, span, list: clusters(runsOf(cell), { size, bold: header, color: header ? ACCENT : INK }), depth: (typeof cell === 'object' && cell.rowspan) || 1 };
        }));
        chosen = { size, rows, ...columnWidths(rows, count, place.width) };
        if (chosen.fits) break;
      }
      if (!chosen.fits && place.width / count < 64) { records(grid, place, gap); return; }

      const { size, rows, widths } = chosen;
      const height = size * 1.4;
      const edges = widths.reduce((all, w) => [...all, all[all.length - 1] + w], [place.x]);
      // Positions that a cell from a row above covers.
      const hangs = rows.map(() => Array(count).fill(false));
      rows.forEach((row, y) => row.forEach((cell) => {
        if (!cell.list) return;
        for (let dy = 1; dy < cell.depth && y + dy < rows.length; dy++) for (let dx = 0; dx < cell.span; dx++) hangs[y + dy][cell.column + dx] = true;
      }));
      const owner = { header: null };
      rows.forEach((row, y) => {
        const header = grid.headed && y === 0;
        const cells = row.filter((cell) => cell.list).map((cell) => {
          const width = edges[cell.column + cell.span] - edges[cell.column] - PAD.x * 2;
          return { x: edges[cell.column] + PAD.x, width, lines: wrap(cell.list, width), rtl: isRightToLeft(cell.list) };
        });
        const lineCount = Math.max(1, ...cells.map((cell) => cell.lines.length));
        const item = push({
          height: lineCount * height + PAD.y * 2, gap: y ? 0 : gap, table: owner, lines: lineCount, lineHeight: height, header,
          keep: header && rows.length > 1,
          draw(top, part = {}) {
            const from = part.from || 0;
            const to = part.to || lineCount;
            const total = (to - from) * height + PAD.y * 2;
            if (header) pen.fill(TINT, place.x, top, place.width, total);
            else if (y === 0) pen.stroke(LINE, 0.7, place.x, top, place.x + place.width, top);
            for (const cell of cells) {
              cell.lines.slice(from, to).forEach((line, i) => pen.text(line, cell.x, top + PAD.y + i * height + height / 2 + size * 0.36, cell.width, cell.rtl));
            }
            if (part.first) {
              // Says what an empty place at the top of a page belongs to.
              hangs[y].forEach((hanging, column) => { if (hanging && !(column && hangs[y][column - 1])) continued(edges[column] + PAD.x, widths[column] - PAD.x * 2, top); });
              if (from) cells.filter((cell) => cell.lines.length && cell.lines.length <= from).forEach((cell) => continued(cell.x, cell.width, top));
            }
            for (let column = 0; column < count; column++) {
              if (to === lineCount && (part.last || !hangs[y + 1]?.[column])) pen.stroke(LINE, 0.7, edges[column], top + total, edges[column + 1], top + total);
            }
            if (block.complex) {
              const starts = new Set(cells.map((cell) => cell.x - PAD.x));
              for (let column = 0; column <= count; column++) {
                const covered = column > 0 && column < count && !starts.has(edges[column]) && !(hangs[y][column] !== hangs[y][column - 1]);
                if (!covered) pen.stroke(LINE, 0.7, edges[column], top, edges[column], top + total);
              }
            }
          }
        }, place);
        if (header && item.height < BODY * 0.3) owner.header = item;
      });

      function continued(x, width, top) {
        for (const text of [labels.continued, '…']) {
          const label = clusters([{ text }], { size: size * 0.85, color: MUTED });
          if (label.reduce((sum, item) => sum + item.width, 0) > width) continue;
          pen.text(label, x, top + PAD.y + height / 2 + size * 0.36, width, false);
          break;
        }
      }
    }

    // Too many columns for a page: one list of "column, value" for every row.
    function records(grid, place, gap) {
      // A merged heading names each column it covers.
      const names = [];
      grid.columns.forEach((cell, column) => {
        const own = grid.headed && cell !== null ? runsOf(cell).map((run) => run.text).join('') : '';
        names.push(grid.headed && cell === null ? names[column - 1] : own || String(column + 1));
      });
      const above = []; // cells that cover rows below their own
      grid.rows.forEach((row, y) => {
        const pairs = [];
        row.forEach((cell, column) => {
          const from = cell === null ? above[column] : null;
          if (cell === null && !(from?.end > y)) return;
          const { colspan = 1, rowspan = 1 } = from || (typeof cell === 'object' ? cell : {});
          if (rowspan > 1 && !from) above[column] = { colspan, cell, end: y + rowspan };
          const label = [...new Set(names.slice(column, column + colspan))].join(' / ');
          const runs = [...runsOf(from ? from.cell : cell), ...(from ? [{ text: ' ' + labels.continued, italic: true }] : [])];
          pairs.push([{ text: label, runs: [{ text: label, bold: true }] }, { text: runs.map((run) => run.text).join(''), runs }]);
        });
        table({ type: 'table', columns: [], rows: pairs }, place, y ? 12 : gap);
      });
    }

    // ---- All blocks --------------------------------------------------------
    function layout(block, place, gap = 9, depth = 0) {
      switch (block.type) {
        case 'heading': {
          const size = HEADING[block.level] || TEXT;
          textLines(runsOf(block), { size, bold: true }, place, gap ? Math.max(gap, size * 0.95) : 0, { leading: 1.3, keepAll: true });
          break;
        }
        case 'orderedList': case 'unorderedList': list(block, place, gap, depth); break;
        case 'table': table(block, place, gap); break;
        case 'quote': quote(block, place, gap); break;
        case 'code': code(block, place, gap); break;
        case 'rule': push({ height: 8, gap, draw: (top) => pen.stroke(LINE, 1, place.x, top + 4, place.x + place.width, top + 4) }, place); break;
        default: textLines(runsOf(block), { size: TEXT, italic: place.italic, color: place.color }, place, gap);
      }
    }

    function notice(text) {
      const own = flow.splice(0);
      const area = { x: PAGE.left, width: WIDTH, color: NOTICE };
      const inner = { x: PAGE.left + 10, width: WIDTH - 20, areas: [area] };
      push({ height: 6, keep: true, draw() {} }, inner);
      textLines([{ text }], { size: 9 }, inner, 0, { keepAll: true });
      push({ height: 6, draw() {} }, inner);
      if (own[0]) own[0].gap = 14;
      flow.push(...own);
    }

    return { flow, layout, notice };
  }

  // ---- Flow -> pages -------------------------------------------------------
  function paginate(doc, flow, pen) {
    let y = PAGE.top;
    let fresh = true;
    let previous = null;

    const background = (item, top, bottom) => {
      for (const area of item.areas) {
        const joined = !fresh && previous?.areas.includes(area);
        const start = joined ? top - item.gap - 0.2 : top;
        pen.fill(area.color, area.x, start, area.width, bottom - start);
      }
    };
    const breakPage = (item) => {
      doc.addPage();
      y = PAGE.top;
      fresh = true;
      const header = item.table?.header;
      if (!header || header === item) return;
      background(header, y, y + header.height);
      header.draw(y, { last: true });
      y += header.height;
    };
    const place = (item, options) => {
      if (!fresh) y += item.gap;
      background(item, y, y + item.height);
      item.draw(y, options);
      y += item.height;
      fresh = false;
      previous = item;
    };
    // What has to fit at least: a long row may continue on the next page.
    const splittable = (item) => item.lines > 3 && item.height > BODY * 0.4;
    const least = (item) => (splittable(item) ? item.height - (item.lines - 3) * item.lineHeight : item.height);

    for (let i = 0; i < flow.length; i++) {
      const item = flow[i];
      let needed = (fresh ? 0 : item.gap) + least(item);
      for (let n = i; flow[n].keep && flow[n + 1]; n++) needed += flow[n + 1].gap + least(flow[n + 1]);
      if (needed > BODY) needed = (fresh ? 0 : item.gap) + least(item);
      const onNewPage = () => fresh && item.table && !item.header;
      if (y + needed > BOTTOM && !fresh) breakPage(item);

      if (y + (fresh ? 0 : item.gap) + item.height <= BOTTOM || !item.lines) {
        const next = flow[i + 1];
        const ends = !next || next.table !== item.table || y + item.gap + item.height + least(next) > BOTTOM;
        place(item, { first: onNewPage(), last: ends });
        continue;
      }
      // A row higher than the rest of the page: print it in parts.
      let from = 0;
      if (!fresh) y += item.gap;
      while (from < item.lines) {
        const frame = item.height - item.lines * item.lineHeight;
        const room = Math.max(1, Math.floor((BOTTOM - y - frame) / item.lineHeight));
        const to = Math.min(item.lines, from + room);
        const height = frame + (to - from) * item.lineHeight;
        background(item, y, y + height);
        item.draw(y, { from, to, first: from > 0 || onNewPage(), last: to === item.lines });
        y += height;
        from = to;
        fresh = false;
        previous = item;
        if (from < item.lines) breakPage(item);
      }
    }
  }

  // ---- Entry point ---------------------------------------------------------
  const LABELS = {
    continued: '(continued)',
    missing: (count, example) => `Characters without a glyph in this PDF: ${count}. They are printed as Unicode numbers, for example ${example}. Save the selection as Markdown to keep them unchanged.`
  };

  async function render(document, options = {}) {
    const labels = { ...LABELS, ...options.labels };
    const { jsPDF } = globalThis.jspdf;
    if (!jsPDF.API.events.some(([, handler]) => handler === restoreEmoji)) jsPDF.API.events.push(['putFont', restoreEmoji]);
    const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4', compress: true, putOnlyUsedFonts: true });
    const { fonts, missing } = await openFonts(doc, document.blocks, '•◦▪☑☐' + labels.continued);
    const pen = createPen(doc);
    const { flow, layout, notice } = createFlow(createTypesetter(fonts), pen, labels);
    document.blocks.forEach((block, i) => layout(block, { x: PAGE.left, width: WIDTH, areas: [] }, i ? 9 : 0));
    if (missing.length) notice(labels.missing(missing.length, nameOf(missing[0])));
    paginate(doc, flow, pen);

    const pages = doc.getNumberOfPages();
    if (pages > 1) {
      for (let n = 1; n <= pages; n++) {
        doc.setPage(n);
        doc.setFont('sans', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(...MUTED);
        doc.text(`${n} / ${pages}`, PAGE.width - PAGE.right, PAGE.height - 34, { align: 'right' });
      }
    }
    return { blob: doc.output('blob'), pages, missing: missing.length };
  }

  globalThis.FlashDocPdf = Object.freeze({ render, visualOrder });
})();
