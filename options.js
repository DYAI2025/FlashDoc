// All visible texts come from _locales through this helper (i18n.js is loaded first).
function t(key, substitutions) {
  return window.i18n.getMessage(key, substitutions);
}
const { formatLabel } = window.i18n;

// Label and description: contextMenu_<id>Label / contextMenu_<id>Desc, "-" in the id is "_" in the key.
const CONTEXT_MENU_OPTIONS = [
  { id: 'auto', emoji: '🎯' },
  { id: 'txt', emoji: '📄' },
  { id: 'md', emoji: '📝' },
  { id: 'docx', emoji: '📜' },
  { id: 'html-document', emoji: '🌐' },
  { id: 'json-document', emoji: '🧩' },
  { id: 'json', emoji: '🧩' },
  { id: 'js', emoji: '🟡' },
  { id: 'ts', emoji: '🔵' },
  { id: 'py', emoji: '🐍' },
  { id: 'html', emoji: '🌐' },
  { id: 'css', emoji: '🎨' },
  { id: 'xml', emoji: '📰' },
  { id: 'sql', emoji: '📑' },
  { id: 'sh', emoji: '⚙️' },
  { id: 'yaml', emoji: '🧾' },
  { id: 'csv', emoji: '📊' },
  { id: 'pdf', emoji: '📕' },
  { id: 'label', emoji: '🏷️' },
  { id: 'saveas', emoji: '📁' },
  { id: 'expand', emoji: '⤢' },
  { id: 'copy-md', emoji: '📋' },
  { id: 'copy-txt', emoji: '📋' },
  { id: 'copy-code', emoji: '📋' },
  { id: 'copy-source', emoji: '📋' },
  { id: 'copy-ai', emoji: '📋' },
  { id: 'ai-context', emoji: '✨' }
];

// v3.2 Constants (must be defined before DEFAULT_SETTINGS)
const MAX_SHORTCUTS = 10;
const MAX_SLOTS = 5;
const MAX_PRESETS = 5;
const VALID_FORMATS = ['txt', 'md', 'docx', 'pdf', 'html-document', 'json-document', 'json', 'js', 'ts', 'py', 'html', 'css', 'yaml', 'sql', 'sh', 'xml', 'csv', 'saveas', 'copy-md', 'copy-txt', 'copy-code', 'copy-source', 'copy-ai'];

const DEFAULT_SLOTS = [
  { type: 'format', format: 'txt' },
  { type: 'format', format: 'md' },
  { type: 'format', format: 'docx' },
  { type: 'format', format: 'pdf' },
  { type: 'format', format: 'saveas' }
];

const DEFAULT_SETTINGS = {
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
  showCornerBall: false, // F3: Corner ball visibility (disabled by default)
  buttonPosition: 'bottom-right',
  autoHideButton: true,
  selectionThreshold: 10,
  enableSmartDetection: true,
  trackFormatUsage: true,
  trackDetectionAccuracy: true,
  showFormatRecommendations: true,
  contextMenuFormats: CONTEXT_MENU_OPTIONS.map(option => option.id),
  favoriteAction: 'md', // first entry of the right-click menu
  // Category Shortcuts: prefix + format combo
  categoryShortcuts: [], // Array of {id, name, format} objects, max 10
  // Privacy Mode: On-demand injection
  privacyMode: 'off',
  privacyPatterns: [],
  // v3.2: Configurable contextual chip slots
  floatingButtonSlots: DEFAULT_SLOTS,
  floatingButtonPresets: [],
  activeFloatingButtonPresetId: null
};

// Normalize a single slot with fallback handling
function normalizeSlot(slot, shortcuts = []) {
  if (!slot || typeof slot !== 'object') {
    return { type: 'disabled', _warning: 'invalid_slot' };
  }

  if (slot.type === 'format') {
    if (VALID_FORMATS.includes(slot.format)) {
      return { type: 'format', format: slot.format };
    }
    return { type: 'disabled', _warning: 'invalid_format' };
  }

  if (slot.type === 'shortcut') {
    const exists = shortcuts.some(s => s.id === slot.shortcutId);
    if (exists) {
      return { type: 'shortcut', shortcutId: slot.shortcutId };
    }
    return { type: 'disabled', _warning: 'shortcut_deleted' };
  }

  if (slot.type === 'disabled') {
    return { type: 'disabled' };
  }

  return { type: 'disabled', _warning: 'unknown_type' };
}

// Normalize all slots with fallback to defaults
function normalizeSlots(slots, shortcuts = []) {
  if (!Array.isArray(slots) || slots.length !== MAX_SLOTS) {
    return DEFAULT_SLOTS.map(s => normalizeSlot(s, shortcuts));
  }
  return slots.map(slot => normalizeSlot(slot, shortcuts));
}

// Normalize preset with validation
function normalizePreset(preset, shortcuts = []) {
  if (!preset || typeof preset !== 'object' || !preset.id || !preset.name) {
    return null;
  }
  return {
    id: preset.id,
    name: String(preset.name).substring(0, 30),
    slots: normalizeSlots(preset.slots, shortcuts),
    createdAt: preset.createdAt || Date.now()
  };
}

// Normalize all presets
function normalizePresets(presets, shortcuts = []) {
  if (!Array.isArray(presets)) return [];
  return presets
    .map(p => normalizePreset(p, shortcuts))
    .filter(p => p !== null)
    .slice(0, MAX_PRESETS);
}

const manifest = chrome.runtime.getManifest();

document.addEventListener('DOMContentLoaded', () => {
  renderVersion();
  setupForm();
  loadSettings();
  loadRecommendations();
  // Category Shortcuts management
  setupShortcutUI();
  loadShortcuts();
  // Live filename preview
  setupFilenamePreview();
  // v3.2: Contextual chip slots and presets
  setupSlotConfiguration();
  setupPresetManagement();
  setupPrivacyPatterns();
  // Sync Manager UI
  setupSyncUI();
});

function renderVersion() {
  const versionEl = document.getElementById('extension-version');
  if (versionEl) {
    versionEl.textContent = `v${manifest.version}`;
  }
}

function setupForm() {
  const form = document.getElementById('options-form');
  const namingPattern = document.getElementById('namingPattern');
  const customPatternRow = document.getElementById('custom-pattern-row');
  const selectionSlider = document.getElementById('selectionThreshold');
  const selectionValue = document.getElementById('selectionThresholdValue');
  const showFloatingButton = document.getElementById('showFloatingButton');
  const buttonPositionRow = document.getElementById('button-position-row');
  const resetButton = document.getElementById('reset-defaults');

  renderContextMenuFormatOptions(DEFAULT_SETTINGS.contextMenuFormats);
  document.getElementById('context-menu-formats').addEventListener('change', () => renderFavoriteOptions());
  document.getElementById('sourcePolicy').addEventListener('change', () => renderFavoriteOptions());

  if (namingPattern && customPatternRow) {
    namingPattern.addEventListener('change', () => {
      const isCustom = namingPattern.value === 'custom';
      customPatternRow.classList.toggle('hidden', !isCustom);
    });
  }

  if (selectionSlider && selectionValue) {
    const updateSliderValue = () => {
      selectionValue.textContent = selectionSlider.value;
    };
    selectionSlider.addEventListener('input', updateSliderValue);
    selectionSlider.addEventListener('change', updateSliderValue);
  }

  if (showFloatingButton && buttonPositionRow) {
    const togglePositionVisibility = () => {
      buttonPositionRow.classList.toggle('hidden', !showFloatingButton.checked);
    };
    showFloatingButton.addEventListener('change', togglePositionVisibility);
  }

  // Privacy mode selector: show/hide patterns section
  const privacyModeEl = document.getElementById('privacyMode');
  if (privacyModeEl) {
    privacyModeEl.addEventListener('change', () => {
      updatePrivacyStatus(privacyModeEl.value);
      // Stored at once like the patterns: the status below says what applies.
      saveSectionSettings('privacy');
    });
  }

  if (resetButton) {
    resetButton.addEventListener('click', async () => {
      if (confirm(t('options_resetConfirm'))) {
        // Which formats were offered once is no setting: they must not come back.
        const { offeredFormats } = await chrome.storage.sync.get('offeredFormats');
        await chrome.storage.sync.clear();
        await chrome.storage.sync.set({ ...DEFAULT_SETTINGS, offeredFormats: offeredFormats || CONTEXT_MENU_OPTIONS.map((option) => option.id) });
        applySettings(DEFAULT_SETTINGS);
        renderSlotDropdowns();
        renderPresetSelector();
        loadShortcuts();
        loadPrivacyPatterns();
        await refreshBackgroundSettings();
        notifyContentScripts();
        showStatusMessage(t('options_resetDone'), 'success');
      }
    });
  }

  // Per-section save buttons
  setupSectionSaveButtons();

  // Prevent form submission (no global save anymore)
  if (form) {
    form.addEventListener('submit', (event) => {
      event.preventDefault();
    });
  }
}

