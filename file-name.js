/**
 * FlashDocNames: the one policy for folders and file names (FLAS-14).
 * Used by every download and by the preview in the options. Chrome refuses a
 * download whose path breaks these rules, so it is made to fit before.
 */
(() => {
  // Formats whose file extension is not their own name.
  const EXTENSIONS = { 'html-document': 'html', 'json-document': 'json', 'ai-context': 'md', label: 'pdf' };
  const extensionOf = (format) => EXTENSIONS[format] || format;
  const RESERVED = /^(?:(?:con|prn|aux|nul|com\d|lpt\d|clock\$|conin\$|conout\$)\s*(?:\.|$)|(?:desktop\.ini|thumbs\.db)$)/i;
  const NAME_BYTES = 180; // room for the extension, " (12)" and ".crdownload"
  const TITLE_LENGTH = 80;

  const two = (number) => String(number).padStart(2, '0');
  const bytes = (text) => new TextEncoder().encode(text).length;
  const characters = (text) => (globalThis.Intl?.Segmenter ? Array.from(new Intl.Segmenter().segment(text), (part) => part.segment) : [...text]);

  // One folder or file name that Chrome accepts, or ''.
  function segment(value, limit = NAME_BYTES) {
    let name = String(value).normalize('NFC')
      .replace(/[\t\n\v\f\r\u0085\u2028\u2029]+/g, ' ').replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Noncharacter_Code_Point}]/gu, '')
      .replace(/[<>:"/\\|?*%]/g, '_').replace(/^[\s.~]+/, '');
    if (RESERVED.test(name)) name = '_' + name;
    if (bytes(name) > limit) {
      let size = 0;
      name = characters(name).filter((character) => { size += bytes(character); return size <= limit; }).join('');
    }
    name = name.replace(/[\s.]+$/, '');
    return /\.(?:lnk|local|scf|url|\{.*\})$/i.test(name) ? name + '_' : name;
  }

  const folderOf = (value) => String(value || '').split(/[\\/]+/)
    .filter((part) => !/^\s*(?:\.*|[a-z]:)\s*$/i.test(part))
    .map((part) => segment(part)).filter(Boolean).map((part) => part + '/').join('');

  // A heading or page title as readable part of a name.
  function titleOf(value) {
    const text = String(value || '').normalize('NFC').replace(/\s*[:/\\|]+\s*/g, ' - ').replace(/["“”„]/g, "'").replace(/[<>?*%]/g, ' ')
      .replace(/\s+/g, ' ').replace(/^[\s\-.~]+|[\s\-.]+$/g, '');
    const parts = characters(text);
    if (parts.length <= TITLE_LENGTH) return /[\p{L}\p{N}\p{S}]/u.test(text) ? text : '';
    const cut = parts.slice(0, TITLE_LENGTH + 1).join('');
    const word = cut.replace(/\s+\S*$/, '');
    return word.length > cut.length / 2 ? word : parts.slice(0, TITLE_LENGTH).join('');
  }

  const usesTitle = (settings) => settings.namingPattern === 'title'
    || (settings.namingPattern === 'custom' && String(settings.customPattern).includes('{title}'));

  /**
   * settings: folderPath, organizeByType, namingPattern, customPattern
   * input:    format, now, prefix (of a shortcut), text, heading, pageTitle
   * The older tokens {date} and {time} stay UTC as in existing files;
   * {localdate} and {localtime} are the user's clock.
   */
  function resolve(settings, { format, now = new Date(), prefix = '', text = '', heading = '', pageTitle = '' }) {
    const extension = extensionOf(format);
    const [date, time] = now.toISOString().slice(0, 19).replace(/:/g, '-').split('T');
    const localDate = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
    const localTime = [now.getHours(), now.getMinutes(), now.getSeconds()].map(two).join('-');
    const stamp = `flashdoc_${date}_${time}`;
    const title = usesTitle(settings) ? titleOf(heading) || titleOf(pageTitle) : '';

    let name = '';
    let below = '';
    if (prefix && prefix.trim()) {
      name = `${prefix.trim().replace(/[^\p{L}\p{M}\p{N}_-]/gu, '_')}_save_${date}_${time}`;
    } else if (settings.namingPattern === 'firstline') {
      const line = text.split('\n')[0].substring(0, 50).replace(/[^a-z0-9]/gi, '_').replace(/_+/g, '_').toLowerCase().trim();
      if (line.length > 3) name = line;
    } else if (settings.namingPattern === 'title') {
      name = title ? `${localDate}_${localTime} ${title}` : `flashdoc_${localDate}_${localTime}`;
    } else if (settings.namingPattern === 'custom') {
      const values = { date, time, type: format === 'label' ? 'label' : extension, title: title || 'flashdoc', localdate: localDate, localtime: localTime };
      const parts = String(settings.customPattern || '').replace(/\{(date|time|type|title|localdate|localtime)\}/g, (_, token) => values[token]).split(/[\\/]+/);
      name = parts.pop();
      below = folderOf(parts.join('/'));
      if (name.toLowerCase().endsWith('.' + extension)) name = name.slice(0, -extension.length - 1);
    }

    name = segment(name) || stamp;
    const byType = settings.organizeByType ? `${format === 'label' ? 'label' : extension}/` : '';
    const folder = folderOf(settings.folderPath) + byType + below;
    return { folder, name, extension, path: `${folder}${name}.${extension}` };
  }

  globalThis.FlashDocNames = Object.freeze({ resolve, usesTitle, extensionOf });
})();
