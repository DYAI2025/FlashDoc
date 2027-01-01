// FlashDoc Service Worker
// Core download and file management logic

// Import libraries for PDF and DOCX generation
importScripts('./lib/jspdf.umd.min.js');
importScripts('./lib/docx.umd.min.js');
importScripts('./selection-payload.js');
importScripts('./export/document-model.js');
importScripts('./export/render-markdown.js');
importScripts('./export/render-text.js');
importScripts('./export/render-ai-context.js');
importScripts('./export/render-pdf.js');
importScripts('./export/render-html.js');
importScripts('./export/json.js');
importScripts('./export/source.js');
importScripts('./file-name.js');

// Shared detection helpers (also used in content script and tests)
try {
  importScripts('detection-utils.js');
} catch (error) {
  console.warn('Detection helpers unavailable in service worker:', error);
}

// ============================================================================
// FORMATTING ENGINE v2 - Foundation Layer
// Fixes: Bug #1 (Bold/Italic), #3 (Order), #5 (Entities), #6 (Nested Lists)
// ============================================================================

/**
 * EntityDecoder - Decodes HTML entities to Unicode characters
 * FIX for Bug #5: Vollständiger Entity-Decoder
 * @example EntityDecoder.decode('&amp;&mdash;&#8364;') → '&—€'
 */
const EntityDecoder = (function() {
  // Named entity map - using Unicode escape sequences to avoid parsing issues
  const NAMED_ENTITIES = {
    // Core entities (XML)
    'amp': '&', 'lt': '<', 'gt': '>', 'quot': '"', 'apos': "'",
    // Whitespace
    'nbsp': '\u00A0', 'ensp': '\u2002', 'emsp': '\u2003', 'thinsp': '\u2009',
    // Dashes and punctuation
    'mdash': '\u2014', 'ndash': '\u2013', 'minus': '\u2212',
    'hellip': '\u2026', 'bull': '\u2022', 'middot': '\u00B7',
    'lsquo': '\u2018', 'rsquo': '\u2019', 'ldquo': '\u201C', 'rdquo': '\u201D',
    'laquo': '\u00AB', 'raquo': '\u00BB', 'prime': '\u2032', 'Prime': '\u2033',
    // Currency
    'euro': '\u20AC', 'pound': '\u00A3', 'yen': '\u00A5', 'cent': '\u00A2', 'curren': '\u00A4',
    // Legal/IP
    'copy': '\u00A9', 'reg': '\u00AE', 'trade': '\u2122',
    // Math symbols
    'times': '\u00D7', 'divide': '\u00F7', 'plusmn': '\u00B1',
    'frac12': '\u00BD', 'frac14': '\u00BC', 'frac34': '\u00BE',
    'deg': '\u00B0', 'sup2': '\u00B2', 'sup3': '\u00B3',
    // Arrows
    'larr': '\u2190', 'rarr': '\u2192', 'uarr': '\u2191', 'darr': '\u2193',
    // Greek letters (common)
    'alpha': '\u03B1', 'beta': '\u03B2', 'gamma': '\u03B3', 'delta': '\u03B4',
    'pi': '\u03C0', 'sigma': '\u03C3', 'omega': '\u03C9',
    // Accented characters (common)
    'agrave': '\u00E0', 'aacute': '\u00E1', 'acirc': '\u00E2', 'atilde': '\u00E3', 'auml': '\u00E4',
    'egrave': '\u00E8', 'eacute': '\u00E9', 'ecirc': '\u00EA', 'euml': '\u00EB',
    'igrave': '\u00EC', 'iacute': '\u00ED', 'icirc': '\u00EE', 'iuml': '\u00EF',
    'ograve': '\u00F2', 'oacute': '\u00F3', 'ocirc': '\u00F4', 'otilde': '\u00F5', 'ouml': '\u00F6',
    'ugrave': '\u00F9', 'uacute': '\u00FA', 'ucirc': '\u00FB', 'uuml': '\u00FC',
    'Agrave': '\u00C0', 'Aacute': '\u00C1', 'Acirc': '\u00C2', 'Atilde': '\u00C3', 'Auml': '\u00C4',
    'Egrave': '\u00C8', 'Eacute': '\u00C9', 'Ecirc': '\u00CA', 'Euml': '\u00CB',
    'Igrave': '\u00CC', 'Iacute': '\u00CD', 'Icirc': '\u00CE', 'Iuml': '\u00CF',
    'Ograve': '\u00D2', 'Oacute': '\u00D3', 'Ocirc': '\u00D4', 'Otilde': '\u00D5', 'Ouml': '\u00D6',
    'Ugrave': '\u00D9', 'Uacute': '\u00DA', 'Ucirc': '\u00DB', 'Uuml': '\u00DC',
    'ntilde': '\u00F1', 'Ntilde': '\u00D1', 'ccedil': '\u00E7', 'Ccedil': '\u00C7',
    'szlig': '\u00DF'
  };

  /**
   * Decode all HTML entities in a string
   * @param {string} str - Input string with entities
   * @returns {string} - Decoded string
   */
  function decode(str) {
    if (!str || typeof str !== 'string') return str || '';
    
    return str
      // Named entities: &name;
      .replace(/&([a-zA-Z][a-zA-Z0-9]*);/g, (match, name) => {
        return NAMED_ENTITIES[name] || match;
      })
      // Decimal numeric: &#1234;
      .replace(/&#(\d+);/g, (match, code) => {
        const num = parseInt(code, 10);
        return num > 0 && num < 0x110000 ? String.fromCodePoint(num) : match;
      })
      // Hexadecimal numeric: &#x1A2B;
      .replace(/&#[xX]([0-9a-fA-F]+);/g, (match, hex) => {
        const num = parseInt(hex, 16);
        return num > 0 && num < 0x110000 ? String.fromCodePoint(num) : match;
      });
  }

  return { decode, NAMED_ENTITIES };
})();

/**
 * HtmlTokenizer - Converts HTML string into ordered token stream
 * FIX for Bug #3: Dokumentreihenfolge erhalten durch Single-Pass Tokenization
 * @example HtmlTokenizer.tokenize('<p><strong>bold</strong></p>')
 *          → [open:p, open:strong, text:"bold", close:strong, close:p]
 */
const HtmlTokenizer = (function() {
  // Self-closing tags that don't require close token
  const SELF_CLOSING = new Set(['br', 'hr', 'img', 'input', 'meta', 'link', 'area', 'base', 'col', 'embed', 'source', 'track', 'wbr']);

  /**
   * Parse attribute string into object
   * @param {string} attrString - e.g. 'href="url" class="cls"'
   * @returns {Object} - {href: 'url', class: 'cls'}
   */
  function parseAttributes(attrString) {
    const attrs = {};
    if (!attrString) return attrs;
    
    // Match: name="value" or name='value' or name=value
    const attrPattern = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
    let match;
    
    while ((match = attrPattern.exec(attrString)) !== null) {
      const name = match[1].toLowerCase();
      const value = match[2] ?? match[3] ?? match[4] ?? '';
      attrs[name] = EntityDecoder.decode(value);
    }
    
    return attrs;
  }

  /**
   * Tokenize HTML string into ordered array of tokens
   * Preserves exact document order (critical for Bug #3 fix)
   * @param {string} html - HTML string to tokenize
   * @returns {Array<{type:string, tag?:string, content?:string, attrs?:Object}>}
   */
  function tokenize(html) {
    if (!html || typeof html !== 'string') return [];
    
    const tokens = [];
    // Pattern matches: <tag attrs>, </tag>, <tag/>, or <tag ... />
    const tagPattern = /<(\/?)(\w+)([^>]*?)(\/?)>/g;
    let lastIndex = 0;
    let match;

    while ((match = tagPattern.exec(html)) !== null) {
      // 1. Capture text BEFORE this tag (preserves order)
      if (match.index > lastIndex) {
        const textContent = html.slice(lastIndex, match.index);
        // Keep ALL text including single spaces between inline tags
        // (e.g. "<strong>Hello</strong> <em>World</em>" must keep the space)
        if (textContent.length > 0) {
          tokens.push({
            type: 'text',
            content: EntityDecoder.decode(textContent)
          });
        }
      }

      const isClosing = match[1] === '/';
      const tagName = match[2].toLowerCase();
      const attrString = match[3].trim();
      const isSelfClosingSlash = match[4] === '/';

      if (isClosing) {
        // Close tag: </tag>
        tokens.push({ type: 'close', tag: tagName });
      } else {
        // Open tag: <tag attrs>
        const token = {
          type: 'open',
          tag: tagName,
          attrs: parseAttributes(attrString)
        };
        tokens.push(token);

        // Self-closing: <br/> or <br /> or naturally self-closing tags
        if (isSelfClosingSlash || SELF_CLOSING.has(tagName)) {
          // Don't push close for self-closing, they're handled implicitly
        }
      }

      lastIndex = match.index + match[0].length;
    }

    // 2. Capture remaining text after last tag
    if (lastIndex < html.length) {
      const remaining = html.slice(lastIndex);
      if (remaining.length > 0) {
        tokens.push({
          type: 'text',
          content: EntityDecoder.decode(remaining)
        });
      }
    }

    return tokens;
  }

  return { tokenize, parseAttributes };
})();

/**
 * BlockBuilder - Converts token stream into structured document blocks
 * FIX for Bug #1: Bold/Italic via Format-Stack
 * FIX for Bug #6: Nested Lists via Level-Tracking
 * FIX for Bug #7: Context-basierte List-Counter
 */
