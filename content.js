// FlashDoc Content Script - Enhanced Selection Detection & Floating UI
// Zero-friction file creation with intelligent format detection

(() => {
// Idempotency guard (FLAS-5): repeat injection (privacy activation, smart-mode
// re-navigation, SW reload) must never create a second instance or listeners.
if (window.__flashdocContentLoaded) {
  console.log('⚡ FlashDoc content script already loaded — skipping re-init');
  return;
}
window.__flashdocContentLoaded = true;

class FlashDocContent {
  constructor() {
    this.selectedText = '';
    this.selectedHtml = ''; // HTML content of selection for formatting
    // Read now: after an update of the extension this page can no longer ask.
    this.feedback = Object.fromEntries(['errorNoSelection', 'errorUnavailable', 'errorUnknown', 'chooseFolder']
      .map((key) => [key, chrome.i18n?.getMessage('feedback_' + key) || key]));
    // {value} is filled in by fill() at the moment of use.
    this.text = Object.fromEntries(Object.entries({
      auto: 'content_auto', chooseFormat: 'content_chooseFormat', filesSaved: 'content_filesSaved',
      openMenu: 'content_openMenu', pin: 'content_pinPosition', saveAsFormat: 'content_saveAsFormat',
      saveCharacters: 'content_saveCharacters', slotEmpty: 'content_slotEmpty', save: 'slots_savePreset',
      activated: 'status_flashdocActivated', smart: 'commands_smartDesc', txt: 'actions_text', word: 'contextMenu_docxLabel',
      saveas: 'contextMenu_saveasLabel', json: 'contextMenu_jsonLabel', jsonDocument: 'contextMenu_json_documentLabel',
      html: 'contextMenu_htmlLabel', htmlDocument: 'contextMenu_html_documentLabel',
      copyMd: 'contextMenu_copy_mdLabel', copyTxt: 'contextMenu_copy_txtLabel', copyCode: 'contextMenu_copy_codeLabel', copySource: 'contextMenu_copy_sourceLabel', copyAi: 'contextMenu_copy_aiLabel',
      copyRow: 'content_copy', expand: 'contextMenu_expandLabel', copyTxtShort: 'content_copyText', copyCodeShort: 'content_copyCode', copySourceShort: 'content_copySource', copyAiShort: 'content_copyAi'
    }).map(([name, key]) => [name, chrome.i18n?.getMessage(key, ['{value}']) || key]));
    this.floatingButton = null;
    this.cornerBall = null; // F3: Separate corner ball element
    this.settings = {
      showFloatingButton: true,
      showCornerBall: false, // F3: Corner ball visibility setting (disabled by default)
      buttonPosition: 'bottom-right',
      autoHideButton: true,
      selectionThreshold: 10,
      enableContextMenu: true,
      enableSmartDetection: true,
      categoryShortcuts: [], // Category shortcuts: {id, name, format}
      // v3.2: Configurable contextual chip slots
      floatingButtonSlots: [
        { type: 'format', format: 'txt' },
        { type: 'format', format: 'md' },
        { type: 'format', format: 'docx' },
        { type: 'format', format: 'pdf' },
        { type: 'format', format: 'saveas' }
      ]
    };
    // v3.2: Format icons and labels for dynamic slots
    this.FORMAT_ICONS = {
      txt: '📄', md: '📝', docx: '📜', pdf: '📕', json: '🧩', 'json-document': '🧩',
      js: '🟡', ts: '🔵', py: '🐍', html: '🌐', 'html-document': '🌐', css: '🎨',
      yaml: '🧾', sql: '📑', sh: '⚙️', xml: '📰', csv: '📊', saveas: '📁',
      'copy-md': '📋', 'copy-txt': '📋', 'copy-code': '📋', 'copy-source': '📋', 'copy-ai': '📋'
    };
    this.FORMAT_LABELS = {
      txt: this.text.txt, md: 'Markdown', docx: 'Word', pdf: 'PDF', json: this.text.json, 'json-document': this.text.jsonDocument,
      js: 'JavaScript', ts: 'TypeScript', py: 'Python', html: this.text.html, 'html-document': this.text.htmlDocument, css: 'CSS',
      yaml: 'YAML', sql: 'SQL', sh: 'Shell', xml: 'XML', csv: 'CSV', saveas: this.text.saveas,
      'copy-md': this.text.copyMd, 'copy-txt': this.text.copyTxt, 'copy-code': this.text.copyCode, 'copy-source': this.text.copySource, 'copy-ai': this.text.copyAi
    };
    this.stats = { totalSaves: 0 };
    this.runtimeUnavailable = false;
    this.ballDragState = null; // F3: Ball drag state
    this.ballSnapBackTimer = null; // F3: Timer for snap-back
    this.ballPinned = false; // F3: Pin state
    this.init();
  }

  fill(text, value) { return text.replace('{value}', () => String(value)); }

  escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
  }

  // Our UI must not take the focus or the selection away from the page when it
  // is clicked. With the keyboard, role="button" elements act like a button.
  setupAccess(container) {
    container.addEventListener('mousedown', (e) => e.preventDefault());
    container.addEventListener('keydown', (e) => {
      if ((e.key !== 'Enter' && e.key !== ' ') || e.target.getAttribute('role') !== 'button') return;
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat) return;
      this.ballDragState = null; // an earlier drag must not swallow this key press
      e.target.click();
    });
  }

  async init() {
    await this.loadSettings();

    // Privacy mode: check if this page is blocked
    this.privacyBlocked = false;
    this.privacyActivated = false;
    const privacyCheck = await this.checkPrivacyMode();

    // Always set up message listener (needed for activation commands)
    this.setupMessageListener();

    if (privacyCheck.blocked) {
      this.privacyBlocked = true;
      // In split-mode: don't attach selection listeners or UI
      // The extension popup and keyboard shortcuts still work
      this.injectStyles(); // Styles needed for toast messages
      console.log('🔒 FlashDoc privacy mode: scripts paused on this page');
      return;
    }

    this.injectStyles();
    this.startOnPage(privacyCheck.mode);
    console.log('⚡ FlashDoc content script initialized');
  }

  // Everything that listens to the page or shows something in it starts here
  // and ends in stopOnPage(), so that privacy mode reaches open tabs.
  startOnPage(mode) {
    this.privacyBlocked = false;
    this.listeners = new AbortController();
    this.setupSelectionListener();
    this.setupKeyboardShortcuts();
    if (this.settings.showFloatingButton) this.createFloatingButton();
    if (this.settings.showCornerBall) this.createCornerBall();
    if (mode === 'smart') this.reportLateFrames();
  }

  stopOnPage() {
    this.privacyBlocked = true;
    this.listeners?.abort();
    clearTimeout(this.selectionTimer);
    clearTimeout(this.ballSnapBackTimer);
    this.onSelectionCleared();
    this.floatingButton?.remove();
    this.floatingButton = null;
    this.cornerBall?.remove();
    this.cornerBall = null;
  }

  // In smart mode the worker adds FlashDoc once a tab has loaded. Frames that
  // get their page later have to be reported.
  reportLateFrames() {
    let timer = null;
    document.addEventListener('load', (e) => {
      if (!/^i?frame$/.test(e.target.localName)) return;
      clearTimeout(timer);
      timer = setTimeout(() => this.safeSendMessage({ action: 'frameLoaded' }, { retries: 0 }).catch(() => {}), 300);
    }, { capture: true, signal: this.listeners.signal });
  }

  /**
   * Check with the service worker whether this page is privacy-blocked
   * @returns {Promise<{blocked: boolean, mode: string}>}
   */
  async checkPrivacyMode() {
    try {
      const response = await this.safeSendMessage({
        action: 'checkPrivacyForUrl',
        url: FlashDocSelection.pageAddress(window)
      }, { retries: 1, delay: 100 });
      return response || { blocked: false, mode: 'off' };
    } catch (e) {
      // If service worker is unavailable, default to not blocked
      return { blocked: false, mode: 'off' };
    }
  }

  /**
   * Activate FlashDoc on a privacy-blocked page (split-mode activation)
   */
  activateOnPage() {
    // Already running (never blocked, or activated before): a second start would
    // attach a second listener set and remove the existing button.
    if (!this.privacyBlocked || this.privacyActivated) return;
    this.privacyActivated = true;
    this.startOnPage();

    this.showToast('⚡ ' + this.text.activated, 'success');
    console.log('⚡ FlashDoc activated on privacy-blocked page');
  }

  // F3: Corner Ball - Draggable corner icon
  createCornerBall() {
    // Prevent duplicates from re-injection
    const existing = document.querySelector('.flashdoc-corner-ball');
    if (existing) {
      existing.remove();
    }
    if (this.cornerBall) return;

    const ball = document.createElement('div');
    ball.className = 'flashdoc-corner-ball';
    ball.innerHTML = `
      <div class="flashdoc-ball-icon" role="button" tabindex="0">⚡</div>
      <div class="flashdoc-ball-pin" role="button" tabindex="0">📌</div>
    `;
    const icon = ball.querySelector('.flashdoc-ball-icon');
    const pin = ball.querySelector('.flashdoc-ball-pin');
    icon.setAttribute('aria-label', this.text.openMenu);
    pin.setAttribute('aria-label', this.text.pin);
    pin.setAttribute('aria-pressed', String(this.ballPinned));
    pin.title = this.text.pin;
    this.setupAccess(ball);

    // Default position (bottom-right corner)
    this.ballDefaultPosition = { bottom: '80px', right: '20px' };
    Object.assign(ball.style, this.ballDefaultPosition);

    // Drag functionality
    const { signal } = this.listeners;
    ball.addEventListener('mousedown', (e) => this.startBallDrag(e));
    document.addEventListener('mousemove', (e) => this.onBallDrag(e), { signal });
    document.addEventListener('mouseup', (e) => this.endBallDrag(e), { signal });

    // Touch support
    ball.addEventListener('touchstart', (e) => this.startBallDrag(e), { passive: false });
    document.addEventListener('touchmove', (e) => this.onBallDrag(e), { passive: false, signal });
    document.addEventListener('touchend', (e) => this.endBallDrag(e), { signal });

    // Pin button click
    ball.querySelector('.flashdoc-ball-pin').addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleBallPin();
    });

    // Ball click opens menu
    ball.querySelector('.flashdoc-ball-icon').addEventListener('click', (e) => {
      if (!this.ballDragState?.moved) {
        this.showBallMenu(e);
      }
    });

    document.body.appendChild(ball);
    this.cornerBall = ball;
  }

  startBallDrag(e) {
    if (!this.cornerBall) return;
    e.preventDefault();

    const touch = e.touches ? e.touches[0] : e;
    const rect = this.cornerBall.getBoundingClientRect();

    this.ballDragState = {
      active: true,
      moved: false,
      startX: touch.clientX,
      startY: touch.clientY,
      offsetX: touch.clientX - rect.left,
      offsetY: touch.clientY - rect.top
    };

    this.cornerBall.classList.add('dragging');

    // Clear snap-back timer on new drag
    if (this.ballSnapBackTimer) {
      clearTimeout(this.ballSnapBackTimer);
      this.ballSnapBackTimer = null;
    }
  }

  onBallDrag(e) {
    if (!this.ballDragState?.active) return;
    e.preventDefault();

    const touch = e.touches ? e.touches[0] : e;
    const dx = Math.abs(touch.clientX - this.ballDragState.startX);
    const dy = Math.abs(touch.clientY - this.ballDragState.startY);

    // Only count as drag if moved more than 5px
    if (dx > 5 || dy > 5) {
      this.ballDragState.moved = true;
    }

    // Calculate new position (clamped to viewport)
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const ballSize = 48;

    let newX = touch.clientX - this.ballDragState.offsetX;
    let newY = touch.clientY - this.ballDragState.offsetY;

    // Clamp to viewport
    newX = Math.max(10, Math.min(newX, viewportWidth - ballSize - 10));
    newY = Math.max(10, Math.min(newY, viewportHeight - ballSize - 10));

    // Use left/top for dragging (override right/bottom)
    this.cornerBall.style.right = 'auto';
    this.cornerBall.style.bottom = 'auto';
    this.cornerBall.style.left = `${newX}px`;
    this.cornerBall.style.top = `${newY}px`;
  }

  endBallDrag(e) {
    if (!this.ballDragState?.active) return;

    this.cornerBall.classList.remove('dragging');

    if (this.ballDragState.moved && !this.ballPinned) {
      // F3: Snap back after 5 seconds if not pinned
      this.ballSnapBackTimer = setTimeout(() => {
        this.snapBallBack();
      }, 5000);
    }

    this.ballDragState.active = false;
  }

  snapBallBack() {
    if (!this.cornerBall || this.ballPinned) return;

    this.cornerBall.classList.add('snapping');
    this.cornerBall.style.left = 'auto';
    this.cornerBall.style.top = 'auto';
    Object.assign(this.cornerBall.style, this.ballDefaultPosition);

    setTimeout(() => {
      this.cornerBall.classList.remove('snapping');
    }, 300);
  }

  toggleBallPin() {
    this.ballPinned = !this.ballPinned;
    this.cornerBall.classList.toggle('pinned', this.ballPinned);
    this.cornerBall.querySelector('.flashdoc-ball-pin').setAttribute('aria-pressed', String(this.ballPinned));

    if (this.ballPinned && this.ballSnapBackTimer) {
      clearTimeout(this.ballSnapBackTimer);
      this.ballSnapBackTimer = null;
    }
  }

  showBallMenu(e) {
    // Show format menu near the ball
    const rect = this.cornerBall.getBoundingClientRect();
    const chip = this.showContextualButton(rect.left, rect.top, this.selectedText || '', { asked: true });
    // Opened with the keyboard (no mouse click count): go on inside the menu.
    if (chip && e.detail === 0) chip.querySelector('[role="button"]').focus({ preventScroll: true });
  }

  async loadSettings() {
    try {
      const stored = await chrome.storage.sync.get(null);
      this.settings = { ...this.settings, ...stored };
    } catch (error) {
      console.error('Settings load error:', error);
    }
  }

  // Advanced Selection Detection
  setupSelectionListener() {
    const { signal } = this.listeners;
    const isLongEnough = (text) => text.length > 0 && text.length >= this.settings.selectionThreshold;

    // Using FlashDoc's own controls is not marking text.
    const isOurs = (target) => Boolean(target.closest?.('[class^="flashdoc-"],[id^="flashdoc-"]'));

    // Monitor selection changes
    document.addEventListener('selectionchange', () => {
      clearTimeout(this.selectionTimer);

      this.selectionTimer = setTimeout(() => {
        const selection = window.getSelection();
        const text = selection.toString().trim();

        if (isLongEnough(text) && !signal.aborted) {
          this.readSelection();
          this.onTextSelected(text, selection);
        } else {
          this.onSelectionCleared();
        }
      }, 200);
    }, { signal });

    // Mouse up for immediate feedback
    document.addEventListener('mouseup', (e) => {
      if (isOurs(e.target)) return;

      setTimeout(() => {
        const selection = window.getSelection();
        const text = selection.toString().trim();

        if (isLongEnough(text) && !signal.aborted) {
          this.readSelection();
          // Use clientX/clientY for fixed positioning (viewport coordinates)
          this.showContextualButton(e.clientX, e.clientY, text);
        }
      }, 10);
    }, { signal });

    // Touch support for mobile
    document.addEventListener('touchend', (e) => {
      if (isOurs(e.target)) return;
      setTimeout(() => {
        const selection = window.getSelection();
        const text = selection.toString().trim();

        if (isLongEnough(text) && !signal.aborted) {
          this.readSelection();
          const touch = e.changedTouches[0];
          // Use clientX/clientY for fixed positioning (viewport coordinates)
          this.showContextualButton(touch.clientX, touch.clientY, text);
        }
      }, 100);
    }, { signal });
  }

  onTextSelected(text, selection) {
    // Visual feedback
    if (this.settings.enableSmartDetection) this.highlightSelection(selection);

    // Update floating button
    if (this.floatingButton) {
      this.updateFloatingButton(true, text);
    }

    // Smart type detection
    if (this.settings.enableSmartDetection) {
      const detectedType = this.detectContentType(text);
      console.log(`📝 Selected ${text.length} chars, detected: ${detectedType}`);
    }
  }

  // Takes over the current page selection. Returns false when nothing is marked.
  readSelection() {
    const captured = FlashDocSelection.captureFromWindow(window);
    if (!captured.text.trim()) return false;
    this.selectedText = captured.text;
    this.selectedHtml = captured.html;
    this.selectedUrl = captured.sourceUrl;
    return true;
  }

  onSelectionCleared() {
    this.selectedText = '';
    this.selectedHtml = '';
    this.removeHighlight();
    this.hideContextualButton();

    if (this.floatingButton && this.settings.autoHideButton) {
      this.updateFloatingButton(false);
    }
  }

  // Visual Feedback System
  highlightSelection(selection) {
    if (!selection.rangeCount) return;
    
    // Remove existing highlights
    this.removeHighlight();
    
    const range = selection.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    
    // Create elegant highlight overlay
    const highlight = document.createElement('div');
    highlight.className = 'flashdoc-highlight';
    highlight.style.cssText = `
      position: fixed;
      top: ${rect.top}px;
      left: ${rect.left}px;
      width: ${rect.width}px;
      height: ${rect.height}px;
      pointer-events: none;
      z-index: 999998;
    `;
    
    document.body.appendChild(highlight);
    
    // Auto-remove after 3 seconds
    setTimeout(() => this.removeHighlight(), 3000);
  }

  removeHighlight() {
    document.querySelectorAll('.flashdoc-highlight').forEach(el => el.remove());
  }

  // Contextual Save Button
  // asked: the user clicked the corner ball, so the hidden floating button does not matter.
  showContextualButton(x, y, text, { asked = false } = {}) {
    this.hideContextualButton();

    if (!asked && !this.settings.showFloatingButton) return;
    if (!asked && !this.settings.enableContextMenu) return;

    const detectedType = this.detectContentType(text);
    this.currentDetectedType = detectedType; // Store for override
    this.currentOverrideType = null; // Reset override

    // Quick format options for dropdown
    const quickFormats = ['txt', 'md', 'json', 'js', 'ts', 'py', 'html', 'css', 'yaml', 'sql', 'sh', 'xml'];

    const button = document.createElement('div');
    button.className = 'flashdoc-contextual';
    button.setAttribute('role', 'group');
    button.setAttribute('aria-label', 'FlashDoc');
    button.innerHTML = `
      <div class="flashdoc-ctx-main">
        <span class="flashdoc-ctx-icon" aria-hidden="true">⚡</span>
        <span class="flashdoc-ctx-text" role="button" tabindex="0">${this.escapeHtml(this.text.save)}</span>
        <div class="flashdoc-ctx-type-selector">
          <span class="flashdoc-ctx-type" role="button" tabindex="0" aria-expanded="false" data-detected="${detectedType}">${detectedType.toUpperCase()}</span>
          <span class="flashdoc-ctx-dropdown" aria-hidden="true">▼</span>
          <div class="flashdoc-ctx-type-menu">
            ${quickFormats.map(f => `
              <button type="button" class="flashdoc-type-option ${f === detectedType ? 'detected' : ''}" data-override="${f}" aria-pressed="${f === detectedType}">
                <span class="type-label">${f.toUpperCase()}</span>
                ${f === detectedType ? `<span class="type-badge">${this.escapeHtml(this.text.auto.toUpperCase())}</span>` : ''}
              </button>
            `).join('')}
          </div>
        </div>
      </div>
      <div class="flashdoc-ctx-options">
        ${this.renderSlotButtons()}
      </div>
      ${this.renderCopyRow()}
    `;

    // Smart positioning: ~1.5cm (57px) from cursor, always in viewport
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    document.body.appendChild(button);
    const { offsetWidth: buttonWidth, offsetHeight: buttonHeight } = button;
    const cursorOffset = 57; // ~1.5cm at 96dpi
    const padding = 12; // Minimum distance from viewport edges

    // Calculate initial position (prefer bottom-right of cursor)
    let posX = x + cursorOffset;
    let posY = y + cursorOffset;

    // Check if button would go outside right edge → flip to left
    if (posX + buttonWidth > viewportWidth - padding) {
      posX = x - buttonWidth - cursorOffset;
    }

    // Check if button would go outside bottom edge → flip to top
    if (posY + buttonHeight > viewportHeight - padding) {
      posY = y - buttonHeight - cursorOffset;
    }

    // Final clamp to ensure button stays fully visible
    posX = Math.max(padding, Math.min(posX, viewportWidth - buttonWidth - padding));
    posY = Math.max(padding, Math.min(posY, viewportHeight - buttonHeight - padding));

    // Collision detection: avoid covering interactive elements
    const targetRect = { left: posX, top: posY, right: posX + buttonWidth, bottom: posY + buttonHeight };
    const interactiveElements = document.querySelectorAll('button, a, input, select, textarea, [role="button"], [onclick]');

    for (const el of interactiveElements) {
      // Skip our own elements
      if (el.closest('.flashdoc-contextual') || el.closest('.flashdoc-floating')) continue;

      const elRect = el.getBoundingClientRect();
      // Check if there's overlap
      if (!(targetRect.right < elRect.left || targetRect.left > elRect.right ||
            targetRect.bottom < elRect.top || targetRect.top > elRect.bottom)) {
        // Collision detected - try to move button
        // Prefer moving down, then up, then right, then left
        const moveOptions = [
          { x: posX, y: elRect.bottom + 10 }, // Below element
          { x: posX, y: elRect.top - buttonHeight - 10 }, // Above element
          { x: elRect.right + 10, y: posY }, // Right of element
          { x: elRect.left - buttonWidth - 10, y: posY } // Left of element
        ];

        for (const opt of moveOptions) {
          if (opt.x >= padding && opt.x + buttonWidth <= viewportWidth - padding &&
              opt.y >= padding && opt.y + buttonHeight <= viewportHeight - padding) {
            posX = opt.x;
            posY = opt.y;
            break;
          }
        }
        break; // Only handle first collision
      }
    }

    button.style.left = `${posX}px`;
    button.style.top = `${posY}px`;
    
    // Event handlers
    const mainBtn = button.querySelector('.flashdoc-ctx-main');
    const typeSelector = button.querySelector('.flashdoc-ctx-type-selector');
    const typeMenu = button.querySelector('.flashdoc-ctx-type-menu');
    const typeDisplay = button.querySelector('.flashdoc-ctx-type');
    const saveText = button.querySelector('.flashdoc-ctx-text');
    const showType = (type) => {
      typeDisplay.textContent = type.toUpperCase();
      typeDisplay.setAttribute('aria-label', this.fill(this.text.chooseFormat, type.toUpperCase()));
      saveText.setAttribute('aria-label', this.fill(this.text.saveAsFormat, type.toUpperCase()));
    };
    const toggleTypeMenu = (open) => {
      // A closed menu cannot hold the focus.
      if (!open && typeMenu.contains(document.activeElement)) typeDisplay.focus({ preventScroll: true });
      typeMenu.classList.toggle('show', open);
      typeDisplay.setAttribute('aria-expanded', String(open));
    };
    showType(detectedType);
    this.setupAccess(button);

    button.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      if (typeMenu.classList.contains('show')) toggleTypeMenu(false);
      else this.hideContextualButton();
    });

    // Stay open while the keyboard focus is inside.
    button.addEventListener('focusin', () => clearTimeout(this.contextualTimeout));
    button.addEventListener('focusout', (e) => {
      if (!button.isConnected || button.contains(e.relatedTarget)) return;
      clearTimeout(this.contextualTimeout);
      this.contextualTimeout = setTimeout(() => this.hideContextualButton(), 5000);
    });

    // Click on main button (not type selector) → save with current type
    mainBtn.addEventListener('click', (e) => {
      // Don't trigger save if clicking the type selector
      if (e.target.closest('.flashdoc-ctx-type-selector')) return;
      e.stopPropagation();
      this.quickSaveWithType(this.currentOverrideType || this.currentDetectedType);
      this.hideContextualButton();
    });

    // Toggle type dropdown on type selector click
    typeSelector.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleTypeMenu(!typeMenu.classList.contains('show'));
    });

    // Handle type override selection
    button.querySelectorAll('.flashdoc-type-option').forEach(opt => {
      opt.addEventListener('click', (e) => {
        e.stopPropagation();
        const newType = opt.dataset.override;
        this.currentOverrideType = newType;

        // Update display
        showType(newType);
        typeDisplay.classList.add('overridden');

        // Update selection state
        button.querySelectorAll('.flashdoc-type-option').forEach(o => {
          o.classList.toggle('selected', o === opt);
          o.setAttribute('aria-pressed', String(o === opt));
        });

        // Hide menu
        toggleTypeMenu(false);
      });
    });

    // v3.2: Handle slot button clicks (format or shortcut)
    button.querySelectorAll('.flashdoc-ctx-options button, .flashdoc-ctx-copy button').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (btn.disabled) return;

        // Check if it's a shortcut slot
        if (btn.dataset.shortcut) {
          this.saveWithShortcut(btn.dataset);
        } else if (btn.dataset.format) {
          this.saveWithFormat(btn.dataset.format);
        } else if (btn.dataset.act === 'expand') {
          this.safeSendMessage({ action: 'expandSelection' })
            .then((answer) => { if (!answer?.success && !answer?.reported) this.showToast(answer?.error || this.feedback.errorUnknown, 'warning'); })
            .catch(() => this.showToast(this.feedback.errorUnavailable, 'warning'));
        }
        this.hideContextualButton();
      });
    });

    // Close dropdown when clicking outside
    document.addEventListener('click', this._closeTypeMenuHandler = (e) => {
      if (!e.target.closest('.flashdoc-ctx-type-selector')) {
        toggleTypeMenu(false);
      }
    }, { once: true });

    // Auto-hide after 5 seconds
    this.contextualTimeout = setTimeout(() => {
      this.hideContextualButton();
    }, 5000);
    return button;
  }

  hideContextualButton() {
    clearTimeout(this.contextualTimeout);
    document.querySelectorAll('.flashdoc-contextual').forEach(el => {
      el.style.animation = 'flashdoc-fade-out 0.2s ease-out';
      setTimeout(() => el.remove(), 200);
    });
  }

  // v3.2: Render dynamic slot buttons for contextual chip
  // The copy actions that are ticked for the menu. Without a stored list the
  // user has not changed anything, so all are there.
  renderCopyRow() {
    const shown = this.settings.contextMenuFormats;
    const buttons = [['copy-md', 'Markdown'], ['copy-txt', this.text.copyTxtShort], ['copy-code', this.text.copyCodeShort], ['copy-source', this.text.copySourceShort], ['copy-ai', this.text.copyAiShort]]
      .filter(([type]) => (!Array.isArray(shown) || shown.includes(type)) && (type !== 'copy-source' || !['never', undefined].includes(this.settings.sourcePolicy)))
      .map(([type, short]) => `<button type="button" data-format="${type}" title="${this.escapeHtml(this.FORMAT_LABELS[type])}" aria-label="${this.escapeHtml(this.FORMAT_LABELS[type])}">${this.escapeHtml(short)}</button>`);
    const expand = !Array.isArray(shown) || shown.includes('expand')
      ? `<button type="button" data-act="expand" title="${this.escapeHtml(this.text.expand)}" aria-label="${this.escapeHtml(this.text.expand)}">⤢</button>` : '';
    const copies = buttons.length ? `<span role="group" aria-label="${this.escapeHtml(this.text.copyRow)}"><span aria-hidden="true">📋</span>${buttons.join('')}</span>` : '';
    return copies || expand ? `<div class="flashdoc-ctx-copy">${copies}${expand}</div>` : '';
  }

  renderSlotButtons() {
    const slots = this.settings.floatingButtonSlots || [];
    const shortcuts = this.settings.categoryShortcuts || [];

    const empty = this.escapeHtml(this.text.slotEmpty);

    return slots.map((slot, index) => {
      if (slot.type === 'format') {
        const icon = this.FORMAT_ICONS[slot.format] || '📄';
        const label = this.FORMAT_LABELS[slot.format] || slot.format.toUpperCase();
        const name = /^(saveas|copy-)/.test(slot.format) ? label : this.fill(this.text.saveAsFormat, label);
        return `<button type="button" data-format="${this.escapeHtml(slot.format)}" data-slot-index="${index}" title="${this.escapeHtml(label)}" aria-label="${this.escapeHtml(name)}">${icon}</button>`;
      }

      if (slot.type === 'shortcut') {
        const shortcut = shortcuts.find(s => s.id === slot.shortcutId);
        if (shortcut) {
          const icon = this.FORMAT_ICONS[shortcut.format] || '📄';
          const name = this.escapeHtml(shortcut.name);
          const format = this.escapeHtml(shortcut.format);
          const label = this.escapeHtml(this.fill(this.text.saveAsFormat, `${shortcut.name}_save.${shortcut.format.replace('-document', '')}`));
          return `<button type="button" data-shortcut="${this.escapeHtml(shortcut.id)}" data-shortcut-name="${name}" data-shortcut-format="${format}" data-shortcut-source="${shortcut.source === true}" data-slot-index="${index}" title="${name}" aria-label="${label}">${icon}</button>`;
        }
        // Shortcut deleted - show disabled
        return `<button type="button" disabled data-slot-index="${index}" title="${empty}" aria-label="${empty}" class="slot-disabled">⬜</button>`;
      }

      // Disabled slot
      return `<button type="button" disabled data-slot-index="${index}" title="${empty}" aria-label="${empty}" class="slot-disabled">⬜</button>`;
    }).join('');
  }

  // Build HTML for category shortcuts
  buildShortcutsHtml() {
    const shortcuts = this.settings.categoryShortcuts || [];
    if (shortcuts.length === 0) return '';

    const formatEmojis = {
      txt: '📄', md: '📝', docx: '📜', pdf: '📕', json: '🧩', 'json-document': '🧩',
      js: '🟡', ts: '🔵', py: '🐍', html: '🌐', 'html-document': '🌐', css: '🎨',
      yaml: '🧾', sql: '📑', sh: '⚙️'
    };

    return shortcuts.map(s => {
      const emoji = formatEmojis[s.format] || '📄';
      const label = this.escapeHtml(`${s.name}_save.${s.format.replace('-document', '')}`);
      const name = this.escapeHtml(s.name);
      return `
        <button type="button" data-shortcut="${this.escapeHtml(s.id)}" data-shortcut-name="${name}" data-shortcut-format="${this.escapeHtml(s.format)}" data-shortcut-source="${s.source === true}"
                class="flashdoc-fab-option flashdoc-shortcut" title="${label}">
          <span aria-hidden="true">${emoji}</span>
          <label>${name}</label>
        </button>
      `;
    }).join('');
  }

  // Floating Action Button
  createFloatingButton() {
    // Prevent duplicates from re-injection
    const existing = document.querySelector('.flashdoc-floating');
    if (existing) {
      existing.remove();
    }
    if (this.floatingButton) return;

    // Build shortcuts HTML
    const shortcutsHtml = this.buildShortcutsHtml();

    // Only show divider if there are shortcuts
    const dividerHtml = shortcutsHtml ? '<div class="flashdoc-fab-divider"></div>' : '';

    const option = (format, icon, title, label) => `
          <button type="button" data-format="${format}" class="flashdoc-fab-option" title="${this.escapeHtml(title)}">
            <span aria-hidden="true">${icon}</span>
            <label>${this.escapeHtml(label)}</label>
          </button>`;

    const button = document.createElement('div');
    button.className = 'flashdoc-floating';
    button.setAttribute('role', 'group');
    button.setAttribute('aria-label', 'FlashDoc');
    button.innerHTML = `
      <div class="flashdoc-fab">
        <div class="flashdoc-fab-icon" role="button" tabindex="0">
          <span class="flashdoc-fab-bolt" aria-hidden="true">⚡</span>
          <span class="flashdoc-fab-save" aria-hidden="true" style="display:none">💾</span>
        </div>
        <div class="flashdoc-fab-menu">
          ${shortcutsHtml}
          ${dividerHtml}
          ${option('smart', '🎯', this.text.smart, this.text.auto)}
          ${option('txt', '📄', this.text.txt, 'TXT')}
          ${option('md', '📝', 'Markdown', 'MD')}
          ${option('docx', '📜', this.text.word, 'DOCX')}
          ${option('pdf', '📕', 'PDF', 'PDF')}
          ${option('saveas', '📁', this.text.saveas, this.text.saveas)}
        </div>
      </div>
      <div class="flashdoc-fab-counter" role="img">0</div>
    `;
    
    // Position based on settings
    const positions = {
      'bottom-right': { bottom: '20px', right: '20px' },
      'bottom-left': { bottom: '20px', left: '20px' },
      'top-right': { top: '20px', right: '20px' },
      'top-left': { top: '20px', left: '20px' }
    };
    
    const pos = positions[this.settings.buttonPosition] || positions['bottom-right'];
    Object.assign(button.style, pos);
    // The menu opens towards the middle of the window.
    button.classList.toggle('flashdoc-at-top', 'top' in pos);
    button.classList.toggle('flashdoc-at-left', 'left' in pos);
    
    // Setup interactions
    const fabIcon = button.querySelector('.flashdoc-fab-icon');
    const fabMenu = button.querySelector('.flashdoc-fab-menu');
    const toggleFabMenu = (open) => {
      // A closed menu cannot hold the focus.
      if (!open && fabMenu.contains(document.activeElement)) fabIcon.focus({ preventScroll: true });
      fabMenu.classList.toggle('show', open);
      fabMenu.inert = !open; // closed means transparent only, so take it out of the tab order
      if (fabIcon.hasAttribute('aria-expanded')) fabIcon.setAttribute('aria-expanded', String(open));
    };
    toggleFabMenu(false);
    this.setupAccess(button);

    button.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !fabMenu.classList.contains('show')) return;
      e.stopPropagation();
      toggleFabMenu(false);
    });

    fabIcon.addEventListener('click', () => {
      if (this.selectedText) {
        // Direct save if text is selected
        this.quickSave();
      } else {
        // Show menu if no selection
        toggleFabMenu(!fabMenu.classList.contains('show'));
      }
    });
    
    // Menu options
    fabMenu.addEventListener('click', (e) => {
      const option = e.target.closest('.flashdoc-fab-option');
      if (option) {
        // A click here leaves the page selection as it is, so it may outlive the last save.
        if (!this.selectedText) this.readSelection();
        // Check if it's a shortcut
        if (option.dataset.shortcut) {
          this.saveWithShortcut(option.dataset);
        } else {
          const format = option.dataset.format;
          this.saveWithFormat(format);
        }
        toggleFabMenu(false);
      }
    });
    
    // Close menu on outside click
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.flashdoc-floating')) {
        toggleFabMenu(false);
      }
    }, { signal: this.listeners.signal });
    
    document.body.appendChild(button);
    this.floatingButton = button;
    this.updateFloatingButton(false);
    this.showFileCount(0);

    // Load stats
    this.updateButtonStats();
  }

  updateFloatingButton(hasSelection, text = '') {
    if (!this.floatingButton) return;

    const boltIcon = this.floatingButton.querySelector('.flashdoc-fab-bolt');
    const saveIcon = this.floatingButton.querySelector('.flashdoc-fab-save');
    const fabIcon = this.floatingButton.querySelector('.flashdoc-fab-icon');

    if (hasSelection) {
      boltIcon.style.display = 'none';
      saveIcon.style.display = 'block';
      fabIcon.classList.add('active');
      fabIcon.title = this.fill(this.text.saveCharacters, text.length);
      fabIcon.removeAttribute('aria-expanded'); // a click saves now
    } else {
      boltIcon.style.display = 'block';
      saveIcon.style.display = 'none';
      fabIcon.classList.remove('active');
      fabIcon.title = this.text.openMenu;
      fabIcon.setAttribute('aria-expanded', String(this.floatingButton.querySelector('.flashdoc-fab-menu').classList.contains('show')));
    }
    fabIcon.setAttribute('aria-label', fabIcon.title);
  }

  showFileCount(count) {
    const counter = this.floatingButton?.querySelector('.flashdoc-fab-counter');
    if (!counter) return;
    counter.textContent = count;
    counter.title = this.fill(this.text.filesSaved, count);
    counter.setAttribute('aria-label', counter.title);
  }

  // Rebuild floating button when settings change (e.g., shortcuts updated)
  rebuildFloatingButton() {
    // Remove existing button
    if (this.floatingButton) {
      this.floatingButton.remove();
      this.floatingButton = null;
    }
    // Create fresh button with updated shortcuts
    if (this.settings.showFloatingButton) {
      this.createFloatingButton();
    }
  }

  async updateButtonStats() {
    if (!this.floatingButton || !this.isRuntimeAvailable()) return;

    try {
      const response = await this.safeSendMessage({ action: 'getStats' }, { retries: 1, delay: 150 });

      if (response && response.stats) {
        const count = response.stats.totalFiles || 0;
        this.showFileCount(count);
        this.stats.totalSaves = count;
      }
    } catch (error) {
      if (!this.isIgnorableRuntimeError(error)) {
        console.warn('Stats refresh failed:', error.message || String(error));
      }
    }
  }

  isRuntimeAvailable() {
    if (typeof chrome === 'undefined' || !chrome.runtime || typeof chrome.runtime.sendMessage !== 'function') {
      if (!this.runtimeUnavailable) {
        console.warn('FlashDoc runtime unavailable: background messaging disabled');
        this.runtimeUnavailable = true;
      }
      return false;
    }

    this.runtimeUnavailable = false;
    return !!chrome.runtime.id;
  }

  safeSendMessage(payload, options = {}) {
    const { retries = 3, delay = 300 } = options; // More retries and longer delay for service worker wake-up

    const attemptSend = (remaining) => {
      return new Promise((resolve, reject) => {
        if (!this.isRuntimeAvailable()) {
          reject(new Error('Extension runtime unavailable'));
          return;
        }

        const retryOrReject = (rawError) => {
          const message = rawError && rawError.message ? rawError.message : String(rawError || 'Unknown error');
          // A closed port means the worker HAD the message. Repeating a save
          // then could create a second file for one click.
          const maybeDelivered = payload.action === 'saveContent' && this.isUnansweredMessage(message);
          if (remaining > 0 && !maybeDelivered && this.isTransientRuntimeErrorMessage(message)) {
            setTimeout(() => {
              attemptSend(remaining - 1).then(resolve).catch(reject);
            }, delay);
            return;
          }
          reject(new Error(message));
        };

        try {
          chrome.runtime.sendMessage(payload, (response) => {
            const lastError = chrome.runtime?.lastError;
            if (lastError) {
              retryOrReject(lastError);
              return;
            }
            resolve(response);
          });
        } catch (error) {
          retryOrReject(error);
        }
      });
    };

    return attemptSend(retries);
  }

  isIgnorableRuntimeError(error) {
    if (!error) return false;
    const message = error.message || String(error);
    return this.isTransientRuntimeErrorMessage(message) ||
      message.includes('Extension runtime unavailable');
  }

  // Chrome's words for a worker that had the message and stopped before it answered.
  isUnansweredMessage(message) {
    return /message (?:port|channel) closed/.test(message);
  }

  isTransientRuntimeErrorMessage(message) {
    if (!message) return false;
    return message.includes('Could not establish connection') ||
      message.includes('Receiving end does not exist') ||
      message.includes('The message port closed before a response was received') ||
      message.includes('Extension context invalidated');
  }

  // Content Type Detection
  detectContentType(text) {
    // Avoid ReferenceError when DetectionUtils isn't injected (e.g., CSP-blocked iframes)
    const detectionUtils =
      (typeof DetectionUtils !== 'undefined' ? DetectionUtils : null) ||
      globalThis.DetectionUtils ||
      null;

    if (detectionUtils && typeof detectionUtils.detectContentType === 'function') {
      return detectionUtils.detectContentType(text);
    }

    if (!text) return 'txt';

    // Fallback: prefer simple markdown vs text handling
    if (/^#{1,6}\s+/m.test(text) || /\[.+\]\(.+\)/.test(text)) return 'md';
    return 'txt';
  }

  // Save Functions
  createSelectionPayload(text = this.selectedText, html = this.selectedHtml) {
    return FlashDocSelection.createSelectionPayload({
      text: text || '',
      html: html || '',
      sourceUrl: this.selectedUrl || FlashDocSelection.pageAddress(window),
      frameId: null
    });
  }

  // Text kept from before the page changed its address, no longer marked.
  forgetOldPage() {
    if (!this.selectedText || this.selectedUrl === FlashDocSelection.pageAddress(window)) return;
    if (!window.getSelection().toString().trim()) this.onSelectionCleared();
  }

  async save(type, { prefix = null, source = false, keepSelection = false } = {}) {
    this.forgetOldPage();
    if (!this.selectedText) {
      this.showToast(this.feedback.errorNoSelection, 'warning');
      return;
    }
    if (type === 'saveas') this.showToast(this.feedback.chooseFolder, 'info');

    let response;
    try {
      response = await this.safeSendMessage({ action: 'saveContent', selection: this.createSelectionPayload(), type, prefix, source });
    } catch (error) {
      // Either nothing was sent, or FlashDoc stopped before it could answer.
      const unanswered = this.isUnansweredMessage(String(error?.message));
      this.showToast(unanswered ? this.feedback.errorUnknown : this.feedback.errorUnavailable, 'warning');
      return;
    }

    if (!response?.success) {
      // A reported failure is already on screen, with retry and copy.
      if (!response?.reported) this.showToast(response?.error || this.feedback.errorUnknown, response?.state === 'cancelled' ? 'info' : 'error');
      return;
    }
    this.showToast(response.message, 'success');
    if (type.startsWith('copy-')) return;
    this.updateButtonStats();
    this.addSaveAnimation();
    if (!keepSelection) {
      this.selectedText = '';
      this.updateFloatingButton(false);
    }
  }

  quickSave() { return this.save('auto'); }

  // Save with specific type (for type override feature)
  quickSaveWithType(type) { return this.save(type || 'auto'); }

  saveWithFormat(format) { return this.save(format === 'smart' ? 'auto' : format, { keepSelection: true }); }

  // Save with category shortcut (prefix + format, with source if chosen so)
  saveWithShortcut({ shortcutName, shortcutFormat, shortcutSource }) {
    return this.save(shortcutFormat, { prefix: shortcutName, source: shortcutSource === 'true' });
  }

  // Visual Feedback
  showToast(message, type = 'info') {
    // Remove existing toasts
    document.querySelectorAll('.flashdoc-toast').forEach(t => t.remove());
    
    const toast = document.createElement('div');
    toast.className = `flashdoc-toast flashdoc-toast-${type}`;
    toast.setAttribute('role', type === 'error' || type === 'warning' ? 'alert' : 'status');
    
    document.body.appendChild(toast);
    
    // Animate in. Screen readers announce text that arrives in an existing region.
    setTimeout(() => {
      toast.textContent = message;
      toast.classList.add('show');
    }, 10);
    
    // Auto-hide
    setTimeout(() => {
      toast.classList.remove('show');
      setTimeout(() => toast.remove(), 300);
    }, type === 'error' || type === 'warning' ? 8000 : 3000);
  }

  addSaveAnimation() {
    if (!this.floatingButton) return;
    
    const icon = this.floatingButton.querySelector('.flashdoc-fab-icon');
    icon.classList.add('success');
    
    setTimeout(() => {
      icon.classList.remove('success');
    }, 600);
  }

  // Keyboard Shortcuts
  setupKeyboardShortcuts() {
    document.addEventListener('keydown', (e) => {
      // Ctrl/Cmd + Shift + S - Smart save
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === 'S') {
        e.preventDefault();
        if (this.selectedText) {
          this.quickSave();
        } else {
          this.showToast('⚠️ ' + this.feedback.errorNoSelection, 'warning');
        }
      }
    }, { signal: this.listeners.signal });
  }

  // Message Handler
  setupMessageListener() {
    if (!chrome.runtime?.onMessage) {
      console.warn('Messaging listener unavailable: runtime missing');
      return;
    }

    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
      if (request.action === 'getSelection') {
        sendResponse({ text: window.getSelection().toString() });
      } else if (request.action === 'activateOnPage') {
        // Split-mode: explicitly activate scripts on this page
        this.activateOnPage();
        sendResponse({ success: true });
      } else if (request.action === 'updateSettings') {
        this.loadSettings().then(async () => {
          // Re-check privacy mode — the mode or patterns might have changed
          const privacyCheck = await this.checkPrivacyMode();
          if (privacyCheck.blocked && !this.privacyActivated) {
            if (!this.privacyBlocked) this.stopOnPage();
            return;
          }
          // An activation by the user counts until the page is allowed anyway.
          if (!privacyCheck.blocked) this.privacyActivated = false;
          if (this.privacyBlocked) {
            this.startOnPage(privacyCheck.mode);
            return;
          }

          // Normal settings update: rebuild floating button
          this.rebuildFloatingButton();
          // Update corner ball
          if (this.settings.showCornerBall && !this.cornerBall) {
            this.createCornerBall();
          } else if (!this.settings.showCornerBall && this.cornerBall) {
            this.cornerBall.remove();
            this.cornerBall = null;
          }
        });
      }
      return true;
    });

    // v3.2: Listen for storage changes to update slots in real-time
    chrome.storage.onChanged.addListener((changes) => {
      if (changes.floatingButtonSlots || changes.categoryShortcuts) {
        this.loadSettings().then(() => {
          // If contextual button is visible, update its slots
          const existing = document.querySelector('.flashdoc-contextual');
          if (existing) {
            const optionsContainer = existing.querySelector('.flashdoc-ctx-options');
            if (optionsContainer) {
              optionsContainer.innerHTML = this.renderSlotButtons();
              // Re-attach click handlers
              optionsContainer.querySelectorAll('button').forEach(btn => {
                btn.addEventListener('click', (e) => {
                  e.stopPropagation();
                  if (btn.disabled) return;
                  if (btn.dataset.shortcut) {
                    this.saveWithShortcut(btn.dataset);
                  } else if (btn.dataset.format) {
                    this.saveWithFormat(btn.dataset.format);
                  }
                  this.hideContextualButton();
                });
              });
            }
          }
        });
      }
    });
  }

  // Style Injection
  injectStyles() {
    // Prevent duplicate styles from re-injection
    const existing = document.getElementById('flashdoc-styles');
    if (existing) {
      existing.remove();
    }
    const style = document.createElement('style');
    style.id = 'flashdoc-styles';
    style.textContent = `
      /* Animations */
      @keyframes flashdoc-pulse {
        0%, 100% { opacity: 1; }
        50% { opacity: 0.7; }
      }
      
      @keyframes flashdoc-slide-in {
        from { 
          opacity: 0;
          transform: translateY(10px);
        }
        to { 
          opacity: 1;
          transform: translateY(0);
        }
      }
      
      @keyframes flashdoc-fade-out {
        from { opacity: 1; }
        to { opacity: 0; }
      }
      
      @keyframes flashdoc-success-bounce {
        0%, 100% { transform: scale(1) rotate(0deg); }
        25% { transform: scale(1.2) rotate(5deg); }
        75% { transform: scale(1.1) rotate(-5deg); }
      }
      
      /* Highlight */
      .flashdoc-highlight {
        background: linear-gradient(135deg,
          rgba(30, 92, 74, 0.1),
          rgba(42, 122, 98, 0.1));
        border: 2px solid rgba(30, 92, 74, 0.3);
        border-radius: 8px;
        animation: flashdoc-pulse 2s ease-in-out infinite;
      }
      
      /* "Select all" must not take our own texts along. */
      [class^="flashdoc-"] { user-select: none; }

      /* Contextual Button */
      .flashdoc-contextual {
        position: fixed;
        z-index: 999999;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
        animation: flashdoc-slide-in 0.2s ease-out;
      }
      
      .flashdoc-ctx-main {
        display: flex;
        align-items: center;
        gap: 8px;
        background: linear-gradient(135deg, #1E5C4A 0%, #2A7A62 100%);
        color: white;
        padding: 8px 16px;
        border-radius: 20px;
        cursor: pointer;
        box-shadow: 0 4px 12px rgba(30, 92, 74, 0.4);
        transition: all 0.2s;
        font-size: 14px;
      }

      .flashdoc-ctx-main:hover {
        transform: translateY(-2px);
        box-shadow: 0 6px 20px rgba(255, 215, 0, 0.4);
      }
      
      .flashdoc-ctx-icon {
        font-size: 18px;
      }
      
      .flashdoc-ctx-type {
        background: rgba(255, 255, 255, 0.2);
        padding: 2px 8px;
        border-radius: 10px;
        font-size: 10px;
        font-weight: bold;
        letter-spacing: 0.5px;
        transition: all 0.2s;
      }

      .flashdoc-ctx-type.overridden {
        background: rgba(255, 215, 0, 0.4);
        box-shadow: 0 0 0 2px rgba(255, 215, 0, 0.3);
      }

      /* Type Selector Dropdown */
      .flashdoc-ctx-type-selector {
        position: relative;
        display: flex;
        align-items: center;
        gap: 4px;
        cursor: pointer;
        padding: 2px 4px;
        border-radius: 12px;
        transition: background 0.2s;
      }

      .flashdoc-ctx-type-selector:hover {
        background: rgba(255, 255, 255, 0.15);
      }

      .flashdoc-ctx-dropdown {
        font-size: 8px;
        opacity: 0.7;
        transition: transform 0.2s;
      }

      .flashdoc-ctx-type-menu.show + .flashdoc-ctx-dropdown,
      .flashdoc-ctx-type-selector:has(.flashdoc-ctx-type-menu.show) .flashdoc-ctx-dropdown {
        transform: rotate(180deg);
      }

      .flashdoc-ctx-type-menu {
        position: absolute;
        top: calc(100% + 8px);
        left: 50%;
        transform: translateX(-50%) scale(0.9);
        display: none;
        flex-direction: column;
        gap: 2px;
        padding: 8px;
        background: white;
        border-radius: 12px;
        box-shadow: 0 8px 32px rgba(0, 0, 0, 0.2);
        z-index: 1000;
        min-width: 120px;
        opacity: 0;
        transition: all 0.2s ease-out;
      }

      .flashdoc-ctx-type-menu.show {
        display: flex;
        opacity: 1;
        transform: translateX(-50%) scale(1);
      }

      .flashdoc-type-option {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 6px 10px;
        border: none;
        background: transparent;
        border-radius: 8px;
        cursor: pointer;
        font-size: 11px;
        font-weight: 600;
        color: #333;
        transition: all 0.15s;
      }

      .flashdoc-type-option:hover {
        background: linear-gradient(135deg, rgba(30, 92, 74, 0.15), rgba(42, 122, 98, 0.15));
      }

      .flashdoc-type-option.detected {
        background: rgba(30, 92, 74, 0.1);
      }

      .flashdoc-type-option.selected {
        background: linear-gradient(135deg, #1E5C4A, #2A7A62);
        color: white;
      }

      .type-label {
        font-family: 'SF Mono', Monaco, 'Consolas', monospace;
      }

      .type-badge {
        font-size: 8px;
        padding: 2px 5px;
        background: rgba(30, 92, 74, 0.2);
        border-radius: 4px;
        color: #1E5C4A;
        font-weight: 700;
      }

      .flashdoc-type-option.selected .type-badge {
        background: rgba(255, 255, 255, 0.25);
        color: white;
      }
      
      .flashdoc-ctx-options {
        display: flex;
        gap: 4px;
        margin-top: 4px;
        padding: 0 8px;
      }
      
      .flashdoc-ctx-options button {
        width: 32px;
        height: 32px;
        border: none;
        background: white;
        border-radius: 50%;
        cursor: pointer;
        font-size: 16px;
        box-shadow: 0 2px 6px rgba(0,0,0,0.1);
        transition: all 0.2s;
      }
      
      .flashdoc-ctx-options button:hover {
        transform: scale(1.15);
        box-shadow: 0 4px 10px rgba(0,0,0,0.2);
      }

      .flashdoc-ctx-copy, .flashdoc-ctx-copy [role="group"] {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 4px;
      }

      .flashdoc-ctx-copy [role="group"] {
        display: contents;
      }

      .flashdoc-ctx-copy {
        margin-top: 4px;
        padding: 2px 4px 2px 8px;
        width: max-content;
        max-width: calc(100vw - 24px);
        box-sizing: border-box;
        background: white;
        border-radius: 16px;
        box-shadow: 0 2px 6px rgba(0,0,0,0.1);
        font-size: 13px;
      }

      .flashdoc-ctx-copy button {
        min-height: 28px;
        padding: 2px 8px;
        border: none;
        border-radius: 14px;
        background: #e8f3ef;
        color: #1E5C4A;
        font: inherit;
        cursor: pointer;
      }

      .flashdoc-ctx-copy button:hover {
        background: #cfe6dc;
      }

      .flashdoc-ctx-options button.slot-disabled {
        opacity: 0.4;
        cursor: not-allowed;
        background: rgba(148, 163, 184, 0.3);
      }

      .flashdoc-ctx-options button.slot-disabled:hover {
        transform: none;
        box-shadow: 0 2px 6px rgba(0,0,0,0.1);
      }
      
      /* Floating Button */
      .flashdoc-floating {
        position: fixed;
        z-index: 999996;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      }
      
      .flashdoc-fab-icon {
        width: 56px;
        height: 56px;
        background: linear-gradient(135deg, #1E5C4A 0%, #2A7A62 100%);
        border-radius: 50%;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 24px;
        cursor: pointer;
        box-shadow: 0 4px 12px rgba(30, 92, 74, 0.4);
        transition: all 0.3s;
        position: relative;
      }

      .flashdoc-fab-icon:hover {
        transform: scale(1.1);
        box-shadow: 0 6px 20px rgba(255, 215, 0, 0.5);
      }

      .flashdoc-fab-icon.active {
        background: linear-gradient(135deg, #FFD700 0%, #FFA500 100%);
        animation: flashdoc-pulse 2s infinite;
      }
      
      .flashdoc-fab-icon.success {
        animation: flashdoc-success-bounce 0.6s ease-out;
      }
      
      .flashdoc-fab-menu {
        position: absolute;
        bottom: 70px;
        right: 0;
        display: flex;
        flex-direction: column;
        gap: 8px;
        opacity: 0;
        pointer-events: none;
        transform: scale(0.8) translateY(10px);
        transition: all 0.3s;
        max-height: calc(100vh - 110px);
        overflow-y: auto;
        overscroll-behavior: contain;
        padding: 4px;
        scrollbar-width: thin;
      }

      .flashdoc-at-top .flashdoc-fab-menu {
        top: 70px;
        bottom: auto;
      }

      .flashdoc-at-left .flashdoc-fab-menu {
        left: 0;
        right: auto;
      }

      .flashdoc-fab-option {
        flex-shrink: 0;
      }

      .flashdoc-fab-menu.show {
        opacity: 1;
        pointer-events: auto;
        transform: scale(1) translateY(0);
      }
      
      .flashdoc-fab-option {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 8px 12px;
        background: white;
        border: none;
        border-radius: 20px;
        cursor: pointer;
        box-shadow: 0 2px 8px rgba(0,0,0,0.1);
        transition: all 0.2s;
        white-space: nowrap;
      }
      
      .flashdoc-fab-option:hover {
        transform: translateX(-4px);
        box-shadow: 0 4px 12px rgba(30, 92, 74, 0.3);
        background: linear-gradient(135deg, #1E5C4A 0%, #2A7A62 100%);
        color: white;
      }
      
      .flashdoc-fab-option span {
        font-size: 18px;
      }
      
      .flashdoc-fab-option label {
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
      }

      .flashdoc-fab-divider {
        height: 1px;
        background: linear-gradient(90deg, transparent, rgba(30, 92, 74, 0.3), transparent);
        margin: 8px 0;
      }

      .flashdoc-shortcut {
        background: linear-gradient(135deg, rgba(30, 92, 74, 0.15), rgba(42, 122, 98, 0.15));
        border: 1px solid rgba(30, 92, 74, 0.3);
      }

      .flashdoc-shortcut:hover {
        background: linear-gradient(135deg, #1E5C4A 0%, #2A7A62 100%);
        border-color: transparent;
      }
      
      .flashdoc-fab-counter {
        position: absolute;
        top: -8px;
        right: -8px;
        background: linear-gradient(135deg, #FFD700 0%, #FFA500 100%);
        color: #0A1612;
        font-size: 11px;
        font-weight: bold;
        padding: 4px 8px;
        border-radius: 12px;
        min-width: 24px;
        text-align: center;
        box-shadow: 0 2px 6px rgba(255, 215, 0, 0.3);
      }
      
      /* Toast Notifications */
      .flashdoc-toast {
        position: fixed;
        bottom: 100px;
        right: 20px;
        background: #333;
        color: white;
        padding: 12px 20px;
        border-radius: 8px;
        box-shadow: 0 4px 12px rgba(0,0,0,0.2);
        font-size: 14px;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
        max-width: 300px;
        transform: translateX(400px);
        transition: transform 0.3s ease-out;
        z-index: 999999;
      }
      
      .flashdoc-toast.show {
        transform: translateX(0);
      }
      
      .flashdoc-toast-success {
        background: linear-gradient(135deg, #56ab2f 0%, #a8e063 100%);
      }
      
      .flashdoc-toast-error {
        background: linear-gradient(135deg, #e53935 0%, #e35d5b 100%);
      }
      
      .flashdoc-toast-warning {
        background: linear-gradient(135deg, #f57c00 0%, #ffb74d 100%);
      }

      /* F3: Corner Ball Styles */
      .flashdoc-corner-ball {
        position: fixed;
        z-index: 999995;
        width: 48px;
        height: 48px;
        cursor: grab;
        user-select: none;
        transition: transform 0.2s, box-shadow 0.2s;
      }

      .flashdoc-corner-ball.dragging {
        cursor: grabbing;
        transform: scale(1.1);
        z-index: 999999;
      }

      .flashdoc-corner-ball.snapping {
        transition: all 0.3s ease-out;
      }

      .flashdoc-ball-icon {
        width: 48px;
        height: 48px;
        background: linear-gradient(135deg, #1E5C4A 0%, #2A7A62 100%);
        border-radius: 50%;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 20px;
        box-shadow: 0 4px 12px rgba(30, 92, 74, 0.4);
        transition: all 0.2s;
      }

      .flashdoc-corner-ball:hover .flashdoc-ball-icon {
        transform: scale(1.05);
        box-shadow: 0 6px 16px rgba(255, 215, 0, 0.4);
      }

      .flashdoc-ball-pin {
        position: absolute;
        top: -8px;
        right: -8px;
        width: 24px;
        height: 24px;
        background: white;
        border-radius: 50%;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 12px;
        cursor: pointer;
        box-shadow: 0 2px 6px rgba(0,0,0,0.15);
        opacity: 0;
        transform: scale(0.8);
        transition: all 0.2s;
      }

      .flashdoc-corner-ball:hover .flashdoc-ball-pin,
      .flashdoc-ball-pin:focus-visible {
        opacity: 1;
        transform: scale(1);
      }

      .flashdoc-corner-ball.pinned .flashdoc-ball-pin {
        opacity: 1;
        transform: scale(1);
        background: linear-gradient(135deg, #FFD700 0%, #FFA500 100%);
      }

      .flashdoc-corner-ball.pinned .flashdoc-ball-icon {
        box-shadow: 0 0 0 3px rgba(255, 215, 0, 0.4), 0 4px 12px rgba(30, 92, 74, 0.4);
      }

      /* Accessibility: visible keyboard focus on light and dark pages */
      .flashdoc-floating :focus-visible,
      .flashdoc-contextual :focus-visible,
      .flashdoc-corner-ball :focus-visible {
        outline: 3px solid #FFD700 !important;
        outline-offset: 1px !important;
        box-shadow: 0 0 0 6px #0A1612 !important;
      }

      /* Accessibility: Reduced Motion (our elements only, not the page) */
      @media (prefers-reduced-motion: reduce) {
        [class*="flashdoc-"],
        .flashdoc-ctx-options button {
          animation-duration: 0.01ms !important;
          animation-iteration-count: 1 !important;
          transition-duration: 0.01ms !important;
        }
        .flashdoc-highlight {
          animation: none;
        }
        .flashdoc-fab-icon.active {
          animation: none;
        }
      }
    `;

    document.head.appendChild(style);
  }
}

// Expose constructor for automated tests
if (typeof globalThis !== 'undefined') {
  globalThis.FlashDocContent = FlashDocContent;
}

// Initialize FlashDoc when DOM APIs are available
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
  const flashDocContent = new FlashDocContent();
  // Called by expand-selection.js after the user has accepted a larger selection.
  FlashDocContent.onExpanded = (x, y) => {
    if (!flashDocContent.listeners || flashDocContent.listeners.signal.aborted) return;
    flashDocContent.readSelection();
    flashDocContent.showContextualButton(x, y, flashDocContent.selectedText);
  };

  // Page visibility listener for stats refresh
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      flashDocContent.updateButtonStats();
    }
  });

  // Log initialization
  console.log('⚡ FlashDoc content script loaded - Zero-friction file creation ready');
}
})();
