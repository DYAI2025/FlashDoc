/**
 * FlashDocSource: where a selection came from (FLAS-18). Only called when the
 * user's source policy allows it. Links inside the content are not affected.
 */
(() => {
  const two = (number) => String(number).padStart(2, '0');
  const clean = (value) => String(value || '').replace(/[\s\u2028\u2029]+/g, ' ').replace(/[\p{Cc}\p{Cf}\p{Cs}]/gu, '').trim();

  function localTime(now) {
    const offset = -now.getTimezoneOffset();
    const zone = (offset < 0 ? '-' : '+') + two(Math.trunc(Math.abs(offset) / 60)) + ':' + two(Math.abs(offset) % 60);
    return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}T${two(now.getHours())}:${two(now.getMinutes())}:${two(now.getSeconds())}${zone}`;
  }

  // Without a title Chrome shows the address, parameters included, and gives
  // that as the title of the tab.
  function isAddress(title, address) {
    const plain = (text) => text.replace(/(?:%[0-9a-f]{2})+/gi, (part) => { try { return decodeURIComponent(part); } catch { return part; } }).replace(/\s+/g, '').toLowerCase();
    const shown = plain(title).replace(/^https?:\/\//, '').replace(/\/$/, '');
    const rest = plain(address.pathname + address.search + address.hash).replace(/\/$/, '');
    if (address.search.length > 1 && shown.includes(plain(address.search))) return true;
    if (!shown.endsWith(rest)) return false;
    const host = shown.slice(0, shown.length - rest.length);
    return host === address.host || (rest !== '' && /[.:]/.test(host));
  }

  const SESSION = /;(?:jsessionid|phpsessid|sessionid|sid)=[^/;]*/gi;

  // Access data, parameters and the position on the page are never kept. Local
  // files keep their title only: the path would name the user.
  function describe({ url, title, now = new Date() }) {
    const source = {};
    const name = clean(title);
    let address = null;
    try { address = new URL(url); } catch { /* no address */ }
    if (address && !/^https?:$/.test(address.protocol)) address = null;
    if (name && !(address && isAddress(name, address))) source.title = name;
    if (address) {
      source.url = address.origin + address.pathname.replace(SESSION, '');
      source.domain = address.hostname;
    }
    source.retrievedAt = localTime(now);
    return source;
  }

  const timeOf = (source, language) => {
    const format = { dateStyle: 'medium', timeStyle: 'short' };
    // The clock time where it was saved, whatever the time zone of this device.
    const date = new Date(source.retrievedAt.slice(0, 19) + 'Z');
    try { return new Intl.DateTimeFormat(language || undefined, { ...format, timeZone: 'UTC' }).format(date); }
    catch { return new Intl.DateTimeFormat('en', { ...format, timeZone: 'UTC' }).format(date); }
  };

  // As blocks of the document model: one form for Markdown, PDF and HTML.
  function blocks(source, { label = 'Source', language } = {}) {
    const name = source.title || source.url;
    const runs = [{ text: label + ': ' }];
    if (name) runs.push({ text: name, ...(source.url ? { href: source.url } : {}) }, { text: ' · ' });
    runs.push({ text: [source.domain, timeOf(source, language)].filter(Boolean).join(' · ') });
    return [{ type: 'rule' }, { type: 'paragraph', runs }];
  }

  function lines(source, { label = 'Source', language } = {}) {
    const [first, ...rest] = [source.title, source.url, timeOf(source, language)].filter(Boolean);
    return [`${label}: ${first}`, ...rest];
  }

  const COMMENTS = {
    js: ['// '], ts: ['// '], tsx: ['// '], py: ['# '], sh: ['# '], bash: ['# '], yaml: ['# '], sql: ['-- '],
    css: ['/* ', ' */'], xml: ['<!-- ', ' -->'], svg: ['<!-- ', ' -->']
  };

  // Code with the source as comment, or null where the format has no comments.
  function comment(code, format, source, options) {
    if (!COMMENTS[format]) return null;
    const [open, close = ''] = COMMENTS[format];
    // Nothing may end the comment early. The address must still work.
    const [pair, inText, inUrl] = { ' */': [/\*(?=\/)/g, '* ', '%2A'], ' -->': [/-(?=-)/g, '- ', '-%2D'] }[close] || [/$^/g, ''];
    const encoded = source.url && (close === ' -->' ? source.url.replace(/--/g, inUrl) : source.url.replace(pair, inUrl));
    const safe = (line) => (source.url && line.endsWith(source.url)
      ? line.slice(0, line.length - source.url.length).replace(pair, inText) + encoded : line.replace(pair, inText));
    const text = lines(source, options).map((line) => open + safe(line) + close).join('\n');
    // Must stay the first line: "#!/bin/sh" and "<?xml …?>".
    const head = /^(?:#![^\n]*|\ufeff?<\?xml[^>]*\?>)\n?/.exec(code)?.[0] || '';
    return `${head}${head && !head.endsWith('\n') ? '\n' : ''}${text}\n\n${code.slice(head.length)}`;
  }

  globalThis.FlashDocSource = Object.freeze({ describe, blocks, lines, comment });
})();
