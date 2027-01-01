/**
 * FlashDocText: document model v1 -> plain text without markup. Used for
 * "copy as plain text": paragraphs, list numbers and code stay, table cells are
 * separated by tabs so that spreadsheets take them over.
 */
(() => {
  const { runsOf, gridOf } = globalThis.FlashDocDocument;
  const plain = (value) => runsOf(value).map((run) => run.text).join('');
  const oneLine = (value) => (value === null ? '' : plain(value).replace(/\s+/g, ' ').trim());

  function list(block) {
    return block.items.map((entry, index) => {
      const marker = block.type === 'orderedList' ? `${block.start + index}. ` : '- ';
      const task = typeof entry === 'object' && 'checked' in entry ? (entry.checked ? '[x] ' : '[ ] ') : '';
      const inner = entry.blocks?.length ? '\n' + entry.blocks.map(one).filter(Boolean).join('\n') : '';
      return marker + (task + plain(entry) + inner).trimStart().replace(/\n(?=[^\n])/g, '\n' + ' '.repeat(marker.length));
    }).join('\n');
  }

  function table(block) {
    const { columns, rows } = gridOf(block);
    return [columns, ...rows].map((cells) => cells.map(oneLine).join('\t')).filter((line) => line.trim()).join('\n');
  }

  function one(block) {
    switch (block.type) {
      case 'orderedList': case 'unorderedList': return list(block);
      case 'table': return table(block);
      case 'code': return block.text;
      case 'quote': return block.blocks ? all(block.blocks) : plain(block);
      case 'rule': return '';
      default: return plain(block);
    }
  }

  const all = (blocks) => blocks.map(one).filter(Boolean).join('\n\n');

  function render(doc, { text = '' } = {}) {
    if (doc.origin === 'text') return text.replace(/\r\n?/g, '\n').replace(/^(?:[^\S\n]*\n)+/, '').trimEnd();
    return all(doc.blocks);
  }

  globalThis.FlashDocText = Object.freeze({ render });
})();
