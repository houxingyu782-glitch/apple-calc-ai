(() => {
  'use strict';

  // ==================== CONSTANTS & KEYS ====================
  const STORAGE_KEYS = {
    SETTINGS: 'apple_calc_ai_settings_v1',
    HISTORY: 'apple_calc_ai_history_v1',
    MESSAGES: 'apple_calc_ai_messages_v1'
  };

  const PROVIDER_DEFAULTS = {
    gemini: {
      baseUrl: 'https://generativelanguage.googleapis.com',
      model: 'gemini-helium',
      presets: ['gemini-helium', 'gemini-4-neon']
    },
    deepseek: {
      baseUrl: 'https://api.deepseek.com',
      model: 'deepseek-flash',
      presets: ['deepseek-flash', 'deepseek-v4-pro', 'deepseek-chat', 'deepseek-reasoner']
    },
    openai: {
      baseUrl: 'https://api.openai.com/v1',
      model: 'gpt-5-mini',
      presets: ['gpt-5-mini', 'gpt-5', 'gpt-4.1', 'gpt-4o-mini']
    }
  };

  function createDefaultProviders() {
    return {
      gemini: {
        baseUrl: PROVIDER_DEFAULTS.gemini.baseUrl,
        apiKey: '',
        model: PROVIDER_DEFAULTS.gemini.model
      },
      deepseek: {
        baseUrl: PROVIDER_DEFAULTS.deepseek.baseUrl,
        apiKey: '',
        model: PROVIDER_DEFAULTS.deepseek.model
      },
      openai: {
        baseUrl: PROVIDER_DEFAULTS.openai.baseUrl,
        apiKey: '',
        model: PROVIDER_DEFAULTS.openai.model
      }
    };
  }

  function cloneProviders(providersObj) {
    const base = createDefaultProviders();
    for (const key of Object.keys(base)) {
      if (providersObj && providersObj[key]) {
        base[key] = {
          baseUrl: typeof providersObj[key].baseUrl === 'string' ? providersObj[key].baseUrl : base[key].baseUrl,
          apiKey: typeof providersObj[key].apiKey === 'string' ? providersObj[key].apiKey : '',
          model: typeof providersObj[key].model === 'string' ? providersObj[key].model : base[key].model
        };
      }
    }
    return base;
  }

  const DEFAULT_SETTINGS = {
    provider: 'demo',
    providers: createDefaultProviders(),
    systemPrompt: '你是一个简洁、聪明、乐于助人的多模态 AI 助手。当用户上传图片时，请仔细观察图片细节并用中文清晰作答。',
    passcode: '1314',
    passcodeEnabled: true,
    iconEntryEnabled: true
  };

  const OP_SYMBOLS = {
    '+': '+',
    '-': '−',
    '*': '×',
    '/': '÷'
  };

  const BACKSPACE_SVG =
    '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M21 4H8l-7 8 7 8h13a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2z"/>' +
    '<line x1="18" y1="9" x2="12" y2="15"/>' +
    '<line x1="12" y1="9" x2="18" y2="15"/>' +
    '</svg>';

  // ==================== STATE ====================
  let settings = loadSettings();
  let settingsDraftProviders = null;
  let editingProvider = settings.provider || 'demo';
  let calcHistory = loadHistory();
  let chatMessages = loadMessages();
  let pendingImages = [];
  let activeView = 'calc';
  let isStreaming = false;
  let currentAbortController = null;
  let toastTimer = null;

  const calc = {
    currentInput: '0',
    previousValue: null,
    operator: null,
    waitingForOperand: false,
    lastOperator: null,
    lastOperand: null,
    justEvaluated: false,
    isError: false,
    expressionText: ''
  };

  // ==================== DOM REFERENCES ====================
  const $ = (id) => document.getElementById(id);

  const dom = {
    phoneShell: $('phone-shell'),
    statusTime: $('status-time'),
    calcView: $('calc-view'),
    chatView: $('chat-view'),
    calcDisplayArea: $('calc-display-area'),
    calcExpression: $('calc-expression'),
    calcValue: $('calc-value'),
    keypad: $('keypad'),
    btnClear: $('btn-clear'),
    btnSecretEntry: $('btn-secret-entry'),
    btnHistory: $('btn-history'),
    historySheet: $('history-sheet'),
    historyList: $('history-list'),
    btnClearHistory: $('btn-clear-history'),
    btnCloseHistory: $('btn-close-history'),
    iosToast: $('ios-toast'),

    btnBackCalc: $('btn-back-calc'),
    modelBadge: $('model-badge'),
    modelBadgeText: $('model-badge-text'),
    btnExpand: $('btn-expand'),
    btnNewChat: $('btn-new-chat'),
    btnSettings: $('btn-settings'),
    chatMessages: $('chat-messages'),
    chatEmpty: $('chat-empty'),
    suggestionGrid: $('suggestion-grid'),
    dropOverlay: $('drop-overlay'),
    imagePreviewStrip: $('image-preview-strip'),
    imageInput: $('image-input'),
    btnUploadPhoto: $('btn-upload-photo'),
    chatInput: $('chat-input'),
    btnSend: $('btn-send'),

    settingsSheet: $('settings-sheet'),
    btnCloseSettings: $('btn-close-settings'),
    settingProvider: $('setting-provider'),
    apiFields: $('api-fields'),
    settingBaseUrl: $('setting-base-url'),
    settingApiKey: $('setting-api-key'),
    btnToggleKey: $('btn-toggle-key'),
    settingModel: $('setting-model'),
    modelPresets: $('model-presets'),
    settingSystemPrompt: $('setting-system-prompt'),
    btnTestApi: $('btn-test-api'),
    testStatus: $('test-status'),
    settingPasscode: $('setting-passcode'),
    settingPasscodeEnabled: $('setting-passcode-enabled'),
    settingIconEnabled: $('setting-icon-enabled'),
    btnSaveSettings: $('btn-save-settings'),

    lightbox: $('lightbox'),
    lightboxImg: $('lightbox-img'),
    btnCloseLightbox: $('btn-close-lightbox')
  };

  // ==================== STORAGE HELPERS ====================
  function loadSettings() {
    const defaults = {
      ...DEFAULT_SETTINGS,
      providers: createDefaultProviders()
    };
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.SETTINGS);
      if (!raw) return defaults;
      const parsed = JSON.parse(raw);
      const providers = cloneProviders(parsed.providers);

      // Migrate legacy flat settings (baseUrl/apiKey/model) into providers[parsed.provider]
      if (!parsed.providers && parsed.provider && providers[parsed.provider]) {
        providers[parsed.provider] = {
          baseUrl: parsed.baseUrl || PROVIDER_DEFAULTS[parsed.provider].baseUrl,
          apiKey: parsed.apiKey || '',
          model: parsed.model || PROVIDER_DEFAULTS[parsed.provider].model
        };
      }

      // Migrate retired Gemini presets to the latest Helium default
      const RETIRED_GEMINI_MODELS = ['gemini-4-hydrogen', 'gemini-4-carbon', 'gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash'];
      if (providers.gemini && RETIRED_GEMINI_MODELS.includes(providers.gemini.model)) {
        providers.gemini.model = PROVIDER_DEFAULTS.gemini.model;
      }

      return {
        ...defaults,
        provider: parsed.provider || defaults.provider,
        providers,
        systemPrompt: typeof parsed.systemPrompt === 'string' ? parsed.systemPrompt : defaults.systemPrompt,
        passcode: typeof parsed.passcode === 'string' ? parsed.passcode : defaults.passcode,
        passcodeEnabled: typeof parsed.passcodeEnabled === 'boolean' ? parsed.passcodeEnabled : defaults.passcodeEnabled,
        iconEntryEnabled: typeof parsed.iconEntryEnabled === 'boolean' ? parsed.iconEntryEnabled : defaults.iconEntryEnabled
      };
    } catch {
      return defaults;
    }
  }

  function getProviderConfig(provider) {
    const defaults = PROVIDER_DEFAULTS[provider] || { baseUrl: '', model: '' };
    const saved = settings.providers?.[provider] || {};
    return {
      baseUrl: (saved.baseUrl || defaults.baseUrl || '').trim(),
      apiKey: (saved.apiKey || '').trim(),
      model: (saved.model || defaults.model || '').trim()
    };
  }

  function saveSettings() {
    try {
      localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
    } catch {
      // Ignore storage quota errors for settings
    }
  }

  function loadHistory() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.HISTORY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveHistory() {
    try {
      localStorage.setItem(STORAGE_KEYS.HISTORY, JSON.stringify(calcHistory.slice(0, 50)));
    } catch {
      // Ignore
    }
  }

  function loadMessages() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.MESSAGES);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveMessages() {
    try {
      localStorage.setItem(STORAGE_KEYS.MESSAGES, JSON.stringify(chatMessages));
    } catch {
      // Strip image base64/dataUrl from older messages if localStorage quota is exceeded
      const trimmed = chatMessages.map((msg, idx) => {
        const isRecent = idx >= chatMessages.length - 4;
        if (isRecent || !msg.images || msg.images.length === 0) return msg;
        return {
          ...msg,
          images: msg.images.map((img) => ({
            id: img.id,
            name: img.name,
            mimeType: img.mimeType,
            width: img.width,
            height: img.height,
            expired: true
          }))
        };
      });
      try {
        localStorage.setItem(STORAGE_KEYS.MESSAGES, JSON.stringify(trimmed));
      } catch {
        // Fallback: save text only
        const textOnly = chatMessages.map((m) => ({
          id: m.id,
          role: m.role,
          text: m.text,
          images: m.images && m.images.length ? m.images.map((i) => ({ name: i.name, expired: true })) : []
        }));
        try {
          localStorage.setItem(STORAGE_KEYS.MESSAGES, JSON.stringify(textOnly));
        } catch {
          // Give up silently
        }
      }
    }
  }

  // ==================== STATUS BAR CLOCK & TOAST ====================
  function updateClock() {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    dom.statusTime.textContent = `${hh}:${mm}`;
  }

  function showToast(text) {
    dom.iosToast.textContent = text;
    dom.iosToast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      dom.iosToast.classList.remove('show');
    }, 1800);
  }

  // ==================== VIEW SWITCHING ====================
  function openChatView() {
    activeView = 'chat';
    dom.calcView.classList.remove('view-active');
    dom.calcView.setAttribute('aria-hidden', 'true');
    dom.chatView.classList.add('view-active');
    dom.chatView.removeAttribute('aria-hidden');
    document.title = 'AI 助手';
    closeHistorySheet();
    updateModelBadge();
    setTimeout(() => {
      if (window.innerWidth >= 520) {
        dom.chatInput.focus();
      }
    }, 260);
  }

  function openCalcView() {
    activeView = 'calc';
    dom.chatView.classList.remove('view-active');
    dom.chatView.setAttribute('aria-hidden', 'true');
    dom.calcView.classList.add('view-active');
    dom.calcView.removeAttribute('aria-hidden');
    closeSettingsSheet();
    closeLightbox();
    document.title = '计算器';
  }

  // ==================== CALCULATOR ENGINE ====================
  function roundPrecision(num) {
    if (!Number.isFinite(num)) return num;
    const rounded = Number(num.toPrecision(12));
    return Object.is(rounded, -0) ? 0 : rounded;
  }

  function formatNumberForDisplay(str) {
    if (str === '错误') return str;
    if (str.includes('e') || str.includes('E')) return str;

    const isNegative = str.startsWith('-');
    const unsigned = isNegative ? str.slice(1) : str;
    const parts = unsigned.split('.');
    const intPart = parts[0] || '0';
    const decPart = parts[1];

    const digitsCount = intPart.length + (decPart ? decPart.length : 0);
    if (digitsCount > 12 && !str.endsWith('.')) {
      const n = Number(str);
      if (Number.isFinite(n)) {
        return n.toExponential(5).replace(/\.?0+e/, 'e');
      }
    }

    const formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    const prefix = isNegative ? '-' : '';
    if (parts.length > 1) {
      return `${prefix}${formattedInt}.${decPart}`;
    }
    return `${prefix}${formattedInt}`;
  }

  function formatValueForExpr(num) {
    const clean = roundPrecision(num);
    return formatNumberForDisplay(String(clean));
  }

  function adjustDisplayFontSize(formattedText) {
    const len = formattedText.length;
    let size = 72;
    if (len >= 12) size = 34;
    else if (len >= 10) size = 40;
    else if (len === 9) size = 48;
    else if (len === 8) size = 54;
    else if (len === 7) size = 62;
    dom.calcValue.style.fontSize = `${size}px`;
  }

  function canBackspace() {
    return !calc.isError && !calc.waitingForOperand && !calc.justEvaluated && calc.currentInput !== '0';
  }

  function renderCalculator() {
    const formatted = calc.isError ? '错误' : formatNumberForDisplay(calc.currentInput);
    dom.calcValue.textContent = formatted;
    adjustDisplayFontSize(formatted);
    dom.calcExpression.textContent = calc.expressionText;

    // Update AC vs Backspace button
    if (canBackspace()) {
      dom.btnClear.innerHTML = BACKSPACE_SVG;
      dom.btnClear.setAttribute('aria-label', '退格');
    } else {
      dom.btnClear.textContent = 'AC';
      dom.btnClear.setAttribute('aria-label', '全部清除');
    }

    // Highlight active operator when waiting for next operand
    const opButtons = dom.keypad.querySelectorAll('.btn-op[data-op]');
    opButtons.forEach((btn) => {
      const isActive = calc.operator === btn.dataset.op && calc.waitingForOperand;
      btn.classList.toggle('is-selected', isActive);
    });
  }

  function resetCalculatorAll() {
    calc.currentInput = '0';
    calc.previousValue = null;
    calc.operator = null;
    calc.waitingForOperand = false;
    calc.lastOperator = null;
    calc.lastOperand = null;
    calc.justEvaluated = false;
    calc.isError = false;
    calc.expressionText = '';
    renderCalculator();
  }

  function handleClearPress() {
    if (canBackspace()) {
      backspaceDigit();
    } else {
      resetCalculatorAll();
    }
  }

  function backspaceDigit() {
    if (!canBackspace()) return;
    if (calc.currentInput.length <= 1 || (calc.currentInput.length === 2 && calc.currentInput.startsWith('-'))) {
      calc.currentInput = '0';
    } else {
      calc.currentInput = calc.currentInput.slice(0, -1);
    }
    renderCalculator();
  }

  function inputDigit(digit) {
    if (calc.isError) {
      resetCalculatorAll();
    }
    if (calc.waitingForOperand || calc.justEvaluated) {
      if (calc.justEvaluated && !calc.waitingForOperand) {
        calc.expressionText = '';
        calc.previousValue = null;
        calc.operator = null;
      }
      calc.currentInput = digit;
      calc.waitingForOperand = false;
      calc.justEvaluated = false;
    } else {
      const rawDigits = calc.currentInput.replace(/[^0-9]/g, '');
      if (rawDigits.length >= 12) return;
      calc.currentInput = calc.currentInput === '0' ? digit : calc.currentInput + digit;
    }
    renderCalculator();
  }

  function inputDecimal() {
    if (calc.isError) {
      resetCalculatorAll();
    }
    if (calc.waitingForOperand || calc.justEvaluated) {
      if (calc.justEvaluated && !calc.waitingForOperand) {
        calc.expressionText = '';
        calc.previousValue = null;
        calc.operator = null;
      }
      calc.currentInput = '0.';
      calc.waitingForOperand = false;
      calc.justEvaluated = false;
    } else if (!calc.currentInput.includes('.')) {
      calc.currentInput += '.';
    }
    renderCalculator();
  }

  function toggleNegate() {
    if (calc.isError) return;
    if (calc.currentInput === '0') {
      calc.currentInput = '-0';
    } else if (calc.currentInput.startsWith('-')) {
      calc.currentInput = calc.currentInput.slice(1);
    } else {
      calc.currentInput = '-' + calc.currentInput;
    }
    calc.justEvaluated = false;
    renderCalculator();
  }

  function applyPercent() {
    if (calc.isError) return;
    const val = Number(calc.currentInput);
    if (!Number.isFinite(val)) return;
    const result = calc.previousValue !== null && calc.operator && (calc.operator === '+' || calc.operator === '-')
      ? roundPrecision(calc.previousValue * (val / 100))
      : roundPrecision(val / 100);
    calc.currentInput = String(result);
    renderCalculator();
  }

  function computeBinary(a, op, b) {
    if (op === '+') return roundPrecision(a + b);
    if (op === '-') return roundPrecision(a - b);
    if (op === '*') return roundPrecision(a * b);
    if (op === '/') {
      if (b === 0) return NaN;
      return roundPrecision(a / b);
    }
    return b;
  }

  function selectOperator(nextOp) {
    if (calc.isError) {
      resetCalculatorAll();
    }

    const inputValue = Number(calc.currentInput);

    if (calc.operator && calc.waitingForOperand) {
      calc.operator = nextOp;
      calc.expressionText = `${formatValueForExpr(calc.previousValue)} ${OP_SYMBOLS[nextOp]}`;
      renderCalculator();
      return;
    }

    if (calc.previousValue === null) {
      calc.previousValue = inputValue;
    } else if (calc.operator) {
      const result = computeBinary(calc.previousValue, calc.operator, inputValue);
      if (!Number.isFinite(result)) {
        calc.isError = true;
        calc.currentInput = '错误';
        calc.expressionText = '';
        calc.previousValue = null;
        calc.operator = null;
        renderCalculator();
        return;
      }
      calc.previousValue = result;
      calc.currentInput = String(result);
    }

    calc.operator = nextOp;
    calc.waitingForOperand = true;
    calc.justEvaluated = false;
    calc.expressionText = `${formatValueForExpr(calc.previousValue)} ${OP_SYMBOLS[nextOp]}`;
    renderCalculator();
  }

  function recordHistory(expression, result) {
    calcHistory.unshift({
      expression,
      result,
      ts: Date.now()
    });
    if (calcHistory.length > 50) calcHistory.length = 50;
    saveHistory();
  }

  function evaluateEquals() {
    if (calc.isError) {
      resetCalculatorAll();
      return;
    }

    // Secret passcode unlock check (e.g. typing 1314 then =)
    if (
      settings.passcodeEnabled &&
      settings.passcode &&
      calc.operator === null &&
      calc.previousValue === null &&
      !calc.justEvaluated &&
      calc.currentInput === settings.passcode
    ) {
      resetCalculatorAll();
      openChatView();
      return;
    }

    const currentVal = Number(calc.currentInput);

    if (calc.operator !== null && calc.previousValue !== null) {
      const op = calc.operator;
      const lhs = calc.previousValue;
      const rhs = calc.waitingForOperand ? lhs : currentVal;
      const result = computeBinary(lhs, op, rhs);

      if (!Number.isFinite(result)) {
        calc.isError = true;
        calc.currentInput = '错误';
        calc.expressionText = '';
        calc.previousValue = null;
        calc.operator = null;
        renderCalculator();
        return;
      }

      const expr = `${formatValueForExpr(lhs)} ${OP_SYMBOLS[op]} ${formatValueForExpr(rhs)}`;
      calc.expressionText = expr;
      calc.currentInput = String(result);
      calc.lastOperator = op;
      calc.lastOperand = rhs;
      calc.previousValue = null;
      calc.operator = null;
      calc.waitingForOperand = false;
      calc.justEvaluated = true;

      recordHistory(expr, formatValueForExpr(result));
      renderCalculator();
      return;
    }

    // Repeated equals (e.g. 5 + 2 = = =)
    if (calc.justEvaluated && calc.lastOperator !== null && calc.lastOperand !== null) {
      const result = computeBinary(currentVal, calc.lastOperator, calc.lastOperand);
      if (!Number.isFinite(result)) {
        calc.isError = true;
        calc.currentInput = '错误';
        calc.expressionText = '';
        renderCalculator();
        return;
      }
      const expr = `${formatValueForExpr(currentVal)} ${OP_SYMBOLS[calc.lastOperator]} ${formatValueForExpr(calc.lastOperand)}`;
      calc.expressionText = expr;
      calc.currentInput = String(result);
      recordHistory(expr, formatValueForExpr(result));
      renderCalculator();
    }
  }

  // ==================== HISTORY SHEET ====================
  function renderHistoryList() {
    if (!calcHistory.length) {
      dom.historyList.innerHTML = '<div class="history-empty">暂无计算记录</div>';
      return;
    }
    dom.historyList.innerHTML = calcHistory
      .map(
        (item, idx) =>
          `<button type="button" class="history-item" data-index="${idx}">` +
          `<span class="history-expr">${escapeHtml(item.expression)}</span>` +
          `<span class="history-res">${escapeHtml(item.result)}</span>` +
          `</button>`
      )
      .join('');
  }

  function openHistorySheet() {
    renderHistoryList();
    dom.historySheet.classList.add('open');
    dom.historySheet.removeAttribute('aria-hidden');
  }

  function closeHistorySheet() {
    dom.historySheet.classList.remove('open');
    dom.historySheet.setAttribute('aria-hidden', 'true');
  }

  // ==================== IMAGE PROCESSING ====================
  function compressImageFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('读取图片失败'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('无法解码该图片格式'));
        img.onload = () => {
          const maxDim = 1400;
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            const ratio = Math.min(maxDim / width, maxDim / height);
            width = Math.round(width * ratio);
            height = Math.round(height * ratio);
          }

          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);

          const keepPng = file.type === 'image/png' && file.size < 300 * 1024;
          const mimeType = keepPng ? 'image/png' : 'image/jpeg';
          const dataUrl = keepPng ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.82);
          const base64 = dataUrl.split(',')[1] || '';
          const sizeKB = Math.max(1, Math.round((base64.length * 3) / 4 / 1024));

          resolve({
            id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            name: file.name || 'photo.jpg',
            mimeType,
            dataUrl,
            base64,
            width,
            height,
            sizeKB
          });
        };
        img.src = String(reader.result);
      };
      reader.readAsDataURL(file);
    });
  }

  async function addImageFiles(fileList) {
    const files = Array.from(fileList || []).filter((f) => f.type.startsWith('image/'));
    if (!files.length) return;

    const remaining = 4 - pendingImages.length;
    if (remaining <= 0) {
      showToast('单条消息最多上传 4 张图片');
      return;
    }

    const toProcess = files.slice(0, remaining);
    if (files.length > remaining) {
      showToast('已选取前 ' + remaining + ' 张图片（单条上限 4 张）');
    }

    for (const file of toProcess) {
      try {
        const compressed = await compressImageFile(file);
        pendingImages.push(compressed);
      } catch {
        showToast(`无法读取图片：${file.name || '未知文件'}`);
      }
    }

    renderPendingImages();
    updateSendButtonState();
  }

  function renderPendingImages() {
    if (!pendingImages.length) {
      dom.imagePreviewStrip.hidden = true;
      dom.imagePreviewStrip.innerHTML = '';
      return;
    }
    dom.imagePreviewStrip.hidden = false;
    dom.imagePreviewStrip.innerHTML = pendingImages
      .map(
        (img) =>
          `<div class="preview-item">` +
          `<img src="${img.dataUrl}" alt="${escapeHtml(img.name)}" />` +
          `<button type="button" class="preview-remove" data-remove-id="${img.id}" aria-label="移除图片">×</button>` +
          `</div>`
      )
      .join('');
  }

  // ==================== SAFE MARKDOWN & LATEX RENDERER ====================
  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function renderKatexMath(tex, displayMode) {
    const cleanTex = String(tex || '').trim();
    if (typeof window.katex !== 'undefined' && typeof window.katex.renderToString === 'function') {
      try {
        const rendered = window.katex.renderToString(cleanTex, {
          displayMode,
          throwOnError: false,
          strict: false,
          trust: false
        });
        return displayMode
          ? `<div class="math-block">${rendered}</div>`
          : `<span class="math-inline">${rendered}</span>`;
      } catch {
        // Fall back to escaped raw LaTeX text
      }
    }
    return displayMode
      ? `<div class="math-block"><code>${escapeHtml(cleanTex)}</code></div>`
      : `<code>${escapeHtml(cleanTex)}</code>`;
  }

  function formatInlineMarkdown(escapedLine, inlineCodes, inlineMaths) {
    let out = escapedLine.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, label, url) => {
      return `<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`;
    });
    out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');
    out = out.replace(/\\\$/g, '$');

    out = out.replace(/\u0001IC(\d+)\u0001/g, (_, idx) => inlineCodes[Number(idx)] || '');
    out = out.replace(/\u0002IM(\d+)\u0002/g, (_, idx) => inlineMaths[Number(idx)] || '');
    return out;
  }

  function renderMarkdown(markdownText) {
    if (!markdownText) return '';

    // 1. Extract fenced code blocks first (raw text -> escaped inside)
    const codeBlocks = [];
    let working = String(markdownText).replace(/```([a-zA-Z0-9_-]*)\n?([\s\S]*?)```/g, (_, lang, code) => {
      const idx = codeBlocks.length;
      const cleanLang = escapeHtml(lang || 'code');
      const cleanCode = escapeHtml(code.replace(/\n$/, ''));
      codeBlocks.push(
        `<div class="code-block">` +
        `<div class="code-header"><span>${cleanLang}</span><button type="button" class="copy-code-btn">复制</button></div>` +
        `<pre><code>${cleanCode}</code></pre>` +
        `</div>`
      );
      return `\n\u0000CB${idx}\u0000\n`;
    });

    // 2. Extract inline code before math parsing so `$var` inside backticks is never parsed as LaTeX
    const inlineCodes = [];
    working = working.replace(/`([^`\n]+)`/g, (_, code) => {
      const idx = inlineCodes.length;
      inlineCodes.push(`<code>${escapeHtml(code)}</code>`);
      return `\u0001IC${idx}\u0001`;
    });

    // 3. Extract display math blocks ($$...$$ and \[...\]) before HTML escaping so `<`, `>`, `&` work in LaTeX
    const mathBlocks = [];
    working = working.replace(/\$\$([\s\S]+?)\$\$/g, (_, tex) => {
      const idx = mathBlocks.length;
      mathBlocks.push(renderKatexMath(tex, true));
      return `\n\u0000MB${idx}\u0000\n`;
    });
    working = working.replace(/\\\[([\s\S]+?)\\\]/g, (_, tex) => {
      const idx = mathBlocks.length;
      mathBlocks.push(renderKatexMath(tex, true));
      return `\n\u0000MB${idx}\u0000\n`;
    });

    // 4. Extract inline math (\(...\) and $...$) before HTML escaping
    const inlineMaths = [];
    working = working.replace(/\\\((.+?)\\\)/g, (_, tex) => {
      const idx = inlineMaths.length;
      inlineMaths.push(renderKatexMath(tex, false));
      return `\u0002IM${idx}\u0002`;
    });
    working = working.replace(/(^|[^\\])\$([^\s$](?:\\\$|[^$\n])*?[^\s$\\]|[^\s$\\])\$(?!\d)/g, (_, prefix, tex) => {
      const idx = inlineMaths.length;
      inlineMaths.push(renderKatexMath(tex.replace(/\\\$/g, '$'), false));
      return `${prefix}\u0002IM${idx}\u0002`;
    });

    // 5. Escape remaining prose safely
    const escaped = escapeHtml(working);
    const lines = escaped.split('\n');
    const html = [];
    let inUl = false;
    let inOl = false;

    const closeLists = () => {
      if (inUl) {
        html.push('</ul>');
        inUl = false;
      }
      if (inOl) {
        html.push('</ol>');
        inOl = false;
      }
    };

    for (const rawLine of lines) {
      const trimmed = rawLine.trim();

      const cbMatch = trimmed.match(/^\u0000CB(\d+)\u0000$/);
      if (cbMatch) {
        closeLists();
        html.push(codeBlocks[Number(cbMatch[1])]);
        continue;
      }

      const mbMatch = trimmed.match(/^\u0000MB(\d+)\u0000$/);
      if (mbMatch) {
        closeLists();
        html.push(mathBlocks[Number(mbMatch[1])]);
        continue;
      }

      if (!trimmed) {
        closeLists();
        continue;
      }

      const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
      if (headingMatch) {
        closeLists();
        const level = headingMatch[1].length;
        html.push(`<h${level}>${formatInlineMarkdown(headingMatch[2], inlineCodes, inlineMaths)}</h${level}>`);
        continue;
      }

      if (trimmed.startsWith('&gt; ')) {
        closeLists();
        html.push(`<blockquote>${formatInlineMarkdown(trimmed.slice(5), inlineCodes, inlineMaths)}</blockquote>`);
        continue;
      }

      const ulMatch = trimmed.match(/^[-*•]\s+(.+)$/);
      if (ulMatch) {
        if (inOl) {
          html.push('</ol>');
          inOl = false;
        }
        if (!inUl) {
          html.push('<ul>');
          inUl = true;
        }
        html.push(`<li>${formatInlineMarkdown(ulMatch[1], inlineCodes, inlineMaths)}</li>`);
        continue;
      }

      const olMatch = trimmed.match(/^\d+\.\s+(.+)$/);
      if (olMatch) {
        if (inUl) {
          html.push('</ul>');
          inUl = false;
        }
        if (!inOl) {
          html.push('<ol>');
          inOl = true;
        }
        html.push(`<li>${formatInlineMarkdown(olMatch[1], inlineCodes, inlineMaths)}</li>`);
        continue;
      }

      closeLists();
      html.push(`<p>${formatInlineMarkdown(trimmed, inlineCodes, inlineMaths)}</p>`);
    }

    closeLists();
    return html.join('');
  }

  // ==================== CHAT RENDERING ====================
  function updateModelBadge() {
    if (settings.provider === 'demo') {
      dom.modelBadgeText.textContent = '演示模式';
      dom.modelBadge.classList.remove('connected');
      return;
    }
    const cfg = getProviderConfig(settings.provider);
    dom.modelBadgeText.textContent = cfg.model || settings.provider;
    dom.modelBadge.classList.toggle('connected', Boolean(cfg.apiKey));
  }

  function updateSendButtonState() {
    const sendIcon = dom.btnSend.querySelector('.icon-send');
    const stopIcon = dom.btnSend.querySelector('.icon-stop');

    if (isStreaming) {
      dom.btnSend.disabled = false;
      dom.btnSend.classList.add('streaming');
      dom.btnSend.setAttribute('aria-label', '停止生成');
      sendIcon.hidden = true;
      stopIcon.hidden = false;
    } else {
      const hasContent = dom.chatInput.value.trim().length > 0 || pendingImages.length > 0;
      dom.btnSend.disabled = !hasContent;
      dom.btnSend.classList.remove('streaming');
      dom.btnSend.setAttribute('aria-label', '发送消息');
      sendIcon.hidden = false;
      stopIcon.hidden = true;
    }
  }

  function renderMessageContent(bubbleEl, msg) {
    let html = '';

    if (msg.images && msg.images.length) {
      html += '<div class="msg-images">';
      for (const img of msg.images) {
        if (img.dataUrl) {
          html += `<img class="msg-img" src="${img.dataUrl}" alt="${escapeHtml(img.name || '图片')}" />`;
        } else {
          html += `<div class="msg-img-expired">📷 ${escapeHtml(img.name || '历史图片')}</div>`;
        }
      }
      html += '</div>';
    }

    if (msg.role === 'user') {
      if (msg.text) {
        html += `<div>${escapeHtml(msg.text).replace(/\n/g, '<br>')}</div>`;
      }
    } else {
      if (msg.pending && !msg.text) {
        html += '<div class="typing-dots"><span></span><span></span><span></span></div>';
      } else if (msg.error) {
        html += `<div class="msg-error">${escapeHtml(msg.error)}</div>`;
      } else if (msg.text) {
        html += `<div class="md-body">${renderMarkdown(msg.text)}</div>`;
      }
    }

    bubbleEl.innerHTML = html;
  }

  function appendMessageElement(msg) {
    const row = document.createElement('div');
    row.className = `msg-row ${msg.role}`;
    row.dataset.msgId = msg.id;

    const bubble = document.createElement('div');
    bubble.className = 'msg-bubble';
    renderMessageContent(bubble, msg);

    row.appendChild(bubble);
    dom.chatMessages.appendChild(row);
    return bubble;
  }

  function renderAllMessages() {
    // Clear existing message rows while keeping #chat-empty
    const rows = dom.chatMessages.querySelectorAll('.msg-row');
    rows.forEach((r) => r.remove());

    if (!chatMessages.length) {
      dom.chatEmpty.hidden = false;
      return;
    }

    dom.chatEmpty.hidden = true;
    for (const msg of chatMessages) {
      appendMessageElement(msg);
    }
    scrollChatToBottom();
  }

  function scrollChatToBottom() {
    dom.chatMessages.scrollTop = dom.chatMessages.scrollHeight;
  }

  // ==================== AI CLIENT (DEMO / GEMINI / DEEPSEEK / OPENAI) ====================
  function buildOpenAICompatUrl(baseUrl, provider = 'openai') {
    const fallback = PROVIDER_DEFAULTS[provider]?.baseUrl || PROVIDER_DEFAULTS.openai.baseUrl;
    const clean = (baseUrl || fallback).trim().replace(/\/+$/, '');
    if (clean.endsWith('/chat/completions')) return clean;
    return `${clean}/chat/completions`;
  }

  async function streamDemoReply(userMsg, onToken, signal) {
    const imgCount = userMsg.images ? userMsg.images.length : 0;
    let reply = '';

    if (imgCount > 0) {
      const imgDesc = userMsg.images
        .map((img, i) => `${i + 1}. **${img.name}**（${img.width}×${img.height} px，约 ${img.sizeKB} KB）`)
        .join('\n');
      reply =
        `已收到你上传的 **${imgCount} 张照片**：\n${imgDesc}\n\n` +
        (userMsg.text ? `你的提问是：「${userMsg.text}」\n\n` : '') +
        `目前处于 **演示模式**，尚未连接真实的视觉大模型。\n\n` +
        `> 点击右上角 **⚙️ 设置**，选择 **Google Gemini**、**DeepSeek** 或 **OpenAI / 兼容接口** 并填入 API Key，即可直接对照片进行真实识图、拍题解答与 OCR 翻译！`;
    } else {
      const q = (userMsg.text || '').trim();
      if (/公式|latex|math|\$|\\\(|\\\[/i.test(q)) {
        reply =
          `已开启 **LaTeX 数学公式渲染**（支持 \`$...$\`、\`$$...$$\`、\`\\(...\\)\`、\`\\[...\\]\`）：\n\n` +
          `行内公式示例：爱因斯坦质能方程 $E = mc^2$，勾股定理 \\(a^2 + b^2 = c^2\\)。\n\n` +
          `块级公式示例（一元二次方程求根公式与矩阵）：\n` +
          `$$x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$$\n` +
          `\\[\\int_0^1 x^2 \\, dx = \\frac{1}{3}, \\quad A = \\begin{pmatrix} 1 & 2 \\\\ 3 & 4 \\end{pmatrix}\\]`;
      } else {
        reply =
          `你好！我已收到你的消息：**「${q}」**\n\n` +
          `当前处于 **演示模式**。你可以：\n` +
          `- 点击左下角 **📷 相机按钮**（或直接 **Ctrl+V / 拖拽**）上传照片\n` +
          `- 发送「公式」测试 LaTeX 数学公式渲染\n` +
          `- 点击右上角 **⚙️ 设置** 填入 **Google Gemini**、**DeepSeek** 或 **OpenAI** API Key 开启真实对话\n` +
          `- 按 \`Esc\` 或点击左上角 **计算器** 随时伪装返回`;
      }
    }

    const chars = Array.from(reply);
    for (let i = 0; i < chars.length; i += 2) {
      if (signal.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      onToken(chars.slice(i, i + 2).join(''));
      await new Promise((r) => setTimeout(r, 16));
    }
  }

  async function streamGeminiReply(historyMsgs, onToken, signal) {
    const cfg = getProviderConfig('gemini');
    const apiKey = cfg.apiKey;
    if (!apiKey) throw new Error('请先在设置中填写 Gemini API Key');

    const base = cfg.baseUrl.replace(/\/+$/, '');
    const model = cfg.model.replace(/^models\//, '');
    const url = `${base}/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(apiKey)}`;

    const contents = [];
    for (const m of historyMsgs) {
      if (m.error) continue;
      const parts = [];
      if (m.images && m.images.length) {
        for (const img of m.images) {
          if (img.base64) {
            parts.push({
              inlineData: {
                mimeType: img.mimeType || 'image/jpeg',
                data: img.base64
              }
            });
          }
        }
      }
      if (m.text) {
        parts.push({ text: m.text });
      }
      if (parts.length) {
        contents.push({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts
        });
      }
    }

    const body = { contents };
    if (settings.systemPrompt && settings.systemPrompt.trim()) {
      body.systemInstruction = {
        parts: [{ text: settings.systemPrompt.trim() }]
      };
    }

    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal
    });

    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      throw new Error(`Gemini 请求失败 (${resp.status})：${errText.slice(0, 180) || resp.statusText}`);
    }

    await readSSEStream(resp, (dataStr) => {
      if (dataStr === '[DONE]') return;
      try {
        const json = JSON.parse(dataStr);
        const parts = json?.candidates?.[0]?.content?.parts || [];
        for (const part of parts) {
          if (part.text) onToken(part.text);
        }
      } catch {
        // Ignore partial non-JSON lines
      }
    });
  }

  async function streamOpenAICompatReply(historyMsgs, onToken, signal, provider = 'openai') {
    const providerLabel = provider === 'deepseek' ? 'DeepSeek' : 'OpenAI';
    const cfg = getProviderConfig(provider);
    const apiKey = cfg.apiKey;
    if (!apiKey) throw new Error(`请先在设置中填写 ${providerLabel} API Key`);

    const url = buildOpenAICompatUrl(cfg.baseUrl, provider);
    const model = cfg.model;

    const messages = [];
    if (settings.systemPrompt && settings.systemPrompt.trim()) {
      messages.push({ role: 'system', content: settings.systemPrompt.trim() });
    }

    for (const m of historyMsgs) {
      if (m.error) continue;
      const usableImages = (m.images || []).filter((img) => Boolean(img.dataUrl));
      if (m.role === 'user' && usableImages.length > 0) {
        const content = [];
        content.push({ type: 'text', text: m.text || '请分析这张图片。' });
        for (const img of usableImages) {
          content.push({
            type: 'image_url',
            image_url: { url: img.dataUrl }
          });
        }
        messages.push({ role: 'user', content });
      } else if (m.text) {
        messages.push({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.text });
      }
    }

    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        stream: true,
        messages
      }),
      signal
    });

    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      const imageHint = provider === 'deepseek' && resp.status === 400 && /image_url|vision|multimodal/i.test(errText)
        ? '（提示：传图识图请将模型切换为 deepseek-flash 或使用 Gemini）'
        : '';
      throw new Error(`${providerLabel} 请求失败 (${resp.status})：${errText.slice(0, 180) || resp.statusText}${imageHint}`);
    }

    await readSSEStream(resp, (dataStr) => {
      if (dataStr === '[DONE]') return;
      try {
        const json = JSON.parse(dataStr);
        const deltaObj = json?.choices?.[0]?.delta;
        const delta = deltaObj?.content;
        if (typeof delta === 'string' && delta.length > 0) {
          onToken(delta);
        } else if (typeof deltaObj?.reasoning_content === 'string') {
          // Keep typing indicator active while reasoning_content streams before content
        }
      } catch {
        // Ignore non-JSON lines
      }
    });
  }

  async function readSSEStream(resp, onDataLine) {
    if (!resp.body) {
      throw new Error('当前浏览器环境不支持流式响应');
    }
    const reader = resp.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed.startsWith('data:')) {
          const payload = trimmed.slice(5).trim();
          if (payload) onDataLine(payload);
        }
      }
    }

    if (buffer.trim().startsWith('data:')) {
      const payload = buffer.trim().slice(5).trim();
      if (payload) onDataLine(payload);
    }
  }

  // ==================== SEND & STREAM ORCHESTRATION ====================
  async function handleSendOrStop() {
    if (isStreaming) {
      if (currentAbortController) currentAbortController.abort();
      return;
    }

    const text = dom.chatInput.value.trim();
    if (!text && !pendingImages.length) return;

    dom.chatEmpty.hidden = true;

    const userMsg = {
      id: `u_${Date.now()}`,
      role: 'user',
      text,
      images: pendingImages.slice()
    };

    const assistantMsg = {
      id: `a_${Date.now() + 1}`,
      role: 'assistant',
      text: '',
      pending: true
    };

    chatMessages.push(userMsg);
    const contextSnapshot = chatMessages.slice(-16);
    chatMessages.push(assistantMsg);

    dom.chatInput.value = '';
    dom.chatInput.style.height = 'auto';
    pendingImages = [];
    renderPendingImages();

    appendMessageElement(userMsg);
    const assistantBubble = appendMessageElement(assistantMsg);
    scrollChatToBottom();

    isStreaming = true;
    currentAbortController = new AbortController();
    updateSendButtonState();

    const onToken = (chunk) => {
      assistantMsg.pending = false;
      assistantMsg.text += chunk;
      renderMessageContent(assistantBubble, assistantMsg);
      scrollChatToBottom();
    };

    try {
      if (settings.provider === 'gemini') {
        await streamGeminiReply(contextSnapshot, onToken, currentAbortController.signal);
      } else if (settings.provider === 'deepseek' || settings.provider === 'openai') {
        await streamOpenAICompatReply(contextSnapshot, onToken, currentAbortController.signal, settings.provider);
      } else {
        await streamDemoReply(userMsg, onToken, currentAbortController.signal);
      }

      if (!assistantMsg.text) {
        assistantMsg.pending = false;
        assistantMsg.text = '（模型未返回文本内容）';
        renderMessageContent(assistantBubble, assistantMsg);
      }
    } catch (err) {
      assistantMsg.pending = false;
      if (err && err.name === 'AbortError') {
        if (!assistantMsg.text) {
          assistantMsg.text = '（已停止生成）';
        }
      } else {
        assistantMsg.error = err?.message || '请求出现异常，请检查网络或 API 配置';
      }
      renderMessageContent(assistantBubble, assistantMsg);
    } finally {
      isStreaming = false;
      currentAbortController = null;
      updateSendButtonState();
      saveMessages();
      scrollChatToBottom();
    }
  }

  // ==================== SETTINGS SHEET & TEST CONNECTION ====================
  function renderPresetChips(provider) {
    const presets = PROVIDER_DEFAULTS[provider]?.presets || [];
    dom.modelPresets.innerHTML = presets
      .map((m) => `<button type="button" class="preset-chip" data-model="${escapeHtml(m)}">${escapeHtml(m)}</button>`)
      .join('');
  }

  function snapshotCurrentProviderDraft() {
    if (!settingsDraftProviders || editingProvider === 'demo') return;
    if (!settingsDraftProviders[editingProvider]) return;
    settingsDraftProviders[editingProvider] = {
      baseUrl: dom.settingBaseUrl.value.trim(),
      apiKey: dom.settingApiKey.value.trim(),
      model: dom.settingModel.value.trim()
    };
  }

  function applyProviderFieldsFromDraft(provider) {
    const isDemo = provider === 'demo';
    dom.apiFields.hidden = isDemo;
    dom.testStatus.textContent = '';
    dom.testStatus.className = 'test-status';
    dom.settingApiKey.type = 'password';
    dom.btnToggleKey.textContent = '显示';
    if (isDemo) return;

    const defaults = PROVIDER_DEFAULTS[provider];
    const draft = settingsDraftProviders?.[provider] || {};
    dom.settingBaseUrl.placeholder = defaults.baseUrl;
    dom.settingModel.placeholder = defaults.model;
    renderPresetChips(provider);

    dom.settingBaseUrl.value = draft.baseUrl || defaults.baseUrl;
    dom.settingApiKey.value = draft.apiKey || '';
    dom.settingModel.value = draft.model || defaults.model;
  }

  function openSettingsSheet() {
    settingsDraftProviders = cloneProviders(settings.providers);
    editingProvider = settings.provider || 'demo';

    dom.settingProvider.value = editingProvider;
    dom.settingSystemPrompt.value = settings.systemPrompt || '';
    dom.settingPasscode.value = settings.passcode || '';
    dom.settingPasscodeEnabled.checked = Boolean(settings.passcodeEnabled);
    dom.settingIconEnabled.checked = Boolean(settings.iconEntryEnabled);

    applyProviderFieldsFromDraft(editingProvider);
    dom.settingsSheet.classList.add('open');
    dom.settingsSheet.removeAttribute('aria-hidden');
  }

  function closeSettingsSheet() {
    dom.settingsSheet.classList.remove('open');
    dom.settingsSheet.setAttribute('aria-hidden', 'true');
  }

  function handleSaveSettings() {
    snapshotCurrentProviderDraft();
    const provider = editingProvider;
    const rawPasscode = dom.settingPasscode.value.replace(/[^0-9]/g, '');

    settings = {
      provider,
      providers: cloneProviders(settingsDraftProviders),
      systemPrompt: dom.settingSystemPrompt.value.trim(),
      passcode: rawPasscode,
      passcodeEnabled: dom.settingPasscodeEnabled.checked,
      iconEntryEnabled: dom.settingIconEnabled.checked
    };

    saveSettings();
    updateModelBadge();
    closeSettingsSheet();
    showToast('设置已保存');
  }

  async function testApiConnection() {
    const provider = dom.settingProvider.value;
    const apiKey = dom.settingApiKey.value.trim();
    const baseUrl = dom.settingBaseUrl.value.trim();
    const model = dom.settingModel.value.trim();

    if (provider === 'demo') return;
    if (!apiKey) {
      dom.testStatus.textContent = '请先填写 API Key';
      dom.testStatus.className = 'test-status err';
      return;
    }

    dom.btnTestApi.disabled = true;
    dom.testStatus.textContent = '正在测试连接...';
    dom.testStatus.className = 'test-status';

    try {
      let resp;
      if (provider === 'gemini') {
        const cleanBase = (baseUrl || PROVIDER_DEFAULTS.gemini.baseUrl).replace(/\/+$/, '');
        const targetModel = (model || PROVIDER_DEFAULTS.gemini.model).replace(/^models\//, '');
        const url = `${cleanBase}/v1beta/models/${encodeURIComponent(targetModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;
        resp = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: 'hi' }] }],
            generationConfig: { maxOutputTokens: 8 }
          })
        });
      } else {
        const url = buildOpenAICompatUrl(baseUrl, provider);
        const targetModel = model || PROVIDER_DEFAULTS[provider]?.model || PROVIDER_DEFAULTS.openai.model;
        const payload = {
          model: targetModel,
          messages: [{ role: 'user', content: 'hi' }]
        };
        if (provider === 'openai' && /^(gpt-5|o1|o3|o4)/i.test(targetModel)) {
          payload.max_completion_tokens = 16;
        } else {
          payload.max_tokens = 8;
        }
        resp = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`
          },
          body: JSON.stringify(payload)
        });
      }

      if (resp.ok) {
        dom.testStatus.textContent = '连接成功 ✓';
        dom.testStatus.className = 'test-status ok';
      } else {
        const errHint = resp.status === 401 || resp.status === 403
          ? 'Key 无效或无权限'
          : resp.status === 402
            ? '余额或额度不足 (HTTP 402)'
            : resp.status === 404
              ? '模型名或接口地址有误'
              : `HTTP ${resp.status}`;
        dom.testStatus.textContent = `失败：${errHint}`;
        dom.testStatus.className = 'test-status err';
      }
    } catch {
      dom.testStatus.textContent = '网络或跨域 (CORS) 不可达';
      dom.testStatus.className = 'test-status err';
    } finally {
      dom.btnTestApi.disabled = false;
    }
  }

  // ==================== LIGHTBOX ====================
  function openLightbox(src) {
    dom.lightboxImg.src = src;
    dom.lightbox.classList.add('open');
    dom.lightbox.removeAttribute('aria-hidden');
  }

  function closeLightbox() {
    dom.lightbox.classList.remove('open');
    dom.lightbox.setAttribute('aria-hidden', 'true');
  }

  // ==================== EVENT BINDING ====================
  function bindEvents() {
    // Keypad clicks
    dom.keypad.addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;

      if (btn.id === 'btn-secret-entry') {
        if (settings.iconEntryEnabled) {
          openChatView();
        } else {
          showToast('标准计算器');
        }
        return;
      }

      if (btn.dataset.digit !== undefined) {
        inputDigit(btn.dataset.digit);
      } else if (btn.dataset.op) {
        selectOperator(btn.dataset.op);
      } else if (btn.dataset.action === 'clear') {
        handleClearPress();
      } else if (btn.dataset.action === 'negate') {
        toggleNegate();
      } else if (btn.dataset.action === 'percent') {
        applyPercent();
      } else if (btn.dataset.action === 'decimal') {
        inputDecimal();
      } else if (btn.dataset.action === 'equals') {
        evaluateEquals();
      }
    });

    // Long-press clear button for full AC
    let clearPressTimer = null;
    const startClearHold = () => {
      clearPressTimer = setTimeout(() => {
        resetCalculatorAll();
      }, 500);
    };
    const cancelClearHold = () => clearTimeout(clearPressTimer);
    dom.btnClear.addEventListener('pointerdown', startClearHold);
    dom.btnClear.addEventListener('pointerup', cancelClearHold);
    dom.btnClear.addEventListener('pointerleave', cancelClearHold);

    // Swipe left on display area to backspace
    let touchStartX = null;
    dom.calcDisplayArea.addEventListener('touchstart', (e) => {
      touchStartX = e.touches[0].clientX;
    }, { passive: true });
    dom.calcDisplayArea.addEventListener('touchend', (e) => {
      if (touchStartX === null) return;
      const dx = e.changedTouches[0].clientX - touchStartX;
      touchStartX = null;
      if (dx < -36) {
        backspaceDigit();
      }
    }, { passive: true });

    // History Sheet
    dom.btnHistory.addEventListener('click', openHistorySheet);
    dom.btnCloseHistory.addEventListener('click', closeHistorySheet);
    dom.historySheet.addEventListener('click', (e) => {
      if (e.target === dom.historySheet) closeHistorySheet();
    });
    dom.btnClearHistory.addEventListener('click', () => {
      calcHistory = [];
      saveHistory();
      renderHistoryList();
    });
    dom.historyList.addEventListener('click', (e) => {
      const itemBtn = e.target.closest('.history-item');
      if (!itemBtn) return;
      const idx = Number(itemBtn.dataset.index);
      const entry = calcHistory[idx];
      if (!entry) return;
      calc.currentInput = entry.result.replace(/,/g, '');
      calc.expressionText = entry.expression;
      calc.previousValue = null;
      calc.operator = null;
      calc.waitingForOperand = false;
      calc.justEvaluated = true;
      calc.isError = false;
      renderCalculator();
      closeHistorySheet();
    });

    // Chat header navigation & actions
    dom.btnBackCalc.addEventListener('click', openCalcView);
    dom.modelBadge.addEventListener('click', openSettingsSheet);
    dom.btnSettings.addEventListener('click', openSettingsSheet);
    dom.btnExpand.addEventListener('click', () => {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen?.().catch(() => {});
      } else {
        document.exitFullscreen?.().catch(() => {});
      }
    });
    dom.btnNewChat.addEventListener('click', () => {
      if (isStreaming && currentAbortController) {
        currentAbortController.abort();
      }
      chatMessages = [];
      saveMessages();
      renderAllMessages();
    });

    // Suggestion chips
    dom.suggestionGrid.addEventListener('click', (e) => {
      const chip = e.target.closest('.suggestion-chip');
      if (!chip) return;
      dom.chatInput.value = chip.dataset.prompt || '';
      dom.chatInput.dispatchEvent(new Event('input'));
      dom.chatInput.focus();
      if (chip.dataset.requirePhoto === 'true' && pendingImages.length === 0) {
        dom.imageInput.click();
      }
    });

    // Photo upload, paste, drag & drop
    dom.btnUploadPhoto.addEventListener('click', () => dom.imageInput.click());
    dom.imageInput.addEventListener('change', () => {
      if (dom.imageInput.files?.length) {
        addImageFiles(dom.imageInput.files);
        dom.imageInput.value = '';
      }
    });

    dom.imagePreviewStrip.addEventListener('click', (e) => {
      const rmBtn = e.target.closest('.preview-remove');
      if (!rmBtn) return;
      const id = rmBtn.dataset.removeId;
      pendingImages = pendingImages.filter((img) => img.id !== id);
      renderPendingImages();
      updateSendButtonState();
    });

    dom.chatInput.addEventListener('paste', (e) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      const files = [];
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) files.push(f);
        }
      }
      if (files.length) {
        e.preventDefault();
        addImageFiles(files);
      }
    });

    let dragDepth = 0;
    dom.chatView.addEventListener('dragenter', (e) => {
      if (e.dataTransfer?.types?.includes('Files')) {
        e.preventDefault();
        dragDepth += 1;
        dom.dropOverlay.classList.add('active');
      }
    });
    dom.chatView.addEventListener('dragover', (e) => {
      if (e.dataTransfer?.types?.includes('Files')) {
        e.preventDefault();
      }
    });
    dom.chatView.addEventListener('dragleave', () => {
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) dom.dropOverlay.classList.remove('active');
    });
    dom.chatView.addEventListener('drop', (e) => {
      e.preventDefault();
      dragDepth = 0;
      dom.dropOverlay.classList.remove('active');
      if (e.dataTransfer?.files?.length) {
        addImageFiles(e.dataTransfer.files);
      }
    });

    // Composer input & send
    dom.chatInput.addEventListener('input', () => {
      dom.chatInput.style.height = 'auto';
      dom.chatInput.style.height = `${Math.min(dom.chatInput.scrollHeight, 112)}px`;
      updateSendButtonState();
    });

    dom.chatInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        if (!dom.btnSend.disabled) {
          handleSendOrStop();
        }
      }
    });

    dom.btnSend.addEventListener('click', handleSendOrStop);

    // Message delegated clicks (image lightbox & code copy)
    dom.chatMessages.addEventListener('click', (e) => {
      const img = e.target.closest('.msg-img');
      if (img) {
        openLightbox(img.src);
        return;
      }
      const copyBtn = e.target.closest('.copy-code-btn');
      if (copyBtn) {
        const codeEl = copyBtn.closest('.code-block')?.querySelector('pre code');
        if (codeEl && navigator.clipboard) {
          navigator.clipboard.writeText(codeEl.textContent || '').then(() => {
            copyBtn.textContent = '已复制';
            setTimeout(() => {
              copyBtn.textContent = '复制';
            }, 1500);
          });
        }
      }
    });

    // Settings sheet events
    dom.btnCloseSettings.addEventListener('click', closeSettingsSheet);
    dom.settingsSheet.addEventListener('click', (e) => {
      if (e.target === dom.settingsSheet) closeSettingsSheet();
    });
    dom.settingProvider.addEventListener('change', () => {
      snapshotCurrentProviderDraft();
      editingProvider = dom.settingProvider.value;
      applyProviderFieldsFromDraft(editingProvider);
    });
    dom.modelPresets.addEventListener('click', (e) => {
      const chip = e.target.closest('.preset-chip');
      if (!chip) return;
      dom.settingModel.value = chip.dataset.model || '';
    });
    dom.btnToggleKey.addEventListener('click', () => {
      const isPassword = dom.settingApiKey.type === 'password';
      dom.settingApiKey.type = isPassword ? 'text' : 'password';
      dom.btnToggleKey.textContent = isPassword ? '隐藏' : '显示';
    });
    dom.settingPasscode.addEventListener('input', () => {
      dom.settingPasscode.value = dom.settingPasscode.value.replace(/[^0-9]/g, '');
    });
    dom.btnTestApi.addEventListener('click', testApiConnection);
    dom.btnSaveSettings.addEventListener('click', handleSaveSettings);

    // Lightbox events
    dom.btnCloseLightbox.addEventListener('click', closeLightbox);
    dom.lightbox.addEventListener('click', (e) => {
      if (e.target === dom.lightbox) closeLightbox();
    });

    // Global keyboard shortcuts
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (dom.lightbox.classList.contains('open')) {
          closeLightbox();
          return;
        }
        if (dom.settingsSheet.classList.contains('open')) {
          closeSettingsSheet();
          return;
        }
        if (dom.historySheet.classList.contains('open')) {
          closeHistorySheet();
          return;
        }
        if (activeView === 'chat') {
          openCalcView();
          return;
        }
        resetCalculatorAll();
        return;
      }

      if (activeView !== 'calc' || dom.historySheet.classList.contains('open')) return;

      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        inputDigit(e.key);
      } else if (e.key === '.') {
        e.preventDefault();
        inputDecimal();
      } else if (['+', '-', '*', '/'].includes(e.key)) {
        e.preventDefault();
        selectOperator(e.key);
      } else if (e.key === '%') {
        e.preventDefault();
        applyPercent();
      } else if (e.key === 'Enter' || e.key === '=') {
        e.preventDefault();
        evaluateEquals();
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        backspaceDigit();
      }
    });
  }

  // ==================== INIT ====================
  function init() {
    if (
      window.navigator.standalone === true ||
      window.matchMedia?.('(display-mode: standalone)').matches ||
      window.matchMedia?.('(display-mode: fullscreen)').matches
    ) {
      document.documentElement.classList.add('ios-standalone');
    }
    updateClock();
    setInterval(updateClock, 15000);
    renderCalculator();
    updateModelBadge();
    renderAllMessages();
    updateSendButtonState();
    bindEvents();
  }

  init();
})();