const BlockBuilder = (function() {
  // Block-level tags that create new blocks
  const BLOCK_TAGS = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'li', 'div', 'blockquote', 'pre', 'tr', 'td', 'th']);
  
  // Inline formatting tags → property name
  const INLINE_FORMAT_MAP = {
    'strong': 'bold', 'b': 'bold',
    'em': 'italic', 'i': 'italic',
    'u': 'underline',
    's': 'strikethrough', 'strike': 'strikethrough', 'del': 'strikethrough',
    'code': 'code', 'kbd': 'code', 'samp': 'code',
    'sub': 'subscript', 'sup': 'superscript'
  };

  // List container tags
  const LIST_CONTAINERS = new Set(['ul', 'ol', 'li']);

  /**
   * Parse CSS style attribute for formatting
   * @param {string} styleAttr - e.g. "font-weight: bold; font-style: italic"
   * @returns {Array<string>} - Array of format properties: ['bold', 'italic']
   */
  function parseStyleAttribute(styleAttr) {
    const formats = [];
    if (!styleAttr) return formats;
    
    const style = styleAttr.toLowerCase();
    
    // Bold detection: font-weight: bold/700/800/900
    if (/font-weight\s*:\s*(bold|[7-9]00)/.test(style)) {
      formats.push('bold');
    }
    
    // Italic detection: font-style: italic/oblique
    if (/font-style\s*:\s*(italic|oblique)/.test(style)) {
      formats.push('italic');
    }
    
    // Underline detection: text-decoration contains underline
    if (/text-decoration[^:]*:\s*[^;]*underline/.test(style)) {
      formats.push('underline');
    }
    
    // Strikethrough detection: text-decoration contains line-through
    if (/text-decoration[^:]*:\s*[^;]*line-through/.test(style)) {
      formats.push('strikethrough');
    }
    
    // Monospace/code detection: font-family contains mono/courier/consolas
    if (/font-family\s*:\s*[^;]*(mono|courier|consolas|menlo)/i.test(style)) {
      formats.push('code');
    }
    
    return formats;
  }

  /**
   * Build structured blocks from token stream
   * @param {Array} tokens - From HtmlTokenizer.tokenize()
   * @returns {Array<{type:string, runs:Array, level?:number, listType?:string, listLevel?:number, listIndex?:number}>}
   */
  function build(tokens) {
    if (!tokens || !Array.isArray(tokens)) return [];

    const blocks = [];
    const formatStack = [];  // Active inline formats: [{tag:'strong', prop:'bold'}, ...]
    const listStack = [];    // List nesting: [{type:'bullet'|'ordered', index:-1}, ...]
    
    let currentBlock = null;

    /**
     * Get current format state from stack
     */
    function getFormatState() {
      const state = { bold: false, italic: false, underline: false, strikethrough: false, code: false };
      for (const format of formatStack) {
        if (format.prop) state[format.prop] = true;
        // Handle CSS-derived formats (array of props)
        if (format.cssFormats) {
          for (const prop of format.cssFormats) {
            state[prop] = true;
          }
        }
      }
      return state;
    }

    /**
     * Ensure we have a current block to add runs to
     */
    function ensureBlock() {
      if (!currentBlock) {
        currentBlock = { type: 'paragraph', runs: [] };
        blocks.push(currentBlock);
      }
      return currentBlock;
    }

    /**
     * Finalize current block and start fresh
     */
    function finalizeBlock() {
      if (currentBlock && currentBlock.runs.length > 0) {
        // Merge consecutive runs with identical formatting to reduce fragments
        const merged = [];
        for (const run of currentBlock.runs) {
          const last = merged[merged.length - 1];
          if (last &&
              last.bold === run.bold &&
              last.italic === run.italic &&
              last.underline === run.underline &&
              last.strikethrough === run.strikethrough &&
              last.code === run.code) {
            last.text += run.text;
          } else {
            merged.push({ ...run });
          }
        }
        currentBlock.runs = merged;

        // Only trim leading/trailing runs that are purely whitespace
        // (but preserve single spaces between inline elements)
        while (currentBlock.runs.length > 0 &&
               currentBlock.runs[0].text.length > 0 &&
               !currentBlock.runs[0].text.trim() &&
               currentBlock.runs.length > 1) {
          // Only remove leading whitespace if there's other content
          currentBlock.runs.shift();
        }
        while (currentBlock.runs.length > 0 &&
               currentBlock.runs[currentBlock.runs.length - 1].text.length > 0 &&
               !currentBlock.runs[currentBlock.runs.length - 1].text.trim() &&
               currentBlock.runs.length > 1) {
          currentBlock.runs.pop();
        }

        // Trim leading whitespace in first run and trailing in last
        if (currentBlock.runs.length > 0) {
          currentBlock.runs[0].text = currentBlock.runs[0].text.replace(/^\s+/, '');
          const lastRun = currentBlock.runs[currentBlock.runs.length - 1];
          lastRun.text = lastRun.text.replace(/\s+$/, '');
        }
      }
      currentBlock = null;
    }

    /**
     * Start a new list item
     */
    function startListItem() {
      finalizeBlock();
      const listCtx = listStack[listStack.length - 1] || { type: 'bullet', index: -1 };
      
      // Increment counter for ordered lists
      if (listCtx.type === 'ordered') {
        listCtx.index++;
      } else {
        // For bullet lists, increment but don't use the number
        listCtx.index++;
      }
      
      currentBlock = {
        type: 'list-item',
        listType: listCtx.type,
        listLevel: Math.max(0, listStack.length - 1),
        listIndex: listCtx.index,
        runs: []
      };
      blocks.push(currentBlock);
    }

    // Process each token in order (preserving document order!)
    for (const token of tokens) {
      if (token.type === 'open') {
        const tag = token.tag;
        const attrs = token.attrs || {};

        // Check for CSS style formatting on ANY tag
        const cssFormats = parseStyleAttribute(attrs.style);

        // List containers - push to stack
        if (tag === 'ul') {
          listStack.push({ type: 'bullet', index: -1 });
        } else if (tag === 'ol') {
          listStack.push({ type: 'ordered', index: -1 });
        }
        // List items - create new block
        else if (tag === 'li') {
          startListItem();
        }
        // Headings
        else if (/^h([1-6])$/.test(tag)) {
          finalizeBlock();
          const level = parseInt(tag.charAt(1), 10);
          currentBlock = {
            type: 'heading',
            level: level,
            runs: []
          };
          blocks.push(currentBlock);
        }
        // Paragraphs and other block elements
        else if (BLOCK_TAGS.has(tag)) {
          finalizeBlock();
          currentBlock = { type: 'paragraph', runs: [] };
          blocks.push(currentBlock);
        }
        
        // Inline formatting - push to format stack (FIX for Bug #1!)
        // Either from semantic tags OR CSS styles
        if (INLINE_FORMAT_MAP[tag]) {
          formatStack.push({ tag: tag, prop: INLINE_FORMAT_MAP[tag] });
        } else if (cssFormats.length > 0) {
          // CSS-based formatting (span, div with style)
          formatStack.push({ tag: tag, cssFormats: cssFormats, isStyled: true });
        }
        
        // Horizontal rule - create a separator block
        if (tag === 'hr') {
          finalizeBlock();
          currentBlock = { type: 'horizontal-rule', runs: [{ text: '---' }] };
          blocks.push(currentBlock);
          finalizeBlock();
        }
        // Links - store href for potential use
        else if (tag === 'a') {
          formatStack.push({ tag: 'a', href: attrs.href || '' });
        }
        // Line breaks
        else if (tag === 'br') {
          ensureBlock();
          const state = getFormatState();
          currentBlock.runs.push({ text: '\n', ...state });
        }
      }
      else if (token.type === 'close') {
        const tag = token.tag;

        // List container closes
        if (tag === 'ul' || tag === 'ol') {
          // Pop the list container
          if (listStack.length > 0) {
            listStack.pop();
          }
          // Exit list context
          finalizeBlock();
        }
        // Block element closes
        else if (tag === 'li' || /^h[1-6]$/.test(tag) || BLOCK_TAGS.has(tag)) {
          finalizeBlock();
        }
        // Inline format closes - pop from stack (FIX for Bug #1!)
        // Also handle CSS-styled spans/divs that were pushed to formatStack
        if (INLINE_FORMAT_MAP[tag] || tag === 'a') {
          for (let i = formatStack.length - 1; i >= 0; i--) {
            if (formatStack[i].tag === tag) {
              formatStack.splice(i, 1);
              break;
            }
          }
        } else {
          // Check if this closing tag has a matching CSS-styled entry in formatStack
          for (let i = formatStack.length - 1; i >= 0; i--) {
            if (formatStack[i].tag === tag && formatStack[i].isStyled) {
              formatStack.splice(i, 1);
              break;
            }
          }
        }
      }
      else if (token.type === 'text') {
        const text = token.content;
        if (!text) continue;

        ensureBlock();
        const state = getFormatState();
        
        // Add text run with current format state
        currentBlock.runs.push({
          text: text,
          bold: state.bold,
          italic: state.italic,
          underline: state.underline,
          strikethrough: state.strikethrough,
          code: state.code
        });
      }
    }

    // Finalize any remaining block
    finalizeBlock();

    // Clean up empty blocks (preserve horizontal rules)
    return blocks.filter(block =>
      block.type === 'horizontal-rule' ||
      (block.runs && block.runs.length > 0 &&
      block.runs.some(run => run.text && run.text.trim()))
    );
  }

  return { build };
})();

console.log('⚡ FlashDoc Formatting Engine v2 loaded');

// ============================================================================
// BATCH 2: DOCX Renderer Layer
// FIX for Bug #2: Echte DOCX Listen mit numbering config
// ============================================================================

/**
 * DocxRenderer - Creates properly formatted DOCX elements
 * Uses docx.js library with real Word formatting
 */
const DocxRenderer = (function() {
  /**
   * Create a TextRun with proper formatting from a run object
   * @param {Object} run - {text, bold, italic, underline, strikethrough, code}
   * @param {number} fontSize - Size in half-points (11pt = 22)
   * @returns {Object} - docx.TextRun configuration
   */
  function createTextRun(run, fontSize = 22) {
    const config = {
      text: run.text || '',
      font: run.code ? 'Courier New' : 'Calibri',
      size: fontSize,
      bold: Boolean(run.bold),
      italics: Boolean(run.italic)
    };
    
    if (run.underline) {
      config.underline = { type: 'single' };
    }
    if (run.strikethrough) {
      config.strike = true;
    }
    
    return config;
  }

  /**
   * Create numbering configuration for Word lists
   * FIX for Bug #2: Real Word numbering instead of Unicode bullets
   * @returns {Object} - Numbering configuration for docx.Document
   */
  function createNumberingConfig() {
    return {
      config: [
        // Bullet list configuration (3 levels)
        {
          reference: 'bullet-list',
          levels: [
            { level: 0, format: 'bullet', text: '•', alignment: 'left', style: { paragraph: { indent: { left: 720, hanging: 360 } } } },
            { level: 1, format: 'bullet', text: '○', alignment: 'left', style: { paragraph: { indent: { left: 1440, hanging: 360 } } } },
            { level: 2, format: 'bullet', text: '▪', alignment: 'left', style: { paragraph: { indent: { left: 2160, hanging: 360 } } } }
          ]
        },
        // Ordered list configuration (3 levels)
        {
          reference: 'ordered-list',
          levels: [
            { level: 0, format: 'decimal', text: '%1.', alignment: 'left', style: { paragraph: { indent: { left: 720, hanging: 360 } } } },
            { level: 1, format: 'lowerLetter', text: '%2)', alignment: 'left', style: { paragraph: { indent: { left: 1440, hanging: 360 } } } },
            { level: 2, format: 'lowerRoman', text: '%3.', alignment: 'left', style: { paragraph: { indent: { left: 2160, hanging: 360 } } } }
          ]
        }
      ]
    };
  }

  return { createTextRun, createNumberingConfig };
})();

