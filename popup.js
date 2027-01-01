const STATUS_STYLES = {
  ok: {
    dot: '#48bb78',
    text: '#48bb78',
    background: 'rgba(72, 187, 120, 0.12)',
    border: 'rgba(72, 187, 120, 0.35)',
  },
  info: {
    dot: '#63b3ed',
    text: '#63b3ed',
    background: 'rgba(99, 179, 237, 0.15)',
    border: 'rgba(99, 179, 237, 0.4)',
  },
  warn: {
    dot: '#f6ad55',
    text: '#f6ad55',
    background: 'rgba(246, 173, 85, 0.18)',
    border: 'rgba(246, 173, 85, 0.45)',
  },
  error: {
    dot: '#fc8181',
    text: '#fc8181',
    background: 'rgba(252, 129, 129, 0.18)',
    border: 'rgba(252, 129, 129, 0.45)',
  },
};

const ACTION_TYPES = {
  smart: 'auto',
  txt: 'txt',
  md: 'md',
  docx: 'docx',
  pdf: 'pdf',
  label: 'label',
};

const manifest = chrome.runtime.getManifest();
const msg = (key, args) => chrome.i18n.getMessage(key, args);
const { formatLabel } = window.i18n;

// The keys as they are set in Chrome on this device; unset ones are not shown.
async function showCommands() {
  const commands = await chrome.commands.getAll();
  for (const row of document.querySelectorAll('[data-command]')) {
    const keys = commands.find((command) => command.name === row.dataset.command)?.shortcut || '';
    row.hidden = !keys;
    row.querySelector('kbd').textContent = keys;
  }
}