// Per-section save handlers
function setupSectionSaveButtons() {
  document.querySelectorAll('[data-save-section]').forEach(btn => {
    // All these buttons read "Apply": the section heading tells screen readers which one it is.
    const heading = btn.closest('section')?.querySelector('h2');
    if (heading) {
      heading.id = heading.id || `section-title-${btn.dataset.saveSection}`;
      btn.setAttribute('aria-describedby', heading.id);
    }
    btn.addEventListener('click', async () => {
      const section = btn.dataset.saveSection;
      await saveSectionSettings(section);
    });
  });
}

async function saveSectionSettings(section) {
  const form = document.getElementById('options-form');
  if (!form) return;

  let updates = {};

  switch (section) {
    case 'storage':
      updates = {
        folderPath: (form.folderPath.value || DEFAULT_SETTINGS.folderPath).trim() || DEFAULT_SETTINGS.folderPath,
        namingPattern: form.namingPattern.value || DEFAULT_SETTINGS.namingPattern,
        customPattern: (form.customPattern.value || DEFAULT_SETTINGS.customPattern).trim() || DEFAULT_SETTINGS.customPattern,
        organizeByType: form.organizeByType.checked
      };
      break;

    case 'source':
      updates = {
        sourcePolicy: form.sourcePolicy.value || DEFAULT_SETTINGS.sourcePolicy,
        sourceInCode: form.sourceInCode.checked
      };
      break;

    case 'capture':
      updates = {
        autoDetectType: form.autoDetectType.checked,
        enableSmartDetection: form.enableSmartDetection.checked,
        selectionThreshold: Number(form.selectionThreshold.value || DEFAULT_SETTINGS.selectionThreshold)
      };
      break;

    case 'privacy': {
      const modeSelect = document.getElementById('privacyMode');
      const mode = modeSelect ? modeSelect.value : DEFAULT_SETTINGS.privacyMode;
      // Read current patterns from storage (they're managed separately via add/delete)
      const privacyStored = await chrome.storage.sync.get(['privacyPatterns']);
      updates = {
        privacyMode: mode,
        privacyPatterns: privacyStored.privacyPatterns || DEFAULT_SETTINGS.privacyPatterns
      };
      updatePrivacyStatus(mode);
      break;
    }

    case 'interface':
      updates = {
        showFloatingButton: form.showFloatingButton.checked,
        buttonPosition: form.buttonPosition.value || DEFAULT_SETTINGS.buttonPosition,
        autoHideButton: form.autoHideButton.checked,
        enableContextMenu: form.enableContextMenu.checked
      };
      break;

    case 'contextmenu':
      const selectedFormats = getSelectedContextMenuFormats(form);
      if (!selectedFormats.length) {
        showStatusMessage(t('options_formatNeeded'), 'error');
        return;
      }
      updates = { contextMenuFormats: selectedFormats, favoriteAction: document.getElementById('favoriteAction').value };
      break;

    case 'cornerball':
      updates = {
        showCornerBall: form.showCornerBall?.checked ?? DEFAULT_SETTINGS.showCornerBall
      };
      break;

    case 'feedback':
      updates = {
        showNotifications: form.showNotifications.checked,
        playSound: form.playSound.checked
      };
      break;

    case 'tracking':
      updates = {
        trackFormatUsage: form.trackFormatUsage?.checked ?? DEFAULT_SETTINGS.trackFormatUsage,
        trackDetectionAccuracy: form.trackDetectionAccuracy?.checked ?? DEFAULT_SETTINGS.trackDetectionAccuracy,
        showFormatRecommendations: form.showFormatRecommendations?.checked ?? DEFAULT_SETTINGS.showFormatRecommendations
      };
      break;

    default:
      return;
  }

  try {
    await chrome.storage.sync.set(updates);
    await refreshBackgroundSettings();
    notifyContentScripts();
    if ('showFormatRecommendations' in updates) showRecommendationsPanel(updates.showFormatRecommendations);
    showStatusMessage(`${t('options_savedSuccess')} ✓`, 'success');
  } catch (error) {
    console.error('Failed to save section:', section, error);
    showStatusMessage(t('options_savedError'), 'error');
  }
}

async function loadSettings() {
  try {
    const stored = await chrome.storage.sync.get(null);
    const settings = { ...DEFAULT_SETTINGS, ...stored };
    applySettings(settings);
  } catch (error) {
    console.error('Failed to load settings', error);
    showStatusMessage(t('options_loadError'), 'error');
  }
}

async function readFormSettings(form) {
  const data = new FormData(form);
  // Preserve existing shortcuts - they're managed separately
  const stored = await chrome.storage.sync.get(['categoryShortcuts']);
  const settings = { ...DEFAULT_SETTINGS, categoryShortcuts: stored.categoryShortcuts || [] };

  settings.folderPath = (data.get('folderPath') || DEFAULT_SETTINGS.folderPath).trim() || DEFAULT_SETTINGS.folderPath;
  settings.namingPattern = data.get('namingPattern') || DEFAULT_SETTINGS.namingPattern;
  settings.customPattern = (data.get('customPattern') || DEFAULT_SETTINGS.customPattern).trim() || DEFAULT_SETTINGS.customPattern;
  settings.organizeByType = form.organizeByType.checked;
  settings.sourcePolicy = form.sourcePolicy.value || DEFAULT_SETTINGS.sourcePolicy;
  settings.sourceInCode = form.sourceInCode.checked;
  settings.showNotifications = form.showNotifications.checked;
  settings.playSound = form.playSound.checked;
  settings.autoDetectType = form.autoDetectType.checked;
  settings.enableContextMenu = form.enableContextMenu.checked;
  settings.showFloatingButton = form.showFloatingButton.checked;
  settings.showCornerBall = form.showCornerBall?.checked ?? DEFAULT_SETTINGS.showCornerBall;
  settings.buttonPosition = form.buttonPosition.value || DEFAULT_SETTINGS.buttonPosition;
  settings.autoHideButton = form.autoHideButton.checked;
  settings.selectionThreshold = Number(form.selectionThreshold.value || DEFAULT_SETTINGS.selectionThreshold);
  settings.enableSmartDetection = form.enableSmartDetection.checked;
  settings.trackFormatUsage = form.trackFormatUsage?.checked ?? DEFAULT_SETTINGS.trackFormatUsage;
  settings.trackDetectionAccuracy = form.trackDetectionAccuracy?.checked ?? DEFAULT_SETTINGS.trackDetectionAccuracy;
  settings.showFormatRecommendations = form.showFormatRecommendations?.checked ?? DEFAULT_SETTINGS.showFormatRecommendations;
  const privacySelect = document.getElementById('privacyMode');
  settings.privacyMode = privacySelect ? privacySelect.value : DEFAULT_SETTINGS.privacyMode;
  const selectedFormats = getSelectedContextMenuFormats(form);
  settings.contextMenuFormats = selectedFormats.length ? selectedFormats : DEFAULT_SETTINGS.contextMenuFormats;
  settings.favoriteAction = document.getElementById('favoriteAction').value || DEFAULT_SETTINGS.favoriteAction;

  return settings;
}

function applySettings(settings) {
  const merged = { ...DEFAULT_SETTINGS, ...settings };
  const form = document.getElementById('options-form');
  if (!form) {
    return;
  }

  form.folderPath.value = merged.folderPath;
  form.namingPattern.value = merged.namingPattern;
  form.customPattern.value = merged.customPattern;
  form.organizeByType.checked = merged.organizeByType;
  form.sourcePolicy.value = merged.sourcePolicy;
  form.sourceInCode.checked = merged.sourceInCode;
  form.showNotifications.checked = merged.showNotifications;
  form.playSound.checked = merged.playSound;
  form.autoDetectType.checked = merged.autoDetectType;
  form.enableContextMenu.checked = merged.enableContextMenu;
  form.showFloatingButton.checked = merged.showFloatingButton;
  if (form.showCornerBall) form.showCornerBall.checked = merged.showCornerBall;
  form.buttonPosition.value = merged.buttonPosition;
  form.autoHideButton.checked = merged.autoHideButton;
  form.selectionThreshold.value = merged.selectionThreshold;
  form.enableSmartDetection.checked = merged.enableSmartDetection;
  if (form.trackFormatUsage) form.trackFormatUsage.checked = merged.trackFormatUsage;
  if (form.trackDetectionAccuracy) form.trackDetectionAccuracy.checked = merged.trackDetectionAccuracy;
  if (form.showFormatRecommendations) form.showFormatRecommendations.checked = merged.showFormatRecommendations;
  showRecommendationsPanel(merged.showFormatRecommendations);
  const privacyModeSelect = document.getElementById('privacyMode');
  if (privacyModeSelect) {
    // Migration: convert old boolean to new tri-state
    if (merged.privacyMode === true) {
      privacyModeSelect.value = 'on';
    } else if (merged.privacyMode === false) {
      privacyModeSelect.value = 'off';
    } else {
      privacyModeSelect.value = merged.privacyMode || 'off';
    }
  }
  setContextMenuFormatSelections(merged.contextMenuFormats);
  renderFavoriteOptions(merged.favoriteAction);
  updatePrivacyStatus(merged.privacyMode);

  const customPatternRow = document.getElementById('custom-pattern-row');
  if (customPatternRow) {
    customPatternRow.classList.toggle('hidden', merged.namingPattern !== 'custom');
  }

  const selectionValue = document.getElementById('selectionThresholdValue');
  if (selectionValue) {
    selectionValue.textContent = String(merged.selectionThreshold);
  }

  const buttonPositionRow = document.getElementById('button-position-row');
  if (buttonPositionRow) {
    buttonPositionRow.classList.toggle('hidden', !merged.showFloatingButton);
  }
  updateFilenamePreview();
}