// ============================================================================
// PLAIN TEXT STRUCTURER - Intelligent structure detection for unformatted text
// Used by the DOCX export; PDF and Markdown read the document model
// ============================================================================

const PlainTextStructurer = (function() {
  /**
   * Detect if a line is likely a heading
   * Heuristics: short line, ALL CAPS, ends with no period, first line, etc.
   */
  function isLikelyHeading(line, index, allLines) {
    const trimmed = line.trim();
    if (!trimmed) return false;
    if (trimmed.length > 120) return false; // Too long for a heading

    // First non-empty line is often a title
    if (index === 0 && trimmed.length <= 80 && !trimmed.endsWith('.') && !trimmed.endsWith(',')) {
      return { level: 1 };
    }

    // ALL CAPS line (at least 3 chars, not a sentence)
    if (trimmed.length >= 3 && trimmed.length <= 80 &&
        trimmed === trimmed.toUpperCase() && /[A-Z]/.test(trimmed) &&
        !trimmed.endsWith('.') && !trimmed.endsWith(',')) {
      return { level: 2 };
    }

    // Line followed by a blank line, short, no ending punctuation
    const nextLine = allLines[index + 1];
    const prevLine = index > 0 ? allLines[index - 1] : undefined;
    if (trimmed.length <= 60 &&
        !trimmed.endsWith('.') && !trimmed.endsWith(',') && !trimmed.endsWith(';') &&
        (nextLine === undefined || nextLine.trim() === '') &&
        (prevLine === undefined || prevLine.trim() === '')) {
      return { level: 2 };
    }

    // Lines ending with colon (section headers like "Introduction:")
    if (trimmed.endsWith(':') && trimmed.length <= 60) {
      return { level: 3 };
    }

    return false;
  }

  /**
   * Detect if a line is a list item
   */
  function parseListItem(line) {
    const trimmed = line.trim();

    // Bullet lists: -, *, •, ‣, ▪, ○
    const bulletMatch = trimmed.match(/^([•\-*▪○‣])\s+(.+)/);
    if (bulletMatch) {
      return { type: 'bullet', text: bulletMatch[2], level: 0 };
    }

    // Indented bullet (sub-list)
    const indentedBullet = line.match(/^(\s{2,})([•\-*▪○‣])\s+(.+)/);
    if (indentedBullet) {
      const indent = indentedBullet[1].length;
      return { type: 'bullet', text: indentedBullet[3], level: Math.min(Math.floor(indent / 2), 2) };
    }

    // Numbered lists: 1. 2. 3. or 1) 2) 3)
    const numberedMatch = trimmed.match(/^(\d+)[.)]\s+(.+)/);
    if (numberedMatch) {
      return { type: 'ordered', text: numberedMatch[2], index: parseInt(numberedMatch[1], 10) - 1, level: 0 };
    }

    // Letter lists: a) b) c) or a. b. c.
    const letterMatch = trimmed.match(/^([a-z])[.)]\s+(.+)/i);
    if (letterMatch) {
      return { type: 'ordered', text: letterMatch[2], index: letterMatch[1].toLowerCase().charCodeAt(0) - 97, level: 1 };
    }

    return null;
  }

  /**
   * Structure plain text into blocks compatible with BlockBuilder output
   * @param {string} text - Plain text content
   * @returns {Array} - Array of structured blocks
   */
  function structure(text) {
    if (!text || typeof text !== 'string') return [];

    const blocks = [];
    const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');

    let i = 0;
    let listIndex = -1;

    while (i < lines.length) {
      const line = lines[i];
      const trimmed = line.trim();

      // Skip empty lines
      if (!trimmed) {
        listIndex = -1; // Reset list context on empty line
        i++;
        continue;
      }

      // Check for heading
      const heading = isLikelyHeading(trimmed, i, lines);
      if (heading) {
        blocks.push({
          type: 'heading',
          level: heading.level,
          runs: [{ text: trimmed, bold: true, italic: false, underline: false, strikethrough: false, code: false }]
        });
        i++;
        continue;
      }

      // Check for list item
      const listItem = parseListItem(line);
      if (listItem) {
        listIndex++;
        blocks.push({
          type: 'list-item',
          listType: listItem.type,
          listLevel: listItem.level,
          listIndex: listItem.index !== undefined ? listItem.index : listIndex,
          runs: [{ text: listItem.text, bold: false, italic: false, underline: false, strikethrough: false, code: false }]
        });
        i++;
        continue;
      }

      // Regular paragraph - collect consecutive non-empty, non-special lines
      const paraLines = [trimmed];
      i++;
      while (i < lines.length) {
        const nextLine = lines[i];
        const nextTrimmed = nextLine.trim();
        if (!nextTrimmed) break; // Empty line ends paragraph
        if (parseListItem(nextLine)) break; // List item starts
        if (isLikelyHeading(nextTrimmed, i, lines)) break; // Heading starts
        paraLines.push(nextTrimmed);
        i++;
      }

      blocks.push({
        type: 'paragraph',
        runs: [{ text: paraLines.join(' '), bold: false, italic: false, underline: false, strikethrough: false, code: false }]
      });
      listIndex = -1;
    }

    return blocks;
  }

  return { structure, isLikelyHeading, parseListItem };
})();

// ============================================================================
// END FORMATTING ENGINE v2
// ============================================================================

const translate = (key, args) => chrome.i18n?.getMessage(key, args) || key;

// Chrome's reasons, reduced to what the user can act on.
const INTERRUPT_CODES = {
  USER_CANCELED: 'cancelled',
  FILE_NO_SPACE: 'errorNoSpace',
  FILE_FAILED: 'errorFolder', FILE_ACCESS_DENIED: 'errorFolder', FILE_NAME_TOO_LONG: 'errorFolder',
  FILE_BLOCKED: 'errorBlocked', FILE_SECURITY_CHECK_FAILED: 'errorBlocked', FILE_VIRUS_INFECTED: 'errorBlocked'
};

class SaveFailure extends Error {
  constructor(code, state = 'rejected', args) {
    super(translate('feedback_' + code, args));
    this.name = 'SaveFailure';
    this.code = code;
    this.state = code === 'cancelled' ? 'cancelled' : state;
  }
}

const CONTEXT_MENU_ITEMS = [
  { id: 'auto', icon: '\u26A1' },
  { id: 'txt', icon: '\uD83D\uDCC4' },
  { id: 'md', icon: '\uD83D\uDCDD' },
  { id: 'docx', icon: '\uD83D\uDCDC' },
  { id: 'html-document', icon: '\uD83C\uDF10' },
  { id: 'json-document', icon: '\uD83D\uDCCB' },
  { id: 'json', icon: '\uD83D\uDCCB' },
  { id: 'js', icon: '\uD83D\uDFE8' },
  { id: 'ts', icon: '\uD83D\uDD35' },
  { id: 'py', icon: '\uD83D\uDC0D' },
  { id: 'html', icon: '\uD83C\uDF10' },
  { id: 'css', icon: '\uD83C\uDFA8' },
  { id: 'xml', icon: '\uD83D\uDCF0' },
  { id: 'sql', icon: '\uD83D\uDDC4' },
  { id: 'sh', icon: '\u2699\uFE0F' },
  { id: 'yaml', icon: '\uD83D\uDCE6' },
  { id: 'csv', icon: '\uD83D\uDCCA' },
  { id: 'pdf', icon: '\uD83D\uDCD5' },
  { id: 'label', icon: '\uD83C\uDFF7\uFE0F' },
  { id: 'saveas', icon: '\uD83D\uDCC1' },
  { id: 'expand', icon: '\u2922' },
  { id: 'copy-md', icon: '\uD83D\uDCCB' },
  { id: 'copy-txt', icon: '\uD83D\uDCCB' },
  { id: 'copy-code', icon: '\uD83D\uDCCB' },
  { id: 'copy-source', icon: '\uD83D\uDCCB' },
  { id: 'copy-ai', icon: '\uD83D\uDCCB' },
  { id: 'ai-context', icon: '\u2728' }
];
const COPY_ACTIONS = ['copy-md', 'copy-txt', 'copy-code', 'copy-source', 'copy-ai'];
const MENU_GROUPS = [
  ['auto', 'saveas', 'expand'],
  ['md', 'pdf', 'docx', 'html-document', 'txt', 'json-document', 'label'],
  [...COPY_ACTIONS, 'ai-context'],
  ['json', 'csv', 'yaml', 'xml', 'html', 'css', 'js', 'ts', 'py', 'sql', 'sh']
];
const MENU_ICONS = Object.fromEntries(CONTEXT_MENU_ITEMS.map((item) => [item.id, item.icon]));

// "Save as Markdown (.md)". The entries of the list are complete sentences already.
function menuTitle(id) {
  const label = translate(`contextMenu_${id.replace(/-/g, '_')}Label`);
  return ['auto', 'saveas', 'expand', 'ai-context', ...COPY_ACTIONS].includes(id) ? label : translate('menu_saveAs', [label]);
}

const DEFAULT_CONTEXT_MENU_FORMATS = CONTEXT_MENU_ITEMS.map(item => item.id);

// Formats that render the document model. "html" alone means source text and
// "json" alone means data.
const DOCUMENT_FORMATS = { 'html-document': 'html', 'json-document': 'json' };