document.addEventListener('DOMContentLoaded', () => {
  showCommands();
  const totalEl = document.getElementById('total-files');
  const todayEl = document.getElementById('today-files');
  const lastEl = document.getElementById('last-saved');
  const statusIndicator = document.querySelector('.status-indicator');
  const statusDot = document.querySelector('.status-dot');
  const statusText = document.querySelector('.status-text');
  const syncIndicator = document.getElementById('sync-indicator');
  const syncText = document.getElementById('sync-text');
  const recentList = document.getElementById('recent-list');
  const quickButtons = document.querySelectorAll('.action-card');
  const openFolderBtn = document.getElementById('open-folder');
  const settingsBtn = document.getElementById('settings');
  const helpBtn = document.getElementById('help');
  const privacyBanner = document.getElementById('privacy-banner');
  const activateBtn = document.getElementById('activate-btn');
  const repeatActionBtn = document.getElementById('repeat-action-btn');
  const repeatTypeEl = document.getElementById('repeat-type');

  // Initialize Sync Manager
  const syncStatus = SyncManager.getStatus();
  const updateSyncIndicator = (status) => {
    if (!syncIndicator || !syncText) return;
    
    syncIndicator.className = 'sync-indicator ' + status;
    const messages = {
      synced: msg('popup_syncSynced'),
      syncing: msg('popup_syncSyncing'),
      offline: msg('popup_syncOffline'),
      error: msg('popup_syncError')
    };
    syncText.textContent = messages[status] || messages.synced;
  };
  
  // Set initial sync status
  updateSyncIndicator(syncStatus.error ? 'offline' : 'synced');
  
  // Listen for sync events
  window.addEventListener('flashdoc-sync', (e) => {
    const { event, status } = e.detail;
    if (event === 'status') {
      updateSyncIndicator(status.status);
    } else if (event === 'sync') {
      updateSyncIndicator('synced');
    }
  });

  // Store last action for repeat functionality
  let lastActionData = null;

  const setStatus = (message, intent = 'ok') => {
    const palette = STATUS_STYLES[intent] || STATUS_STYLES.info;
    statusIndicator.setAttribute('role', intent === 'error' ? 'alert' : 'status');
    statusText.textContent = message;
    statusText.style.color = palette.text;
    statusDot.style.background = palette.dot;
    statusIndicator.style.background = palette.background;
    statusIndicator.style.borderColor = palette.border;
  };

  const escapeHtml = (value = '') => value.replace(/[&<>"']/g, (char) => {
    const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    return map[char] || char;
  });

  const formatRelativeTime = (timestamp) => {
    const ago = (count, one, many) => count === 1 ? msg(one) : msg(many, [String(count)]);
    if (!timestamp) return msg('popup_timeNever');
    const diff = Date.now() - timestamp;
    if (diff < 30_000) return msg('popup_timeJustNow');
    if (diff < 90_000) return msg('popup_timeMinuteAgo');
    const minutes = Math.floor(diff / 60_000);
    if (minutes < 60) return ago(minutes, 'popup_timeMinuteAgo', 'popup_timeMinutesAgo');
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return ago(hours, 'popup_timeHourAgo', 'popup_timeHoursAgo');
    return ago(Math.floor(hours / 24), 'popup_timeDayAgo', 'popup_timeDaysAgo');
  };

  const FORMAT_ICONS = {
    txt: '📄', md: '📝', docx: '📜', pdf: '📕', json: '🧩', 'json-document': '🧩',
    js: '🟡', ts: '🔵', py: '🐍', html: '🌐', 'html-document': '🌐', css: '🎨',
    yaml: '🧾', csv: '📊', sql: '🗄️', sh: '⚙️', xml: '📰',
    label: '🏷️', auto: '🎯'
  };

  const renderStats = (stats) => {
    const safeStats = stats || {};
    totalEl.textContent = safeStats.totalFiles ?? 0;
    todayEl.textContent = (safeStats.todaysDate === new Date().toISOString().slice(0, 10) && safeStats.todayFiles) || 0;
    lastEl.textContent = formatRelativeTime(safeStats.lastTimestamp);

    const hadFocus = recentList.contains(document.activeElement);
    recentList.innerHTML = '';
    if (safeStats.lastAction?.type) {
      const lastAction = safeStats.lastAction || {};
      const typeIcon = FORMAT_ICONS[lastAction.type] || '📄';
      const typeLabel = `.${{ label: 'pdf', 'ai-context': 'md' }[lastAction.type] || lastAction.type.split('-')[0]}`;
      const savedTime = msg('popup_savedTime', [formatRelativeTime(safeStats.lastTimestamp)]);
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'recent-item clickable';
      item.setAttribute('aria-label', `${msg('popup_repeatAction')}: ${formatLabel(lastAction.type)}, ${savedTime}`);
      item.innerHTML = `
        <div class="recent-item-icon">${typeIcon}</div>
        <div class="recent-item-content">
          <div class="recent-item-name">${escapeHtml(formatLabel(lastAction.type))}</div>
          <div class="recent-item-time">${escapeHtml(savedTime)}</div>
        </div>
        <div class="recent-item-badge">${escapeHtml(typeLabel)}</div>
      `;

      // Click to show action menu or trigger repeat
      item.addEventListener('click', () => {
        if (lastActionData) {
          handleRepeatAction();
        }
      });

      recentList.appendChild(item);
      if (hadFocus) item.focus();

      // Store and show repeat button
      if (lastAction.type) {
        lastActionData = lastAction;
        repeatTypeEl.textContent = typeLabel;
        repeatActionBtn.classList.remove('hidden');
      }
    } else {
      recentList.innerHTML = `
        <div class="empty-state">
          <span class="empty-icon" aria-hidden="true">📂</span>
          <p>${escapeHtml(msg('popup_noRecentFiles'))}</p>
        </div>
      `;
      repeatActionBtn.classList.add('hidden');
      lastActionData = null;
    }
  };

  const loadStatsFromStorage = async () => {
    try {
      const result = await chrome.storage.local.get('stats');
      return result && result.stats ? result.stats : null;
    } catch (storageError) {
      console.warn('Stats storage read failed:', storageError);
      return null;
    }
  };

  const sendMessageWithTimeout = (message, timeout = 1000) => {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error('Service worker timeout'));
      }, timeout);

      chrome.runtime.sendMessage(message, (response) => {
        clearTimeout(timer);
        if (chrome.runtime.lastError) {
          reject(chrome.runtime.lastError);
        } else {
          resolve(response);
        }
      });
    });
  };

  const loadStats = async (quiet = false) => {
    try {
      const response = await sendMessageWithTimeout({ action: 'getStats' }, 1000);
      renderStats(response ? response.stats : null);
      if (!quiet) {
        setStatus(msg('popup_statusReady'), 'ok');
      }
    } catch (error) {
      // Check if it's a connection error (service worker not responding)
      const isConnectionError =
        error && (
          error.message === 'Service worker timeout' ||
          error.message?.includes('Receiving end does not exist') ||
          error.message?.includes('Could not establish connection')
        );

      if (!isConnectionError) {
        console.error('Stats load failed:', error);
      }

      const cachedStats = await loadStatsFromStorage();
      renderStats(cachedStats);

      if (!quiet) {
        if (cachedStats) {
          setStatus(msg('popup_statusReady'), 'ok');
        } else {
          setStatus(msg('popup_statusReady'), 'ok');
        }
      }
    }
  };

  const guessDataType = (text) => {
    const trimmed = text.trim();
    if (!trimmed) return 'auto';
    try {
      JSON.parse(trimmed);
      return 'json';
    } catch (error) {
      // Ignore parse errors
    }
    if (/[,;\t]/.test(trimmed) && trimmed.includes('\n')) return 'csv';
    if (/^[\w-]+:\s+/m.test(trimmed)) return 'yaml';
    return 'auto';
  };

  const resolveActionType = (action, text) => {
    if (action === 'code') return 'auto';
    if (action === 'data') return guessDataType(text);
    return ACTION_TYPES[action] || 'txt';
  };

  const queryActiveTab = async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    return tab || null;
  };

  const getSelectionPayload = async (tabId) => {
    if (!tabId) {
      return { selection: FlashDocSelection.createSelectionPayload(), success: false };
    }
    try {
      const target = { tabId, allFrames: true };
      await chrome.scripting.executeScript({ target, files: ['selection-payload.js'] });
      const results = await chrome.scripting.executeScript({
        target,
        func: () => globalThis.FlashDocSelection.captureFromWindow()
      });
      const entry = FlashDocSelection.pickActiveFrame(results);
      return {
        selection: FlashDocSelection.createSelectionPayload({
          text: entry?.result?.text || '',
          html: entry?.result?.html || '',
          sourceUrl: entry?.result?.sourceUrl || null,
          frameId: Number.isInteger(entry?.frameId) ? entry.frameId : null
        }),
        success: true
      };
    } catch (error) {
      console.warn('Selection read failed:', error?.name);
      return { selection: FlashDocSelection.createSelectionPayload(), success: false, error };
    }
  };

  const sendSaveRequest = async (selection, type, tabId, { prefix = null, source = false } = {}) => {
    try {
      // No time limit: a "try again" while the worker is still busy would
      // lead to a second file.
      const response = await chrome.runtime.sendMessage({
        action: 'saveContent',
        selection: FlashDocSelection.createSelectionPayload(selection),
        type,
        prefix,
        source,
        tabId
      });
      return response || { success: false, error: chrome.i18n.getMessage('feedback_errorUnknown') };
    } catch (error) {
      const unanswered = /message (?:port|channel) closed/.test(String(error?.message));
      return { success: false, error: chrome.i18n.getMessage(unanswered ? 'feedback_errorUnknown' : 'feedback_errorUnavailable') };
    }
  };

  const handleQuickAction = async (action) => {
    setStatus(msg('status_preparing'), 'info');
    const tab = await queryActiveTab();
    if (!tab) {
      setStatus(msg('status_noActiveTab'), 'error');
      return;
    }

    const selectionResult = await getSelectionPayload(tab.id);
    const selection = selectionResult.selection;
    const text = selection.text.trim();

    if (!text) {
      if (selectionResult.error) {
        setStatus(msg('status_cannotAccess'), 'error');
      } else {
        setStatus(msg('status_selectText'), 'warn');
      }
      return;
    }

    const type = resolveActionType(action, text);
    const response = await sendSaveRequest(selection, type, tab.id);

    if (response.success) {
      await loadStats(true);
      setStatus(response.message, 'ok');
    } else {
      setStatus(response.error || msg('options_savedError'), 'error');
    }
  };

  quickButtons.forEach((button) => {
    button.addEventListener('click', () => {
      const action = button.dataset.action;
      handleQuickAction(action);
    });
  });

  openFolderBtn.addEventListener('click', () => {
    chrome.tabs.create({ url: 'chrome://downloads/' });
  });

  settingsBtn.addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
  });

  helpBtn.addEventListener('click', () => {
    const helpUrl = manifest.homepage_url || 'https://github.com/DYAI2025/FlashDoc';
    chrome.tabs.create({ url: helpUrl });
  });

  // Check privacy mode and show activation banner if needed
  const privacyReasonEl = document.getElementById('privacy-reason');
  const checkPrivacyMode = async () => {
    try {
      const tab = await queryActiveTab();
      const tabUrl = tab ? tab.url || '' : '';

      const response = await sendMessageWithTimeout({
        action: 'checkPrivacyForUrl',
        url: tabUrl
      }, 1000);

      if (response && response.blocked) {
        privacyBanner.classList.remove('hidden');
        // Show reason for blocking
        if (privacyReasonEl) {
          if (response.mode === 'on') {
            privacyReasonEl.textContent = msg('popup_privacyAlwaysOn');
          } else if (response.mode === 'smart' && response.matchedPattern) {
            privacyReasonEl.textContent = msg('popup_privacySmartMatch', [response.matchedPattern]);
          } else {
            privacyReasonEl.textContent = msg('popup_privacyBannerSubtitle');
          }
        }
      } else {
        privacyBanner.classList.add('hidden');
      }
    } catch (error) {
      // Fallback: check storage directly
      try {
        const result = await chrome.storage.sync.get('privacyMode');
        const mode = result && result.privacyMode;
        // Show banner if mode is 'on' (always) — can't check 'smart' without URL matching
        if (mode === 'on' || mode === true) {
          privacyBanner.classList.remove('hidden');
        }
      } catch (e) {
        console.warn('Privacy mode check failed:', e);
      }
    }
  };

  // Handle activation button click (split-mode: inject scripts + tell content script to activate)
  const handleActivate = async () => {
    setStatus(msg('status_activating'), 'info');
    activateBtn.disabled = true;
    activateBtn.textContent = '...';

    try {
      const tab = await queryActiveTab();
      if (!tab || !tab.id) {
        setStatus(msg('status_noActiveTab'), 'error');
        activateBtn.disabled = false;
        activateBtn.textContent = msg('popup_activateBtn');
        return;
      }

      // Step 1: Ensure content scripts are injected (they may have been blocked by privacy mode)
      const injectResponse = await sendMessageWithTimeout({
        action: 'activateTab',
        tabId: tab.id
      }, 3000);

      if (!injectResponse || !injectResponse.success) {
        setStatus(msg('status_cannotAccess'), 'error');
        activateBtn.disabled = false;
        activateBtn.textContent = msg('status_retryStatus');
        return;
      }

      // Step 2: Tell the content script to activate (enable listeners + UI)
      // Small delay to let the content script initialize
      await new Promise(resolve => setTimeout(resolve, 200));
      try {
        await chrome.tabs.sendMessage(tab.id, { action: 'activateOnPage' });
      } catch (e) {
        // Content script may already be active or just injected
        console.log('activateOnPage message:', e.message || e);
      }

      setStatus(msg('status_flashdocActivated'), 'ok');
      activateBtn.textContent = '✓ ' + msg('status_activeStatus');
      activateBtn.classList.add('activated');
      // Hide banner after short delay
      setTimeout(() => {
        privacyBanner.classList.add('activated');
      }, 1500);
    } catch (error) {
      console.error('Activation error:', error);
      setStatus(msg('popup_activationFailed'), 'error');
      activateBtn.disabled = false;
      activateBtn.textContent = msg('status_retryStatus');
    }
  };

  activateBtn.addEventListener('click', handleActivate);

  // Handle repeat last action
  const handleRepeatAction = async () => {
    if (!lastActionData || !lastActionData.type) {
      setStatus(msg('status_noActionToRepeat'), 'warn');
      return;
    }

    setStatus(msg('popup_repeatingFormat', [formatLabel(lastActionData.type)]), 'info');
    repeatActionBtn.classList.add('loading');

    try {
      const tab = await queryActiveTab();
      if (!tab || !tab.id) {
        setStatus(msg('status_noActiveTab'), 'error');
        repeatActionBtn.classList.remove('loading');
        return;
      }

      const selectionResult = await getSelectionPayload(tab.id);
      const selection = selectionResult.selection;
      const text = selection.text.trim();

      if (!text) {
        setStatus(msg('status_selectText'), 'warn');
        repeatActionBtn.classList.remove('loading');
        return;
      }

      // Send save request with the last used type
      const response = await sendSaveRequest(selection, lastActionData.type, tab.id, lastActionData);

      if (response.success) {
        await loadStats(true);
        setStatus(response.message, 'ok');

        // Visual feedback
        repeatActionBtn.classList.add('success');
        setTimeout(() => {
          repeatActionBtn.classList.remove('success');
        }, 1500);
      } else {
        setStatus(response.error || msg('options_savedError'), 'error');
      }
    } catch (error) {
      console.error('Repeat action error:', error);
      setStatus(msg('status_repeatFailed'), 'error');
    } finally {
      repeatActionBtn.classList.remove('loading');
    }
  };

  repeatActionBtn.addEventListener('click', handleRepeatAction);

  // Initialize
  checkPrivacyMode();
  loadStats();
});
