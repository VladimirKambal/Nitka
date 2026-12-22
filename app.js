(() => {
  'use strict';

  // ============================================================================
  // 1. Константы и утилиты дат
  // ============================================================================

  const STORAGE_KEY = 'nitka.v1';
  const SCHEMA_VERSION = 1;

  const STRIP_BACK_DAYS = 3;
  const STRIP_FORWARD_DAYS = 3;
  const LONG_BOX_STARTS_AFTER_DAYS = 3;
  const MAX_PLAN_AHEAD_DAYS = 30;

  const MAX_TASK_TEXT = 500;
  const MAX_NOTE_TEXT = 120;
  const MAX_AMOUNT_KOPECKS = 9999999999; // 99 999 999,99 ₽
  const TOAST_MS = 4000;
  const UNDO_MS = 5000;

  const NOT_NITKA_MESSAGE = 'Файл не похож на копию Nitka';
  const DAMAGED_FILE_MESSAGE = 'В файле повреждены данные';
  const SAVE_ERROR_MESSAGE = 'Не получилось сохранить на телефоне. Данные могут пропасть после закрытия';

  const MONTHS_GENITIVE = [
    'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
    'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря',
  ];
  const MONTHS_PREPOSITIONAL = [
    'январе', 'феврале', 'марте', 'апреле', 'мае', 'июне',
    'июле', 'августе', 'сентябре', 'октябре', 'ноябре', 'декабре',
  ];
  // Для оборота «за декабрь» нужен винительный падеж, а не предложный.
  const MONTHS_ACCUSATIVE = [
    'январь', 'февраль', 'март', 'апрель', 'май', 'июнь',
    'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь',
  ];
  const MONTHS_SHORT = [
    'янв', 'фев', 'мар', 'апр', 'мая', 'июн',
    'июл', 'авг', 'сен', 'окт', 'ноя', 'дек',
  ];
  const WEEKDAYS_SHORT = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
  const WEEKDAYS_FULL = [
    'воскресенье', 'понедельник', 'вторник', 'среда',
    'четверг', 'пятница', 'суббота',
  ];

  const SVG_NS = 'http://www.w3.org/2000/svg';

  function pad2(value) {
    return String(value).padStart(2, '0');
  }

  function dateKey(date) {
    return `${String(date.getFullYear()).padStart(4, '0')}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
  }

  function todayKey() {
    return dateKey(new Date());
  }

  function isValidDateKey(key) {
    if (typeof key !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
    const [year, month, day] = key.split('-').map(Number);
    if (year < 1000 || year > 9999 || month < 1 || month > 12 || day < 1 || day > 31) return false;
    const check = new Date(0);
    check.setUTCHours(0, 0, 0, 0);
    check.setUTCFullYear(year, month - 1, day);
    return check.getUTCFullYear() === year
      && check.getUTCMonth() === month - 1
      && check.getUTCDate() === day;
  }

  // Полдень локального времени: арифметика дней не зависит от перехода на летнее время.
  function parseDateKey(key) {
    const [year, month, day] = key.split('-').map(Number);
    return new Date(year, month - 1, day, 12, 0, 0, 0);
  }

  function addDaysKey(key, amount) {
    const date = parseDateKey(key);
    date.setDate(date.getDate() + amount);
    return dateKey(date);
  }

  // Возвращает a − b в календарных днях (без влияния часовых поясов и DST).
  function diffDaysKeys(a, b) {
    const [ay, am, ad] = a.split('-').map(Number);
    const [by, bm, bd] = b.split('-').map(Number);
    const aUtc = Date.UTC(ay, am - 1, ad);
    const bUtc = Date.UTC(by, bm - 1, bd);
    return Math.round((aUtc - bUtc) / 86400000);
  }

  function pluralRu(number, forms) {
    const absolute = Math.abs(Math.trunc(number));
    const mod100 = absolute % 100;
    const mod10 = absolute % 10;
    if (mod100 >= 11 && mod100 <= 14) return forms[2];
    if (mod10 === 1) return forms[0];
    if (mod10 >= 2 && mod10 <= 4) return forms[1];
    return forms[2];
  }

  function formatMonthGenitive(date) {
    return MONTHS_GENITIVE[date.getMonth()];
  }

  function formatMonthPrepositional(date) {
    return MONTHS_PREPOSITIONAL[date.getMonth()];
  }

  function formatMonthAccusative(date) {
    return MONTHS_ACCUSATIVE[date.getMonth()];
  }

  function formatDateLong(key, includeYear = false) {
    const date = parseDateKey(key);
    const base = `${date.getDate()} ${formatMonthGenitive(date)}`;
    return includeYear ? `${base} ${date.getFullYear()}` : base;
  }

  function formatDateLongForToday(key, context) {
    return formatDateLong(key, key.slice(0, 4) !== String(context.year));
  }

  function formatShortDayMonth(key) {
    const date = parseDateKey(key);
    return `${date.getDate()} ${MONTHS_SHORT[date.getMonth()]}`;
  }

  function formatDayHeading(key, context) {
    const date = parseDateKey(key);
    if (key === context.today) {
      return `Сегодня, ${date.getDate()} ${formatMonthGenitive(date)}`;
    }
    const includeYear = date.getFullYear() !== context.year;
    const year = includeYear ? ` ${date.getFullYear()}` : '';
    const weekday = WEEKDAYS_FULL[date.getDay()];
    return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)}, ${date.getDate()} ${formatMonthGenitive(date)}${year}`;
  }

  function formatDayAria(key, context, selected) {
    const parts = [formatDateLong(key, key.slice(0, 4) !== String(context.year))];
    if (key === context.today) parts.push('сегодня');
    if (selected) parts.push('выбрано');
    return parts.join(', ');
  }

  function formatRubText(kopecks) {
    const value = typeof kopecks === 'bigint' ? kopecks : BigInt(kopecks);
    const absolute = value < 0n ? -value : value;
    const rubles = absolute / 100n;
    const fraction = absolute % 100n;
    const number = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 })
      .format(rubles)
      .replace(/\u202F/g, '\u00A0');
    return fraction === 0n ? number : `${number},${pad2(fraction)}`;
  }

  function formatRubles(kopecks) {
    return `${formatRubText(kopecks)}\u00A0₽`;
  }

  function makeContext(now = new Date()) {
    const today = dateKey(now);
    const monthKey = today.slice(0, 7);
    return {
      now,
      date: now,
      today,
      year: now.getFullYear(),
      monthKey,
      monthStart: `${monthKey}-01`,
      monthLabel: formatMonthAccusative(now),
      stripStart: addDaysKey(today, -STRIP_BACK_DAYS),
      stripEnd: addDaysKey(today, STRIP_FORWARD_DAYS),
      longBoxStart: addDaysKey(today, LONG_BOX_STARTS_AFTER_DAYS + 1),
      planMax: addDaysKey(today, MAX_PLAN_AHEAD_DAYS),
      tomorrow: addDaysKey(today, 1),
      plus2: addDaysKey(today, 2),
      plus3: addDaysKey(today, 3),
      stripDates: Array.from(
        { length: STRIP_BACK_DAYS + 1 + STRIP_FORWARD_DAYS },
        (_, index) => addDaysKey(today, index - STRIP_BACK_DAYS),
      ),
    };
  }

  function getContext() {
    return makeContext(new Date());
  }

  function prefersReducedMotion() {
    return typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function isIsoTimestamp(value) {
    if (typeof value !== 'string') return false;
    const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?(Z|[+-]\d{2}:\d{2})$/.exec(value);
    if (!match || !isValidDateKey(match[1])) return false;
    const hours = Number(match[2]);
    const minutes = Number(match[3]);
    const seconds = Number(match[4]);
    if (hours > 23 || minutes > 59 || seconds > 59) return false;
    if (match[6] !== 'Z') {
      const offsetHours = Number(match[6].slice(1, 3));
      const offsetMinutes = Number(match[6].slice(4, 6));
      if (offsetHours > 23 || offsetMinutes > 59) return false;
    }
    return Number.isFinite(Date.parse(value));
  }

  function localDayFromIso(isoTimestamp) {
    return dateKey(new Date(isoTimestamp));
  }

  function hasOwn(object, key) {
    return Object.prototype.hasOwnProperty.call(object, key);
  }

  function createId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      try {
        return crypto.randomUUID();
      } catch (error) {
        // Fallback для окружений, где randomUUID объявлен, но недоступен.
      }
    }
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}-${Math.random().toString(36).slice(2, 10)}`;
  }

  // ============================================================================
  // 2. Хранилище, валидация и состояние
  // ============================================================================

  class DataValidationError extends Error {
    constructor(message) {
      super(message);
      this.name = 'DataValidationError';
    }
  }

  function createEmptyState() {
    return { schemaVersion: SCHEMA_VERSION, tasks: [], routines: [], money: [] };
  }

  function isPlainRecord(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  function isSafePositiveInteger(value) {
    return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
  }

  // Валидатор одновременно нормализует объект: копирует только известные поля
  // и обрезает пробелы у текстов дел. Для импорта любая ошибка отклоняет файл целиком.
  function normalizeState(input, today) {
    if (!isPlainRecord(input) || input.schemaVersion !== SCHEMA_VERSION) {
      throw new DataValidationError(NOT_NITKA_MESSAGE);
    }
    if (!Array.isArray(input.tasks) || !Array.isArray(input.routines) || !Array.isArray(input.money)) {
      throw new DataValidationError(DAMAGED_FILE_MESSAGE);
    }

    const fail = () => {
      throw new DataValidationError(DAMAGED_FILE_MESSAGE);
    };
    const usedIds = new Set();
    const takeId = (value) => {
      if (typeof value !== 'string' || value.trim() === '' || usedIds.has(value)) fail();
      usedIds.add(value);
      return value;
    };
    const takeText = (value) => {
      if (typeof value !== 'string') fail();
      const text = value.trim();
      if (text === '' || text.length > MAX_TASK_TEXT) fail();
      return text;
    };
    const takeDate = (value) => {
      if (!isValidDateKey(value)) fail();
      return value;
    };
    const takeCreatedAt = (value) => {
      if (!isIsoTimestamp(value)) fail();
      return value;
    };

    const tasks = input.tasks.map((raw) => {
      if (!isPlainRecord(raw)) fail();
      const id = takeId(raw.id);
      const text = takeText(raw.text);
      const plannedFor = takeDate(raw.plannedFor);
      const createdAt = takeCreatedAt(raw.createdAt);
      if (typeof raw.done !== 'boolean') fail();
      let doneAt;
      if (raw.done) {
        if (!isIsoTimestamp(raw.doneAt)) fail();
        doneAt = raw.doneAt;
      } else {
        if (raw.doneAt !== null) fail();
        doneAt = null;
      }
      return { id, text, plannedFor, createdAt, done: raw.done, doneAt };
    });

    const routines = input.routines.map((raw) => {
      if (!isPlainRecord(raw)) fail();
      const id = takeId(raw.id);
      const text = takeText(raw.text);
      if (raw.frequency !== 'daily') fail();
      const startDate = takeDate(raw.startDate);
      const createdAt = takeCreatedAt(raw.createdAt);
      if (!isPlainRecord(raw.completions)) fail();
      const completionPairs = Object.keys(raw.completions).map((key) => {
        if (!isValidDateKey(key) || key > today) fail();
        const timestamp = raw.completions[key];
        if (!isIsoTimestamp(timestamp)) fail();
        return [key, timestamp];
      });
      return {
        id,
        text,
        frequency: 'daily',
        startDate,
        createdAt,
        completions: Object.fromEntries(completionPairs),
      };
    });

    const money = input.money.map((raw) => {
      if (!isPlainRecord(raw)) fail();
      const id = takeId(raw.id);
      if (raw.kind !== 'expense' && raw.kind !== 'income') fail();
      if (!isSafePositiveInteger(raw.amountKopecks)) fail();
      if (typeof raw.note !== 'string' || raw.note.length > MAX_NOTE_TEXT) fail();
      const date = takeDate(raw.date);
      const createdAt = takeCreatedAt(raw.createdAt);
      return {
        id,
        kind: raw.kind,
        amountKopecks: raw.amountKopecks,
        note: raw.note,
        date,
        createdAt,
      };
    });

    return { schemaVersion: SCHEMA_VERSION, tasks, routines, money };
  }

  function loadInitialState() {
    let raw;
    try {
      raw = localStorage.getItem(STORAGE_KEY);
    } catch (error) {
      return { state: createEmptyState(), recovery: null, readError: true };
    }
    if (raw === null) {
      return { state: createEmptyState(), recovery: null, readError: false };
    }
    try {
      const parsed = JSON.parse(raw);
      const normalized = normalizeState(parsed, todayKey());
      return { state: normalized, recovery: null, readError: false };
    } catch (error) {
      const recovery = { raw, backupKey: null, backupSaved: false };
      try {
        // Повторное открытие с тем же повреждённым значением не плодит копии.
        for (let index = 0; index < localStorage.length; index += 1) {
          const existingKey = localStorage.key(index);
          if (existingKey
            && existingKey.startsWith(`${STORAGE_KEY}.corrupt.`)
            && localStorage.getItem(existingKey) === raw) {
            recovery.backupKey = existingKey;
            recovery.backupSaved = true;
            break;
          }
        }
        if (!recovery.backupSaved) {
          const backupKey = `${STORAGE_KEY}.corrupt.${Date.now()}`;
          localStorage.setItem(backupKey, raw);
          recovery.backupKey = backupKey;
          recovery.backupSaved = true;
        }
      } catch (backupError) {
        // Исходная строка всё равно остаётся в nitka.v1 до явного решения пользователя.
      }
      return { state: createEmptyState(), recovery, readError: false };
    }
  }

  function saveStateToStorage() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch (error) {
      return false;
    }
  }

  const loaded = loadInitialState();
  let state = loaded.state;
  let recovery = loaded.recovery;
  let storageReadError = loaded.readError;
  let dataEpoch = 0;

  function commitState() {
    const saved = saveStateToStorage();
    if (!saved) {
      showToast(SAVE_ERROR_MESSAGE, { error: true, duration: 6000 });
    }
    return saved;
  }

  // Черновики живут только в памяти до перезагрузки и не попадают в localStorage.
  const drafts = {
    tab: 'task',
    taskText: '',
    taskRoutine: false,
    taskDate: null,
    taskDateMode: 'preset',
    moneyKind: 'expense',
    moneyAmount: '',
    moneyNote: '',
    moneyDate: null,
    errors: { taskText: '', taskDate: '', moneyAmount: '', moneyDate: '' },
  };

  function normalizeDrafts(context) {
    if (drafts.taskDate !== null) {
      const valid = isValidDateKey(drafts.taskDate)
        && drafts.taskDate >= context.today
        && drafts.taskDate <= context.planMax;
      if (!valid) {
        drafts.taskDate = null;
        drafts.taskDateMode = 'preset';
        drafts.errors.taskDate = '';
      } else if (drafts.taskDateMode === 'later' && drafts.taskDate <= context.stripEnd) {
        drafts.taskDateMode = 'preset';
        drafts.errors.taskDate = '';
      } else if (drafts.taskDateMode === 'preset' && drafts.taskDate > context.stripEnd) {
        drafts.taskDateMode = 'later';
      }
    }
    if (drafts.moneyDate !== null) {
      const valid = isValidDateKey(drafts.moneyDate)
        && drafts.moneyDate >= context.monthStart
        && drafts.moneyDate <= context.today;
      if (!valid) {
        drafts.moneyDate = null;
        drafts.errors.moneyDate = '';
      }
    }
  }

  function getEffectiveTaskDate(context) {
    return drafts.taskDate === null ? context.today : drafts.taskDate;
  }

  function getEffectiveMoneyDate(context) {
    return drafts.moneyDate === null ? context.today : drafts.moneyDate;
  }

  // ============================================================================
  // 3. DOM-хелперы и инлайн-иконки
  // ============================================================================

  const ICON_SHAPES = {
    plus: [['path', { d: 'M12 5v14M5 12h14' }]],
    list: [['path', { d: 'M5 7h14M5 12h14M5 17h9' }]],
    dots: [
      ['circle', { cx: '5', cy: '12', r: '1.6', fill: 'currentColor', stroke: 'none' }],
      ['circle', { cx: '12', cy: '12', r: '1.6', fill: 'currentColor', stroke: 'none' }],
      ['circle', { cx: '19', cy: '12', r: '1.6', fill: 'currentColor', stroke: 'none' }],
    ],
    calendar: [
      ['rect', { x: '4', y: '5', width: '16', height: '15', rx: '3' }],
      ['path', { d: 'M8 3v4M16 3v4M4 10h16' }],
    ],
    chevron: [['path', { d: 'm7 10 5 5 5-5' }]],
    check: [['path', { d: 'm5 12.5 4.2 4.2L19 7' }]],
    close: [['path', { d: 'M6 6l12 12M18 6 6 18' }]],
    download: [['path', { d: 'M12 4v11m0 0 4-4m-4 4-4-4M5 19h14' }]],
    upload: [['path', { d: 'M12 16V5m0 0L8 9m4-4 4 4M5 19h14' }]],
    trash: [
      ['path', { d: 'M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 11v5M14 11v5' }],
    ],
    warning: [['path', { d: 'M12 8v5M12 16.5v.1' }], ['path', { d: 'M12 3 2.8 19h18.4L12 3Z' }]],
  };

  function svgNode(tag, attributes = {}) {
    const node = document.createElementNS(SVG_NS, tag);
    Object.entries(attributes).forEach(([key, value]) => node.setAttribute(key, String(value)));
    return node;
  }

  function icon(name, extraClass = '') {
    const svg = svgNode('svg', {
      viewBox: '0 0 24 24',
      class: `icon${extraClass ? ` ${extraClass}` : ''}`,
      'aria-hidden': 'true',
      focusable: 'false',
    });
    (ICON_SHAPES[name] || []).forEach(([tag, attributes]) => {
      svg.append(svgNode(tag, attributes));
    });
    return svg;
  }

  function brandMark() {
    const svg = svgNode('svg', {
      viewBox: '0 0 32 32',
      class: 'brand-mark',
      'aria-hidden': 'true',
      focusable: 'false',
    });
    svg.append(svgNode('rect', {
      x: '1', y: '1', width: '30', height: '30', rx: '10', fill: '#1d2330', stroke: 'rgba(255,255,255,.1)',
    }));
    // Нить-«N» с узелками дней.
    svg.append(svgNode('path', {
      d: 'M10 22V10l12 12V10', fill: 'none', stroke: '#b7f36b', 'stroke-width': '3.4',
      'stroke-linecap': 'round', 'stroke-linejoin': 'round',
    }));
    [[10, 22], [22, 10]].forEach(([cx, cy]) => {
      svg.append(svgNode('circle', { cx, cy, r: '2.7', fill: '#b7f36b' }));
    });
    return svg;
  }

  // Создаёт узел; пользовательские строки попадают только как TextNode.
  function h(tag, attributes = {}, ...children) {
    const element = document.createElement(tag);
    Object.entries(attributes || {}).forEach(([key, value]) => {
      if (value === null || value === undefined || value === false) return;
      if (key === 'class') {
        element.className = value;
      } else if (key === 'dataset') {
        Object.entries(value).forEach(([dataKey, dataValue]) => {
          if (dataValue !== null && dataValue !== undefined) element.dataset[dataKey] = String(dataValue);
        });
      } else if (key === 'checked' || key === 'disabled' || key === 'hidden' || key === 'value') {
        element[key] = value;
      } else if (value === true) {
        element.setAttribute(key, '');
      } else {
        element.setAttribute(key, String(value));
      }
    });

    const append = (child) => {
      if (child === null || child === undefined || child === false) return;
      if (Array.isArray(child)) {
        child.forEach(append);
      } else if (child instanceof Node) {
        element.append(child);
      } else {
        element.append(document.createTextNode(String(child)));
      }
    };
    children.forEach(append);
    return element;
  }

  // ============================================================================
  // 4. Состояние интерфейса, тосты и модальные слои
  // ============================================================================

  const app = document.getElementById('app');
  const bottomNav = document.getElementById('bottom-nav');
  const toastRegion = document.getElementById('toast-region');
  const overlayRoot = document.getElementById('overlay-root');
  const importInput = document.getElementById('import-file');

  let currentRoute = { screen: 'add', date: null };
  let lastTodayKey = todayKey();
  let activeModal = null;
  let toastTimer = null;
  let submitLocked = false;
  let lastRingSignature = null;

  function hideToast(immediate = true) {
    window.clearTimeout(toastTimer);
    toastTimer = null;
    const current = toastRegion.firstElementChild;
    if (!current) return;
    if (immediate || prefersReducedMotion()) {
      toastRegion.replaceChildren();
      return;
    }
    current.classList.add('is-leaving');
    toastTimer = window.setTimeout(() => {
      if (toastRegion.firstElementChild === current) toastRegion.replaceChildren();
    }, 160);
  }

  // Один тост за раз: новый вызов заменяет предыдущий вместе с его действием.
  function showToast(text, options = {}) {
    const { actionLabel = null, onAction = null, duration = TOAST_MS, error = false } = options;
    window.clearTimeout(toastTimer);
    const toast = h(
      'div',
      { class: `toast${error ? ' toast--error' : ''}`, role: error ? 'alert' : 'status' },
      h('span', { class: 'toast-text' }, text),
    );
    if (actionLabel) {
      const actionButton = h('button', { type: 'button', class: 'toast-action' }, actionLabel);
      actionButton.addEventListener('click', () => {
        hideToast(true);
        if (typeof onAction === 'function') onAction();
      });
      toast.append(actionButton);
    }
    toastRegion.replaceChildren(toast);
    toastTimer = window.setTimeout(() => {
      hideToast(false);
    }, duration);
  }

  function replaceHash(hash) {
    try {
      history.replaceState(null, '', hash);
    } catch (error) {
      location.hash = hash;
    }
  }

  function closeActiveModal(restoreFocus = true) {
    if (!activeModal) return;
    const modal = activeModal;
    activeModal = null;
    modal.backdrop.remove();
    app.inert = false;
    bottomNav.inert = false;
    document.body.classList.remove('modal-open');
    if (typeof modal.onClose === 'function') modal.onClose();
    if (restoreFocus && modal.trigger && modal.trigger.isConnected
      && typeof modal.trigger.focus === 'function') {
      modal.trigger.focus({ preventScroll: true });
    }
  }

  function openModal(panel, options = {}) {
    const oldTrigger = activeModal ? activeModal.trigger : null;
    const hasTrigger = Object.prototype.hasOwnProperty.call(options, 'trigger');
    const nextTrigger = hasTrigger
      ? options.trigger
      : oldTrigger || (document.activeElement instanceof HTMLElement ? document.activeElement : null);

    if (activeModal) {
      activeModal.onClose = null;
      closeActiveModal(false);
    }

    const backdrop = h(
      'div',
      { class: `overlay-backdrop${options.center ? ' overlay-backdrop--center' : ''}` },
      panel,
    );
    backdrop.addEventListener('click', (event) => {
      if (event.target === backdrop) closeActiveModal();
    });
    overlayRoot.replaceChildren(backdrop);
    app.inert = true;
    bottomNav.inert = true;
    document.body.classList.add('modal-open');
    activeModal = {
      backdrop,
      panel,
      trigger: nextTrigger,
      onClose: typeof options.onClose === 'function' ? options.onClose : null,
    };

    const autofocusTarget = panel.querySelector('[data-autofocus]');
    (autofocusTarget || panel).focus({ preventScroll: true });
  }

  function handleModalKeydown(event) {
    if (!activeModal) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      closeActiveModal();
      return;
    }
    if (event.key !== 'Tab') return;
    const focusable = Array.from(activeModal.panel.querySelectorAll(
      'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
    )).filter((element) => element.getClientRects().length > 0);
    if (focusable.length === 0) {
      event.preventDefault();
      activeModal.panel.focus({ preventScroll: true });
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && (document.activeElement === first || document.activeElement === activeModal.panel)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function buildSheetAction(action) {
    const button = h(
      'button',
      {
        type: 'button',
        class: `sheet-action${action.danger ? ' sheet-action--danger' : ''}`,
        disabled: Boolean(action.disabled),
      },
      action.iconName
        ? h('span', { class: 'sheet-action-icon', 'aria-hidden': 'true' }, icon(action.iconName))
        : null,
      h(
        'span',
        { class: 'sheet-action-copy' },
        h('span', { class: 'sheet-action-title' }, action.title),
        action.note ? h('span', { class: 'sheet-action-note' }, action.note) : null,
      ),
    );
    button.addEventListener('click', action.onClick);
    return button;
  }

  function openSheet(options) {
    const titleId = 'modal-title';
    const closeButton = h(
      'button',
      { type: 'button', class: 'sheet-close', 'aria-label': 'Закрыть' },
      icon('close'),
    );
    closeButton.addEventListener('click', () => closeActiveModal());

    const panel = h(
      'section',
      {
        class: 'sheet',
        role: 'dialog',
        'aria-modal': 'true',
        'aria-labelledby': titleId,
        tabindex: '-1',
      },
      h('div', { class: 'sheet-grabber', 'aria-hidden': 'true' }),
      h(
        'div',
        { class: 'sheet-head' },
        h('h2', { class: 'sheet-title', id: titleId }, options.title),
        closeButton,
      ),
      options.description ? h('p', { class: 'sheet-description' }, options.description) : null,
      options.itemText ? h('p', { class: 'sheet-item' }, options.itemText) : null,
      h('div', { class: 'sheet-actions' }, (options.actions || []).map(buildSheetAction)),
      options.note ? h('p', { class: 'sheet-note' }, options.note) : null,
    );
    openModal(panel);
  }

  function openConfirm(options, triggerOverride) {
    const titleId = 'modal-title';
    const textId = 'modal-text';
    let settled = false;

    const cancelButton = h(
      'button',
      { type: 'button', class: 'quiet-button', 'data-autofocus': true },
      options.cancelLabel || 'Отмена',
    );
    const confirmButton = h(
      'button',
      { type: 'button', class: options.danger === false ? 'secondary-button' : 'danger-button' },
      options.confirmLabel || 'Продолжить',
    );

    const panel = h(
      'section',
      {
        class: 'dialog',
        role: 'alertdialog',
        'aria-modal': 'true',
        'aria-labelledby': titleId,
        'aria-describedby': textId,
        tabindex: '-1',
      },
      h(
        'span',
        { class: `dialog-icon${options.danger === false ? '' : ' dialog-icon--danger'}`, 'aria-hidden': 'true' },
        icon(options.iconName || 'warning'),
      ),
      h('h2', { class: 'dialog-title', id: titleId }, options.title),
      h('p', { class: 'dialog-text', id: textId }, options.text),
      h('div', { class: 'dialog-actions' }, cancelButton, confirmButton),
    );

    const finish = (confirmed) => {
      if (settled) return;
      settled = true;
      closeActiveModal(false);
      if (confirmed) {
        if (typeof options.onConfirm === 'function') options.onConfirm();
      } else if (typeof options.onCancel === 'function') {
        options.onCancel();
      }
    };
    cancelButton.addEventListener('click', () => finish(false));
    confirmButton.addEventListener('click', () => finish(true));

    const modalOptions = {
      center: true,
      trigger: triggerOverride === undefined ? (activeModal ? activeModal.trigger : null) : triggerOverride,
      onClose: () => {
        if (!settled) {
          settled = true;
          if (typeof options.onCancel === 'function') options.onCancel();
        }
      },
    };
    // Если триггер не передан явно, openModal сам запомнит текущий активный элемент.
    if (triggerOverride === undefined && !activeModal) delete modalOptions.trigger;
    openModal(panel, modalOptions);
  }

  // ============================================================================
  // 5. Общие действия: экспорт, импорт, удаление с отменой
  // ============================================================================

  function openFilePicker() {
    importInput.value = '';
    importInput.click();
  }

  function exportBackup() {
    const json = JSON.stringify(state, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = h('a', { href: url, download: `nitka-backup-${todayKey()}.json` });
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    showToast('Копия сохранена', { duration: 3000 });
  }

  function openDataSheet() {
    if (activeModal) return;
    const recovering = Boolean(recovery);
    openSheet({
      title: 'Данные',
      description: 'Nitka хранит всё только в этом браузере. Резервная копия — обычный JSON-файл, который можно сохранить или перенести на другое устройство.',
      actions: [
        {
          title: 'Экспортировать копию',
          note: recovering
            ? 'Сначала восстанови копию или начни с пустого списка'
            : 'Скачать JSON со всеми делами, рутинами и операциями',
          iconName: 'download',
          disabled: recovering,
          onClick: () => {
            if (recovery) return;
            closeActiveModal();
            exportBackup();
          },
        },
        {
          title: 'Импортировать копию',
          note: 'Заменить текущие данные после подтверждения',
          iconName: 'upload',
          onClick: () => openFilePicker(),
        },
      ],
      note: 'Данные не отправляются в сеть. Импорт заменяет всё содержимое — режима слияния нет.',
    });
  }

  async function handleImportFile(event) {
    const file = event.target.files && event.target.files[0];
    event.target.value = '';
    if (!file) return;

    const trigger = activeModal
      ? activeModal.trigger
      : (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    if (activeModal) closeActiveModal(false);

    let parsed;
    try {
      parsed = JSON.parse(await file.text());
    } catch (error) {
      showToast(NOT_NITKA_MESSAGE, { error: true, duration: 6000 });
      if (trigger && trigger.isConnected) trigger.focus({ preventScroll: true });
      return;
    }

    let candidate;
    try {
      candidate = normalizeState(parsed, todayKey());
    } catch (error) {
      const message = error instanceof DataValidationError ? error.message : DAMAGED_FILE_MESSAGE;
      showToast(message, { error: true, duration: 6000 });
      if (trigger && trigger.isConnected) trigger.focus({ preventScroll: true });
      return;
    }

    openConfirm(
      {
        title: 'Импортировать копию?',
        text: 'Импорт заменит все текущие дела, регулярные дела и операции. Продолжить?',
        confirmLabel: 'Заменить',
        cancelLabel: 'Отмена',
        iconName: 'upload',
        onConfirm: () => applyImportedState(candidate),
      },
      trigger,
    );
  }

  function applyImportedState(imported) {
    dataEpoch += 1;
    state = imported;
    resetAllDrafts();
    const saved = saveStateToStorage();
    if (saved) {
      recovery = null;
      storageReadError = false;
      renderApp({ focusMain: true });
      showToast('Копия загружена', { duration: 3500 });
    } else {
      renderApp({ focusMain: true });
      showToast(SAVE_ERROR_MESSAGE, { error: true, duration: 6000 });
    }
  }

  function beginStartEmpty() {
    const firstTrigger = activeModal
      ? activeModal.trigger
      : (document.activeElement instanceof HTMLElement ? document.activeElement : null);

    openConfirm({
      title: 'Начать с пустого списка?',
      text: 'Приложение не смогло прочитать сохранённые данные. Продолжить?',
      cancelLabel: 'Отмена',
      confirmLabel: 'Продолжить',
      iconName: 'warning',
      onConfirm: () => {
        openConfirm({
          title: 'Точно начать с пустого списка?',
          text: recovery && recovery.backupSaved
            ? 'Повреждённые данные останутся в отдельной резервной записи, но Nitka начнёт с пустых списков.'
            : 'Отдельную копию повреждённых данных сохранить не удалось. После продолжения Nitka начнёт с пустых списков.',
          cancelLabel: 'Отмена',
          confirmLabel: 'Начать с пустого списка',
          iconName: 'warning',
          onConfirm: resetToEmptyState,
        }, firstTrigger);
      },
    }, firstTrigger);
  }

  function resetToEmptyState() {
    dataEpoch += 1;
    state = createEmptyState();
    resetAllDrafts();
    const saved = saveStateToStorage();
    if (saved) {
      recovery = null;
      storageReadError = false;
      lastRingSignature = null;
      renderApp({ focusMain: true });
      showToast('Готово', { duration: 3000 });
    } else {
      renderApp({ focusMain: true });
      showToast(SAVE_ERROR_MESSAGE, { error: true, duration: 6000 });
    }
  }

  function findItem(type, id) {
    if (type === 'task') return state.tasks.find((item) => item.id === id) || null;
    if (type === 'routine') return state.routines.find((item) => item.id === id) || null;
    if (type === 'money') return state.money.find((item) => item.id === id) || null;
    return null;
  }

  function deleteWithUndo(type, id) {
    const collection = type === 'task' ? state.tasks : type === 'routine' ? state.routines : state.money;
    const index = collection.findIndex((item) => item.id === id);
    if (index === -1) return;
    const original = collection[index];
    const epoch = dataEpoch;
    const message = type === 'routine'
      ? 'Регулярное дело удалено'
      : type === 'money' ? 'Операция удалена' : 'Дело удалено';

    collection.splice(index, 1);
    const saved = commitState();
    renderApp({ focusMain: true });
    if (!saved) return;

    showToast(message, {
      actionLabel: 'Вернуть',
      duration: UNDO_MS,
      onAction: () => {
        if (epoch !== dataEpoch) return;
        const target = type === 'task' ? state.tasks : type === 'routine' ? state.routines : state.money;
        if (target.some((item) => item.id === original.id)) return;
        target.splice(Math.min(index, target.length), 0, original);
        const restored = commitState();
        renderApp({ focusMain: true });
        if (restored) showToast('Готово', { duration: 2200 });
      },
    });
  }

  function openDeleteSheet(type, id) {
    const item = findItem(type, id);
    if (!item) return;
    const isRoutine = type === 'routine';
    openSheet({
      title: isRoutine ? 'Удалить регулярное дело?' : 'Удалить дело?',
      description: isRoutine
        ? 'Исчезнет из всех дней, включая выполненные. Это можно будет вернуть в течение нескольких секунд.'
        : 'Дело исчезнет из ленты. Вернуть его можно будет в течение нескольких секунд.',
      itemText: item.text,
      actions: [
        {
          title: isRoutine ? 'Удалить регулярное дело' : 'Удалить дело',
          iconName: 'trash',
          danger: true,
          onClick: () => {
            closeActiveModal(false);
            deleteWithUndo(type, id);
          },
        },
      ],
      note: isRoutine ? 'Вместе с шаблоном удалятся все отметки за прошлые дни.' : null,
    });
  }

  // ============================================================================
  // 6. Форма «Добавить»
  // ============================================================================

  function autoGrowTextarea(textarea) {
    if (!textarea) return;
    textarea.style.height = 'auto';
    const nextHeight = Math.min(Math.max(textarea.scrollHeight + 2, 92), 190);
    textarea.style.height = `${nextHeight}px`;
  }

  function clearFieldError(field, context) {
    if (!drafts.errors[field]) return false;
    drafts.errors[field] = '';
    if (field === 'taskText') {
      const errorNode = document.getElementById('task-text-error');
      const input = document.getElementById('task-text');
      if (errorNode) errorNode.textContent = '';
      if (input) input.setAttribute('aria-invalid', 'false');
    } else if (field === 'taskDate') {
      const errorNode = document.getElementById('task-date-error');
      const input = document.getElementById('task-date');
      if (errorNode) errorNode.textContent = '';
      if (input) input.setAttribute('aria-invalid', 'false');
    } else if (field === 'moneyAmount') {
      const errorNode = document.getElementById('money-amount-error');
      const input = document.getElementById('money-amount');
      const wrap = document.getElementById('amount-wrap');
      if (errorNode) errorNode.textContent = '';
      if (input) input.setAttribute('aria-invalid', 'false');
      if (wrap) wrap.classList.remove('is-invalid');
    } else if (field === 'moneyDate') {
      const errorNode = document.getElementById('money-date-error');
      const input = document.getElementById('money-date');
      if (errorNode) errorNode.textContent = '';
      if (input) input.setAttribute('aria-invalid', 'false');
    }
    return true;
  }

  function buildTaskForm(context) {
    const effectiveDate = getEffectiveTaskDate(context);
    const laterMode = drafts.taskDateMode === 'later';
    const textError = drafts.errors.taskText;
    const dateError = drafts.errors.taskDate;
    const textareaId = 'task-text';
    const errorId = 'task-text-error';

    const textarea = h(
      'textarea',
      {
        class: 'textarea',
        id: textareaId,
        name: 'task-text',
        rows: '2',
        maxlength: MAX_TASK_TEXT,
        placeholder: 'Например, позвонить в поликлинику',
        autocomplete: 'off',
        'aria-invalid': textError ? 'true' : 'false',
        'aria-describedby': `${errorId} task-text-count`,
      },
      drafts.taskText,
    );

    const textErrorNode = h('p', { class: 'field-error', id: errorId, role: 'alert' }, textError);
    const countNode = h('span', { class: 'char-count', id: 'task-text-count' }, `${drafts.taskText.length} / ${MAX_TASK_TEXT}`);

    const dateTargets = [
      { key: context.today, label: `Сегодня · ${formatShortDayMonth(context.today)}` },
      { key: context.tomorrow, label: `Завтра · ${WEEKDAYS_SHORT[parseDateKey(context.tomorrow).getDay()]}, ${formatShortDayMonth(context.tomorrow)}` },
      { key: context.plus2, label: `${WEEKDAYS_SHORT[parseDateKey(context.plus2).getDay()]}, ${formatShortDayMonth(context.plus2)}` },
      { key: context.plus3, label: `${WEEKDAYS_SHORT[parseDateKey(context.plus3).getDay()]}, ${formatShortDayMonth(context.plus3)}` },
    ];
    const chipButtons = dateTargets.map(({ key, label }) => {
      const pressed = !laterMode && effectiveDate === key;
      return h(
        'button',
        {
          type: 'button',
          class: 'date-chip',
          id: `task-chip-${key}`,
          'data-action': 'set-task-date',
          'data-date': key,
          'aria-pressed': pressed ? 'true' : 'false',
        },
        label,
      );
    });

    let laterLabel = 'Позже…';
    if (laterMode && isValidDateKey(effectiveDate)) {
      laterLabel = `Позже · ${formatDateLong(effectiveDate, effectiveDate.slice(0, 4) !== String(context.year))}`;
    }
    const laterChip = h(
      'button',
      {
        type: 'button',
        class: 'date-chip date-chip--later',
        id: 'task-chip-later',
        'data-action': 'set-task-date',
        'data-date': 'later',
        'aria-pressed': laterMode ? 'true' : 'false',
      },
      laterLabel,
    );

    const dateInput = h('input', {
      type: 'date',
      class: 'date-input',
      id: 'task-date',
      min: context.longBoxStart,
      max: context.planMax,
      value: laterMode ? effectiveDate : '',
      'aria-invalid': dateError ? 'true' : 'false',
      'aria-describedby': 'task-date-error',
    });

    const laterPicker = h(
      'div',
      { class: 'later-picker', id: 'task-later-picker', hidden: !laterMode },
      h('label', { class: 'mini-label', for: 'task-date' }, 'Дата в долгом ящике'),
      dateInput,
    );

    const dateErrorNode = h('p', { class: 'field-error', id: 'task-date-error', role: 'alert' }, dateError);

    const routineInput = h('input', {
      type: 'checkbox',
      class: 'switch-input',
      id: 'task-routine',
      role: 'switch',
      checked: drafts.taskRoutine,
      'aria-checked': drafts.taskRoutine ? 'true' : 'false',
      'aria-describedby': drafts.taskRoutine ? 'task-routine-hint' : null,
    });
    const routineRow = h(
      'label',
      { class: 'switch-row', for: 'task-routine' },
      h(
        'span',
        { class: 'switch-copy' },
        h('span', { class: 'switch-title' }, 'Каждый день'),
        h('span', { class: 'switch-sub' }, 'Один раз в день, без переносов'),
      ),
      h(
        'span',
        { class: 'switch-control' },
        routineInput,
        h('span', { class: 'switch-track', 'aria-hidden': 'true' }, h('span', { class: 'switch-thumb' })),
      ),
    );

    const routineBox = h(
      'div',
      { class: 'routine-box' },
      routineRow,
      drafts.taskRoutine
        ? h(
          'p',
          { class: 'routine-hint', id: 'task-routine-hint' },
          'Будет появляться каждый день с выбранной даты. Пропущенный день не копится.',
        )
        : null,
    );

    const submitLabel = drafts.taskRoutine ? 'Добавить регулярное дело' : 'Добавить дело';
    const form = h(
      'form',
      { class: 'form-card form-stack', id: 'task-form', novalidate: true, autocomplete: 'off' },
      h(
        'div',
        { class: 'field' },
        h('label', { class: 'field-label', for: textareaId }, 'Что сделать'),
        textarea,
        h('div', { class: 'field-foot' }, textErrorNode, countNode),
      ),
      h(
        'fieldset',
        { class: 'planner' },
        h('legend', { class: 'planner-legend' }, drafts.taskRoutine ? 'Начать с' : 'Когда'),
        h('div', { class: 'date-chips', role: 'group', 'aria-label': 'День' }, ...chipButtons, laterChip),
        laterPicker,
        dateErrorNode,
        routineBox,
      ),
      h('button', { type: 'submit', class: 'primary-button form-submit', id: 'task-submit' }, icon('plus', 'icon--plus'), h('span', {}, submitLabel)),
    );

    textarea.addEventListener('input', () => {
      drafts.taskText = textarea.value;
      countNode.textContent = `${drafts.taskText.length} / ${MAX_TASK_TEXT}`;
      clearFieldError('taskText', context);
      autoGrowTextarea(textarea);
    });

    const onDateInput = () => {
      drafts.taskDate = dateInput.value;
      clearFieldError('taskDate', context);
    };
    dateInput.addEventListener('input', onDateInput);
    dateInput.addEventListener('change', onDateInput);

    routineInput.addEventListener('change', () => {
      drafts.taskRoutine = routineInput.checked;
      drafts.errors.taskDate = '';
      renderApp({ focusAfter: 'task-routine' });
    });

    form.addEventListener('submit', handleTaskSubmit);
    return form;
  }

  function buildMoneyForm(context) {
    const amountError = drafts.errors.moneyAmount;
    const dateError = drafts.errors.moneyDate;

    const kindButton = (kind, label) => h(
      'button',
      {
        type: 'button',
        class: 'segmented-option',
        id: `money-kind-${kind}`,
        'data-action': 'set-money-kind',
        'data-kind': kind,
        'aria-pressed': drafts.moneyKind === kind ? 'true' : 'false',
      },
      label,
    );

    const amountInput = h('input', {
      type: 'text',
      class: 'amount-input',
      id: 'money-amount',
      name: 'money-amount',
      inputmode: 'decimal',
      placeholder: '0',
      maxlength: '24',
      autocomplete: 'off',
      value: drafts.moneyAmount,
      'aria-invalid': amountError ? 'true' : 'false',
      'aria-describedby': 'money-amount-error',
    });
    const amountErrorNode = h('p', { class: 'field-error', id: 'money-amount-error', role: 'alert' }, amountError);
    const amountWrap = h(
      'div',
      { class: `amount-wrap${amountError ? ' is-invalid' : ''}`, id: 'amount-wrap' },
      amountInput,
      h('span', { class: 'amount-currency', 'aria-hidden': 'true' }, '₽'),
    );

    const noteInput = h('input', {
      type: 'text',
      class: 'text-input',
      id: 'money-note',
      name: 'money-note',
      maxlength: MAX_NOTE_TEXT,
      placeholder: 'На что / откуда: кофе, зарплата…',
      autocomplete: 'off',
      value: drafts.moneyNote,
    });

    const dateInput = h('input', {
      type: 'date',
      class: 'date-input',
      id: 'money-date',
      min: context.monthStart,
      max: context.today,
      value: getEffectiveMoneyDate(context),
      'aria-invalid': dateError ? 'true' : 'false',
      'aria-describedby': 'money-date-error',
    });
    const dateErrorNode = h('p', { class: 'field-error', id: 'money-date-error', role: 'alert' }, dateError);

    const submitLabel = drafts.moneyKind === 'expense' ? 'Добавить расход' : 'Добавить доход';
    const form = h(
      'form',
      { class: 'form-card form-stack', id: 'money-form', novalidate: true, autocomplete: 'off' },
      h(
        'fieldset',
        { class: 'field' },
        h('legend', { class: 'field-label' }, 'Тип'),
        h(
          'div',
          { class: 'segmented segmented--inner', role: 'group', 'aria-label': 'Тип операции' },
          kindButton('expense', 'Расход'),
          kindButton('income', 'Доход'),
        ),
      ),
      h(
        'div',
        { class: 'amount-field' },
        h('label', { class: 'field-label', for: 'money-amount' }, 'Сумма'),
        amountWrap,
        amountErrorNode,
      ),
      h(
        'div',
        { class: 'field' },
        h('label', { class: 'field-label', for: 'money-note' }, h('span', {}, 'Заметка'), h('span', { class: 'field-label-note' }, 'необязательно')),
        noteInput,
      ),
      h(
        'div',
        { class: 'field' },
        h('label', { class: 'field-label', for: 'money-date' }, 'Дата'),
        dateInput,
        dateErrorNode,
      ),
      h('button', { type: 'submit', class: 'primary-button form-submit', id: 'money-submit' }, icon('plus', 'icon--plus'), h('span', {}, submitLabel)),
    );

    amountInput.addEventListener('input', () => {
      drafts.moneyAmount = amountInput.value;
      clearFieldError('moneyAmount', context);
    });
    noteInput.addEventListener('input', () => {
      drafts.moneyNote = noteInput.value;
    });
    const onDateInput = () => {
      drafts.moneyDate = dateInput.value;
      clearFieldError('moneyDate', context);
    };
    dateInput.addEventListener('input', onDateInput);
    dateInput.addEventListener('change', onDateInput);
    form.addEventListener('submit', handleMoneySubmit);
    return form;
  }

  function buildAddScreen(context) {
    const head = h(
      'header',
      { class: 'screen-head' },
      h('p', { class: 'eyebrow' }, 'Новая запись'),
      h('h1', { class: 'screen-title' }, 'Добавить'),
      h('p', { class: 'lede' }, 'Запиши, что не хочется держать в голове.'),
    );

    const tabs = h(
      'div',
      { class: 'segmented', role: 'group', 'aria-label': 'Что добавить' },
      h(
        'button',
        {
          type: 'button',
          class: 'segmented-option',
          id: 'tab-task',
          'data-action': 'switch-tab',
          'data-tab': 'task',
          'aria-pressed': drafts.tab === 'task' ? 'true' : 'false',
        },
        icon('check'),
        h('span', {}, 'Дело'),
      ),
      h(
        'button',
        {
          type: 'button',
          class: 'segmented-option',
          id: 'tab-money',
          'data-action': 'switch-tab',
          'data-tab': 'money',
          'aria-pressed': drafts.tab === 'money' ? 'true' : 'false',
        },
        icon('calendar'),
        h('span', {}, 'Деньги'),
      ),
    );

    return h(
      'div',
      { class: 'add-view' },
      head,
      tabs,
      drafts.tab === 'task' ? buildTaskForm(context) : buildMoneyForm(context),
    );
  }

  function clearAllDraftErrors() {
    drafts.errors = { taskText: '', taskDate: '', moneyAmount: '', moneyDate: '' };
  }

  function resetTaskDraft() {
    drafts.taskText = '';
    drafts.taskRoutine = false;
    drafts.taskDate = null;
    drafts.taskDateMode = 'preset';
    drafts.errors.taskText = '';
    drafts.errors.taskDate = '';
  }

  function resetMoneyDraft() {
    drafts.moneyKind = 'expense';
    drafts.moneyAmount = '';
    drafts.moneyNote = '';
    drafts.moneyDate = null;
    drafts.errors.moneyAmount = '';
    drafts.errors.moneyDate = '';
  }

  function resetAllDrafts() {
    drafts.tab = 'task';
    resetTaskDraft();
    resetMoneyDraft();
  }

  function handleTaskSubmit(event) {
    event.preventDefault();
    if (submitLocked) return;
    if (checkDayChange()) {
      renderApp();
      return;
    }

    const context = getContext();
    const text = drafts.taskText.trim();
    const date = drafts.taskDate === null ? context.today : drafts.taskDate;
    let textError = '';
    let dateError = '';

    if (text === '') textError = 'Напиши, что нужно сделать';
    else if (text.length > MAX_TASK_TEXT) textError = `Текст дела — не больше ${MAX_TASK_TEXT} символов`;

    if (!isValidDateKey(date) || date < context.today || date > context.planMax) {
      dateError = 'Можно выбрать сегодня или любой день в пределах месяца вперёд';
    }

    drafts.errors.taskText = textError;
    drafts.errors.taskDate = dateError;
    if (textError || dateError) {
      renderApp({
        focusAfter: textError ? 'task-text' : (drafts.taskDateMode === 'later' ? 'task-date' : 'task-chip-later'),
        skipNormalize: true,
      });
      return;
    }

    submitLocked = true;
    const nowIso = new Date().toISOString();
    const isRoutine = drafts.taskRoutine;
    const isLater = date > context.stripEnd;
    const createdAt = nowIso;

    if (isRoutine) {
      state.routines.push({
        id: createId(),
        text,
        frequency: 'daily',
        startDate: date,
        createdAt,
        completions: {},
      });
    } else {
      state.tasks.push({
        id: createId(),
        text,
        plannedFor: date,
        createdAt,
        done: false,
        doneAt: null,
      });
    }

    const saved = commitState();
    resetTaskDraft();
    renderApp({ focusAfter: 'task-text' });

    if (saved) {
      let message = isRoutine ? 'Регулярное дело добавлено' : 'Дело добавлено';
      if (isLater) message += ' в долгий ящик';
      showToast(message, {
        actionLabel: isLater ? null : 'Показать',
        onAction: isLater ? null : () => {
          hideToast(true);
          if (location.hash === `#/day/${date}`) renderApp({ focusScreen: true });
          else location.hash = `#/day/${date}`;
        },
        duration: TOAST_MS,
      });
    }
    submitLocked = false;
  }

  function parseAmountToKopecks(raw) {
    const compact = String(raw).replace(/[\s\u00A0\u202F]/g, '').trim();
    if (compact === '') return { ok: false, error: 'Введи сумму' };
    const match = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(compact);
    if (!match) {
      return { ok: false, error: 'Введи сумму цифрами, не больше двух знаков после запятой' };
    }
    const rublesDigits = match[1].replace(/^0+(?=\d)/, '');
    if (rublesDigits.length > 8) {
      return { ok: false, error: 'Сумма должна быть от 0,01 до 99 999 999,99 ₽' };
    }
    const fraction = (match[2] || '').padEnd(2, '0');
    const kopecks = Number(rublesDigits) * 100 + Number(fraction);
    if (!Number.isSafeInteger(kopecks) || kopecks < 1 || kopecks > MAX_AMOUNT_KOPECKS) {
      return { ok: false, error: 'Сумма должна быть от 0,01 до 99 999 999,99 ₽' };
    }
    return { ok: true, value: kopecks };
  }

  function handleMoneySubmit(event) {
    event.preventDefault();
    if (submitLocked) return;
    if (checkDayChange()) {
      renderApp();
      return;
    }

    const context = getContext();
    const amount = parseAmountToKopecks(drafts.moneyAmount);
    const date = drafts.moneyDate === null ? context.today : drafts.moneyDate;
    let amountError = '';
    let dateError = '';

    if (!amount.ok) amountError = amount.error;
    if (!isValidDateKey(date) || date < context.monthStart || date > context.today) {
      dateError = 'Можно выбрать дату с 1 числа текущего месяца по сегодняшний день';
    }

    drafts.errors.moneyAmount = amountError;
    drafts.errors.moneyDate = dateError;
    if (amountError || dateError) {
      renderApp({ focusAfter: amountError ? 'money-amount' : 'money-date', skipNormalize: true });
      return;
    }

    submitLocked = true;
    const kind = drafts.moneyKind;
    state.money.push({
      id: createId(),
      kind,
      amountKopecks: amount.value,
      note: drafts.moneyNote.trim(),
      date,
      createdAt: new Date().toISOString(),
    });
    const saved = commitState();
    const toastMessage = `${kind === 'expense' ? 'Расход' : 'Доход'} добавлен · ${formatRubles(amount.value)}`;
    resetMoneyDraft();
    renderApp({ focusAfter: 'money-amount' });
    if (saved) showToast(toastMessage, { duration: TOAST_MS });
    submitLocked = false;
  }

  // ============================================================================
  // 7. Лента: выборки, сортировки и карточки
  // ============================================================================

  function compareCreatedAtAsc(a, b) {
    const difference = Date.parse(a.createdAt) - Date.parse(b.createdAt);
    if (difference !== 0) return difference;
    return a.id.localeCompare(b.id);
  }

  function getActiveItems(context, selected) {
    const routines = [];
    const carried = [];
    const scheduled = [];
    if (selected < context.today) {
      return { routines, carried, scheduled };
    }

    state.routines
      .filter((routine) => routine.startDate <= selected && !hasOwn(routine.completions, selected))
      .sort(compareCreatedAtAsc)
      .forEach((routine) => routines.push(routine));

    state.tasks
      .filter((task) => !task.done && task.plannedFor === selected)
      .sort(compareCreatedAtAsc)
      .forEach((task) => scheduled.push(task));

    if (selected === context.today) {
      state.tasks
        .filter((task) => !task.done && task.plannedFor < context.today)
        .sort((a, b) => a.plannedFor.localeCompare(b.plannedFor) || compareCreatedAtAsc(a, b))
        .forEach((task) => carried.push(task));
    }

    return { routines, carried, scheduled };
  }

  function getDoneItems(context, selected) {
    const items = [];
    state.tasks.forEach((task) => {
      if (task.done && localDayFromIso(task.doneAt) === selected) {
        items.push({ type: 'task', record: task, completedAt: task.doneAt });
      }
    });
    state.routines.forEach((routine) => {
      if (hasOwn(routine.completions, selected)) {
        items.push({ type: 'routine', record: routine, completedAt: routine.completions[selected] });
      }
    });
    items.sort((a, b) => {
      const timeDifference = Date.parse(b.completedAt) - Date.parse(a.completedAt);
      if (timeDifference !== 0) return timeDifference;
      if (a.type !== b.type) return a.type === 'routine' ? -1 : 1;
      return a.record.id.localeCompare(b.record.id);
    });
    return items;
  }

  function getLongBoxItems(context) {
    const items = [];
    state.tasks.forEach((task) => {
      if (!task.done && task.plannedFor > context.stripEnd) {
        items.push({ type: 'task', record: task, date: task.plannedFor });
      }
    });
    state.routines.forEach((routine) => {
      if (routine.startDate > context.stripEnd) {
        items.push({ type: 'routine', record: routine, date: routine.startDate });
      }
    });
    items.sort((a, b) => a.date.localeCompare(b.date)
      || Date.parse(a.record.createdAt) - Date.parse(b.record.createdAt)
      || a.record.id.localeCompare(b.record.id));
    return items;
  }

  function hasDayActivity(context, key) {
    if (key < context.today) {
      return state.tasks.some((task) => task.done && localDayFromIso(task.doneAt) === key)
        || state.routines.some((routine) => hasOwn(routine.completions, key));
    }
    if (key === context.today) {
      const activeTask = state.tasks.some((task) => !task.done && task.plannedFor <= context.today);
      const activeRoutine = state.routines.some(
        (routine) => routine.startDate <= context.today && !hasOwn(routine.completions, context.today),
      );
      const doneToday = state.tasks.some((task) => task.done && localDayFromIso(task.doneAt) === context.today)
        || state.routines.some((routine) => hasOwn(routine.completions, context.today));
      return activeTask || activeRoutine || doneToday;
    }
    return state.tasks.some((task) => !task.done && task.plannedFor === key)
      || state.routines.some((routine) => routine.startDate <= key);
  }

  function makeCarryLabel(task, context) {
    const days = diffDaysKeys(context.today, task.plannedFor);
    return `перенесено с ${formatDateLongForToday(task.plannedFor, context)} · ${days} ${pluralRu(days, ['день', 'дня', 'дней'])} назад`;
  }

  function makeTaskCard(options) {
    const { type, record, done = false, selected, context } = options;
    const isRoutine = type === 'routine';
    const isFutureRoutine = isRoutine && !done && selected > context.today;
    const isPastDoneRoutine = isRoutine && done && selected < context.today;
    const isDisabled = isFutureRoutine || isPastDoneRoutine;
    let ariaLabel;

    if (isFutureRoutine) {
      ariaLabel = `Регулярное дело «${record.text}»: отметить можно только в день выполнения`;
    } else if (isPastDoneRoutine) {
      ariaLabel = `Регулярное дело «${record.text}» выполнено; отметку за прошедший день изменить нельзя`;
    } else if (done) {
      ariaLabel = `Снять отметку: ${record.text}`;
    } else {
      ariaLabel = `${isRoutine ? 'Отметить регулярное дело' : 'Отметить дело'}: ${record.text}`;
    }

    const checkButton = h(
      'button',
      {
        type: 'button',
        class: `task-check${done ? ' is-checked' : ''}`,
        'data-action': done ? 'toggle-done' : 'active-check',
        'data-type': type,
        'data-id': record.id,
        'aria-label': ariaLabel,
        'aria-pressed': done ? 'true' : 'false',
        disabled: isDisabled,
        title: isFutureRoutine ? 'Регулярное дело можно отметить только в день выполнения' : null,
      },
      h('span', { class: 'check-circle', 'aria-hidden': 'true' }, icon('check')),
    );

    let meta = null;
    if (isRoutine) {
      meta = h('span', { class: 'task-meta task-meta--routine' }, 'каждый день');
    } else if (!done && selected === context.today && record.plannedFor < context.today) {
      meta = h('span', { class: 'task-meta task-meta--carried' }, makeCarryLabel(record, context));
    }

    const menuButton = h(
      'button',
      {
        type: 'button',
        class: 'icon-button',
        'data-action': 'open-delete',
        'data-type': type,
        'data-id': record.id,
        'aria-label': `Удалить: ${record.text}`,
        'aria-haspopup': 'dialog',
        title: 'Удалить',
      },
      icon('dots', 'icon--dots'),
    );

    return h(
      'li',
      { class: `task-card${done ? ' task-card--done' : ''}` },
      checkButton,
      h('div', { class: 'task-body' }, h('p', { class: 'task-text' }, record.text), meta),
      menuButton,
    );
  }

  function buildWeekStrip(context, selected) {
    const list = h('ol', { class: 'week-list' });
    context.stripDates.forEach((key) => {
      const date = parseDateKey(key);
      const isToday = key === context.today;
      const isSelected = key === selected;
      const hasActivity = hasDayActivity(context, key);
      const weekday = WEEKDAYS_SHORT[date.getDay()];
      const button = h(
        'button',
        {
          type: 'button',
          class: `day-cell${isToday ? ' is-today' : ''}${isSelected ? ' is-selected' : ''}${hasActivity ? ' has-activity' : ''}`,
          'data-action': 'select-day',
          'data-date': key,
          'aria-label': formatDayAria(key, context, isSelected),
          'aria-pressed': isSelected ? 'true' : 'false',
          'aria-current': isToday ? 'date' : null,
        },
        h('span', { class: 'day-weekday', 'aria-hidden': 'true' }, `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)}`),
        h('span', { class: 'day-number', 'aria-hidden': 'true' }, String(date.getDate())),
        h('span', { class: `day-today${isToday ? '' : ' day-today--empty'}`, 'aria-hidden': 'true' }, isToday ? 'сегодня' : '·'),
        h('span', { class: 'day-activity', 'aria-hidden': 'true' }),
      );
      list.append(h('li', { class: 'week-item' }, button));
    });
    return h('section', { class: 'week-strip', 'aria-label': 'Семь дней вокруг сегодня' }, list);
  }

  function buildEmptyState(title, hint = '') {
    return h(
      'div',
      { class: 'empty-state' },
      h('p', { class: 'empty-title' }, title),
      hint ? h('p', { class: 'empty-hint' }, hint) : null,
    );
  }

  function buildActiveSection(context, selected) {
    const { routines, carried, scheduled } = getActiveItems(context, selected);
    const total = routines.length + carried.length + scheduled.length;
    // В прошедшем дне с завершёнными делами не показываем ложное «нет завершённых дел».
    if (selected < context.today && getDoneItems(context, selected).length > 0) return null;
    const section = h('section', { class: 'active-section', 'aria-label': 'Активные дела' });
    let content;

    if (total === 0) {
      if (selected === context.today) {
        content = buildEmptyState('На сегодня пока пусто.', 'Закинь дело в «Добавить» — оно появится здесь.');
      } else if (selected > context.today) {
        content = buildEmptyState('На этот день ничего не запланировано.');
      } else {
        content = buildEmptyState('В этот день пока нет завершённых дел.');
      }
    } else {
      const cards = [];
      routines.forEach((routine) => cards.push(makeTaskCard(
        { type: 'routine', record: routine, done: false, selected, context },
      )));
      carried.forEach((task) => cards.push(makeTaskCard(
        { type: 'task', record: task, done: false, selected, context },
      )));
      scheduled.forEach((task) => cards.push(makeTaskCard(
        { type: 'task', record: task, done: false, selected, context },
      )));
      content = h('ul', { class: 'task-list' }, cards);
    }

    section.append(
      h('div', { class: 'section-head' }, h('h2', { class: 'section-label' }, 'Активные дела'), total > 0 ? h('span', { class: 'section-count' }, String(total)) : null),
      content,
    );
    return section;
  }

  function buildDoneFold(context, selected) {
    const items = getDoneItems(context, selected);
    if (items.length === 0) return null;
    const cards = items.map((item) => makeTaskCard({
      ...item,
      done: true,
      selected,
      context,
    }));
    return h(
      'details',
      { class: 'fold done-fold' },
      h(
        'summary',
        { class: 'fold-summary' },
        h('span', { class: 'fold-title' }, `Сделано за день · ${items.length}`),
        h('span', { class: 'fold-chevron', 'aria-hidden': 'true' }, icon('chevron')),
      ),
      h('div', { class: 'fold-content' }, h('ul', { class: 'task-list' }, cards)),
    );
  }

  function buildLongFold(context) {
    const items = getLongBoxItems(context);
    if (items.length === 0) return null;
    const rows = items.map(({ type, record, date }) => {
      const yearDiff = date.slice(0, 4) !== String(context.year);
      const dateLabel = formatDateLong(date, yearDiff);
      return h(
        'li',
        { class: 'long-row' },
        h('span', { class: 'long-date' }, dateLabel),
        h(
          'div',
          { class: 'long-body' },
          h('p', { class: 'long-text' }, record.text),
          type === 'routine' ? h('span', { class: 'long-meta' }, `ежедневно с ${formatDateLong(date, yearDiff)}`) : null,
        ),
        h(
          'button',
          {
            type: 'button',
            class: 'icon-button',
            'data-action': 'open-delete',
            'data-type': type,
            'data-id': record.id,
            'aria-label': `Удалить: ${record.text}`,
            'aria-haspopup': 'dialog',
            title: 'Удалить',
          },
          icon('dots', 'icon--dots'),
        ),
      );
    });
    return h(
      'details',
      { class: 'fold long-fold' },
      h(
        'summary',
        { class: 'fold-summary' },
        h('span', { class: 'fold-title' }, `Долгий ящик · ${items.length}`),
        h('span', { class: 'fold-chevron', 'aria-hidden': 'true' }, icon('chevron')),
      ),
      h('div', { class: 'fold-content' }, h('ul', { class: 'long-list' }, rows)),
    );
  }

  // ============================================================================
  // 8. Деньги: кольцо, операции и список
  // ============================================================================

  function getMoneySummary(context) {
    const operations = state.money
      .filter((operation) => operation.date.slice(0, 7) === context.monthKey)
      .slice()
      .sort((a, b) => b.date.localeCompare(a.date)
        || Date.parse(b.createdAt) - Date.parse(a.createdAt)
        || b.id.localeCompare(a.id));
    let income = 0n;
    let expense = 0n;
    operations.forEach((operation) => {
      if (operation.kind === 'income') income += BigInt(operation.amountKopecks);
      else expense += BigInt(operation.amountKopecks);
    });

    let stateName = 'empty';
    let progress = 0;
    let note = '';
    let noteDanger = false;
    const baseAria = `Доходы за ${context.monthLabel}: ${formatRubText(income)} рублей. Расходы: ${formatRubText(expense)} рублей.`;
    let aria = baseAria;

    if (income === 0n && expense === 0n) {
      stateName = 'empty';
    } else if (income === 0n) {
      stateName = 'no-income';
      progress = 100;
      note = 'Доходы за месяц пока не записаны';
      noteDanger = true;
      aria = `${baseAria} Расходы превышают доходы.`;
    } else if (expense > income) {
      stateName = 'over';
      progress = 100;
      note = `Расходы больше доходов на ${formatRubles(expense - income)}`;
      noteDanger = true;
      aria = `${baseAria} Расходы превышают доходы.`;
    } else if (expense === 0n) {
      stateName = 'income-only';
      progress = 0;
      aria = `${baseAria} Потрачено 0% дохода.`;
    } else {
      stateName = 'within';
      progress = Number((expense * 10000n) / income) / 100;
      const roundedPercent = Number((expense * 100n + income / 2n) / income);
      aria = `${baseAria} Потрачено ${roundedPercent}% дохода.`;
    }

    return { operations, income, expense, stateName, progress, note, noteDanger, aria };
  }

  function buildOperationRow(operation, context) {
    const isExpense = operation.kind === 'expense';
    const displayNote = operation.note || 'Без комментария';
    const signedAmount = `${isExpense ? '−' : '+'} ${formatRubles(operation.amountKopecks)}`;
    return h(
      'li',
      { class: 'op-row' },
      h('span', { class: 'op-date' }, formatShortDayMonth(operation.date)),
      h('span', { class: `op-note${operation.note ? '' : ' op-note--empty'}` }, displayNote),
      h('span', { class: `op-amount op-amount--${operation.kind}` }, signedAmount),
      h(
        'button',
        {
          type: 'button',
          class: 'icon-button',
          'data-action': 'delete-money',
          'data-id': operation.id,
          'aria-label': `Удалить операцию: ${displayNote}, ${signedAmount}`,
          title: 'Удалить операцию',
        },
        icon('trash'),
      ),
    );
  }

  function buildMoneyCard(context) {
    const summary = getMoneySummary(context);
    const monthDate = parseDateKey(context.today);
    const signature = `${context.monthKey}|${summary.income}|${summary.expense}`;
    const shouldAnimate = lastRingSignature !== null && lastRingSignature !== signature && summary.progress > 0;
    lastRingSignature = signature;
    const dashOffset = 100 - Math.max(0, Math.min(100, summary.progress));

    const progressCircle = svgNode('circle', {
      class: `money-progress${shouldAnimate ? ' money-progress--animate' : ''}`,
      cx: '110',
      cy: '110',
      r: '94',
      pathLength: '100',
      'stroke-dasharray': '100',
      'stroke-dashoffset': String(dashOffset),
    });
    const ring = svgNode('svg', {
      class: 'money-ring',
      viewBox: '0 0 220 220',
      role: 'img',
      'aria-label': summary.aria,
    });
    ring.append(
      svgNode('circle', {
        class: 'money-track', cx: '110', cy: '110', r: '94', pathLength: '100',
      }),
      progressCircle,
    );
    ring.dataset.state = summary.stateName;

    const ringWrap = h(
      'div',
      { class: 'money-ring-wrap', dataset: { state: summary.stateName } },
      ring,
      h(
        'div',
        { class: 'money-center', 'aria-hidden': 'true' },
        h('span', { class: 'money-caption' }, 'доход / расход'),
        h('div', { class: 'money-ratio' }, h('span', { class: 'money-ratio-text' }, `${formatRubText(summary.income)} / ${formatRubText(summary.expense)}`)),
      ),
    );

    let operationsBlock;
    if (summary.operations.length === 0) {
      operationsBlock = h('p', { class: 'money-empty-ops' }, 'В этом месяце ещё нет операций.');
    } else {
      operationsBlock = h(
        'details',
        { class: 'money-ops' },
        h(
          'summary',
          { class: 'fold-summary' },
          h('span', { class: 'fold-title' }, `Операции за месяц · ${summary.operations.length}`),
          h('span', { class: 'fold-chevron', 'aria-hidden': 'true' }, icon('chevron')),
        ),
        h('ul', { class: 'ops-list' }, summary.operations.map((operation) => buildOperationRow(operation, context))),
      );
    }

    return h(
      'section',
      { class: 'money-card', 'aria-labelledby': 'money-title' },
      h('div', { class: 'money-head' }, h('h2', { class: 'money-title', id: 'money-title' }, `Деньги за ${formatMonthAccusative(monthDate)}`)),
      ringWrap,
      summary.note ? h('p', { class: `money-note${summary.noteDanger ? ' money-note--danger' : ''}` }, summary.note) : null,
      operationsBlock,
    );
  }

  function fitMoneyRatio() {
    const ratioText = document.querySelector('.money-ratio-text');
    if (!ratioText) return;
    const availableWidth = ratioText.clientWidth;
    const range = document.createRange();
    range.selectNodeContents(ratioText);
    let size = 25;
    ratioText.style.fontSize = `${size}px`;
    // scrollWidth у блочного элемента с visible overflow не учитывает вылезающий текст,
    // поэтому ширину самой строки измеряем через Range.
    while (range.getBoundingClientRect().width > availableWidth + 0.5 && size > 9) {
      size -= 0.5;
      ratioText.style.fontSize = `${size}px`;
    }
  }

  // ============================================================================
  // 9. Экраны, шапка, навигация и рендер
  // ============================================================================

  function buildTopbar() {
    return h(
      'header',
      { class: 'topbar' },
      h(
        'a',
        { class: 'brand', href: '#/add', 'aria-label': 'Nitka — открыть экран «Добавить»' },
        brandMark(),
        h('span', { class: 'brand-name' }, 'Nitka'),
      ),
      h(
        'button',
        { type: 'button', class: 'data-button', 'data-action': 'open-data', 'aria-label': 'Данные и резервная копия', 'aria-haspopup': 'dialog' },
        icon('dots', 'icon--dots'),
        h('span', {}, 'Данные'),
      ),
    );
  }

  function buildRecoveryBanner() {
    if (!recovery) return null;
    return h(
      'section',
      { class: 'recovery-banner', role: 'alert', 'aria-labelledby': 'recovery-title' },
      h('div', { class: 'recovery-head' }, h('span', { class: 'recovery-icon', 'aria-hidden': 'true' }, '!'), h('h2', { id: 'recovery-title' }, 'Данные под защитой')),
      h(
        'p',
        { class: 'recovery-text' },
        recovery.backupSaved
          ? 'Не получилось прочитать сохранённые данные. Старые данные сохранены отдельно. Можно импортировать резервную копию или начать с пустого списка.'
          : 'Не получилось прочитать сохранённые данные. Отдельную резервную запись сохранить не удалось: не закрывай вкладку, пока не восстановишь данные.',
      ),
      h(
        'div',
        { class: 'banner-actions' },
        h('button', { type: 'button', class: 'secondary-button', 'data-action': 'import-copy' }, icon('upload', 'icon--small'), 'Импортировать копию'),
        h('button', { type: 'button', class: 'quiet-button', 'data-action': 'start-empty' }, 'Начать с пустого списка'),
      ),
    );
  }

  function buildDayScreen(context, selected) {
    const head = h(
      'header',
      { class: 'screen-head screen-head--tight' },
      h('p', { class: 'eyebrow' }, 'Лента дня'),
      h('h1', { class: 'screen-title screen-title--day' }, formatDayHeading(selected, context)),
    );
    const activeSection = buildActiveSection(context, selected);
    const doneFold = buildDoneFold(context, selected);
    const longFold = buildLongFold(context);
    return h(
      'div',
      { class: 'day-view' },
      buildWeekStrip(context, selected),
      head,
      h('div', { class: 'day-flow' }, activeSection, doneFold, longFold, buildMoneyCard(context)),
    );
  }

  function resolveRoute(context) {
    const hash = location.hash;
    if (hash === '' || hash === '#/' || hash === '#/add') {
      if (hash !== '#/add') replaceHash('#/add');
      return { screen: 'add', date: null };
    }
    const match = /^#\/day\/(\d{4}-\d{2}-\d{2})$/.exec(hash);
    if (match && isValidDateKey(match[1])
      && match[1] >= context.stripStart && match[1] <= context.stripEnd) {
      return { screen: 'day', date: match[1] };
    }
    if (hash.startsWith('#/day')) {
      replaceHash(`#/day/${context.today}`);
      return { screen: 'day', date: context.today };
    }
    replaceHash('#/add');
    return { screen: 'add', date: null };
  }

  function updateBottomNav(route, context) {
    const addLink = bottomNav.querySelector('[data-nav="add"]');
    const dayLink = bottomNav.querySelector('[data-nav="day"]');
    if (!addLink || !dayLink) return;
    addLink.href = '#/add';
    dayLink.href = `#/day/${context.today}`;
    [addLink, dayLink].forEach((link) => link.removeAttribute('aria-current'));
    if (route.screen === 'add') addLink.setAttribute('aria-current', 'page');
    else dayLink.setAttribute('aria-current', 'page');
  }

  function renderApp(options = {}) {
    const context = getContext();
    if (!options.skipNormalize) normalizeDrafts(context);
    const route = resolveRoute(context);
    currentRoute = route;

    const main = h(
      'main',
      { id: 'main-content', class: 'screen', tabindex: '-1' },
      route.screen === 'add' ? buildAddScreen(context) : buildDayScreen(context, route.date),
    );
    const banner = buildRecoveryBanner();
    app.replaceChildren();
    app.append(buildTopbar());
    if (banner) app.append(banner);
    app.append(main);
    updateBottomNav(route, context);

    if (route.screen === 'add') {
      document.title = 'Добавить — Nitka';
      autoGrowTextarea(document.getElementById('task-text'));
    } else {
      document.title = 'Лента дня — Nitka';
      fitMoneyRatio();
    }

    if (options.focusScreen || options.focusMain) {
      main.focus({ preventScroll: true });
    }
    if (options.focusAfter) {
      const targetId = options.focusAfter;
      window.requestAnimationFrame(() => {
        let target = document.getElementById(targetId);
        if (!target && targetId === 'task-chip-later') {
          target = document.querySelector('[data-action="set-task-date"]');
        }
        if (target && typeof target.focus === 'function') target.focus({ preventScroll: true });
      });
    }
  }

  // ============================================================================
  // 10. Обработчики действий
  // ============================================================================

  function setTab(tab) {
    if (tab !== 'task' && tab !== 'money') return;
    drafts.tab = tab;
    clearAllDraftErrors();
    renderApp({ focusAfter: tab === 'task' ? 'tab-task' : 'tab-money' });
  }

  function setTaskDate(value) {
    const context = getContext();
    if (value === 'later') {
      drafts.taskDateMode = 'later';
      const current = drafts.taskDate;
      const validLater = isValidDateKey(current) && current > context.stripEnd && current <= context.planMax;
      if (!validLater) drafts.taskDate = context.longBoxStart;
    } else if (isValidDateKey(value) && value >= context.today && value <= context.planMax) {
      drafts.taskDateMode = value > context.stripEnd ? 'later' : 'preset';
      drafts.taskDate = value;
    } else {
      return;
    }
    drafts.errors.taskDate = '';
    renderApp({ focusAfter: value === 'later' ? 'task-date' : `task-chip-${value}` });
  }

  function setMoneyKind(kind) {
    if (kind !== 'expense' && kind !== 'income') return;
    drafts.moneyKind = kind;
    drafts.errors.moneyAmount = '';
    renderApp({ focusAfter: `money-kind-${kind}` });
  }

  function selectDay(key) {
    const context = getContext();
    if (!isValidDateKey(key) || key < context.stripStart || key > context.stripEnd) return;
    if (currentRoute.screen === 'day' && currentRoute.date === key) return;
    location.hash = `#/day/${key}`;
  }

  function completeActiveItem(button) {
    const type = button.dataset.type;
    const id = button.dataset.id;
    const context = getContext();
    if (checkDayChange()) return;

    if (type === 'task') {
      const task = state.tasks.find((item) => item.id === id);
      if (!task || task.done) return;
      button.disabled = true;
      button.classList.add('is-checked');
      button.setAttribute('aria-pressed', 'true');
      const card = button.closest('.task-card');
      if (card) card.classList.add('is-completing');
      task.done = true;
      task.doneAt = new Date().toISOString();
      commitState();
    } else if (type === 'routine') {
      if (currentRoute.screen !== 'day' || currentRoute.date !== context.today) return;
      const routine = state.routines.find((item) => item.id === id);
      if (!routine || routine.startDate > context.today || hasOwn(routine.completions, context.today)) return;
      button.disabled = true;
      button.classList.add('is-checked');
      button.setAttribute('aria-pressed', 'true');
      const card = button.closest('.task-card');
      if (card) card.classList.add('is-completing');
      routine.completions[context.today] = new Date().toISOString();
      commitState();
    } else {
      return;
    }

    const delay = prefersReducedMotion() ? 0 : 200;
    window.setTimeout(() => renderApp({ focusMain: true }), delay);
  }

  function uncompleteDoneItem(button) {
    const type = button.dataset.type;
    const id = button.dataset.id;
    const context = getContext();

    if (type === 'task') {
      const task = state.tasks.find((item) => item.id === id);
      if (!task || !task.done) return;
      task.done = false;
      task.doneAt = null;
      commitState();
      renderApp({ focusMain: true });
    } else if (type === 'routine') {
      // Задним числом отметки рутины не меняются: только сегодняшний экземпляр.
      if (currentRoute.screen !== 'day' || currentRoute.date !== context.today) return;
      const routine = state.routines.find((item) => item.id === id);
      if (!routine || !hasOwn(routine.completions, context.today)) return;
      delete routine.completions[context.today];
      commitState();
      renderApp({ focusMain: true });
    }
  }

  function handleAppClick(event) {
    const target = event.target instanceof Element ? event.target.closest('[data-action]') : null;
    if (!target || !app.contains(target)) return;
    const action = target.dataset.action;

    if (action === 'switch-tab') {
      setTab(target.dataset.tab);
    } else if (action === 'set-task-date') {
      setTaskDate(target.dataset.date);
    } else if (action === 'set-money-kind') {
      setMoneyKind(target.dataset.kind);
    } else if (action === 'select-day') {
      selectDay(target.dataset.date);
    } else if (action === 'active-check') {
      completeActiveItem(target);
    } else if (action === 'toggle-done') {
      uncompleteDoneItem(target);
    } else if (action === 'open-delete') {
      openDeleteSheet(target.dataset.type, target.dataset.id);
    } else if (action === 'delete-money') {
      deleteWithUndo('money', target.dataset.id);
    } else if (action === 'open-data') {
      openDataSheet();
    } else if (action === 'import-copy') {
      openFilePicker();
    } else if (action === 'start-empty') {
      beginStartEmpty();
    }
  }

  function handleHashChange() {
    const context = getContext();
    lastTodayKey = context.today;
    window.scrollTo(0, 0);
    renderApp({ focusScreen: true });
  }

  function checkDayChange() {
    const next = todayKey();
    if (next === lastTodayKey) return false;
    lastTodayKey = next;
    renderApp();
    return true;
  }

  function handleVisibilityChange() {
    if (!document.hidden) checkDayChange();
  }

  // ============================================================================
  // 11. PWA и инициализация
  // ============================================================================

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    if (location.protocol !== 'https:' && location.protocol !== 'http:') return;
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {
        // Приложение остаётся полностью рабочим и без service worker.
      });
    }, { once: true });
  }

  function init() {
    renderApp();
    window.addEventListener('hashchange', handleHashChange);
    app.addEventListener('click', handleAppClick);
    const skipLink = document.querySelector('.skip-link');
    if (skipLink) {
      skipLink.addEventListener('click', (event) => {
        event.preventDefault();
        const main = document.getElementById('main-content');
        if (main) main.focus();
      });
    }
    importInput.addEventListener('change', handleImportFile);
    document.addEventListener('keydown', handleModalKeydown);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', checkDayChange);
    window.setInterval(checkDayChange, 30000);

    if (storageReadError) {
      showToast('Не получилось открыть сохранённые данные на телефоне. Новые записи могут не сохраниться', { error: true, duration: 6000 });
    }
    registerServiceWorker();
  }

  init();
})();