async function saveSettings(settings, { showStatus } = {}) {
  try {
    await chrome.storage.sync.set(settings);
    await refreshBackgroundSettings();
    if (showStatus) {
      showStatusMessage(t('options_savedSuccess'), 'success');
    }
  } catch (error) {
    console.error('Failed to save settings', error);
    showStatusMessage(t('options_savedError'), 'error');
  }
}

async function refreshBackgroundSettings() {
  try {
    await chrome.runtime.sendMessage({ action: 'refreshSettings' });
  } catch (error) {
    // Service worker might be sleeping; ignore the error as settings are persisted.
    if (error && error.message) {
      console.warn('Refresh message failed:', error.message);
    }
  }
}

function showStatusMessage(message, intent = 'info') {
  const statusEl = document.getElementById('status-message');
  if (!statusEl) {
    return;
  }

  // Set the role before the text, so that errors are announced at once.
  statusEl.setAttribute('role', intent === 'error' ? 'alert' : 'status');
  statusEl.setAttribute('aria-live', intent === 'error' ? 'assertive' : 'polite');
  statusEl.textContent = message;
  statusEl.classList.remove('success', 'error');

  if (intent === 'success') {
    statusEl.classList.add('success');
  } else if (intent === 'error') {
    statusEl.classList.add('error');
  }

  clearTimeout(showStatusMessage.timer);
  if (intent === 'success') {
    showStatusMessage.timer = setTimeout(() => {
      statusEl.textContent = '';
      statusEl.classList.remove('success', 'error');
    }, 2500);
  }
}

const showRecommendationsPanel = (shown) => document.getElementById('recommendations-panel')?.classList.toggle('hidden', shown === false);

async function loadRecommendations() {
  try {
    const stats = await chrome.storage.local.get(['stats', 'formatUsage', 'detectionAccuracy']);
    const recommendations = generateRecommendations(stats);
    displayRecommendations(recommendations);
  } catch (error) {
    console.error('Failed to load recommendations:', error);
  }
}

function generateRecommendations(stats) {
  const recommendations = [];

  // Get format usage data
  const formatUsage = stats.formatUsage || {};
  const totalFiles = stats.stats?.totalFiles || 0;

  // Recommendation 1: Most used format
  const formats = Object.entries(formatUsage);
  if (formats.length > 0 && totalFiles > 0) {
    const mostUsed = formats.sort((a, b) => b[1] - a[1])[0];
    // A share of what this counter has seen; the file total can be reset or older.
    const counted = formats.reduce((sum, [, count]) => sum + count, 0);
    recommendations.push({
      icon: '📊',
      title: t('recommendations_mostUsedFormat', [formatLabel(mostUsed[0])]),
      description: t('recommendations_mostUsedCount', [String(mostUsed[1]), String(Math.round((mostUsed[1] / counted) * 100))])
    });
  } else {
    recommendations.push({
      icon: '🎯',
      title: t('recommendations_smartDetectionEnabled'),
      description: t('contextMenu_autoDesc')
    });
  }

  // Recommendation 2: how often FlashDoc chose the format. A count, no rating.
  const chosen = stats.detectionAccuracy?.total || 0;

  if (chosen > 0) {
    recommendations.push({
      icon: '🎯',
      title: t('recommendations_autoChosen', [String(chosen)]),
      description: t('recommendations_autoChosenDesc')
    });
  } else {
    recommendations.push({
      icon: '💡',
      title: t('recommendations_newFeatures'),
      description: t('recommendations_newFeaturesDesc')
    });
  }

  // Recommendation 3: Suggested formats based on usage
  const supportedFormats = ['ts', 'tsx', 'xml', 'sql', 'sh', 'bash', 'css'];
  const unusedFormats = supportedFormats.filter(fmt => !formatUsage[fmt]);

  if (unusedFormats.length > 0 && totalFiles > 10) {
    const formatList = unusedFormats.slice(0, 3).map((format) => formatLabel(format)).join(', ');
    recommendations.push({
      icon: '🆕',
      title: t('recommendations_tryNewFormats'),
      description: t('recommendations_exploreFormats', [formatList])
    });
  } else {
    recommendations.push({
      icon: '⚡',
      title: t('recommendations_filesSaved', [String(totalFiles)]),
      description: t('recommendations_keepSaving')
    });
  }

  return recommendations;
}

function displayRecommendations(recommendations) {
  const listEl = document.getElementById('recommendations-list');
  if (!listEl) return;

  listEl.innerHTML = '';

  recommendations.forEach(rec => {
    const item = document.createElement('div');
    item.className = 'recommendation-item';
    item.innerHTML = `
      <span class="rec-icon" aria-hidden="true">${rec.icon}</span>
      <div class="rec-content">
        <strong>${escapeHtmlForPatterns(rec.title)}</strong>
        <p>${escapeHtmlForPatterns(rec.description)}</p>
      </div>
    `;
    listEl.appendChild(item);
  });
}

function renderContextMenuFormatOptions(selectedFormats = []) {
  const container = document.getElementById('context-menu-formats');
  if (!container) return;

  container.innerHTML = '';
  CONTEXT_MENU_OPTIONS.forEach(option => {
    const label = document.createElement('label');
    label.className = 'format-option';

    const input = document.createElement('input');
    input.type = 'checkbox';
    input.name = 'contextMenuFormats';
    input.value = option.id;
    input.checked = selectedFormats.includes(option.id);

    const icon = document.createElement('div');
    icon.className = 'format-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = option.emoji;

    const copy = document.createElement('div');
    copy.className = 'format-copy';
    const messageKey = `contextMenu_${option.id.replace(/-/g, '_')}`;
    const title = document.createElement('strong');
    title.textContent = t(`${messageKey}Label`);
    const description = document.createElement('span');
    description.textContent = t(`${messageKey}Desc`);
    copy.appendChild(title);
    copy.appendChild(description);

    label.appendChild(input);
    label.appendChild(icon);
    label.appendChild(copy);
    container.appendChild(label);
  });
}

// Only what the menu shows can be the favourite. If it is not there, the entry
// that is first in the menu then takes its place (menuLayout in the worker).
function renderFavoriteOptions(wanted = document.getElementById('favoriteAction').value) {
  const select = document.getElementById('favoriteAction');
  const ticked = getSelectedContextMenuFormats(document).filter((id) => !['expand', 'ai-context'].includes(id) // these ask first
    && (id !== 'copy-source' || document.getElementById('sourcePolicy').value !== 'never'));
  select.replaceChildren(...CONTEXT_MENU_OPTIONS.filter(({ id }) => ticked.includes(id)).map(({ id }) => {
    const label = t(`contextMenu_${id.replace(/-/g, '_')}Label`);
    return new Option(/^(auto|saveas|copy-)/.test(id) ? label : t('menu_saveAs', [label]), id);
  }));
  select.value = [wanted, 'md', 'copy-md', 'pdf'].find((id) => ticked.includes(id)) ?? select.options[0]?.value ?? '';
}

function setContextMenuFormatSelections(selectedFormats = []) {
  const checkboxes = document.querySelectorAll('input[name="contextMenuFormats"]');
  checkboxes.forEach(box => {
    box.checked = selectedFormats.includes(box.value);
  });
}

function getSelectedContextMenuFormats(form) {
  return Array.from(form.querySelectorAll('input[name="contextMenuFormats"]'))
    .filter(input => input.checked)
    .map(input => input.value);
}

// Prefix Shortcuts Management Functions