// The address as the page itself sees it: without login data and text marks.
function pageUrl(url) {
  try {
    const address = new URL(url);
    address.username = address.password = '';
    return address.href.replace(/:~:.*$/, '').replace(/#$/, '');
  } catch { return String(url || ''); }
}

// Runs the shared capture (selection-payload.js) in the given frames. The file
// is injected first because privacy mode may have kept it off the page.
async function captureSelectionInTab(target) {
  await chrome.scripting.executeScript({ target, files: ['selection-payload.js'] });
  return chrome.scripting.executeScript({ target, func: () => globalThis.FlashDocSelection.captureFromWindow() });
}

class FlashDoc {
  constructor() {
    this.stats = {
      totalFiles: 0,
      todayFiles: 0,
      todaysDate: '',
      lastTimestamp: null,
      // Parameters for "Repeat". Never content, file name or URL (FLAS-10).
      lastAction: null  // { type, prefix, source? }
    };
    this.onContextMenuClicked = this.onContextMenuClicked.bind(this);
    // Chrome only delivers the event that woke the worker to listeners that
    // are registered synchronously. Handlers wait for `ready` themselves.
    chrome.contextMenus.onClicked.addListener(this.onContextMenuClicked);
    this.openDownloads = new Map(); // id -> resolve
    this.pendingUpdate = Promise.resolve();
    this.heldFiles = 0;
    this.hiddenPageWork = Promise.resolve();
    chrome.downloads.onChanged.addListener((delta) => this.onDownloadChanged(delta));
    this.setupCommandListeners();
    this.setupMessageListeners();
    this.setupSmartInjection();
    this.ready = this.init();
    this.closeHiddenPage(); // left over if the last worker was stopped
  }

  async init() {
    // Load settings
    this.settings = await this.loadSettings();
    
    this.setupContextMenus();

    // FLAS-5: content scripts run ONLY via this registration (no static
    // manifest injection) — must be applied on every service worker start.
    await this.updateContentScriptRegistration();

    // Load stats
    await this.loadStats();
    
    console.log('\u26A1 FlashDoc initialized');
  }

  async loadSettings() {
    const defaults = {
      folderPath: 'FlashDocs/',
      namingPattern: 'timestamp',
      customPattern: 'file_{date}',
      sourcePolicy: 'never',
      sourceInCode: false,
      organizeByType: true,
      showNotifications: true,
      playSound: false,
      autoDetectType: true,
      enableContextMenu: true,
      showFloatingButton: true,
      showCornerBall: false, // F3: Corner ball visibility (disabled by default to avoid UI blocking)
      buttonPosition: 'bottom-right',
      autoHideButton: true,
      selectionThreshold: 10,
      enableSmartDetection: true,
      trackFormatUsage: true,
      trackDetectionAccuracy: true,
      showFormatRecommendations: true,
      contextMenuFormats: DEFAULT_CONTEXT_MENU_FORMATS,
      favoriteAction: 'md',
      // Category Shortcuts: prefix + format combo
      categoryShortcuts: [], // Array of {id, name, format} objects, max 10
      // Privacy Mode: on-demand injection only
      privacyMode: 'off',
      privacyPatterns: [],
      // v3.2: Configurable contextual chip slots
      floatingButtonSlots: [
        { type: 'format', format: 'txt' },
        { type: 'format', format: 'md' },
        { type: 'format', format: 'docx' },
        { type: 'format', format: 'pdf' },
        { type: 'format', format: 'saveas' }
      ],
      floatingButtonPresets: [],
      activeFloatingButtonPresetId: null
    };

    const stored = await chrome.storage.sync.get(null);
    this.settings = { ...defaults, ...stored };
    return this.settings;
  }

  async loadStats() {
    const stored = await chrome.storage.local.get(['stats']);
    if (!stored.stats) return;
    // Versions up to 3.2 stored a content preview and the last file name.
    const { lastFile, lastAction, ...counters } = stored.stats;
    const outdated = lastFile !== undefined || (lastAction && 'contentPreview' in lastAction);
    this.stats = {
      ...this.stats, ...counters,
      lastAction: lastAction ? { type: lastAction.type, prefix: lastAction.prefix || null, ...(lastAction.source ? { source: true } : {}) } : null
    };
    if (outdated) await this.saveStats();
  }

  async saveStats() {
    await chrome.storage.local.set({ stats: this.stats });
  }

  setupContextMenus() {
    // Two changes in a row must not build the menu twice.
    const build = this.menuBuild = {};
    chrome.contextMenus.removeAll(() => {
      if (chrome.runtime.lastError) {
        console.warn('Context menu cleanup warning:', chrome.runtime.lastError.message);
      }
      if (build !== this.menuBuild || !this.settings.enableContextMenu) return;

      const add = (id, title, parentId) => chrome.contextMenus.create({ id: `flashdoc-${id}`, ...(parentId && { parentId: `flashdoc-${parentId}` }), title, contexts: ['selection'] });
      const separate = (id, parentId) => chrome.contextMenus.create({ id: `flashdoc-${id}`, parentId: `flashdoc-${parentId}`, type: 'separator', contexts: ['selection'] });

      const { first, more } = this.menuLayout();
      add('parent', '\u26A1 FlashDoc');
      first.forEach((id) => add(id, `${id === this.settings.favoriteAction ? '\u2605' : MENU_ICONS[id]} ${menuTitle(id)}`, 'parent'));
      if (more.length) {
        add('more', translate('menu_moreFormats'), 'parent');
        more.forEach((group, index) => {
          if (index) separate(`more-${index}`, 'more');
          group.forEach((id) => add(id, `${MENU_ICONS[id]} ${menuTitle(id)}`, 'more'));
        });
      }

      // Category shortcuts (prefix combos)
      const shortcuts = this.settings.categoryShortcuts || [];
      if (shortcuts.length) separate('separator', 'parent');
      shortcuts.forEach((shortcut) => {
        const source = shortcut.source && this.settings.sourcePolicy !== 'never' ? ' + ' + translate('exportSource') : '';
        add(`shortcut-${shortcut.id}`, `${MENU_ICONS[shortcut.format] || MENU_ICONS.txt} ${shortcut.name}_save.${DOCUMENT_FORMATS[shortcut.format] || shortcut.format}${source}`, 'parent');
      });
    });
  }

  // The favourite comes first, then the three most common actions, then the
  // rest in fixed groups. Only the settings decide, never the use so far.
  menuLayout() {
    const chosen = Array.isArray(this.settings.contextMenuFormats) && this.settings.contextMenuFormats.length
      ? this.settings.contextMenuFormats : DEFAULT_CONTEXT_MENU_FORMATS;
    let shown = DEFAULT_CONTEXT_MENU_FORMATS.filter((id) => chosen.includes(id) && (id !== 'copy-source' || this.settings.sourcePolicy !== 'never'));
    if (!shown.length) shown = ['auto'];
    const first = [...new Set([this.settings.favoriteAction, 'md', 'copy-md', 'pdf'])].filter((id) => shown.includes(id));
    const rest = shown.filter((id) => !first.includes(id));
    // A second level for one or two entries would only be in the way.
    if (rest.length <= 2 || !first.length) return { first: [...first, ...rest], more: [] };
    const more = MENU_GROUPS.map((group) => group.filter((id) => rest.includes(id))).filter((group) => group.length);
    return { first, more };
  }

  setupCommandListeners() {
    const commandMap = {
      'save-smart': 'auto',
      'save-txt': 'txt',
      'save-md': 'md',
      'save-pdf': 'pdf'
    };

    chrome.commands.onCommand.addListener((command) => {
      const type = commandMap[command];
      if (!type) return;
      this.ready.then(() => this.getSelectionAndSave(type)).catch((error) => {
        console.error('Command save failed:', error?.name);
      });
    });
  }

  // Update content script registration based on privacy mode (FLAS-5).
  // There is NO static content_scripts entry in the manifest anymore — this
  // is the single source of truth for when FlashDoc code runs on pages:
  //   off   → dynamic registration on <all_urls> (classic behavior)
  //   smart → no registration; per-navigation injection via tabs.onUpdated,
  //           skipping URLs matched by privacyPatterns
  //   on    → no registration; injection ONLY via explicit user action
  //           (popup activate button / context menu / keyboard command)
  async updateContentScriptRegistration() {
    const mode = this.getPrivacyMode();
    try {
      // First, unregister any existing dynamic registration
      try {
        await chrome.scripting.unregisterContentScripts({ ids: ['flashdoc-content'] });
      } catch (e) {
        // Ignore if not registered
      }

      if (mode === 'off') {
        await chrome.scripting.registerContentScripts([{
          id: 'flashdoc-content',
          matches: ['<all_urls>'],
          js: ['detection-utils.js', 'selection-payload.js', 'content.js'],
          runAt: 'document_idle',
          allFrames: true,
          persistAcrossSessions: true
        }]);
        console.log('🔓 Privacy mode OFF - content scripts registered for all pages');
      } else if (mode === 'on') {
        console.log('🔒 Privacy mode ALWAYS ON - no registration, on-demand injection only');
      } else if (mode === 'smart') {
        const patterns = this.settings.privacyPatterns || [];
        console.log(`🧠 Privacy mode SMART - per-navigation injection, ${patterns.length} URL patterns blocked`);
      }
    } catch (error) {
      console.error('Content script registration update failed:', error);
    }
  }

  // Smart mode: inject per navigation unless the URL is privacy-blocked.
  setupSmartInjection() {
    chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
      if (changeInfo.status !== 'complete') return;
      await this.ready;
      if (this.getPrivacyMode() !== 'smart') return;
      const url = tab && tab.url ? tab.url : '';
      if (!/^(https?|file):/.test(url)) return;
      if (!this.isUrlPrivacyBlocked(url)) await this.injectContentScript(tabId);
      // The page may have changed its address without loading: a script that is
      // there already checks the new one.
      chrome.tabs.sendMessage(tabId, { action: 'updateSettings' }).catch(() => {});
    });
  }

  // Decide whether a tab may receive FlashDoc scripts without an explicit
  // user action, given the current privacy mode.
  isAutoInjectAllowed(url) {
    const mode = this.getPrivacyMode();
    if (mode === 'on') return false;
    if (mode === 'smart') return !this.isUrlPrivacyBlocked(url);
    return true;
  }

  /**
   * Get normalized privacy mode (handles migration from boolean)
   * @returns {'off' | 'on' | 'smart'}
   */
  getPrivacyMode() {
    const mode = this.settings.privacyMode;
    if (mode === true) return 'on';
    if (mode === false) return 'off';
    if (['off', 'on', 'smart'].includes(mode)) return mode;
    return 'off';
  }

  /**
   * Check if a URL should have scripts blocked by privacy mode
   * @param {string} url - The page URL to check
   * @returns {boolean} - true if scripts should be blocked
   */
  isUrlPrivacyBlocked(url) {
    const mode = this.getPrivacyMode();
    if (mode === 'off') return false;
    if (mode === 'on') return true;
    if (mode === 'smart') {
      const patterns = this.settings.privacyPatterns || [];
      return patterns.some(pattern => this.matchUrlPattern(pattern, url));
    }
    return false;
  }

  /**
   * Match a URL against a wildcard pattern
   * Supports * as wildcard (matches any sequence of characters)
   * @param {string} pattern - Glob-style pattern (e.g. *://*.bank.com/*)
   * @param {string} url - URL to test
   * @returns {boolean}
   */
  matchUrlPattern(pattern, url) {
    if (!pattern || !url) return false;
    // Escape regex special chars except *, then convert * to .*
    const escaped = pattern
      .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
      .replace(/\*/g, '.*')
      .replace('://.*\\.', '://(?:.*\\.)?'); // "*.example.com" includes example.com
    try {
      const regex = new RegExp('^' + escaped + '$', 'i');
      return regex.test(url);
    } catch (e) {
      return false;
    }
  }

  // Manually inject content scripts into a specific tab
  async injectContentScript(tabId) {
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tabId, allFrames: true },
        files: ['detection-utils.js', 'selection-payload.js', 'content.js']
      });
      console.log(`✅ Content scripts injected into tab ${tabId}`);
      return { success: true };
    } catch (error) {
      // Chrome's message contains the page URL.
      console.warn('Content script injection was refused by this page');
      return { success: false, error: error.message };
    }
  }

  setupMessageListeners() {
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      this.ready.then(() => this.handleMessage(message, sender, sendResponse));
      return true; // answered asynchronously
    });
  }

  handleMessage(message, sender, sendResponse) {
    if (message.action === 'saveContent') {
      this.saveFromMessage(message, sender).then(sendResponse);
      return true;
    } else if (message.action === 'expandSelection') {
      this.expandSelection(sender.tab, sender.frameId).then(sendResponse);
      return true;
    } else if (message.action === 'aiContext') {
      this.runAiContext(message, sender).then(sendResponse, () => sendResponse(null));
      return true;
    } else if (message.action === 'getStats') {
      // Loaded at the start and only changed here. Reading them again could
      // bring back a number from before a save that is still being stored.
      sendResponse({ stats: this.stats });
      return true;
    } else if (message.action === 'frameLoaded') {
      if (this.getPrivacyMode() === 'smart' && sender.tab?.url && !this.isUrlPrivacyBlocked(sender.tab.url)) this.injectContentScript(sender.tab.id);
      sendResponse({});
      return true;
    } else if (message.action === 'getSettings') {
      sendResponse({ settings: this.settings });
      return true;
    } else if (message.action === 'refreshSettings') {
      this.loadSettings()
        .then(() => {
          this.setupContextMenus();
          this.updateContentScriptRegistration();
          sendResponse({ success: true });
        })
        .catch((error) => {
          console.error('Settings refresh failed:', error);
          const messageText = error instanceof Error ? error.message : String(error);
          sendResponse({ success: false, error: messageText });
        });
      return true;
    } else if (message.action === 'activateTab') {
      // Manual activation for privacy mode
      const tabId = message.tabId;
      if (!tabId) {
        sendResponse({ success: false, error: 'No tab ID provided' });
        return true;
      }
      this.injectContentScript(tabId)
        .then((result) => sendResponse(result))
        .catch((error) => {
          const messageText = error instanceof Error ? error.message : String(error);
          sendResponse({ success: false, error: messageText });
        });
      return true;
    } else if (message.action === 'getPrivacyMode') {
      sendResponse({
        privacyMode: this.getPrivacyMode(),
        privacyPatterns: this.settings.privacyPatterns || []
      });
      return true;
    } else if (message.action === 'checkPrivacyForUrl') {
      const url = message.url || '';
      const mode = this.getPrivacyMode();
      const blocked = this.isUrlPrivacyBlocked(url);
      let matchedPattern = null;
      if (mode === 'smart' && blocked) {
        const patterns = this.settings.privacyPatterns || [];
        matchedPattern = patterns.find(p => this.matchUrlPattern(p, url)) || null;
      }
      sendResponse({ blocked, mode, matchedPattern });
      return true;
    }
  }

  async saveFromMessage(message, sender) {
    // The popup is not a tab; it names the tab whose selection it read.
    const tab = sender.tab || (Number.isInteger(message.tabId) ? await chrome.tabs.get(message.tabId).catch(() => undefined) : undefined);
    const context = {
      sourceUrl: sender.tab?.url || null,
      frameId: Number.isInteger(sender.frameId) ? sender.frameId : null
    };
    const selection = FlashDocSelection.withRuntimeContext(
      message.selection || { text: message.content, html: message.html, ...context }, context);
    return this.saveSelection(selection, message.type, tab, {
      prefix: message.prefix || null,
      source: message.source === true,
      saveAs: message.saveAs || false,
      fromPage: Boolean(sender.tab)
    });
  }

  async onContextMenuClicked(info, tab) {
    await this.ready;
    if (!info.menuItemId || !info.menuItemId.startsWith('flashdoc-')) return;

    const menuId = info.menuItemId.replace('flashdoc-', '');

    if (menuId === 'expand') return this.expandSelection(tab, info.frameId);
    if (menuId === 'ai-context') return this.openAiContext(tab, info);

    // Check if it's a shortcut (prefix combo)
    let type = menuId;
    let prefix = null;
    let source = false;
    if (menuId.startsWith('shortcut-')) {
      const shortcutId = menuId.replace('shortcut-', '');
      const shortcut = (this.settings.categoryShortcuts || []).find(s => s.id === shortcutId);
      if (!shortcut) return;
      type = shortcut.format;
      prefix = shortcut.name;
      source = shortcut.source === true;
    }

    const { selection, plainTextOnly } = await this.captureFromTab(tab, info.frameId, info.selectionText);
    await this.saveSelection(selection, type, tab, { prefix, source, plainTextOnly });
  }

  // `readable` is false when Chrome keeps extensions off the page.
  // `plainTextOnly` marks a selection known only from the menu event.
  // Shows the preview in the frame the user is working in (FLAS-22).
  async expandSelection(tab, frameId) {
    try {
      const target = { tabId: tab.id, frameIds: [Number.isInteger(frameId) && frameId >= 0 ? frameId : 0] };
      await chrome.scripting.executeScript({ target, files: ['selection-payload.js', 'panel.js', 'expand-selection.js'] });
      await chrome.scripting.executeScript({ target, func: () => globalThis.FlashDocExpand.start() });
      return { success: true };
    } catch (error) {
      console.warn('Selection preview unavailable:', error?.name);
      const failure = new SaveFailure('errorRestricted');
      return { success: false, error: failure.message, reported: await this.reportFailure(failure, '', 'expand', tab, {}) };
    }
  }

  // The box with note and surroundings (FLAS-20). Without a tab to show it in,
  // the marked text alone is copied, as with "copy for AI".
  async openAiContext(tab, { frameId, selectionText }) {
    const { selection, plainTextOnly } = await this.captureFromTab(tab, frameId, selectionText);
    if (!selection.text.trim()) return this.saveSelection(selection, 'copy-ai', tab, {});
    try {
      const target = { tabId: tab.id, frameIds: [selection.frameId || 0] };
      await chrome.scripting.executeScript({ target, files: ['selection-payload.js', 'panel.js', 'expand-selection.js', 'ai-context.js'] });
      await chrome.scripting.executeScript({
        target, func: (data) => globalThis.FlashDocAiPanel.start(data), args: [{ selection, offerSource: this.settings.sourcePolicy === 'explicit' }]
      });
      return { success: true };
    } catch (error) {
      console.warn('AI context box unavailable:', error?.name);
      return this.saveSelection(selection, 'copy-ai', tab, { plainTextOnly });
    }
  }

  // From that box: count, copy or save. All three make the same text.
  async runAiContext({ run, selection: input, context, note, source }, sender) {
    const selection = FlashDocSelection.withRuntimeContext(input, { sourceUrl: sender.tab?.url || null, frameId: sender.frameId ?? null });
    const options = { html: selection.html, selection, context, note, source: source === true, fromPage: true, ownBox: true };
    if (run === 'measure') {
      const origin = this.wantsSource(options) ? FlashDocSource.describe({ ...this.originOf(selection, sender.tab), now: new Date() }) : null;
      const { blob } = await this.createBlob(selection.text, 'ai-context', selection.html, { source: origin, context, note });
      return FlashDocAiContext.measure(await blob.text());
    }
    return (run === 'download' ? this.handleSave : this.handleCopy).call(this, selection.text, 'ai-context', sender.tab, options);
  }

  async captureFromTab(tab, frameId = null, fallbackText = '') {
    const runtimeFrameId = Number.isInteger(frameId) && frameId >= 0 ? frameId : null;
    let entry = null;
    let readable = false;
    if (tab?.id) {
      try {
        const target = runtimeFrameId !== null
          ? { tabId: tab.id, frameIds: [runtimeFrameId] }
          : { tabId: tab.id, allFrames: true };
        const results = await captureSelectionInTab(target);
        entry = runtimeFrameId !== null ? results[0] : FlashDocSelection.pickActiveFrame(results);
        readable = true;
      } catch (error) {
        console.warn('[FlashDoc] Structured selection extraction unavailable; plain-text fallback will be used', {
          hasSourceUrl: Boolean(tab?.url),
          frameId: runtimeFrameId
        });
      }
    }
    const captured = entry?.result || null;
    const selection = FlashDocSelection.createSelectionPayload({
      text: captured?.text || fallbackText,
      // HTML is only valid together with the text it was captured with.
      html: captured?.text ? captured.html : '',
      sourceUrl: captured?.sourceUrl || tab?.url || null,
      frameId: Number.isInteger(entry?.frameId) ? entry.frameId : runtimeFrameId
    });
    return { selection, readable, plainTextOnly: !captured?.text && Boolean(selection.text) };
  }

  async getSelectionAndSave(type) {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const { selection, readable } = await this.captureFromTab(tab);
    return this.saveSelection(selection, type, tab, { emptyCode: !tab?.id ? 'errorNoTab' : readable ? 'errorNoSelection' : 'errorRestricted' });
  }

  async saveSelection(selectionInput, type, tab, options = {}) {
    const selection = FlashDocSelection.withRuntimeContext(selectionInput, {
      sourceUrl: tab?.url || null
    });
    if (!FlashDocSelection.hasStructuredHtml(selection)) {
      console.warn('[FlashDoc] Structured selection fallback: HTML unavailable; using plain text', {
        hasSourceUrl: Boolean(selection.sourceUrl),
        frameId: selection.frameId
      });
    }
    const handle = COPY_ACTIONS.includes(type) ? this.handleCopy : this.handleSave;
    return handle.call(this, selection.text, type, tab, {
      ...options,
      html: selection.html,
      selection
    });
  }

  /**
   * One attempt per call. Resolves with what really happened, never rejects:
   * { success, state, message, error, code, reported, result }
   * state: complete | accepted | cancelled | interrupted | rejected
   */
  async handleSave(content, type, tab, options = {}) {
    try {
      if (!content || content.trim().length === 0) throw new SaveFailure(options.emptyCode || 'errorNoSelection');

      const saveAs = Boolean(options.saveAs || type === 'saveas');
      const requestedType = type === 'saveas' ? 'auto' : type;
      let targetType = requestedType;
      if (targetType === 'auto') {
        targetType = this.settings.autoDetectType ? this.detectContentType(content) : 'txt';
      }

      const now = new Date();
      const source = this.wantsSource(options) ? FlashDocSource.describe({ ...this.originOf(options.selection, tab), now }) : null;
      const file = FlashDocNames.resolve(this.settings, {
        format: targetType, now, prefix: options.prefix, text: content, pageTitle: source?.title,
        heading: FlashDocNames.usesTitle(this.settings) ? FlashDocDocument.fromSelection({ text: content, html: options.html }).title : ''
      });

      let output;
      let address;
      try {
        output = await this.createBlob(content, targetType, options.html || '', { source, sourceInCode: this.settings.sourceInCode, context: options.context, note: options.note });
        address = await this.prepareDownloadUrl(output.blob);
      } catch (error) {
        // Messages of libraries can quote content; the type is enough here.
        console.error('Creating the file failed:', error?.name);
        if (error?.code === 'errorJson') throw new SaveFailure('errorJson', 'rejected', [String(error.line), String(error.column)]);
        throw new SaveFailure('errorRender');
      }

      const record = { type: targetType, prefix: options.prefix || null, source: options.source === true, detected: requestedType === 'auto' };
      let download;
      try {
        download = await this.downloadFile({ url: address.url, filename: file.path, saveAs, conflictAction: 'uniquify' }, record);
      } finally {
        address.revoke();
      }

      const notices = [];
      if (options.plainTextOnly) notices.push(translate('feedback_plainText'));
      if (output.missingCharacters) notices.push(translate('feedback_missingGlyphs', [String(output.missingCharacters)]));
      if (options.source && !source) notices.push(translate('feedback_sourceOff'));
      if (output.sourceSkipped) notices.push(translate('feedback_sourceSkipped'));
      const message = (key, args) => [translate(key, args), ...notices].join(' ');
      if (download.state !== 'complete') {
        this.showNotification(message('feedback_accepted'));
        return { success: true, state: 'accepted', message: message('feedback_accepted'), result: { downloadId: download.id, type: targetType } };
      }
      await this.recordSave(record);
      this.showNotification(message('feedback_saved', [download.name || file.name + '.' + file.extension]));
      return {
        success: true,
        state: 'complete',
        message: message('feedback_savedAs', [(targetType === 'label' ? targetType : file.extension).toUpperCase()]),
        result: { filename: download.name || file.name + '.' + file.extension, downloadId: download.id, type: targetType }
      };
    } catch (error) {
      const failure = error instanceof SaveFailure ? error : new SaveFailure('errorRender');
      console.error('Saving failed:', error instanceof SaveFailure ? failure.code : error?.name);
      const reported = (options.ownBox && await this.boxIsOpen(tab, options.selection?.frameId)) || await this.reportFailure(failure, content, type, tab, options);
      return { success: false, state: failure.state, code: failure.code, error: failure.message, reported };
    }
  }

  // Copy instead of save: the same renderers, the clipboard as the target. No
  // file, no counter, nothing stored. Answers like handleSave.
  async handleCopy(content, type, tab, options = {}) {
    let copyText;
    try {
      if (!content || content.trim().length === 0) throw new SaveFailure(options.emptyCode || 'errorNoSelection');
      const wanted = type === 'copy-source';
      const source = this.wantsSource({ source: wanted || options.source }) ? FlashDocSource.describe({ ...this.originOf(options.selection, tab), now: new Date() }) : null;
      let sourceSkipped;
      ({ text: copyText, sourceSkipped } = await this.renderCopy(type, content, options.html || '', source, options));
      if (!await this.writeToClipboard(copyText, tab, options.selection?.frameId)) throw new SaveFailure('errorCopy');

      const message = [translate('feedback_copiedToClipboard'), options.plainTextOnly && translate('feedback_plainText'),
        wanted && !source && translate('feedback_sourceOff'), sourceSkipped && translate('feedback_sourceNotCopied')].filter(Boolean).join(' ');
      if (!options.fromPage) this.showNotification(message);
      return { success: true, state: 'complete', message, result: { type } };
    } catch (error) {
      const failure = error instanceof SaveFailure ? error : new SaveFailure('errorRender');
      console.error('Copying failed:', error instanceof SaveFailure ? failure.code : error?.name);
      const reported = (options.ownBox && await this.boxIsOpen(tab, options.selection?.frameId)) || await this.reportFailure(failure, content, type, tab, { ...options, copyText });
      return { success: false, state: failure.state, code: failure.code, error: failure.message, reported };
    }
  }

  async renderCopy(type, content, html, source, { context, note } = {}) {
    if (type === 'copy-code') {
      const { blocks } = FlashDocDocument.fromSelection({ text: content, html });
      const marked = { type: 'code', text: content.replace(/\r\n?/g, '\n').replace(/^(?:[^\S\n]*\n)+/, '').trimEnd() };
      const block = blocks.length === 1 && blocks[0].type === 'code' ? blocks[0] : marked;
      return { text: FlashDocMarkdown.render({ blocks: [block] }), sourceSkipped: Boolean(source) };
    }
    if (type === 'copy-txt') {
      const text = FlashDocText.render(FlashDocDocument.fromSelection({ text: content, html }), { text: content });
      const wording = { label: chrome.i18n?.getMessage('exportSource') || undefined, language: chrome.i18n?.getUILanguage?.() };
      return { text: source ? `${text}\n\n---\n${FlashDocSource.lines(source, wording).join('\n')}\n` : text };
    }
    const { blob } = await this.createBlob(content, /ai/.test(type) ? 'ai-context' : 'md', html, { source, context, note });
    return { text: await blob.text() };
  }

  // The AI context box tells its own failures, unless it was closed meanwhile.
  async boxIsOpen(tab, frameId) {
    const [open] = await chrome.scripting.executeScript({ target: { tabId: tab?.id, frameIds: [frameId || 0] }, func: () => Boolean(document.getElementById('flashdoc-ai')) }).catch(() => []);
    return open?.result === true;
  }

  // The worker has no clipboard. The frame with the selection has the focus; a
  // frame that may not write leaves it to the page around it.
  async writeToClipboard(text, tab, frameId) {
    if (!tab?.id) return false;
    for (const id of new Set([frameId || 0, 0])) {
      const target = { tabId: tab.id, frameIds: [id] };
      try {
        await chrome.scripting.executeScript({ target, files: ['clipboard.js'] });
        const [written] = await chrome.scripting.executeScript({ target, func: (value) => globalThis.FlashDocClipboard.write(value), args: [text] });
        if (written?.result === true) return true;
      } catch (error) {
        console.warn('Clipboard unavailable in this frame:', error?.name);
      }
    }
    return false;
  }

  // Resolves once Chrome has finished the file; throws a SaveFailure otherwise.
  async downloadFile(request, record) {
    let id;
    try {
      id = await chrome.downloads.download(request);
    } catch (error) {
      throw new SaveFailure(/cancell?ed/i.test(error?.message || '') ? 'cancelled' : 'errorRejected');
    }
    // Set in the same step as the answer above, so that no event is missed.
    const settled = new Promise((resolve) => this.openDownloads.set(id, resolve));
    // Only for a worker that is stopped while a save dialog is open.
    await this.updatePendingDownloads((pending) => { pending[id] = record; });
    const [item] = await chrome.downloads.search({ id });
    if (!item || item.state !== 'in_progress') this.openDownloads.get(id)?.(item || { state: 'unknown' });
    const outcome = await settled;
    this.openDownloads.delete(id);
    await this.updatePendingDownloads((pending) => { delete pending[id]; });
    if (outcome.state === 'interrupted') throw new SaveFailure(INTERRUPT_CODES[outcome.error] || 'errorInterrupted', 'interrupted');
    const [final] = await chrome.downloads.search({ id });
    return { id, state: outcome.state, name: final?.filename?.split(/[\\/]/).pop() || null };
  }

  async onDownloadChanged(delta) {
    const state = delta.state?.current;
    if (state !== 'complete' && state !== 'interrupted') return;
    const outcome = { state, error: delta.error?.current };
    const waiting = this.openDownloads.get(delta.id);
    if (waiting) { waiting(outcome); return; }
    // The worker was stopped in between: finish the count and the message. The
    // marked text is gone by then, so nothing is offered to try again.
    await this.ready;
    let record = null;
    await this.updatePendingDownloads((pending) => { record = pending[delta.id] || null; delete pending[delta.id]; });
    if (!record) return;
    this.closeHiddenPage();
    if (state === 'complete') {
      await this.recordSave(record);
      this.showNotification(translate('feedback_savedAs', [record.type.toUpperCase()]));
    } else {
      this.showNotification(translate('feedback_' + (INTERRUPT_CODES[outcome.error] || 'errorInterrupted')), 'error');
    }
  }

  // Ids and formats of running downloads, in memory of the browser only.
  updatePendingDownloads(change) {
    const area = chrome.storage.session;
    if (!area) return Promise.resolve();
    this.pendingUpdate = this.pendingUpdate.then(async () => {
      const { pendingDownloads = {} } = await area.get('pendingDownloads');
      change(pendingDownloads);
      await area.set({ pendingDownloads });
    }).catch((error) => console.warn('Pending downloads unavailable:', error?.name));
    return this.pendingUpdate;
  }

  // The file is there already. A counter that cannot be stored, for example on
  // a full disk, must not turn the save into a failure with a second attempt.
  async recordSave(record) {
    try {
      await this.countSave(record);
    } catch (error) {
      console.warn('Statistics not stored:', error?.name);
    }
  }

  async countSave({ type, prefix, source, detected }) {
    this.stats.totalFiles++;
    const now = new Date();
    const todayKey = now.toISOString().slice(0, 10);
    if (this.stats.todaysDate !== todayKey) {
      this.stats.todaysDate = todayKey;
      this.stats.todayFiles = 0;
    }
    this.stats.todayFiles++;
    this.stats.lastTimestamp = now.getTime();
    this.stats.lastAction = { type, prefix, ...(source ? { source: true } : {}) };
    await this.saveStats();
    if (this.settings.trackFormatUsage) await this.trackFormatUsage(type);
    if (this.settings.trackDetectionAccuracy && detected) await this.countAutomaticChoice();
  }

  // One message per failure: in the tab if the selection can be kept there,
  // otherwise as a notification, otherwise as a mark on the icon.
  async reportFailure(failure, content, type, tab, options) {
    const keepsSelection = failure.state !== 'cancelled' && Boolean(content?.trim());
    if (keepsSelection && tab?.id && tab.url) {
      const job = {
        selection: options.selection || FlashDocSelection.createSelectionPayload({ text: content, html: options.html }),
        type, prefix: options.prefix || null, saveAs: options.saveAs || false, source: options.source === true,
        copyText: options.copyText
      };
      try {
        const target = { tabId: tab.id };
        await chrome.scripting.executeScript({ target, files: ['clipboard.js', 'panel.js', 'failure-panel.js'] });
        const [shown] = await chrome.scripting.executeScript({
          target,
          func: (data) => globalThis.FlashDocFailurePanel.show(data),
          args: [{ code: failure.code, message: failure.message, url: pageUrl(tab.url), job }]
        });
        if (shown?.result) return true;
      } catch (error) {
        console.warn('Failure panel unavailable:', error?.name);
      }
    }
    if (this.settings.showNotifications) this.showNotification(failure.message, 'error');
    else if (tab?.id && failure.state !== 'cancelled') {
      await chrome.action.setBadgeText({ tabId: tab.id, text: '!' }).catch(() => {});
      await chrome.action.setTitle?.({ tabId: tab.id, title: failure.message }).catch(() => {});
    }
    return false;
  }

  toMarkdown(text, html) {
    return FlashDocMarkdown.render(FlashDocDocument.fromSelection({ text, html }), {
      text,
      isMarkdown: (value) => this.detectContentType(value) === 'md',
      labels: { mergedCells: chrome.i18n?.getMessage('exportMergedCells') || undefined }
    });
  }

  async createBlob(content, extension, html = '', { source = null, sourceInCode = false, context = null, note = '' } = {}) {
    const wording = { label: chrome.i18n?.getMessage('exportSource') || undefined, language: chrome.i18n?.getUILanguage?.() };
    const sourceBlocks = source ? FlashDocSource.blocks(source, wording) : [];
    const withSource = (model) => (source ? { ...model, blocks: [...model.blocks, ...sourceBlocks] } : model);

    if (extension === 'pdf') {
      const message = (key, args) => chrome.i18n?.getMessage(key, args) || undefined;
      const labels = Object.fromEntries(Object.entries({
        continued: message('exportContinued'),
        missing: message('exportMissingGlyphs') && ((count, example) => message('exportMissingGlyphs', [String(count), example]))
      }).filter(([, label]) => label));
      const { blob, missing } = await FlashDocPdf.render(withSource(FlashDocDocument.fromSelection({ text: content, html })), { labels });
      return { blob, mimeType: 'application/pdf', missingCharacters: missing };
    }

    if (extension === 'html-document') {
      const label = (key) => chrome.i18n?.getMessage(key) || undefined;
      const labels = Object.fromEntries(Object.entries({
        contents: label('exportContents'), table: label('exportTable'), done: label('exportDone'), open: label('exportOpen')
      }).filter(([, value]) => value));
      const model = FlashDocDocument.fromSelection({ text: content, html });
      const markup = FlashDocHtml.render(withSource(model), { language: await this.languageOf(FlashDocDocument.textOf(model.blocks)), labels });
      const mimeType = 'text/html;charset=utf-8';
      return { blob: new Blob([markup], { type: mimeType }), mimeType };
    }

    // Data keeps every token. Invalid data is an error the user decides about.
    if (extension === 'json' || extension === 'json-document') {
      const json = extension === 'json'
        ? FlashDocJson.formatData(content)
        : FlashDocJson.renderDocument({ ...FlashDocDocument.fromSelection({ text: content, html }), source });
      const mimeType = 'application/json;charset=utf-8';
      return { blob: new Blob([json], { type: mimeType }), mimeType, sourceSkipped: Boolean(source) && extension === 'json' };
    }

    if (extension === 'docx') {
      // Note: createDocxBlob is now async, caller must await
      const docxBlob = await this.createDocxBlob(content, html, source && FlashDocSource.lines(source, wording), source?.url);
      return { blob: docxBlob, mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };
    }

    const mimeTypes = {
      'txt': 'text/plain;charset=utf-8',
      'md': 'text/markdown;charset=utf-8',
      'yaml': 'text/yaml;charset=utf-8',
      'py': 'text/x-python;charset=utf-8',
      'js': 'text/javascript;charset=utf-8',
      'ts': 'text/typescript;charset=utf-8',
      'tsx': 'text/typescript;charset=utf-8',
      'html': 'text/html;charset=utf-8',
      'css': 'text/css;charset=utf-8',
      'xml': 'application/xml;charset=utf-8',
      'svg': 'image/svg+xml;charset=utf-8',
      'sql': 'application/sql;charset=utf-8',
      'sh': 'application/x-sh;charset=utf-8',
      'bash': 'application/x-sh;charset=utf-8',
      'csv': 'text/csv;charset=utf-8',
      'url': 'text/plain;charset=utf-8'
    };

    if (extension === 'label') {
      const labelBlob = this.createLabelPdf(content);
      return { blob: labelBlob, mimeType: 'application/pdf', sourceSkipped: Boolean(source) };
    }

    if (extension === 'ai-context') {
      const around = context?.text?.trim() ? this.toMarkdown(context.text, context.html || '') : '';
      const markup = FlashDocAiContext.render({ selection: this.toMarkdown(content, html), context: around, note: String(note || ''), source });
      return { blob: new Blob([markup], { type: 'text/markdown;charset=utf-8' }), mimeType: 'text/markdown;charset=utf-8' };
    }

    if (extension === 'md') {
      const markdownContent = this.toMarkdown(content, html);
      const origin = source ? FlashDocMarkdown.render({ blocks: sourceBlocks }) : '';
      // Marked Markdown can end inside a code block; the source goes first then.
      const open = (markdownContent.match(/^ {0,3}(?:`{3,}|~{3,})/gm) || []).length % 2;
      const parts = !source ? [markdownContent] : open ? [origin.replace(/^---\n\n/, ''), '\n---\n\n', markdownContent] : [markdownContent, '\n', origin];
      const blob = new Blob(parts, { type: 'text/markdown;charset=utf-8' });
      return { blob, mimeType: 'text/markdown;charset=utf-8' };
    }

    const signed = (text) => (source ? `${text.replace(/\n+$/, '')}\n\n---\n${FlashDocSource.lines(source, wording).join('\n')}\n` : text);

    // Use structure-preserving conversion for txt if HTML available
    if (extension === 'txt' && html && html.trim()) {
      const tokens = HtmlTokenizer.tokenize(html);
      const blocks = BlockBuilder.build(tokens);
      const text = blocks.map(b => b.runs.map(r => r.text).join('')).join('\n\n');
      return { blob: new Blob([signed(text)], { type: 'text/plain;charset=utf-8' }), mimeType: 'text/plain;charset=utf-8' };
    }

    const mimeType = mimeTypes[extension] || 'text/plain;charset=utf-8';
    if (extension === 'txt') return { blob: new Blob([signed(content)], { type: mimeType }), mimeType };
    // Code and HTML source stay as marked unless a comment is wanted.
    const commented = source && sourceInCode ? FlashDocSource.comment(content, extension, source, wording) : null;
    return { blob: new Blob([commented ?? content], { type: mimeType }), mimeType, sourceSkipped: Boolean(source) && commented === null };
  }

  // Chrome keeps the address of every download in its history. A data: address
  // would put the whole file there, so a hidden page holds it instead and
  // Chrome only sees "blob:…". There is no way back to data: if that fails.
  async prepareDownloadUrl(blob) {
    this.heldFiles++;
    let page;
    let url;
    const revoke = () => {
      if (url) page.postMessage(url);
      this.heldFiles--;
      return this.closeHiddenPage();
    };
    try {
      page = await this.openHiddenPage();
      url = await new Promise((resolve, reject) => {
        const { port1, port2 } = new MessageChannel();
        const timer = setTimeout(() => reject(new Error('No answer from the hidden page')), 10000);
        port1.onmessage = ({ data }) => { clearTimeout(timer); port1.close(); resolve(data); };
        page.postMessage(blob, [port2]);
      });
      return { url, revoke };
    } catch (error) {
      revoke();
      throw error;
    }
  }

  // Chrome allows one hidden page. Opening and closing take turns, so that no
  // save gets a page that is just being closed.
  inTurn(work) {
    const turn = this.hiddenPageWork.then(work);
    this.hiddenPageWork = turn.catch(() => {});
    return turn;
  }

  openHiddenPage() {
    const address = chrome.runtime.getURL('offscreen.html');
    const find = async () => (await self.clients.matchAll({ type: 'all', includeUncontrolled: true })).find((client) => client.url === address);
    return this.inTurn(async () => {
      const open = await find();
      if (open) return open;
      await chrome.offscreen.createDocument({ url: 'offscreen.html', reasons: ['BLOBS'], justification: 'Holds a file until Chrome has saved it, so that its content does not get into the download history.' });
      const page = await find();
      if (!page) throw new Error('Hidden page not found');
      return page;
    });
  }

  // Stays open while Chrome still saves a file, also one that a stopped worker
  // began. Chrome is asked, because own notes can be out of date after a stop.
  closeHiddenPage() {
    return this.inTurn(async () => {
      if (this.heldFiles) return;
      const running = await chrome.downloads.search({ state: 'in_progress' });
      if (!this.heldFiles && !running.some((item) => item.byExtensionId === chrome.runtime.id)) await chrome.offscreen.closeDocument();
    }).catch(() => {}); // none open
  }

  createLabelPdf(content) {
    // Label dimensions: 89mm x 28mm
    const { jsPDF } = jspdf;
    const doc = new jsPDF({
      orientation: 'landscape',
      unit: 'mm',
      format: [89, 28]
    });

    const width = 89;
    const height = 28;
    const marginX = 4;
    const marginY = 3;
    const maxLines = 4;

    // Normalize and clean content
    const cleanContent = content
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .trim();

    // Split into lines and flatten
    const rawLines = cleanContent.split('\n').filter(line => line.trim());

    // Calculate available space
    const availableWidth = width - (marginX * 2);
    const availableHeight = height - (marginY * 2);

    // Start with max font size and reduce until text fits
    let fontSize = 14;
    const minFontSize = 6;
    let lines = [];
    let lineHeight = 0;

    while (fontSize >= minFontSize) {
      doc.setFontSize(fontSize);
      lineHeight = fontSize * 0.4; // Approximate line height in mm

      // Wrap all lines to fit width
      lines = [];
      for (const rawLine of rawLines) {
        const wrapped = doc.splitTextToSize(rawLine, availableWidth);
        lines.push(...wrapped);
        if (lines.length > maxLines) break;
      }

      // Limit to max lines
      if (lines.length > maxLines) {
        lines = lines.slice(0, maxLines);
      }

      // Check if text fits in available height
      const totalHeight = lines.length * lineHeight;
      if (totalHeight <= availableHeight) {
        break;
      }

      fontSize -= 1;
    }

    // Center text vertically
    const totalTextHeight = lines.length * lineHeight;
    let y = marginY + (availableHeight - totalTextHeight) / 2 + lineHeight * 0.8;

    // Set font for final render
    doc.setFont('helvetica');
    doc.setFontSize(fontSize);

    // Draw each line centered horizontally
    for (const line of lines) {
      const textWidth = doc.getTextWidth(line);
      const x = marginX + (availableWidth - textWidth) / 2;
      doc.text(line, x, y);
      y += lineHeight;
    }

    return doc.output('blob');
  }

  async createDocxBlob(content, html = '', sourceLines = null, sourceUrl = null) {
    const { Document, Paragraph, TextRun, ExternalHyperlink, Packer, HeadingLevel, AlignmentType, BorderStyle } = docx;

    // Parse HTML or structure plain text
    let blocks;
    if (html && html.trim()) {
      const tokens = HtmlTokenizer.tokenize(html);
      blocks = BlockBuilder.build(tokens);
    }
    if (!blocks || blocks.length === 0) {
      // Use PlainTextStructurer for intelligent structure detection
      blocks = PlainTextStructurer.structure(content);
    }
    if (!blocks || blocks.length === 0) {
      // Absolute fallback: single paragraph
      blocks = [{
        type: 'paragraph',
        runs: [{ text: content.trim(), bold: false, italic: false, underline: false, strikethrough: false, code: false }]
      }];
    }

    const headingLevels = {
      1: HeadingLevel.HEADING_1,
      2: HeadingLevel.HEADING_2,
      3: HeadingLevel.HEADING_3,
      4: HeadingLevel.HEADING_4,
      5: HeadingLevel.HEADING_5,
      6: HeadingLevel.HEADING_6
    };

    const fontSizes = {
      h1: 40, h2: 32, h3: 28, h4: 24, h5: 22, h6: 20,
      paragraph: 22, 'list-item': 22
    };

    // Build paragraphs with proper formatting
    const paragraphs = [];

    for (const block of blocks) {
      const fontSize = block.type === 'heading'
        ? (fontSizes[`h${block.level}`] || 28)
        : (fontSizes[block.type] || 22);

      // Create text runs with formatting
      const textRuns = block.runs
        .filter(run => run.text) // Keep space-only runs but not null/empty
        .map(run => {
          const config = DocxRenderer.createTextRun(run, fontSize);
          if (block.type === 'heading') config.bold = true;
          return new TextRun(config);
        });

      if (textRuns.length === 0) continue;

      if (block.type === 'list-item') {
        const level = Math.min(block.listLevel || 0, 2);
        const reference = block.listType === 'ordered' ? 'ordered-list' : 'bullet-list';

        paragraphs.push(new Paragraph({
          children: textRuns,
          numbering: { reference, level },
          spacing: { after: 80, line: 276 }
        }));
      } else if (block.type === 'heading') {
        paragraphs.push(new Paragraph({
          children: textRuns,
          heading: headingLevels[block.level] || HeadingLevel.HEADING_1,
          spacing: {
            before: block.level === 1 ? 360 : 240,
            after: block.level === 1 ? 200 : 120
          }
        }));
      } else {
        // Regular paragraph with comfortable line spacing
        paragraphs.push(new Paragraph({
          children: textRuns,
          spacing: { after: 160, line: 276 }
        }));
      }
    }

    // Create professional document with proper styles
    if (sourceLines) {
      const line = (text, link) => {
        const run = new TextRun({ text, size: 18, ...(link ? { style: 'Hyperlink' } : {}) });
        return new Paragraph({ children: [link ? new ExternalHyperlink({ link, children: [run] }) : run] });
      };
      paragraphs.push(new Paragraph({ children: [], border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: 'C7D3D3', space: 1 } } }));
      paragraphs.push(...sourceLines.map((text) => line(text, text === sourceUrl ? sourceUrl : null)));
    }

    const docDocument = new Document({
      numbering: DocxRenderer.createNumberingConfig(),
      styles: {
        default: {
          document: {
            run: {
              font: 'Calibri',
              size: 22, // 11pt
              color: '333333'
            },
            paragraph: {
              spacing: { line: 276 }
            }
          },
          heading1: {
            run: {
              font: 'Calibri',
              size: 40, // 20pt
              bold: true,
              color: '1E5C4A'
            },
            paragraph: {
              spacing: { before: 360, after: 200 }
            }
          },
          heading2: {
            run: {
              font: 'Calibri',
              size: 32, // 16pt
              bold: true,
              color: '2A7A62'
            },
            paragraph: {
              spacing: { before: 240, after: 120 }
            }
          },
          heading3: {
            run: {
              font: 'Calibri',
              size: 28, // 14pt
              bold: true,
              color: '333333'
            },
            paragraph: {
              spacing: { before: 200, after: 100 }
            }
          }
        }
      },
      sections: [{
        properties: {
          page: {
            size: { width: 12240, height: 15840 }, // Letter size
            margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 } // 1 inch margins
          }
        },
        children: paragraphs
      }]
    });

    return await Packer.toBlob(docDocument);
  }

  // 'never' (default), 'explicit' (only actions with source, such as a shortcut
  // with that option) or 'always'. The policy also limits explicit actions.
  wantsSource(options) {
    const policy = this.settings.sourcePolicy;
    return policy === 'always' || (policy === 'explicit' && options.source === true);
  }

  // The tab's title belongs to its own page only, not to an embedded one.
  originOf(selection, tab) {
    const url = selection?.sourceUrl || tab?.url || null;
    return { url, title: pageUrl(url) === pageUrl(tab?.url) ? tab?.title : '' };
  }

  // Recognised on this device by Chrome; short texts fall back to the UI language.
  async languageOf(text) {
    try {
      const { isReliable, languages } = await chrome.i18n.detectLanguage(text.slice(0, 5000));
      if (isReliable && languages[0] && languages[0].language !== 'und') return Intl.getCanonicalLocales(languages[0].language)[0]; // iw -> he
    } catch { /* not available */ }
    const language = chrome.i18n?.getUILanguage?.() || '';
    return /^(ar|fa|he|iw|ur)\b/.test(language) && !/[\u0590-\u08ff]/.test(text) ? '' : language;
  }

  // Before there was a favourite, the first ticked entry stood first. After an
  // update it stays there; only new installations start with Markdown.
  async keepFirstEntry() {
    const { contextMenuFormats, favoriteAction, offeredFormats } = await chrome.storage.sync.get(['contextMenuFormats', 'favoriteAction', 'offeredFormats']);
    if (favoriteAction || offeredFormats?.includes('copy-md')) return; // installed with a favourite
    const first = DEFAULT_CONTEXT_MENU_FORMATS.find((id) => !contextMenuFormats?.length || contextMenuFormats.includes(id)) || 'auto';
    await chrome.storage.sync.set({ favoriteAction: first });
    this.settings.favoriteAction = first;
    this.setupContextMenus();
  }

  // Formats added later show up for everyone who had all formats switched on.
  // Once per format: whoever switches it off afterwards keeps it off.
  async offerNewFormats() {
    const { contextMenuFormats: stored, offeredFormats = [] } = await chrome.storage.sync.get(['contextMenuFormats', 'offeredFormats']);
    const added = [...Object.keys(DOCUMENT_FORMATS), ...COPY_ACTIONS, 'expand', 'ai-context'].filter(id => !offeredFormats.includes(id));
    if (!added.length) return;
    const update = { offeredFormats: [...offeredFormats, ...added] };
    const before = DEFAULT_CONTEXT_MENU_FORMATS.filter(id => !added.includes(id));
    if (Array.isArray(stored) && before.every(id => stored.includes(id))) {
      update.contextMenuFormats = [...new Set([...stored, ...added])];
    }
    await chrome.storage.sync.set(update);
    if (update.contextMenuFormats) {
      this.settings.contextMenuFormats = update.contextMenuFormats;
      this.setupContextMenus();
    }
  }

  detectContentType(content) {
    if (typeof DetectionUtils?.detectContentType === 'function') {
      return DetectionUtils.detectContentType(content);
    }

    // Fallback to plain text if helpers fail to load
    return 'txt';
  }

  async trackFormatUsage(format) {
    try {
      const stored = await chrome.storage.local.get(['formatUsage']);
      const formatUsage = stored.formatUsage || {};
      formatUsage[format] = (formatUsage[format] || 0) + 1;
      await chrome.storage.local.set({ formatUsage });
    } catch (error) {
      console.error('Failed to track format usage:', error);
    }
  }

  // Finished files whose format FlashDoc chose. Whether the choice was right is
  // unknown: nobody confirms it. The key keeps its name for stored settings and
  // backups; "correct" from earlier versions was never measured and is dropped.
  async countAutomaticChoice() {
    try {
      const { detectionAccuracy } = await chrome.storage.local.get(['detectionAccuracy']);
      await chrome.storage.local.set({ detectionAccuracy: { total: (detectionAccuracy?.total || 0) + 1 } });
    } catch (error) {
      console.error('Counting the automatic choice failed:', error?.name);
    }
  }

  showNotification(message, type = 'success') {
    if (!this.settings.showNotifications) return;

    chrome.notifications.create({
      type: 'basic',
      iconUrl: 'icon128.png',
      title: 'FlashDoc',
      message: message,
      priority: type === 'error' ? 2 : 1
    });
  }
}

// Initialize
const flashDoc = new FlashDoc();
globalThis.__flashDoc = flashDoc;

// Handle installation and extension reload
chrome.runtime.onInstalled.addListener(async (details) => {
  console.log(`\u26A1 FlashDoc ${details.reason}`);

  // Re-inject content scripts into existing tabs so they aren't orphaned
  // after an extension reload — but ONLY where the privacy mode allows
  // automatic injection (FLAS-5). Privacy-blocked pages stay untouched.
  try {
    await flashDoc.ready;
    if (details.reason === 'update') {
      await flashDoc.keepFirstEntry().catch((error) => console.warn('First menu entry not kept:', error?.name));
    }
    if (details.reason === 'install' || details.reason === 'update') {
      await flashDoc.offerNewFormats().catch((error) => console.warn('New formats not offered:', error?.name));
    }
    const tabs = await chrome.tabs.query({});
    for (const tab of tabs) {
      if (tab.id && tab.url &&
          /^(https?|file):/.test(tab.url) &&
          flashDoc.isAutoInjectAllowed(tab.url)) {
        try {
          await chrome.scripting.executeScript({
            target: { tabId: tab.id, allFrames: true },
            files: ['detection-utils.js', 'selection-payload.js', 'content.js']
          });
        } catch (e) {
          // Tab might not support scripting - this is normal
        }
      }
    }
  } catch (error) {
    console.error('Failed to re-inject content scripts:', error);
  }

  if (details.reason === 'install') {
    chrome.tabs.create({ url: 'options.html' });
  }
});