function renderShortcutList(shortcuts = []) {
  const container = document.getElementById('shortcut-list');
  if (!container) return;

  container.innerHTML = '';

  if (shortcuts.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <span class="empty-icon" aria-hidden="true">⚡</span>
        <p>${escapeHtmlForPatterns(t('shortcuts_emptyState'))}</p>
      </div>
    `;
    updateShortcutCount(0);
    return;
  }

  const formatEmojis = {
    txt: '📄', md: '📝', docx: '📜', pdf: '📕', json: '🧩', 'json-document': '🧩',
    js: '🟡', ts: '🔵', py: '🐍', html: '🌐', 'html-document': '🌐', css: '🎨',
    yaml: '🧾', sql: '📑', sh: '⚙️'
  };

  shortcuts.forEach((shortcut) => {
    const item = document.createElement('div');
    item.className = 'shortcut-item';
    const emoji = formatEmojis[shortcut.format] || '📄';

    const fileName = `${shortcut.name}_save.${FlashDocNames.extensionOf(shortcut.format)}${shortcut.source ? ` + ${t('exportSource')}` : ''}`;

    item.innerHTML = `
      <span class="shortcut-emoji" aria-hidden="true">${emoji}</span>
      <span class="shortcut-label">${escapeHtmlForPatterns(fileName)}</span>
      <button type="button" class="shortcut-delete">✕</button>
    `;

    const deleteBtn = item.querySelector('.shortcut-delete');
    deleteBtn.title = t('shortcuts_deleteBtn');
    deleteBtn.setAttribute('aria-label', t('options_shortcutDeleteLabel', [fileName]));
    deleteBtn.addEventListener('click', () => {
      deleteShortcut(shortcut.id);
    });

    container.appendChild(item);
  });

  updateShortcutCount(shortcuts.length);
}

function updateShortcutCount(count) {
  const countEl = document.getElementById('shortcut-count');
  if (countEl) {
    countEl.textContent = t('shortcuts_shortcutCount', [String(count), String(MAX_SHORTCUTS)]);
    countEl.classList.toggle('at-limit', count >= MAX_SHORTCUTS);
  }

  const addBtn = document.getElementById('add-shortcut');
  const nameInput = document.getElementById('new-shortcut-name');
  const formatSelect = document.getElementById('new-shortcut-format');

  if (addBtn) addBtn.disabled = count >= MAX_SHORTCUTS;
  if (nameInput) nameInput.disabled = count >= MAX_SHORTCUTS;
  if (formatSelect) formatSelect.disabled = count >= MAX_SHORTCUTS;
}

async function addShortcut() {
  const nameInput = document.getElementById('new-shortcut-name');
  const formatSelect = document.getElementById('new-shortcut-format');

  if (!nameInput || !formatSelect) return;

  const name = nameInput.value.trim().replace(/[^\p{L}\p{M}\p{N}_-]/gu, '');
  const format = formatSelect.value;
  const sourceBox = document.getElementById('new-shortcut-source');
  const withSource = Boolean(sourceBox?.checked);

  if (!name) {
    showStatusMessage(t('shortcuts_errorNoName'), 'error');
    nameInput.focus();
    return;
  }

  const settings = await chrome.storage.sync.get(['categoryShortcuts']);
  const shortcuts = settings.categoryShortcuts || [];

  if (shortcuts.length >= MAX_SHORTCUTS) {
    showStatusMessage(t('shortcuts_errorMaxReached', [String(MAX_SHORTCUTS)]), 'error');
    return;
  }

  // Check for duplicates
  const isDuplicate = shortcuts.some(s =>
    s.name.toLowerCase() === name.toLowerCase() && s.format === format && Boolean(s.source) === withSource
  );

  if (isDuplicate) {
    showStatusMessage(t('shortcuts_errorDuplicate'), 'error');
    return;
  }

  const newShortcut = {
    id: `shortcut_${Date.now()}`,
    name: name,
    format: format,
    ...(withSource ? { source: true } : {})
  };

  shortcuts.push(newShortcut);
  await chrome.storage.sync.set({ categoryShortcuts: shortcuts });

  // Clear input fields
  nameInput.value = '';
  if (sourceBox) sourceBox.checked = false;

  renderShortcutList(shortcuts);
  await refreshBackgroundSettings();
  notifyContentScripts();
  const sourceOff = withSource && ((await chrome.storage.sync.get('sourcePolicy')).sourcePolicy || 'never') === 'never';
  showStatusMessage(`✓ ${t('shortcuts_addedSuccess', [name, format.replace('-document', '')])}${sourceOff ? ' ' + t('shortcuts_sourceOff') : ''}`, sourceOff ? 'info' : 'success');
}

async function deleteShortcut(shortcutId) {
  const settings = await chrome.storage.sync.get(['categoryShortcuts']);
  const shortcuts = (settings.categoryShortcuts || []).filter(s => s.id !== shortcutId);
  await chrome.storage.sync.set({ categoryShortcuts: shortcuts });
  renderShortcutList(shortcuts);
  focusIfLost(document.querySelector('.shortcut-delete') || document.getElementById('new-shortcut-name'));
  await refreshBackgroundSettings();
  notifyContentScripts();
  showStatusMessage(t('shortcuts_deletedSuccess'), 'success');
}

// A list that is drawn again drops the focused button. Keyboard users continue at the given element.
function focusIfLost(target) {
  if (target && (!document.activeElement || document.activeElement === document.body)) {
    target.focus();
  }
}

function setupShortcutUI() {
  const addBtn = document.getElementById('add-shortcut');
  const nameInput = document.getElementById('new-shortcut-name');

  if (addBtn) {
    addBtn.addEventListener('click', addShortcut);
  }

  // Allow Enter key to add shortcut
  if (nameInput) {
    nameInput.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        addShortcut();
      }
    });
  }
}

async function loadShortcuts() {
  const settings = await chrome.storage.sync.get(['categoryShortcuts']);
  renderShortcutList(settings.categoryShortcuts || []);
}

// Privacy Mode Status Display

function updatePrivacyStatus(mode) {
  const statusEl = document.getElementById('privacy-status');
  const patternsSection = document.getElementById('privacy-patterns-section');
  if (!statusEl) return;

  // Migration: convert old boolean to new tri-state
  if (mode === true) mode = 'on';
  if (mode === false) mode = 'off';

  // Show/hide patterns section
  if (patternsSection) {
    patternsSection.classList.toggle('hidden', mode !== 'smart');
  }

  if (mode === 'on') {
    statusEl.innerHTML = `
      <div class="privacy-badge enabled">
        <span class="badge-icon" aria-hidden="true">🔒</span>
        <span class="badge-text">${escapeHtmlForPatterns(t('options_privacyStatusOn'))}</span>
      </div>
      <p class="privacy-note">${escapeHtmlForPatterns(t('options_privacyNoteActive'))}</p>
    `;
  } else if (mode === 'smart') {
    statusEl.innerHTML = `
      <div class="privacy-badge smart">
        <span class="badge-icon" aria-hidden="true">🧠</span>
        <span class="badge-text">${escapeHtmlForPatterns(t('options_privacyStatusSmart'))}</span>
      </div>
      <p class="privacy-note">${escapeHtmlForPatterns(t('options_privacyNoteSmart'))}</p>
    `;
  } else {
    statusEl.innerHTML = `
      <div class="privacy-badge disabled">
        <span class="badge-icon" aria-hidden="true">🌐</span>
        <span class="badge-text">${escapeHtmlForPatterns(t('options_privacyStatusOff'))}</span>
      </div>
      <p class="privacy-note">${escapeHtmlForPatterns(t('options_privacyNoteStandard'))}</p>
    `;
  }
}

// Live Filename Preview Functions

function setupFilenamePreview() {
  const inputs = ['folderPath', 'namingPattern', 'customPattern', 'organizeByType'];

  inputs.forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener('input', updateFilenamePreview);
      el.addEventListener('change', updateFilenamePreview);
    }
  });

  // Initial preview
  updateFilenamePreview();
}

// Same function as the download, so the preview cannot promise another name.
function updateFilenamePreview() {
  const container = document.getElementById('filename-preview');
  const value = (id) => document.getElementById(id)?.value || DEFAULT_SETTINGS[id];
  if (!container) return;

  const file = FlashDocNames.resolve({
    folderPath: value('folderPath').trim() || DEFAULT_SETTINGS.folderPath,
    namingPattern: value('namingPattern'),
    customPattern: value('customPattern').trim() || DEFAULT_SETTINGS.customPattern,
    organizeByType: document.getElementById('organizeByType').checked
  }, { format: 'md', heading: t('options_previewTitle'), text: t('options_previewTitle') });

  document.getElementById('preview-folder').textContent = file.folder;
  document.getElementById('preview-filename').textContent = file.name;
  document.getElementById('preview-ext').textContent = '.' + file.extension;

  container.classList.add('updating');
  setTimeout(() => container.classList.remove('updating'), 300);
}

// ============================================
// v3.2: Contextual Chip Slot Configuration
// ============================================

function setupSlotConfiguration() {
  const container = document.getElementById('slots-config');
  if (!container) return;

  // Initial render
  renderSlotDropdowns();

  // Listen for shortcut changes to update options
  chrome.storage.onChanged.addListener((changes) => {
    if (changes.categoryShortcuts || changes.floatingButtonSlots) {
      renderSlotDropdowns();
    }
  });
}

const FORMAT_EMOJIS = {
  txt: '📄', md: '📝', docx: '📜', pdf: '📕', json: '🧩', 'json-document': '🧩',
  js: '🟡', ts: '🔵', py: '🐍', html: '🌐', 'html-document': '🌐', css: '🎨',
  yaml: '🧾', sql: '📑', sh: '⚙️', xml: '📰', csv: '📊', saveas: '📁'
};

async function renderSlotDropdowns() {
  const container = document.getElementById('slots-config');
  if (!container) return;

  const stored = await chrome.storage.sync.get(['floatingButtonSlots', 'categoryShortcuts']);
  const shortcuts = stored.categoryShortcuts || [];
  const slots = normalizeSlots(stored.floatingButtonSlots, shortcuts);

  // The selects are drawn again after every change: keep the keyboard focus on the same slot.
  const focusedId = container.contains(document.activeElement) ? document.activeElement.id : '';
  container.innerHTML = '';

  for (let i = 0; i < MAX_SLOTS; i++) {
    const slot = slots[i];
    const slotEl = document.createElement('div');
    slotEl.className = 'slot-config-item';

    const select = document.createElement('select');
    select.id = `slot-${i}`;
    select.name = `slot-${i}`;
    select.className = 'slot-select-compact';
    select.title = t('options_slotLabel', [String(i + 1)]);
    select.setAttribute('aria-label', select.title);

    // Build options: Disabled, Formats, Shortcuts
    let optionsHtml = `<option value="disabled">⬜ ${escapeHtmlForPatterns(t('options_slotEmpty'))}</option>`;
    for (const fmt of VALID_FORMATS) {
      const selected = slot.type === 'format' && slot.format === fmt ? 'selected' : '';
      // The extension alone does not say which of the two HTML or JSON formats it is, or what "saveas" does.
      const name = /^(html|json|saveas|copy-)/.test(fmt) ? t(`contextMenu_${fmt.replace(/-/g, '_')}Label`) : `.${fmt}`;
      optionsHtml += `<option value="format:${fmt}" ${selected}>${FORMAT_EMOJIS[fmt] || '📄'} ${escapeHtmlForPatterns(name)}</option>`;
    }

    if (shortcuts.length > 0) {
      optionsHtml += `<optgroup label="${escapeHtmlForPatterns(t('shortcuts_sectionTitle'))}">`;
      for (const s of shortcuts) {
        const selected = slot.type === 'shortcut' && slot.shortcutId === s.id ? 'selected' : '';
        const emoji = FORMAT_EMOJIS[s.format] || '📄';
        optionsHtml += `<option value="shortcut:${escapeHtmlForPatterns(s.id)}" ${selected}>${emoji} ${escapeHtmlForPatterns(s.name)}</option>`;
      }
      optionsHtml += '</optgroup>';
    }

    select.innerHTML = optionsHtml;

    // Restore selection
    if (slot.type === 'format') {
      select.value = `format:${slot.format}`;
    } else if (slot.type === 'shortcut') {
      select.value = `shortcut:${slot.shortcutId}`;
    } else {
      select.value = 'disabled';
    }

    // Add warning indicator for invalid slots
    if (slot._warning) {
      select.classList.add('slot-warning');
      select.title = slot._warning === 'shortcut_deleted' ? t('options_slotWarningShortcut')
        : slot._warning === 'invalid_format' ? t('options_slotWarningFormat')
        : t('options_slotWarningInvalid');
    }

    select.addEventListener('change', () => {
      saveSlotConfiguration();
      updateSlotPreview();
    });

    slotEl.appendChild(select);
    container.appendChild(slotEl);
  }

  if (focusedId) focusIfLost(document.getElementById(focusedId));

  // Update the visual preview
  updateSlotPreview();
}

function updateSlotPreview() {
  const previewContainer = document.getElementById('preview-slot-buttons');
  if (!previewContainer) return;

  const previewSlots = previewContainer.querySelectorAll('.preview-slot');

  for (let i = 0; i < MAX_SLOTS; i++) {
    const select = document.getElementById(`slot-${i}`);
    const previewSlot = previewSlots[i];

    if (!select || !previewSlot) continue;

    const value = select.value;
    let emoji = '⬜';

    if (value.startsWith('format:')) {
      const fmt = value.replace('format:', '');
      emoji = FORMAT_EMOJIS[fmt] || '📄';
    } else if (value.startsWith('shortcut:')) {
      // Find shortcut emoji
      const option = select.querySelector(`option[value="${value}"]`);
      if (option) {
        emoji = option.textContent.split(' ')[0];
      }
    }

    previewSlot.textContent = emoji;
  }
}

async function saveSlotConfiguration() {
  const slots = [];
  const stored = await chrome.storage.sync.get(['categoryShortcuts']);
  const shortcuts = stored.categoryShortcuts || [];

  for (let i = 0; i < MAX_SLOTS; i++) {
    const select = document.getElementById(`slot-${i}`);
    if (!select) continue;

    const value = select.value;
    if (value === 'disabled') {
      slots.push({ type: 'disabled' });
    } else if (value.startsWith('format:')) {
      slots.push({ type: 'format', format: value.replace('format:', '') });
    } else if (value.startsWith('shortcut:')) {
      slots.push({ type: 'shortcut', shortcutId: value.replace('shortcut:', '') });
    } else {
      slots.push({ type: 'disabled' });
    }
  }

  const normalizedSlots = normalizeSlots(slots, shortcuts);
  await chrome.storage.sync.set({ floatingButtonSlots: normalizedSlots });
  await refreshBackgroundSettings();
  notifyContentScripts();
  showStatusMessage(t('options_slotsSaved'), 'success');
}

// ============================================
// v3.2: Preset Management
// ============================================

function setupPresetManagement() {
  const selector = document.getElementById('preset-selector');
  const applyBtn = document.getElementById('preset-apply');
  const saveBtn = document.getElementById('preset-save');
  const deleteBtn = document.getElementById('preset-delete');
  const newBtn = document.getElementById('preset-new');
  const exportBtn = document.getElementById('preset-export');
  const shareBtn = document.getElementById('preset-share');

  if (selector) {
    // Don't auto-apply on selection - wait for Apply button
    selector.addEventListener('change', updatePresetButtonStates);
    renderPresetSelector();
  }

  if (applyBtn) {
    applyBtn.addEventListener('click', applySelectedPreset);
  }

  if (saveBtn) {
    saveBtn.addEventListener('click', saveCurrentPreset);
  }

  if (deleteBtn) {
    deleteBtn.addEventListener('click', deleteCurrentPreset);
  }

  if (newBtn) {
    newBtn.addEventListener('click', createNewPreset);
  }

  // Import/Export/Share buttons
  if (exportBtn) {
    exportBtn.addEventListener('click', exportSelectedPreset);
  }
  
  if (shareBtn) {
    shareBtn.addEventListener('click', shareSelectedPreset);
  }

  setupPresetDialogs();

  // Initial button state
  updatePresetButtonStates();
}

async function renderPresetSelector() {
  const selector = document.getElementById('preset-selector');
  const countEl = document.getElementById('preset-count');
  const activeNameEl = document.getElementById('active-preset-name');
  const activeIndicator = document.getElementById('active-preset-indicator');
  if (!selector) return;

  const stored = await chrome.storage.sync.get(['floatingButtonPresets', 'activeFloatingButtonPresetId', 'categoryShortcuts']);
  const shortcuts = stored.categoryShortcuts || [];
  const presets = normalizePresets(stored.floatingButtonPresets, shortcuts);
  const activeId = stored.activeFloatingButtonPresetId;

  selector.innerHTML = `<option value="">${escapeHtmlForPatterns(t('slots_selectPreset'))}</option>`;

  let activePresetName = null;
  presets.forEach(preset => {
    const option = document.createElement('option');
    option.value = preset.id;
    option.textContent = preset.name;
    // Don't auto-select the active preset in dropdown
    selector.appendChild(option);

    if (preset.id === activeId) {
      activePresetName = preset.name;
    }
  });

  // Update active preset indicator
  if (activeNameEl) {
    activeNameEl.textContent = activePresetName || t('slots_noneActive');
    activeNameEl.classList.toggle('has-active', !!activePresetName);
  }
  if (activeIndicator) {
    activeIndicator.classList.toggle('active', !!activePresetName);
  }

  if (countEl) {
    countEl.textContent = t('slots_presetCount', [String(presets.length), String(MAX_PRESETS)]);
    countEl.classList.toggle('at-limit', presets.length >= MAX_PRESETS);
  }

  // Disable new button if at limit
  const newBtn = document.getElementById('preset-new');
  if (newBtn) {
    newBtn.disabled = presets.length >= MAX_PRESETS;
  }

  updatePresetButtonStates();
}

// Export, import and share of presets (025cd6d; the functions were lost in a merge).
async function selectedPreset() {
  const id = document.getElementById('preset-selector')?.value;
  if (!id) {
    showStatusMessage(t('options_presetChooseFirst'), 'error');
    return null;
  }
  const { floatingButtonPresets } = await chrome.storage.sync.get(['floatingButtonPresets']);
  const preset = (floatingButtonPresets || []).find((p) => p && p.id === id);
  if (!preset) showStatusMessage(t('options_presetNotFound'), 'error');
  return preset || null;
}

function showExportModal(text) {
  const textarea = document.getElementById('export-textarea');
  textarea.value = text;
  document.getElementById('export-modal').showModal();
  textarea.select();
}

async function exportSelectedPreset() {
  const preset = await selectedPreset();
  if (preset) showExportModal(JSON.stringify({ version: '3.2', exportedAt: new Date().toISOString(), name: preset.name, slots: preset.slots }, null, 2));
}

async function copyPresetText(text) {
  try {
    await navigator.clipboard.writeText(text);
    showStatusMessage(t('options_presetCopied'), 'success');
    return true;
  } catch {
    showStatusMessage(t('options_presetCopyError'), 'error');
    return false;
  }
}

async function shareSelectedPreset() {
  const preset = await selectedPreset();
  if (!preset) return;
  const bytes = new TextEncoder().encode(JSON.stringify({ v: '3.2', n: preset.name, s: preset.slots }));
  const text = 'FlashDocPreset:' + btoa(String.fromCharCode(...bytes));
  if (!(await copyPresetText(text))) showExportModal(text);
}

// Accepts the exported JSON and the short form made by "Share".
function parsePreset(text) {
  try {
    const prefix = 'FlashDocPreset:';
    const data = text.startsWith(prefix)
      ? JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(text.slice(prefix.length)), (c) => c.charCodeAt(0))))
      : JSON.parse(text);
    const preset = { name: data.name ?? data.n, slots: data.slots ?? data.s };
    const isSlot = (slot) => (slot?.type === 'format' && VALID_FORMATS.includes(slot.format)) || (slot?.type === 'shortcut' && typeof slot.shortcutId === 'string') || slot?.type === 'disabled';
    return typeof preset.name === 'string' && preset.name.trim() && Array.isArray(preset.slots) && preset.slots.length === MAX_SLOTS && preset.slots.every(isSlot) ? preset : null;
  } catch {
    return null;
  }
}

async function importPreset(text) {
  // The page behind the open dialog is out of reach, also for screen readers.
  const refuse = (message) => { document.getElementById('import-error').textContent = message; return false; };
  const data = parsePreset(text);
  if (!data) return refuse(t('options_presetImportInvalid'));
  const stored = await chrome.storage.sync.get(['floatingButtonPresets', 'categoryShortcuts']);
  const presets = stored.floatingButtonPresets || [];
  if (presets.length >= MAX_PRESETS) return refuse(t('options_presetMaxReached', [String(MAX_PRESETS)]));
  const preset = normalizePreset({ ...data, name: data.name.trim(), id: `preset_${Date.now()}` }, stored.categoryShortcuts || []);
  await chrome.storage.sync.set({ floatingButtonPresets: [...presets, preset] });
  await renderPresetSelector();
  document.getElementById('preset-selector').value = preset.id;
  updatePresetButtonStates();
  const empty = preset.slots.findIndex((slot) => slot._warning);
  if (empty < 0) showStatusMessage(t('options_presetImported', [preset.name]), 'success');
  else showStatusMessage(t('options_presetSlotEmpty', [preset.name, String(empty + 1)]), 'info');
  return true;
}

function setupPresetDialogs() {
  const importModal = document.getElementById('import-modal');
  const exportModal = document.getElementById('export-modal');
  const importText = document.getElementById('import-textarea');
  document.getElementById('preset-import').addEventListener('click', () => {
    importText.value = '';
    document.getElementById('import-error').textContent = '';
    importModal.showModal();
    importText.focus();
  });
  document.getElementById('import-cancel').addEventListener('click', () => importModal.close());
  document.getElementById('import-confirm').addEventListener('click', async () => {
    if (await importPreset(importText.value.trim())) importModal.close();
  });
  document.getElementById('export-close').addEventListener('click', () => exportModal.close());
  document.getElementById('export-copy').addEventListener('click', () => copyPresetText(document.getElementById('export-textarea').value));
}

function updatePresetButtonStates() {
  const selector = document.getElementById('preset-selector');
  const applyBtn = document.getElementById('preset-apply');
  const saveBtn = document.getElementById('preset-save');
  const deleteBtn = document.getElementById('preset-delete');
  const exportBtn = document.getElementById('preset-export');
  const shareBtn = document.getElementById('preset-share');

  const hasSelection = selector && selector.value;

  if (applyBtn) applyBtn.disabled = !hasSelection;
  if (saveBtn) saveBtn.disabled = !hasSelection;
  if (deleteBtn) deleteBtn.disabled = !hasSelection;
  if (exportBtn) exportBtn.disabled = !hasSelection;
  if (shareBtn) shareBtn.disabled = !hasSelection;
}

async function applySelectedPreset() {
  const selector = document.getElementById('preset-selector');
  if (!selector || !selector.value) {
    showStatusMessage(t('options_presetChooseFirst'), 'error');
    return;
  }

  try {
    const presetId = selector.value;
    const stored = await chrome.storage.sync.get(['floatingButtonPresets', 'categoryShortcuts']);
    const shortcuts = stored.categoryShortcuts || [];
    const presets = stored.floatingButtonPresets || [];

    // Find preset directly (without over-normalizing)
    const preset = presets.find(p => p && p.id === presetId);

    if (preset) {
      // Normalize slots before applying
      const normalizedSlots = normalizeSlots(preset.slots, shortcuts);

      await chrome.storage.sync.set({
        floatingButtonSlots: normalizedSlots,
        activeFloatingButtonPresetId: presetId
      });

      await renderSlotDropdowns();
      await renderPresetSelector();
      await refreshBackgroundSettings();
      notifyContentScripts();
      showStatusMessage(t('options_presetActivated', [String(preset.name)]), 'success');

      // Reset selector to show placeholder
      selector.value = '';
      updatePresetButtonStates();
    } else {
      console.error('[FlashDoc] Preset not found');
      showStatusMessage(t('options_presetNotFound'), 'error');
    }
  } catch (error) {
    console.error('[FlashDoc] Apply preset error:', error);
    showStatusMessage(t('options_presetApplyError'), 'error');
  }
}

async function deactivatePreset() {
  await chrome.storage.sync.set({ activeFloatingButtonPresetId: null });
  renderPresetSelector();
  await refreshBackgroundSettings();
  notifyContentScripts();
  showStatusMessage(t('options_presetDeactivated'), 'success');
}

async function saveCurrentPreset() {
  const selector = document.getElementById('preset-selector');
  if (!selector || !selector.value) {
    showStatusMessage(t('options_presetSaveChoose'), 'error');
    return;
  }

  try {
    const presetId = selector.value;
    const stored = await chrome.storage.sync.get(['floatingButtonPresets', 'floatingButtonSlots', 'categoryShortcuts']);
    const shortcuts = stored.categoryShortcuts || [];
    const presets = stored.floatingButtonPresets || [];
    const currentSlots = normalizeSlots(stored.floatingButtonSlots, shortcuts);

    const presetIndex = presets.findIndex(p => p && p.id === presetId);
    if (presetIndex === -1) {
      console.error('[FlashDoc] Save preset not found');
      showStatusMessage(t('options_presetNotFound'), 'error');
      return;
    }

    // Confirm overwrite
    const presetName = presets[presetIndex].name;
    if (!confirm(t('options_presetSaveConfirm', [String(presetName)]))) {
      return;
    }

    // Update preset in place
    presets[presetIndex] = {
      ...presets[presetIndex],
      slots: currentSlots,
      updatedAt: Date.now()
    };

    await chrome.storage.sync.set({ floatingButtonPresets: presets });
    showStatusMessage(t('options_presetSaved', [String(presetName)]), 'success');

    // Reset selector
    selector.value = '';
    updatePresetButtonStates();
  } catch (error) {
    console.error('[FlashDoc] Save preset error:', error);
    showStatusMessage(t('options_presetSaveError'), 'error');
  }
}

async function deleteCurrentPreset() {
  const selector = document.getElementById('preset-selector');
  if (!selector || !selector.value) {
    showStatusMessage(t('options_presetDeleteChoose'), 'error');
    return;
  }

  try {
    const presetId = selector.value;
    const stored = await chrome.storage.sync.get(['floatingButtonPresets', 'activeFloatingButtonPresetId']);
    let presets = stored.floatingButtonPresets || [];

    const preset = presets.find(p => p && p.id === presetId);
    if (!preset) {
      showStatusMessage(t('options_presetNotFound'), 'error');
      return;
    }

    // Confirm deletion
    if (!confirm(t('options_presetDeleteConfirm', [String(preset.name)]))) {
      return;
    }

    presets = presets.filter(p => p && p.id !== presetId);

    const updates = { floatingButtonPresets: presets };
    if (stored.activeFloatingButtonPresetId === presetId) {
      updates.activeFloatingButtonPresetId = null;
    }

    await chrome.storage.sync.set(updates);
    await renderPresetSelector();
    showStatusMessage(t('options_presetDeleted', [String(preset.name)]), 'success');

    // Reset selector
    selector.value = '';
    updatePresetButtonStates();
  } catch (error) {
    console.error('[FlashDoc] Delete preset error:', error);
    showStatusMessage(t('options_presetDeleteError'), 'error');
  }
}

async function createNewPreset() {
  try {
    const stored = await chrome.storage.sync.get(['floatingButtonPresets', 'floatingButtonSlots', 'categoryShortcuts']);
    const shortcuts = stored.categoryShortcuts || [];
    const existingPresets = stored.floatingButtonPresets || [];

    // Don't normalize here - preserve raw data
    if (existingPresets.length >= MAX_PRESETS) {
      showStatusMessage(t('options_presetMaxReached', [String(MAX_PRESETS)]), 'error');
      return;
    }

    const name = prompt(t('options_presetNamePrompt'), t('options_presetDefaultName', [String(existingPresets.length + 1)]));
    if (!name || !name.trim()) return;

    const currentSlots = normalizeSlots(stored.floatingButtonSlots, shortcuts);

    const newPreset = {
      id: `preset_${Date.now()}`,
      name: name.trim().substring(0, 30),
      slots: currentSlots,
      createdAt: Date.now()
    };

    // Add to existing presets (don't normalize - preserve original data)
    const updatedPresets = [...existingPresets, newPreset];

    await chrome.storage.sync.set({
      floatingButtonPresets: updatedPresets,
      floatingButtonSlots: currentSlots, // Also set current slots
      activeFloatingButtonPresetId: newPreset.id
    });

    await renderPresetSelector();
    await renderSlotDropdowns();
    await refreshBackgroundSettings();
    notifyContentScripts();
    showStatusMessage(t('options_presetCreated', [newPreset.name]), 'success');
  } catch (error) {
    console.error('[FlashDoc] Create preset error:', error);
    showStatusMessage(t('options_presetCreateError'), 'error');
  }
}

// ============================================
// Privacy URL Pattern Manager
// ============================================

const MAX_PATTERNS = 20;

function setupPrivacyPatterns() {
  const addBtn = document.getElementById('add-pattern-btn');
  const input = document.getElementById('new-pattern-input');

  if (addBtn) {
    addBtn.addEventListener('click', addPrivacyPattern);
  }
  if (input) {
    input.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        addPrivacyPattern();
      }
    });
  }

  // Preset buttons
  document.querySelectorAll('.pattern-preset').forEach(btn => {
    btn.addEventListener('click', () => {
      const pattern = btn.dataset.pattern;
      if (pattern) {
        addPrivacyPatternValue(pattern);
      }
    });
  });

  // URL test feature
  const testBtn = document.getElementById('test-url-btn');
  const testInput = document.getElementById('test-url-input');
  if (testBtn) {
    testBtn.addEventListener('click', testUrlAgainstPatterns);
  }
  if (testInput) {
    testInput.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        testUrlAgainstPatterns();
      }
    });
  }

  // Initial load
  loadPrivacyPatterns();
}

async function loadPrivacyPatterns() {
  const stored = await chrome.storage.sync.get(['privacyPatterns']);
  const patterns = stored.privacyPatterns || [];
  renderPatternList(patterns);
}

function renderPatternList(patterns) {
  const container = document.getElementById('pattern-list');
  const countEl = document.getElementById('pattern-count');
  if (!container) return;

  container.innerHTML = '';

  if (patterns.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <span class="empty-icon" aria-hidden="true">🔒</span>
        <p>${escapeHtmlForPatterns(t('options_patternsEmpty'))}</p>
      </div>
    `;
    if (countEl) countEl.textContent = t('options_patternCount', ['0', String(MAX_PATTERNS)]);
    updatePatternInputState(0);
    return;
  }

  patterns.forEach((pattern, index) => {
    const item = document.createElement('div');
    item.className = 'pattern-item';
    item.innerHTML = `
      <span class="pattern-icon" aria-hidden="true">🔒</span>
      <code class="pattern-value">${escapeHtmlForPatterns(pattern)}</code>
      <button type="button" class="pattern-delete" data-index="${index}">✕</button>
    `;
    const deleteBtn = item.querySelector('.pattern-delete');
    deleteBtn.title = t('shortcuts_deleteBtn');
    deleteBtn.setAttribute('aria-label', t('options_patternDeleteLabel', [pattern]));
    deleteBtn.addEventListener('click', () => {
      deletePrivacyPattern(index);
    });
    container.appendChild(item);
  });

  if (countEl) {
    countEl.textContent = t('options_patternCount', [String(patterns.length), String(MAX_PATTERNS)]);
    countEl.classList.toggle('at-limit', patterns.length >= MAX_PATTERNS);
  }
  updatePatternInputState(patterns.length);
}

function escapeHtmlForPatterns(str) {
  return String(str).replace(/[&<>"']/g, (ch) => {
    const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    return map[ch] || ch;
  });
}

function updatePatternInputState(count) {
  const input = document.getElementById('new-pattern-input');
  const addBtn = document.getElementById('add-pattern-btn');
  const atLimit = count >= MAX_PATTERNS;
  if (input) input.disabled = atLimit;
  if (addBtn) addBtn.disabled = atLimit;
}

/**
 * Validate a URL pattern has correct wildcard syntax
 * Valid examples: *://*.bank.com/*, *://mail.google.com/*, https://internal.corp/*
 * @param {string} pattern
 * @returns {{valid: boolean, reason?: string}}
 */
function validateUrlPattern(pattern) {
  if (!pattern || typeof pattern !== 'string') {
    return { valid: false, reason: t('options_patternErrorEmpty') };
  }
  if (pattern.length > 200) {
    return { valid: false, reason: t('options_patternErrorTooLong', ['200']) };
  }
  // Must contain at least a protocol-like prefix or wildcard
  if (!/^(\*|https?):\/\//.test(pattern) && !pattern.startsWith('*://')) {
    return { valid: false, reason: t('options_patternErrorProtocol') };
  }
  // Must have a hostname part after ://
  const afterProtocol = pattern.replace(/^(\*|https?):\/\//, '');
  if (!afterProtocol || afterProtocol === '*') {
    return { valid: false, reason: t('options_patternErrorHost') };
  }
  // Reject patterns that would match everything (just *://*/*)
  if (/^\*:\/\/\*\/\*$/.test(pattern)) {
    return { valid: false, reason: t('options_patternErrorTooBroad') };
  }
  return { valid: true };
}

async function addPrivacyPattern() {
  const input = document.getElementById('new-pattern-input');
  if (!input) return;

  const value = input.value.trim();
  if (!value) {
    showStatusMessage(t('options_patternErrorEmpty'), 'error');
    input.focus();
    return;
  }

  const validation = validateUrlPattern(value);
  if (!validation.valid) {
    showStatusMessage(validation.reason, 'error');
    input.focus();
    return;
  }

  await addPrivacyPatternValue(value);
  input.value = '';
  input.focus();
}

async function addPrivacyPatternValue(pattern) {
  const stored = await chrome.storage.sync.get(['privacyPatterns']);
  const patterns = stored.privacyPatterns || [];

  if (patterns.length >= MAX_PATTERNS) {
    showStatusMessage(t('options_patternMaxReached', [String(MAX_PATTERNS)]), 'error');
    return;
  }

  // Check for duplicates
  if (patterns.includes(pattern)) {
    showStatusMessage(t('options_patternDuplicate'), 'error');
    return;
  }

  patterns.push(pattern);
  await chrome.storage.sync.set({ privacyPatterns: patterns });
  renderPatternList(patterns);
  await refreshBackgroundSettings();
  notifyContentScripts();
  showStatusMessage(t('options_patternAdded', [pattern]), 'success');
}

async function deletePrivacyPattern(index) {
  const stored = await chrome.storage.sync.get(['privacyPatterns']);
  const patterns = stored.privacyPatterns || [];

  if (index < 0 || index >= patterns.length) return;

  const removed = patterns.splice(index, 1)[0];
  await chrome.storage.sync.set({ privacyPatterns: patterns });
  renderPatternList(patterns);
  focusIfLost(document.querySelector('.pattern-delete') || document.getElementById('new-pattern-input'));
  await refreshBackgroundSettings();
  notifyContentScripts();
  showStatusMessage(t('options_patternRemoved', [removed]), 'success');
}

/**
 * Match a URL against a wildcard pattern (same logic as service-worker.js)
 * @param {string} pattern - Glob-style pattern (e.g. *://*.bank.com/*)
 * @param {string} url - URL to test
 * @returns {boolean}
 */
function matchUrlPattern(pattern, url) {
  if (!pattern || !url) return false;
  const escaped = pattern
    .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*')
    .replace('://.*\\.', '://(?:.*\\.)?'); // same rule as in service-worker.js
  try {
    return new RegExp('^' + escaped + '$', 'i').test(url);
  } catch (e) {
    return false;
  }
}

async function testUrlAgainstPatterns() {
  const input = document.getElementById('test-url-input');
  const resultEl = document.getElementById('pattern-test-result');
  if (!input || !resultEl) return;

  const url = input.value.trim();
  if (!url) {
    resultEl.classList.add('hidden');
    return;
  }

  const stored = await chrome.storage.sync.get(['privacyPatterns']);
  const patterns = stored.privacyPatterns || [];

  const matchingPattern = patterns.find(p => matchUrlPattern(p, url));

  resultEl.classList.remove('hidden');
  if (matchingPattern) {
    resultEl.className = 'pattern-test-result test-blocked';
    resultEl.innerHTML = `<span class="test-icon" aria-hidden="true">🔒</span> <strong>${escapeHtmlForPatterns(t('options_patternResultBlocked'))}</strong> — ${escapeHtmlForPatterns(t('options_patternResultBlockedBy'))} <code>${escapeHtmlForPatterns(matchingPattern)}</code>`;
  } else {
    resultEl.className = 'pattern-test-result test-allowed';
    resultEl.innerHTML = `<span class="test-icon" aria-hidden="true">✅</span> <strong>${escapeHtmlForPatterns(t('options_patternResultAllowed'))}</strong> — ${escapeHtmlForPatterns(t('options_patternResultNoMatch'))}`;
  }
}

// Notify all content scripts to update their floating button with new shortcuts
async function notifyContentScripts() {
  try {
    const tabs = await chrome.tabs.query({});
    for (const tab of tabs) {
      if (tab.id) {
        try {
          await chrome.tabs.sendMessage(tab.id, { action: 'updateSettings' });
        } catch (e) {
          // Tab might not have content script loaded (e.g., chrome:// pages)
        }
      }
    }
  } catch (error) {
    console.warn('Could not notify content scripts:', error);
  }
}

// ============================================
// Sync Manager UI Functions
// ============================================

function setupSyncUI() {
  SyncManager.ready.then(() => updateSyncStatusDisplay(SyncManager.getStatus()));
  
  // Populate privacy keys
  populatePrivacyKeys();
  
  // Setup button handlers
  const forceSyncBtn = document.getElementById('force-sync-btn');
  const exportSyncBtn = document.getElementById('export-sync-btn');
  const importSyncBtn = document.getElementById('import-sync-btn');
  
  if (forceSyncBtn) {
    forceSyncBtn.addEventListener('click', handleForceSync);
  }
  
  if (exportSyncBtn) {
    exportSyncBtn.addEventListener('click', handleExportSync);
  }
  
  if (importSyncBtn) {
    importSyncBtn.addEventListener('click', handleImportSync);
  }
  
  // Listen for sync events
  window.addEventListener('flashdoc-sync', (e) => {
    const { event, status } = e.detail;
    if (event === 'status' || event === 'sync') {
      updateSyncStatusDisplay(SyncManager.getStatus());
    }
  });
}

function updateSyncStatusDisplay(status) {
  const syncBadge = document.getElementById('sync-badge');
  const syncLabel = document.getElementById('sync-label');
  const syncTime = document.getElementById('sync-time');
  
  if (!syncBadge || !syncLabel || !syncTime) return;
  
  // Determine status class
  let statusClass = 'synced';
  let statusText = t('options_syncSynced');
  
  if (status.isSyncing) {
    statusClass = 'syncing';
    statusText = t('options_syncSyncing');
  } else if (status.error) {
    statusClass = status.error === 'offline' ? 'offline' : 'error';
    statusText = status.error === 'offline' 
      ? t('options_syncOffline')
      : t('popup_syncError');
  }
  
  syncBadge.className = 'sync-badge ' + statusClass;
  syncLabel.textContent = statusText;
  
  // Update time
  if (status.lastSyncFormatted && status.lastSyncFormatted !== 'Nie') {
    syncTime.textContent = status.lastSyncFormatted;
  } else {
    syncTime.textContent = t('options_syncNever');
  }
}

// Names of the stored settings as the user knows them from this page.
const SETTING_NAME_KEYS = {
  folderPath: 'options_folderPathLabel',
  namingPattern: 'options_namingPatternLabel',
  customPattern: 'options_customPatternLabel',
  sourcePolicy: 'options_sourcePolicyLabel',
  sourceInCode: 'options_sourceInCodeLabel',
  organizeByType: 'options_organizeByTypeLabel',
  showNotifications: 'options_notificationsLabel',
  playSound: 'options_soundLabel',
  autoDetectType: 'options_autoDetectLabel',
  enableContextMenu: 'options_contextMenuLabel',
  showFloatingButton: 'options_floatingButtonLabel',
  showCornerBall: 'options_cornerBallLabel',
  buttonPosition: 'options_buttonPositionLabel',
  autoHideButton: 'options_autoHideLabel',
  selectionThreshold: 'options_selectionThresholdLabel',
  enableSmartDetection: 'options_highlightLabel',
  trackFormatUsage: 'options_trackFormatUsageLabel',
  trackDetectionAccuracy: 'options_trackAccuracyLabel',
  showFormatRecommendations: 'options_recommendationsLabel',
  contextMenuFormats: 'options_contextMenuSection',
  favoriteAction: 'options_favoriteLabel',
  categoryShortcuts: 'shortcuts_sectionTitle',
  privacyMode: 'options_privacyModeName',
  privacyPatterns: 'options_patternsTitle',
  floatingButtonSlots: 'slots_sectionTitle',
  floatingButtonPresets: 'slots_presetSection',
  activeFloatingButtonPresetId: 'options_settingActivePreset',
  stats: 'options_settingStats',
  formatUsage: 'options_settingFormatUsage',
  detectionAccuracy: 'options_settingDetectionAccuracy',
  lastSyncTimestamp: 'options_settingLastSync',
  syncConflictLog: 'options_settingConflictLog'
};

function settingName(key) {
  return SETTING_NAME_KEYS[key] ? t(SETTING_NAME_KEYS[key]) : key;
}

function populatePrivacyKeys() {
  const privacyInfo = SyncManager.getPrivacyInfo();
  
  const syncedKeysList = document.getElementById('synced-keys-list');
  const localKeysList = document.getElementById('local-keys-list');
  
  if (syncedKeysList) {
    syncedKeysList.innerHTML = privacyInfo.synced.keys
      .map(key => `<li>${escapeHtmlForPatterns(settingName(key))}</li>`)
      .join('');
  }
  
  if (localKeysList) {
    localKeysList.innerHTML = privacyInfo.localOnly.keys
      .map(key => `<li>${escapeHtmlForPatterns(settingName(key))}</li>`)
      .join('');
  }
}

async function handleForceSync() {
  const result = await SyncManager.forceSync();
  if (result.success) {
    showStatusMessage(t('options_syncDone'), 'success');
  } else {
    showStatusMessage(t('options_syncFailed', [String(result.error)]), 'error');
  }
}

async function handleExportSync() {
  try {
    const data = await SyncManager.exportSyncData(DEFAULT_SETTINGS);
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    
    const a = document.createElement('a');
    a.href = url;
    a.download = `flashdoc-sync-backup-${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    
    URL.revokeObjectURL(url);
    showStatusMessage(t('options_exportDone'), 'success');
  } catch (error) {
    showStatusMessage(t('options_exportFailed', [String(error.message)]), 'error');
  }
}

async function handleImportSync() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json';
  
  input.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      
      const result = await SyncManager.importSyncData(data);
      if (result.success) {
        // Reload settings
        await loadSettings();
        await renderSlotDropdowns();
        await renderPresetSelector();
        await loadShortcuts();
        await loadPrivacyPatterns();
        await refreshBackgroundSettings();
        notifyContentScripts();
        showStatusMessage(t('options_importDone', [String(result.importedKeys.length)]), 'success');
      } else {
        showStatusMessage(result.error === 'Invalid import data' ? t('options_importInvalid') : t('options_importFailed', [String(result.error)]), 'error');
      }
    } catch (error) {
      showStatusMessage(t('options_importInvalid'), 'error');
    }
  });
  
  input.click();
}
