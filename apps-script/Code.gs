// ============================================================================
// «БИЛИМ ТЕКЧЕСИ» — GOOGLE APPS SCRIPT
// Авто-сорттоо + KG/RU + Telegram топик жарыялоо + Издөө боту (doPost) + JSON API (doGet)
// ============================================================================
// Маанилүү коопсуздук эрежеси:
// Telegram Bot Token жана WEBAPP_URL маанилерин Apps Script редакторунда:
//   Project Settings (⚙️) → Script Properties → Add script property
//   - TELEGRAM_BOT_TOKEN | <сиздин @BotFather токениңиз>
//   - WEBAPP_URL         | <учурдагы Web App /exec дареги>
// түрүндө сактаңыз. Токенди эч качан кодго же GitHub репозиторийине ачык жазбаңыз!

const TELEGRAM_CHAT_ID = '@bilimtekchesi';
const BOT_USERNAME = 'bilimtekchesi_bot';
const CATALOG_WEB_URL = 'https://raimbekovnurbol93-create.github.io/mugalim-platforma/';

// true: sortTelegramFiles() файлды сорттогондо дароо Telegram топигине жөнөтөт.
// false: таблицага «Жарыялана элек» деп жазат (кийин publishOldFilesToTelegram() жөнөтөт).
const AUTO_PUBLISH_ON_SORT = true;

// @bilimtekchesi группасындагы категория → топик ID (message_thread_id) картасы
const TELEGRAM_TOPIC_IDS = {
  'Презентация': 2,            // t.me/bilimtekchesi/2
  'Сабак_пландары': 4,         // t.me/bilimtekchesi/4
  'Видеолор': 6,               // t.me/bilimtekchesi/6
  'Көргөзмө_куралдар': 11,     // t.me/bilimtekchesi/11
  'Кейс': 14,                  // t.me/bilimtekchesi/14
  'Оюндар_жана_тесттер': 17,   // t.me/bilimtekchesi/17
  'Аныкталган жок': 20,        // t.me/bilimtekchesi/20 (Башка)
  'Бланк': 23                  // t.me/bilimtekchesi/23 (Бланктар)
};

// Файл 45 МБ чейин болсо Telegram'га тиркеп (sendDocument / sendVideo),
// андан чоң болсо же чектөө чыкса Google Drive шилтемеси менен пост жөнөтөт.
const TELEGRAM_MAX_UPLOAD_BYTES = 45 * 1024 * 1024;

// Кэш параметрлери
const CATALOG_CACHE_KEY = 'catalog_data';
const CATALOG_CACHE_TTL_SEC = 300; // 5 мүнөт
const BOT_CACHE_PREFIX = 'bot_catalog_v1';
const BOT_CACHE_TTL_SEC = 420; // 7 мүнөт
const BOT_CACHE_CHUNK_SIZE = 75000;
const BOT_CACHE_MAX_CHUNKS = 8;
const BOT_PAGE_SIZE = 5;

// ============================================================================
// ПРЕДМЕТТЕР ЖАНА МАТЕРИАЛ ТҮРЛӨРҮ (бирдиктүү справочник)
// Эскертүү: Тарых, АЖК, Мен жана дүйнө, ДӨТ баары учурдагы «тарых_АЖК» папкасына түшөт.
// ============================================================================
const SUBJECT_DEFS = [
  { code: 'dot',  label: 'ДӨТ',              labelRu: 'ИРР',               folder: 'тарых_АЖК',            tag: '#дөт' },
  { code: 'mjd',  label: 'Мен жана дүйнө',   labelRu: 'Я и мир',           folder: 'тарых_АЖК',            tag: '#менжанадүйнө' },
  { code: 'ajk',  label: 'АЖК',              labelRu: 'ЧиО',               folder: 'тарых_АЖК',            tag: '#ажк' },
  { code: 'hist', label: 'Тарых',            labelRu: 'История',           folder: 'тарых_АЖК',            tag: '#тарых' },
  { code: 'ru',   label: 'Орус тили',        labelRu: 'Русский язык',      folder: 'орус_тили_адабияты',   tag: '#орустили' },
  { code: 'en',   label: 'Англис тили',      labelRu: 'Английский язык',   folder: 'англис_тили',          tag: '#англистили' },
  { code: 'ky',   label: 'Кыргыз тили',      labelRu: 'Кыргызский язык',   folder: 'Кыргыз_тили_адабият',  tag: '#кыргызтили' },
  { code: 'bio',  label: 'Биология',         labelRu: 'Биология',          folder: 'биология',             tag: '#биология' },
  { code: 'geom', label: 'Геометрия',        labelRu: 'Геометрия',         folder: 'Математика_геометрия', tag: '#геометрия' },
  { code: 'math', label: 'Математика',       labelRu: 'Математика',        folder: 'Математика_геометрия', tag: '#математика' },
  { code: 'geo',  label: 'География',        labelRu: 'География',         folder: 'география',            tag: '#география' },
  { code: 'chem', label: 'Химия',            labelRu: 'Химия',             folder: 'Химия_физика',         tag: '#химия' },
  { code: 'phys', label: 'Физика',           labelRu: 'Физика',            folder: 'Химия_физика',         tag: '#физика' },
  { code: 'other', label: 'Аныкталган жок',  labelRu: 'Другие материалы',  folder: 'Башка_материалдар',    tag: '#БашкаМатериалдар' }
];

const SUBJECT_BY_CODE = {};
SUBJECT_DEFS.forEach(s => { SUBJECT_BY_CODE[s.code] = s; });

const TYPE_DEFS = [
  { code: 'pres', key: 'Презентация',         icon: '📊', labelKy: 'Презентация',    labelRu: 'Презентации',       tag: '#презентация' },
  { code: 'plan', key: 'Сабак_пландары',      icon: '📝', labelKy: 'Сабак пландары', labelRu: 'Планы уроков',      tag: '#сабакпланы' },
  { code: 'case', key: 'Кейс',                icon: '💼', labelKy: 'Кейс',           labelRu: 'Кейсы',             tag: '#кейс' },
  { code: 'vis',  key: 'Көргөзмө_куралдар',   icon: '🖼️', labelKy: 'Көргөзмө курал', labelRu: 'Наглядные пособия', tag: '#көргөзмөкурал' },
  { code: 'game', key: 'Оюндар_жана_тесттер', icon: '🎮', labelKy: 'Оюн / Тест',     labelRu: 'Игры / Тесты',      tag: '#оюн #тест' },
  { code: 'blnk', key: 'Бланк',               icon: '📋', labelKy: 'Бланктар',       labelRu: 'Бланки',            tag: '#бланк' },
  { code: 'vid',  key: 'Видеолор',            icon: '🎬', labelKy: 'Видео (KG)',     labelRu: 'Видео (KG)',        tag: '#видео' }
];

const TYPE_BY_CODE = {};
const TYPE_BY_KEY = {};
TYPE_DEFS.forEach(t => {
  TYPE_BY_CODE[t.code] = t;
  TYPE_BY_KEY[t.key] = t;
});

// ============================================================================
// 1. ПРЕДМЕТ, КЛАСС, ТҮРҮ ЖАНА ТИЛИН (KG/RU) АНЫКТОО
// ============================================================================
function matchSubjectFromText_(text) {
  const s = String(text || '').toLowerCase();
  if (!s) return null;

  // Мен жана дүйнө (ДӨТтөн мурун текшерилет)
  if (/мен[\s_-]+жана[\s_-]+д[үу]йн[өо]|адам[\s_-]+жана[\s_-]+д[үу]йн[өо]|я[\s_-]+и[\s_-]+мир/.test(s)) {
    return SUBJECT_BY_CODE.mjd;
  }
  // АЖК (Адам жана коом / ЧиО — ДӨТтөн мурун текшерилет)
  if (/(?:^|[^а-яёөүңa-z0-9])(?:ажк|чио)(?=$|[^а-яёөүңa-z0-9])/i.test(s) || /адам[\s_-]+жана[\s_-]+коом/.test(s)) {
    return SUBJECT_BY_CODE.ajk;
  }
  // Тарых (ДӨТтөн жана кыргыз тилден мурун текшерилет: мисалы «Тарых_Шумер_Аккад_маданияты_жана_дини»)
  if (/тарых|history|истори|байыркы|шумер|аккад|египет|ассири|месопотам|рим[\s_-]|грец|карфаген/.test(s)) {
    return SUBJECT_BY_CODE.hist;
  }
  // ДӨТ (Диндердин өнүгүү тарыхы)
  if (/(?:^|[^а-яёөүңa-z0-9])(?:дөт|диндер(?:дин)?|дин(?:и|дер|лер)|религи[а-я]*|ислам|христиан|буддизм|синтоизм|конфуц[а-я]*)(?=$|[^а-яёөүңa-z0-9])/i.test(s)) {
    return SUBJECT_BY_CODE.dot;
  }
  // Орус тили жана адабияты
  if (/орус|русск|рус[\s_-]*тил|литератур/.test(s)) {
    return SUBJECT_BY_CODE.ru;
  }
  // Англис тили
  if (/англис|(?:^|[^а-яёөүңa-z0-9])англ(?=$|[^а-яёөүңa-z0-9])|english/i.test(s)) {
    return SUBJECT_BY_CODE.en;
  }
  // Кыргыз тили жана адабияты
  if (/кыргыз[\s_-]*(?:тил|адабият)|(?:^|[^а-яёөүңa-z0-9])(?:кыргыз|адабият|манас)(?=$|[^а-яёөүңa-z0-9])/i.test(s)) {
    return SUBJECT_BY_CODE.ky;
  }
  // Биология
  if (/биология|биолог|(?:^|[^а-яёөүңa-z0-9])bio(?=$|[^а-яёөүңa-z0-9])/i.test(s)) {
    return SUBJECT_BY_CODE.bio;
  }
  // Геометрия (Географиядан жана Математикадан мурун)
  if (/геометр/.test(s)) {
    return SUBJECT_BY_CODE.geom;
  }
  // Математика
  if (/матем|алгебра|(?:^|[^а-яёөүңa-z0-9])math(?=$|[^а-яёөүңa-z0-9])/i.test(s)) {
    return SUBJECT_BY_CODE.math;
  }
  // География
  if (/география|географ|(?:^|[^а-яёөүңa-z0-9])geo(?=$|[^а-яёөүңa-z0-9])/i.test(s)) {
    return SUBJECT_BY_CODE.geo;
  }
  // Химия
  if (/химия|химич|(?:^|[^а-яёөүңa-z0-9])chem(?=$|[^а-яёөүңa-z0-9])/i.test(s)) {
    return SUBJECT_BY_CODE.chem;
  }
  // Физика
  if (/физика|физич|(?:^|[^а-яёөүңa-z0-9])phys(?=$|[^а-яёөүңa-z0-9])/i.test(s)) {
    return SUBJECT_BY_CODE.phys;
  }
  return null;
}

/**
 * Предметти алгач файлдын атынан (B тилкеси), андан кийин гана C тилкесинен аныктайт.
 * Ушундайча C тилкесиндеги бириккен «Тарых / АЖК» саптарын кол менен оңдобостон так бөлөт.
 */
function detectSubject_(fileName, fallbackSheetSubject) {
  const fromName = matchSubjectFromText_(fileName);
  if (fromName) return fromName;

  const sheetText = String(fallbackSheetSubject || '').trim();
  if (sheetText && sheetText.toLowerCase() !== 'аныкталган жок') {
    const fromSheet = matchSubjectFromText_(sheetText);
    if (fromSheet) return fromSheet;
  }

  return SUBJECT_BY_CODE.other;
}

function detectTypeKey_(fileName, fallbackSheetType) {
  const lowerName = String(fileName || '').toLowerCase();
  const ext = lowerName.includes('.') ? lowerName.split('.').pop().toLowerCase() : '';

  if (/видео|ролик|мультик|video/.test(lowerName) || ['mp4', 'mov', 'avi', 'mkv', 'webm'].includes(ext)) {
    return 'Видеолор';
  }
  if (/презентация|слайд|slide/.test(lowerName) || ['pptx', 'ppt', 'key'].includes(ext)) {
    return 'Презентация';
  }
  if (/(?:^|[^а-яёөүңa-z0-9])(?:кейс(?:тер|ти|те|и)?|case)(?=$|[^а-яёөүңa-z0-9])/i.test(lowerName)) {
    return 'Кейс';
  }
  if (/(?:^|[^а-яёөүңa-z0-9])(?:бланк(?:ы|тар|тары|а)?|шаблон(?:дор|дору|у)?|форма(?:сы|лар|лары)?)(?=$|[^а-яёөүңa-z0-9])/i.test(lowerName)) {
    return 'Бланк';
  }
  if (/план|конспект|ктп|программа/.test(lowerName)) {
    return 'Сабак_пландары';
  }
  if (/көргөзмө|шпаргалка|сүрөт|плакат|схема|карточка|инфографика/.test(lowerName)) {
    return 'Көргөзмө_куралдар';
  }
  if (/тест|оюн|викторина|квиз|quiz|game/.test(lowerName) || ['html', 'json'].includes(ext)) {
    return 'Оюндар_жана_тесттер';
  }

  const fb = String(fallbackSheetType || '').trim();
  if (fb && TYPE_BY_KEY[fb]) {
    return fb;
  }

  if (['jpg', 'jpeg', 'png', 'webp', 'svg'].includes(ext)) {
    return 'Көргөзмө_куралдар';
  }
  if (['docx', 'doc', 'pdf', 'txt', 'md'].includes(ext)) {
    return 'Сабак_пландары';
  }
  return 'Аныкталган жок';
}

function isVideoMaterial_(fileName, typeKey) {
  const lowerName = String(fileName || '').toLowerCase();
  const ext = lowerName.includes('.') ? lowerName.split('.').pop().toLowerCase() : '';
  return typeKey === 'Видеолор' || ['mp4', 'mov', 'avi', 'mkv', 'webm'].includes(ext);
}

/**
 * Документ тилин аныктайт:
 * - Видеолор (.mp4 же «Видеолор») ар дайым «KG» бойдон калат.
 * - H тилкеси толтурулган болсо ошол маани («RU»/«KG») колдонулат.
 * - Бош болсо файлдын атындагы _RU (_ru., _ru_, _RU ж.б.) белгиси текшерилет.
 */
function detectMaterialLang_(fileName, typeKey, sheetLang) {
  if (isVideoMaterial_(fileName, typeKey)) {
    return 'KG';
  }
  const explicit = String(sheetLang || '').trim().toUpperCase();
  if (explicit === 'RU') return 'RU';
  if (explicit === 'KG') return 'KG';

  const name = String(fileName || '');
  if (/(?:^|[^a-zA-Zа-яёөүңА-ЯЁӨҮҢ0-9])ru(?=$|[^a-zA-Zа-яёөүңА-ЯЁӨҮҢ0-9])/i.test(name)) {
    return 'RU';
  }
  return 'KG';
}

/**
 * Классты аныктайт (5–11-класс же «Жалпы»).
 */
function detectGrade_(fileName, hashtags) {
  const src = String(fileName || '') + ' ' + String(hashtags || '');
  const m = src.toLowerCase().match(/(?:^|[^0-9])(\d{1,2})\s*[-_ ]?\s*класс/);
  if (m) {
    const n = Number(m[1]);
    if (n >= 5 && n <= 11) {
      return { code: String(n), label: n + '-класс', tag: '#' + n + 'класс' };
    }
  }
  return { code: 'all', label: 'Жалпы', tag: '' };
}

function buildStandardHashtags_(subjectObj, typeKey, gradeObj, lang) {
  const parts = [];
  if (gradeObj && gradeObj.tag) parts.push(gradeObj.tag);
  if (subjectObj && subjectObj.tag && subjectObj.code !== 'other') {
    parts.push(subjectObj.tag);
  }
  const typeObj = TYPE_BY_KEY[typeKey];
  if (typeObj && typeObj.tag) {
    parts.push(typeObj.tag);
  } else if (!subjectObj || subjectObj.code === 'other') {
    parts.push('#БашкаМатериалдар');
  }
  parts.push('#' + (lang === 'RU' ? 'RU' : 'KG'));
  return parts.join(' ').trim();
}

function clearAllCaches_() {
  try {
    const cache = CacheService.getScriptCache();
    const keys = [CATALOG_CACHE_KEY, BOT_CACHE_PREFIX + '_meta'];
    for (let i = 0; i < BOT_CACHE_MAX_CHUNKS; i++) {
      keys.push(BOT_CACHE_PREFIX + '_' + i);
    }
    cache.removeAll(keys);
  } catch (e) {}
}

// ============================================================================
// 2. ФАЙЛДАРДЫ АВТОМАТТЫК СОРТТОО ЖАНА КАТТОО (00_ЖАНЫ_ФАЙЛДАР -> Drive + Sheet)
// ============================================================================
function sortTelegramFiles() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) {
    Logger.log('sortTelegramFiles: башка процесс иштеп жатат, өткөрүлдү.');
    return;
  }

  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheets()[0];

    // H тилкесинин баш атын коопсуз текшерүү (башка тилкелерди жылдырбай!)
    try {
      const h1 = String(sheet.getRange(1, 8).getValue() || '').trim();
      if (!h1) {
        sheet.getRange(1, 8).setValue('Тили');
      }
    } catch (e) {}

    // Google_synch_papka папкасын таблицанын өзүнөн автоматтык түрдө табат
    const rootFolder = DriveApp.getFileById(ss.getId()).getParents().next();
    const inboxFolder = getOrCreateFolder_(rootFolder, '00_ЖАНЫ_ФАЙЛДАР');
    const otherFolder = getOrCreateFolder_(rootFolder, 'Башка_материалдар');

    // Telegram_База_Каталогу таблицасында мурун бар файл аттарын чогултуу (B тилкеси)
    const existingNames = new Set();
    const lastRow = sheet.getLastRow();
    if (lastRow >= 2) {
      const nameValues = sheet.getRange(2, 2, lastRow - 1, 1).getValues();
      for (let i = 0; i < nameValues.length; i++) {
        const existingName = String(nameValues[i][0] || '').trim().toLowerCase();
        if (existingName) {
          existingNames.add(existingName);
        }
      }
    }

    const botReady = AUTO_PUBLISH_ON_SORT && Boolean(getTelegramBotToken_());
    let telegramEnabledForRun = botReady;
    const files = inboxFolder.getFiles();
    const startMs = Date.now();
    let changed = false;

    while (files.hasNext()) {
      // Apps Script 6 мүнөттүк чегине жетпей коопсуз токтотуу (4 мүнөт чек)
      if ((Date.now() - startMs) > 240000) {
        Logger.log('sortTelegramFiles: убакыт чегине жетти, калган файлдар кийинки ишке калтырылды.');
        break;
      }

      const file = files.next();
      const fileName = file.getName();
      const trimmedName = fileName.trim();
      const lowerName = trimmedName.toLowerCase();

      // 0.1. "~$" же "." менен башталган убактылуу/жашыруун файлдарды өткөрүп жиберүү
      if (trimmedName.startsWith('~$') || trimmedName.startsWith('.')) {
        Logger.log('Убактылуу файл өткөрүлдү: ' + fileName);
        continue;
      }

      // 0.2. Ушул эле аттагы файл таблицада мурун бар болсо, кайра жарыялабай өткөрүп жиберүү
      if (existingNames.has(lowerName)) {
        Logger.log('Дубликат файл өткөрүлдү (таблицада мурун бар): ' + fileName);
        continue;
      }

      // 1. Предмет, түрү, класс жана тилди аныктоо
      const subjectObj = detectSubject_(fileName, '');
      const typeKey = detectTypeKey_(fileName, '');
      const matchedType = (typeKey && typeKey !== 'Аныкталган жок') ? typeKey : null;
      const gradeObj = detectGrade_(fileName, '');
      const lang = detectMaterialLang_(fileName, typeKey, '');

      // 2. Тиешелүү предметтик + ички папкага жылдыруу («тарых_АЖК» папкасы сакталат!)
      let targetFolder = otherFolder;
      const subjectLabel = subjectObj.label;
      const typeLabel = typeKey;
      const hashtagText = buildStandardHashtags_(subjectObj, typeKey, gradeObj, lang);

      if (subjectObj.code !== 'other' && matchedType) {
        const subjectFolder = getOrCreateFolder_(rootFolder, subjectObj.folder);
        targetFolder = getOrCreateFolder_(subjectFolder, matchedType + '_' + subjectObj.folder);
      }

      file.moveTo(targetFolder);
      try {
        file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      } catch (e) {}

      // 3. Google Sheets таблицасына каттоо (A..H, тилкелер жылдырылбайт!)
      const now = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd.MM.yyyy HH:mm');
      const fileUrl = file.getUrl();
      let statusText = 'Жарыялана элек';

      // 4. AUTO_PUBLISH_ON_SORT күйүк болсо, дароо @bilimtekchesi топигине жөнөтүү
      if (telegramEnabledForRun) {
        const sent = sendToTelegramTopic_({
          file: file,
          fileName: fileName,
          subjectLabel: subjectLabel,
          typeLabel: typeLabel,
          fileUrl: fileUrl,
          hashtagText: hashtagText,
          lang: lang
        });
        if (sent.ok) {
          statusText = 'Жарыяланды';
        } else {
          Logger.log('Telegram жөнөтүү ишке ашкан жок (' + fileName + '): ' + sent.error);
          if (sent.retryAfter && sent.retryAfter > 0 && sent.retryAfter <= 30) {
            Utilities.sleep((sent.retryAfter + 1) * 1000);
          } else if (sent.retryAfter && sent.retryAfter > 30) {
            telegramEnabledForRun = false;
          }
        }
      }

      sheet.appendRow([
        now,
        fileName,
        subjectLabel,
        typeLabel,
        fileUrl,
        hashtagText,
        statusText,
        lang
      ]);
      existingNames.add(lowerName);
      changed = true;

      if (botReady) {
        SpreadsheetApp.flush();
        Utilities.sleep(1200);
      }
    }

    if (changed) {
      SpreadsheetApp.flush();
      clearAllCaches_();
    }
  } finally {
    lock.releaseLock();
  }
}

// ============================================================================
// 3. ЭСКИ / ЖАРЫЯЛАНА ЭЛЕК ФАЙЛДАРДЫ TELEGRAM'ГА ЖӨНӨТҮҮ
// ============================================================================
function publishOldFilesToTelegram(maxPerRun) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) {
    Logger.log('publishOldFilesToTelegram: башка процесс иштеп жатат, өткөрүлдү.');
    return;
  }

  try {
    const token = getTelegramBotToken_();
    if (!token) {
      Logger.log('КАТА: TELEGRAM_BOT_TOKEN коюла элек! Project Settings -> Script Properties бөлүмүнө кошуңуз.');
      return;
    }

    const limit = (typeof maxPerRun === 'number' && maxPerRun > 0) ? maxPerRun : 15;
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheets()[0];
    const lastRow = sheet.getLastRow();
    if (lastRow < 2) return;

    const rows = sheet.getRange(2, 1, lastRow - 1, 8).getValues();
    const startMs = Date.now();
    let publishedCount = 0;

    for (let i = 0; i < rows.length; i++) {
      if (publishedCount >= limit || (Date.now() - startMs) > 240000) {
        break;
      }

      const row = rows[i];
      const fileName = String(row[1] || '').trim();
      const rawSubject = String(row[2] || '').trim();
      const rawType = String(row[3] || '').trim();
      const fileUrl = String(row[4] || '').trim();
      const hashtagText = String(row[5] || '').trim();
      const status = String(row[6] || '').trim().toLowerCase();
      const sheetLang = String(row[7] || '').trim();

      if (!fileName || !fileUrl) continue;
      if (/^TEST_/i.test(fileName)) continue;
      if (status.includes('жарыяланды')) continue;

      const subjectObj = detectSubject_(fileName, rawSubject);
      const typeKey = detectTypeKey_(fileName, rawType);
      const lang = detectMaterialLang_(fileName, typeKey, sheetLang);
      const gradeObj = detectGrade_(fileName, hashtagText);
      const tags = hashtagText || buildStandardHashtags_(subjectObj, typeKey, gradeObj, lang);

      let driveFile = null;
      const fileId = extractDriveFileId_(fileUrl);
      if (fileId) {
        try {
          driveFile = DriveApp.getFileById(fileId);
          driveFile.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
        } catch (e) {
          Logger.log('Drive файл окулган жок (' + fileName + '): ' + e.message);
        }
      }

      const sent = sendToTelegramTopic_({
        file: driveFile,
        fileName: fileName,
        subjectLabel: subjectObj.label,
        typeLabel: typeKey,
        fileUrl: fileUrl,
        hashtagText: tags,
        lang: lang
      });

      if (sent.ok) {
        sheet.getRange(i + 2, 7).setValue('Жарыяланды');
        SpreadsheetApp.flush();
        publishedCount++;
        Utilities.sleep(1500);
      } else {
        Logger.log('Жөнөтүү катасы (сап ' + (i + 2) + ', ' + fileName + '): ' + sent.error);
        if (sent.retryAfter && sent.retryAfter > 0 && sent.retryAfter <= 30) {
          Utilities.sleep((sent.retryAfter + 1) * 1000);
        } else if (sent.retryAfter && sent.retryAfter > 30) {
          Logger.log('Telegram flood limit (' + sent.retryAfter + 'с), калганы кийинки ишке калтырылды.');
          break;
        }
      }
    }

    if (publishedCount > 0) {
      clearAllCaches_();
    }

    Logger.log('publishOldFilesToTelegram аяктады. Жөнөтүлдү: ' + publishedCount);
  } finally {
    lock.releaseLock();
  }
}

// ============================================================================
// 4. TELEGRAM API АРКЫЛУУ ТИЕШЕЛҮҮ ТОПИККЕ ЖӨНӨТҮҮ
// ============================================================================
function sendToTelegramTopic_(item) {
  const token = getTelegramBotToken_();
  if (!token) {
    return { ok: false, error: 'TELEGRAM_BOT_TOKEN табылган жок' };
  }

  const fileName = String(item.fileName || '').trim();
  const subjectLabel = String(item.subjectLabel || 'Аныкталган жок').trim();
  const typeLabel = String(item.typeLabel || 'Аныкталган жок').trim();
  const fileUrl = String(item.fileUrl || '').trim();
  const hashtagText = String(item.hashtagText || '').trim();
  const lang = item.lang === 'RU' ? 'RU' : 'KG';
  const driveFile = item.file || null;

  const topicId = resolveTelegramTopicId_(typeLabel);
  const caption = buildTelegramCaption_(fileName, subjectLabel, typeLabel, fileUrl, hashtagText, lang);
  const ext = fileName.includes('.') ? fileName.split('.').pop().toLowerCase() : '';

  // 1-аракет: Эгер файл 45 МБ чейин болсо, Telegram'га тиркеп жөнөтүү (PDF / видео / документ)
  if (driveFile) {
    let fileSize = 0;
    try {
      fileSize = driveFile.getSize();
    } catch (e) {
      fileSize = TELEGRAM_MAX_UPLOAD_BYTES + 1;
    }

    if (fileSize > 0 && fileSize <= TELEGRAM_MAX_UPLOAD_BYTES) {
      const isVideo = ['mp4', 'mov', 'm4v'].includes(ext);
      const endpoint = isVideo ? 'sendVideo' : 'sendDocument';
      const fieldName = isVideo ? 'video' : 'document';

      try {
        const payload = {
          chat_id: TELEGRAM_CHAT_ID,
          message_thread_id: String(topicId),
          caption: caption,
          parse_mode: 'HTML'
        };
        if (isVideo) {
          payload.supports_streaming = 'true';
        }
        payload[fieldName] = driveFile.getBlob().setName(fileName);

        const uploadRes = callTelegramApi_(token, endpoint, payload, true);
        if (uploadRes.ok) {
          return uploadRes;
        }
        if (uploadRes.retryAfter && uploadRes.retryAfter > 0) {
          return uploadRes;
        }
        Logger.log(endpoint + ' ишке ашкан жок (' + fileName + '), шилтеме менен жөнөтүлөт: ' + uploadRes.error);
      } catch (e) {
        Logger.log('Файл тиркөө катасы (' + fileName + '), шилтеме менен жөнөтүлөт: ' + e.message);
      }
    }
  }

  // 2-аракет (же чоң файлдар үчүн): Google Drive шилтемеси менен тексттик пост жөнөтүү
  const msgPayload = {
    chat_id: TELEGRAM_CHAT_ID,
    message_thread_id: topicId,
    text: caption,
    parse_mode: 'HTML',
    disable_web_page_preview: false
  };
  return callTelegramApi_(token, 'sendMessage', msgPayload, false);
}

function callTelegramApi_(token, method, payload, isMultipart) {
  const url = 'https://api.telegram.org/bot' + token + '/' + method;
  const options = {
    method: 'post',
    muteHttpExceptions: true
  };

  if (isMultipart) {
    options.payload = payload;
  } else {
    options.contentType = 'application/json';
    options.payload = JSON.stringify(payload);
  }

  try {
    const resp = UrlFetchApp.fetch(url, options);
    const code = resp.getResponseCode();
    const raw = resp.getContentText() || '';
    let parsed = null;
    try {
      parsed = JSON.parse(raw);
    } catch (e) {}

    if (code >= 200 && code < 300 && parsed && parsed.ok) {
      return { ok: true, result: parsed.result };
    }

    const retryAfter = parsed && parsed.parameters && parsed.parameters.retry_after
      ? Number(parsed.parameters.retry_after)
      : 0;
    const desc = (parsed && parsed.description) ? parsed.description : ('HTTP ' + code);
    return { ok: false, error: desc, retryAfter: retryAfter };
  } catch (e) {
    return { ok: false, error: e.message || String(e), retryAfter: 0 };
  }
}

function resolveTelegramTopicId_(typeLabel) {
  const raw = String(typeLabel || '').trim();
  if (TELEGRAM_TOPIC_IDS[raw]) {
    return TELEGRAM_TOPIC_IDS[raw];
  }
  const norm = raw.toLowerCase();
  if (norm.includes('презентация') || norm.includes('слайд')) return TELEGRAM_TOPIC_IDS['Презентация'];
  if (norm.includes('план') || norm.includes('конспект')) return TELEGRAM_TOPIC_IDS['Сабак_пландары'];
  if (norm.includes('видео') || norm.includes('ролик')) return TELEGRAM_TOPIC_IDS['Видеолор'];
  if (norm.includes('көргөзмө') || norm.includes('шпаргалка') || norm.includes('схема')) return TELEGRAM_TOPIC_IDS['Көргөзмө_куралдар'];
  if (norm.includes('кейс')) return TELEGRAM_TOPIC_IDS['Кейс'];
  if (norm.includes('оюн') || norm.includes('тест')) return TELEGRAM_TOPIC_IDS['Оюндар_жана_тесттер'];
  if (norm.includes('бланк') || norm.includes('шаблон')) return TELEGRAM_TOPIC_IDS['Бланк'];
  return TELEGRAM_TOPIC_IDS['Аныкталган жок'];
}

function buildTelegramCaption_(fileName, subjectLabel, typeLabel, fileUrl, hashtagText, lang) {
  const typeIcons = {
    'Сабак_пландары': '📝 Сабак планы',
    'Презентация': '📊 Презентация',
    'Видеолор': '🎬 Видео (KG)',
    'Көргөзмө_куралдар': '🖼️ Көргөзмө курал',
    'Кейс': '💼 Кейс',
    'Бланк': '📋 Бланк',
    'Оюндар_жана_тесттер': '🎮 Оюн / Тест',
    'Аныкталган жок': '📄 Материал'
  };

  let cleanTitle = fileName
    .replace(/\.[^.]{2,5}$/, '')
    .replace(/_/g, ' ')
    .trim() || fileName;
  if (cleanTitle.length > 200) {
    cleanTitle = cleanTitle.slice(0, 197) + '...';
  }
  const safeHashtags = String(hashtagText || '').length > 240
    ? String(hashtagText).slice(0, 240).trim()
    : String(hashtagText || '').trim();
  const typePretty = typeIcons[typeLabel] || ('📄 ' + typeLabel);
  const fileId = extractDriveFileId_(fileUrl);
  const isPdf = /\.pdf$/i.test(fileName);

  const lines = [
    '<b>' + escapeTelegramHtml_(cleanTitle) + '</b>',
    ''
  ];

  if (subjectLabel && subjectLabel !== 'Аныкталган жок') {
    lines.push('📘 <b>Предмет:</b> ' + escapeTelegramHtml_(subjectLabel));
  }
  lines.push('📂 <b>Түрү:</b> ' + escapeTelegramHtml_(typePretty));
  lines.push('🌐 <b>Тили:</b> ' + (lang === 'RU' ? 'RU (орусча)' : 'KG (кыргызча)'));

  if (fileUrl) {
    if (isPdf && fileId) {
      const previewLink = 'https://drive.google.com/file/d/' + fileId + '/preview';
      const downloadLink = 'https://drive.google.com/uc?export=download&id=' + fileId;
      lines.push(
        '📕 <a href="' + escapeTelegramHtml_(previewLink) + '">Көрүү (PDF)</a>  |  ' +
        '⬇️ <a href="' + escapeTelegramHtml_(downloadLink) + '">Жүктөп алуу</a>'
      );
    } else {
      lines.push('🔗 <a href="' + escapeTelegramHtml_(fileUrl) + '">Ачуу / Жүктөп алуу</a>');
    }
  }

  if (CATALOG_WEB_URL) {
    lines.push('🌐 <a href="' + escapeTelegramHtml_(CATALOG_WEB_URL) + '">Билим текчеси — Каталог</a>');
  }

  if (safeHashtags) {
    lines.push('');
    lines.push(escapeTelegramHtml_(safeHashtags));
  }

  return lines.join('\n');
}

/**
 * Токенди жалаң Script Properties'тен окуйт (коддо ачык токен сакталбайт!).
 */
function getTelegramBotToken_() {
  let token = '';
  try {
    token = String(PropertiesService.getScriptProperties().getProperty('TELEGRAM_BOT_TOKEN') || '').trim();
  } catch (e) {
    Logger.log('КАТА: Script Properties окуу учурунда мүчүлүштүк чыкты: ' + e.message);
    return '';
  }

  if (!token) {
    Logger.log('КАТА: Script Properties ичинде TELEGRAM_BOT_TOKEN коюла элек.');
    return '';
  }

  if (/[^\x21-\x7E]/.test(token)) {
    Logger.log('ЭСКЕРТҮҮ: TELEGRAM_BOT_TOKEN ичинде латын эмес символ бар — @BotFather токенин текшериңиз!');
  }
  return token;
}

function escapeTelegramHtml_(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ============================================================================
// 5. TELEGRAM БАСКЫЧТУУ ИЗДӨӨ БОТУ (doPost webhook — @bilimtekchesi_bot)
// Эскертүү: бот жеке чатта (private) гана иштейт, топ/каналда жооп бербейт.
// ============================================================================
const BOT_DEDUP_TTL_SEC = 21600; // 6 саат (CacheService максималдуу TTL)

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return okTextResponse_();
    }
    const update = JSON.parse(e.postData.contents);
    if (!update || typeof update !== 'object') {
      return okTextResponse_();
    }

    // Кайталануудан коргоо: бир update_id экинчи жолу иштетилбейт
    if (update.update_id !== undefined && update.update_id !== null) {
      try {
        const dedupCache = CacheService.getScriptCache();
        const dedupKey = 'tg_upd_' + String(update.update_id);
        if (dedupCache.get(dedupKey)) {
          return okTextResponse_();
        }
        dedupCache.put(dedupKey, '1', BOT_DEDUP_TTL_SEC);
      } catch (cacheErr) {
        Logger.log('doPost dedup кэш катасы: ' + (cacheErr && cacheErr.message ? cacheErr.message : String(cacheErr)));
      }
    }

    const token = getTelegramBotToken_();
    if (!token) {
      return okTextResponse_();
    }

    if (update.callback_query) {
      handleBotCallback_(token, update.callback_query);
    } else if (update.message) {
      handleBotMessage_(token, update.message);
    }
  } catch (err) {
    Logger.log('doPost катасы: ' + (err && err.message ? err.message : String(err)));
  }
  return okTextResponse_();
}

/**
 * doPost(e) үчүн туруктуу жооп: HtmlService.createHtmlOutput('OK').
 * Google Apps Script'те HtmlService көбүнчө 302 багыттоосуз түз 200 OK кайтарат.
 * (doGet JSON API функциясындагы ContentService өзгөрүүсүз сакталган.)
 */
function okTextResponse_() {
  return HtmlService.createHtmlOutput('OK');
}

function handleBotMessage_(token, msg) {
  const chat = msg && msg.chat;
  const chatId = chat && chat.id;
  if (!chatId) return;

  // Топтордо жана каналдарда эч кандай меню жөнөтпөө (жеке чатта гана иштейт)
  if (chat.type !== 'private') {
    return;
  }

  const text = String(msg.text || '').trim();
  if (/^\/start(?:\s|$)/i.test(text) || /^\/search(?:\s|$)/i.test(text) || text === '/menu') {
    const view = buildSubjectsMenuView_();
    callTelegramApi_(token, 'sendMessage', {
      chat_id: chatId,
      text: view.text,
      parse_mode: 'HTML',
      reply_markup: { inline_keyboard: view.keyboard }
    }, false);
  }
}

function handleBotCallback_(token, cb) {
  const cbId = cb.id;
  const chat = cb.message && cb.message.chat;
  const chatId = chat && chat.id;
  const messageId = cb.message && cb.message.message_id;
  const data = String(cb.data || '').trim();

  // Ар бир callback_query үчүн дароо жооп берүү
  try {
    callTelegramApi_(token, 'answerCallbackQuery', { callback_query_id: cbId }, false);
  } catch (e) {}

  // Топтордо же каналдарда билдирүү жазбай/өзгөртпөй токтотуу
  if (!chatId || !data || !chat || chat.type !== 'private') return;

  let view = null;
  const parts = data.split(':');
  const action = parts[0];

  if (action === 'h') {
    view = buildSubjectsMenuView_();
  } else if (action === 's' && parts[1]) {
    view = buildGradesMenuView_(parts[1]);
  } else if (action === 'g' && parts[1] && parts[2]) {
    view = buildLangMenuView_(parts[1], parts[2]);
  } else if (action === 'l' && parts[1] && parts[2] && parts[3]) {
    view = buildTypesMenuView_(parts[1], parts[2], parts[3]);
  } else if (action === 't' && parts[1] && parts[2] && parts[3] && parts[4]) {
    const page = Math.max(0, parseInt(parts[5] || '0', 10) || 0);
    view = buildResultsView_(parts[1], parts[2], parts[3], parts[4], page);
  } else {
    view = buildSubjectsMenuView_();
  }

  if (!view) return;

  const payload = {
    chat_id: chatId,
    text: view.text,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    reply_markup: { inline_keyboard: view.keyboard }
  };

  if (messageId) {
    payload.message_id = messageId;
    const editRes = callTelegramApi_(token, 'editMessageText', payload, false);
    if (!editRes.ok && !String(editRes.error || '').toLowerCase().includes('message is not modified')) {
      delete payload.message_id;
      callTelegramApi_(token, 'sendMessage', payload, false);
    }
  } else {
    callTelegramApi_(token, 'sendMessage', payload, false);
  }
}

function loadBotCatalog_() {
  const cached = readBotCache_();
  if (cached) return cached;

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheets()[0];
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];

  const rows = sheet.getRange(2, 1, lastRow - 1, Math.max(8, sheet.getLastColumn())).getValues();
  const list = [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const fileName = String(row[1] || '').trim();
    const rawSubject = String(row[2] || '').trim();
    const rawType = String(row[3] || '').trim();
    const fileUrl = String(row[4] || '').trim();
    const hashtags = String(row[5] || '').trim();
    const sheetLang = String(row[7] || '').trim();

    if (!fileName || !fileUrl) continue;
    // TEST_ саптары ботко чыкпасын, скриптти да токтотпосун
    if (/^TEST_/i.test(fileName)) continue;

    const subjectObj = detectSubject_(fileName, rawSubject);
    const typeKey = detectTypeKey_(fileName, rawType);
    const typeObj = TYPE_BY_KEY[typeKey];
    const gradeObj = detectGrade_(fileName, hashtags);
    const lang = detectMaterialLang_(fileName, typeKey, sheetLang);
    const isPdf = /\.pdf$/i.test(fileName);
    const isDoc = /\.docx?$/i.test(fileName);
    const fileId = extractDriveFileId_(fileUrl);

    let title = fileName.replace(/\.[^.]{2,5}$/, '').replace(/_/g, ' ').trim() || fileName;
    if (title.length > 90) title = title.slice(0, 87) + '...';

    list.push({
      t: title,
      u: fileUrl,
      id: fileId,
      pdf: isPdf ? 1 : 0,
      doc: isDoc ? 1 : 0,
      sc: subjectObj.code,
      gc: gradeObj.code,
      tc: typeObj ? typeObj.code : 'other',
      l: lang,
      d: String(row[0] || '')
    });
  }

  // Жаңы файлдар биринчи турсун (таблицанын аягынан башына)
  list.reverse();
  writeBotCache_(list);
  return list;
}

function readBotCache_() {
  try {
    const cache = CacheService.getScriptCache();
    const meta = cache.get(BOT_CACHE_PREFIX + '_meta');
    if (!meta) return null;
    const count = parseInt(meta, 10);
    if (!count || count < 1 || count > BOT_CACHE_MAX_CHUNKS) return null;
    const keys = [];
    for (let i = 0; i < count; i++) keys.push(BOT_CACHE_PREFIX + '_' + i);
    const parts = cache.getAll(keys);
    let raw = '';
    for (let i = 0; i < count; i++) {
      if (!parts[keys[i]]) return null;
      raw += parts[keys[i]];
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : null;
  } catch (e) {
    return null;
  }
}

function writeBotCache_(items) {
  try {
    const raw = JSON.stringify(items);
    const count = Math.ceil(raw.length / BOT_CACHE_CHUNK_SIZE);
    if (count < 1 || count > BOT_CACHE_MAX_CHUNKS) return;
    const cache = CacheService.getScriptCache();
    const payload = {};
    for (let i = 0; i < count; i++) {
      payload[BOT_CACHE_PREFIX + '_' + i] = raw.slice(i * BOT_CACHE_CHUNK_SIZE, (i + 1) * BOT_CACHE_CHUNK_SIZE);
    }
    payload[BOT_CACHE_PREFIX + '_meta'] = String(count);
    cache.putAll(payload, BOT_CACHE_TTL_SEC);
  } catch (e) {}
}

function buildSubjectsMenuView_() {
  const items = loadBotCatalog_();
  const counts = {};
  items.forEach(it => { counts[it.sc] = (counts[it.sc] || 0) + 1; });

  const keyboard = [];
  const row = [];
  SUBJECT_DEFS.forEach(s => {
    const c = counts[s.code] || 0;
    // Базада бар предметтерди жана негизги предметтерди көрсөтүү
    if (c === 0 && s.code === 'other') return;
    const label = c > 0 ? (s.label + ' (' + c + ')') : s.label;
    row.push({ text: label, callback_data: 's:' + s.code });
    if (row.length === 2) {
      keyboard.push(row.splice(0, 2));
    }
  });
  if (row.length) keyboard.push(row);

  if (CATALOG_WEB_URL) {
    keyboard.push([{ text: '🌐 Веб-каталог (Билим текчеси)', url: CATALOG_WEB_URL }]);
  }

  const text = [
    '📚 <b>«Билим текчеси» — материал издөө</b>',
    '',
    'Базада бардыгы: <b>' + items.length + '</b> материал',
    '1-кадам: <b>Предметти</b> тандаңыз 👇'
  ].join('\n');

  return { text: text, keyboard: keyboard };
}

function buildGradesMenuView_(subjCode) {
  const subj = SUBJECT_BY_CODE[subjCode] || SUBJECT_BY_CODE.other;
  const items = loadBotCatalog_().filter(it => it.sc === subj.code);
  const counts = {};
  items.forEach(it => { counts[it.gc] = (counts[it.gc] || 0) + 1; });

  const grades = ['5', '6', '7', '8', '9', '10', '11'];
  const keyboard = [];
  const row = [];
  grades.forEach(g => {
    const c = counts[g] || 0;
    const label = c > 0 ? (g + '-класс (' + c + ')') : (g + '-класс');
    row.push({ text: label, callback_data: 'g:' + subj.code + ':' + g });
    if (row.length === 3) {
      keyboard.push(row.splice(0, 3));
    }
  });
  if (row.length) keyboard.push(row);

  const genCount = counts.all || 0;
  keyboard.push([{
    text: genCount > 0 ? ('Жалпы / Универсалдуу (' + genCount + ')') : 'Жалпы / Универсалдуу',
    callback_data: 'g:' + subj.code + ':all'
  }]);
  keyboard.push([
    { text: '⬅️ Артка', callback_data: 'h' },
    { text: '🏠 Башына', callback_data: 'h' }
  ]);

  const text = [
    '📘 <b>Предмет:</b> ' + escapeTelegramHtml_(subj.label),
    'Табылган материалдар: <b>' + items.length + '</b>',
    '',
    '2-кадам: <b>Классты</b> тандаңыз 👇'
  ].join('\n');

  return { text: text, keyboard: keyboard };
}

function buildLangMenuView_(subjCode, gradeCode) {
  const subj = SUBJECT_BY_CODE[subjCode] || SUBJECT_BY_CODE.other;
  const gradeLabel = gradeCode === 'all' ? 'Жалпы' : (gradeCode + '-класс');
  const items = loadBotCatalog_().filter(it => it.sc === subj.code && it.gc === gradeCode);

  const kgCount = items.filter(it => it.l === 'KG').length;
  const ruDocCount = items.filter(it => it.l === 'RU' && it.tc !== 'vid').length;
  const vidCount = items.filter(it => it.tc === 'vid').length;

  const ruLabel = ruDocCount > 0
    ? ('🇷🇺 RU (орусча: ' + ruDocCount + ')')
    : ('🇷🇺 RU (орусча' + (vidCount > 0 ? ' + Видео KG: ' + vidCount : '') + ')');

  const keyboard = [
    [{ text: '🇰🇬 KG (кыргызча: ' + kgCount + ')', callback_data: 'l:' + subj.code + ':' + gradeCode + ':KG' }],
    [{ text: ruLabel, callback_data: 'l:' + subj.code + ':' + gradeCode + ':RU' }],
    [
      { text: '⬅️ Артка', callback_data: 's:' + subj.code },
      { text: '🏠 Башына', callback_data: 'h' }
    ]
  ];

  const text = [
    '📘 <b>Предмет:</b> ' + escapeTelegramHtml_(subj.label),
    '🎓 <b>Класс:</b> ' + escapeTelegramHtml_(gradeLabel),
    '',
    '3-кадам: <b>Материалдын тилин</b> тандаңыз 👇',
    '<i>(Видеолор эки тилде тең кыргызча — «Видео (KG)» бойдон жеткиликтүү)</i>'
  ].join('\n');

  return { text: text, keyboard: keyboard };
}

function buildTypesMenuView_(subjCode, gradeCode, langCode) {
  const subj = SUBJECT_BY_CODE[subjCode] || SUBJECT_BY_CODE.other;
  const lang = langCode === 'RU' ? 'RU' : 'KG';
  const gradeLabel = gradeCode === 'all' ? (lang === 'RU' ? 'Общие' : 'Жалпы') : (gradeCode + '-класс');
  const items = loadBotCatalog_().filter(it => it.sc === subj.code && it.gc === gradeCode);

  const keyboard = [];
  const row = [];
  TYPE_DEFS.forEach(t => {
    const count = t.code === 'vid'
      ? items.filter(it => it.tc === 'vid').length // Видео ар дайым KG катары жеткиликтүү!
      : items.filter(it => it.tc === t.code && it.l === lang).length;
    const baseLabel = lang === 'RU' ? t.labelRu : t.labelKy;
    const btnText = t.icon + ' ' + baseLabel + (count > 0 ? ' (' + count + ')' : '');
    row.push({
      text: btnText,
      callback_data: 't:' + subj.code + ':' + gradeCode + ':' + lang + ':' + t.code + ':0'
    });
    if (row.length === 2) {
      keyboard.push(row.splice(0, 2));
    }
  });
  if (row.length) keyboard.push(row);

  keyboard.push([
    { text: lang === 'RU' ? '⬅️ Назад' : '⬅️ Артка', callback_data: 'g:' + subj.code + ':' + gradeCode },
    { text: lang === 'RU' ? '🏠 В начало' : '🏠 Башына', callback_data: 'h' }
  ]);

  const subjDisplay = lang === 'RU' ? subj.labelRu : subj.label;
  const header = lang === 'RU'
    ? [
        '📘 <b>Предмет:</b> ' + escapeTelegramHtml_(subjDisplay),
        '🎓 <b>Класс:</b> ' + escapeTelegramHtml_(gradeLabel) + '  |  🌐 <b>RU</b>',
        '',
        '4-шаг: выберите <b>тип материала</b> 👇',
        '<i>(Видео доступны на кыргызском — «Видео (KG)»)</i>'
      ]
    : [
        '📘 <b>Предмет:</b> ' + escapeTelegramHtml_(subjDisplay),
        '🎓 <b>Класс:</b> ' + escapeTelegramHtml_(gradeLabel) + '  |  🌐 <b>KG</b>',
        '',
        '4-кадам: <b>Материалдын түрүн</b> тандаңыз 👇'
      ];

  return { text: header.join('\n'), keyboard: keyboard };
}

function buildResultsView_(subjCode, gradeCode, langCode, typeCode, page) {
  const subj = SUBJECT_BY_CODE[subjCode] || SUBJECT_BY_CODE.other;
  const lang = langCode === 'RU' ? 'RU' : 'KG';
  const typeObj = TYPE_BY_CODE[typeCode] || TYPE_DEFS[0];
  const isVideoQuery = typeObj.code === 'vid';
  const gradeLabel = gradeCode === 'all' ? (lang === 'RU' ? 'Общие' : 'Жалпы') : (gradeCode + '-класс');
  const subjDisplay = lang === 'RU' ? subj.labelRu : subj.label;
  const typeDisplay = lang === 'RU' ? typeObj.labelRu : typeObj.labelKy;

  const allInScope = loadBotCatalog_().filter(it => it.sc === subj.code && it.gc === gradeCode);
  const filtered = isVideoQuery
    ? allInScope.filter(it => it.tc === 'vid')
    : allInScope.filter(it => it.tc === typeObj.code && it.l === lang);

  const keyboard = [];

  if (filtered.length === 0) {
    const vidCount = allInScope.filter(it => it.tc === 'vid').length;
    const msgLines = lang === 'RU'
      ? [
          '🔎 <b>' + escapeTelegramHtml_(subjDisplay) + ' • ' + escapeTelegramHtml_(gradeLabel) + ' • ' + escapeTelegramHtml_(typeDisplay) + ' (RU)</b>',
          '',
          'По этому фильтру материалы на русском языке пока не добавлены.',
          'Вы можете посмотреть материалы на кыргызском (KG)' + (vidCount > 0 ? ' или видео урока («Видео (KG)»).' : '.')
        ]
      : [
          '🔎 <b>' + escapeTelegramHtml_(subjDisplay) + ' • ' + escapeTelegramHtml_(gradeLabel) + ' • ' + escapeTelegramHtml_(typeDisplay) + ' (KG)</b>',
          '',
          'Бул фильтр боюнча материал азырынча табылган жок.',
          'Башка түрүн же классын тандап көрүңүз.'
        ];

    if (lang === 'RU' && !isVideoQuery && vidCount > 0) {
      keyboard.push([{
        text: '🎬 Видео (KG) (' + vidCount + ')',
        callback_data: 't:' + subj.code + ':' + gradeCode + ':RU:vid:0'
      }]);
    }
    if (lang === 'RU') {
      keyboard.push([{
        text: '🇰🇬 Показать на KG',
        callback_data: 'l:' + subj.code + ':' + gradeCode + ':KG'
      }]);
    }
    keyboard.push([
      { text: lang === 'RU' ? '⬅️ Назад' : '⬅️ Артка', callback_data: 'l:' + subj.code + ':' + gradeCode + ':' + lang },
      { text: lang === 'RU' ? '🏠 В начало' : '🏠 Башына', callback_data: 'h' }
    ]);

    return { text: msgLines.join('\n'), keyboard: keyboard };
  }

  const totalPages = Math.max(1, Math.ceil(filtered.length / BOT_PAGE_SIZE));
  const safePage = Math.min(Math.max(0, page), totalPages - 1);
  const start = safePage * BOT_PAGE_SIZE;
  const slice = filtered.slice(start, start + BOT_PAGE_SIZE);

  const lines = [
    typeObj.icon + ' <b>' + escapeTelegramHtml_(subjDisplay) + ' • ' + escapeTelegramHtml_(gradeLabel) + ' • ' + escapeTelegramHtml_(typeDisplay) + '</b>',
    (lang === 'RU'
      ? ('Найдено: <b>' + filtered.length + '</b>  |  Стр. ' + (safePage + 1) + '/' + totalPages)
      : ('Табылды: <b>' + filtered.length + '</b>  |  Бет: ' + (safePage + 1) + '/' + totalPages)),
    ''
  ];

  slice.forEach((it, idx) => {
    const num = start + idx + 1;
    const langTag = it.tc === 'vid' ? ' [KG]' : (' [' + it.l + ']');
    lines.push('<b>' + num + '.</b> ' + escapeTelegramHtml_(it.t) + langTag);
    if (it.pdf && it.id) {
      const previewUrl = 'https://drive.google.com/file/d/' + it.id + '/preview';
      const downloadUrl = 'https://drive.google.com/uc?export=download&id=' + it.id;
      lines.push(
        lang === 'RU'
          ? ('   <a href="' + escapeTelegramHtml_(previewUrl) + '">👁️ Открыть PDF</a>  •  <a href="' + escapeTelegramHtml_(downloadUrl) + '">⬇️ Скачать</a>')
          : ('   <a href="' + escapeTelegramHtml_(previewUrl) + '">👁️ Көрүү PDF</a>  •  <a href="' + escapeTelegramHtml_(downloadUrl) + '">⬇️ Жүктөп алуу</a>')
      );
    } else if (it.doc && it.id) {
      const viewUrl = 'https://drive.google.com/file/d/' + it.id + '/preview';
      const downloadUrl = 'https://drive.google.com/uc?export=download&id=' + it.id;
      lines.push(
        lang === 'RU'
          ? ('   <a href="' + escapeTelegramHtml_(viewUrl) + '">👁️ Просмотр</a>  •  <a href="' + escapeTelegramHtml_(downloadUrl) + '">⬇️ Скачать</a>')
          : ('   <a href="' + escapeTelegramHtml_(viewUrl) + '">👁️ Көрүү</a>  •  <a href="' + escapeTelegramHtml_(downloadUrl) + '">⬇️ Жүктөп алуу</a>')
      );
    } else {
      lines.push(
        lang === 'RU'
          ? ('   <a href="' + escapeTelegramHtml_(it.u) + '">🔗 Открыть / Скачать</a>')
          : ('   <a href="' + escapeTelegramHtml_(it.u) + '">🔗 Ачуу / Жүктөп алуу</a>')
      );
    }
    lines.push('');
  });

  if (totalPages > 1) {
    const navRow = [];
    if (safePage > 0) {
      navRow.push({
        text: lang === 'RU' ? '◀️ Пред.' : '◀️ Мурунку',
        callback_data: 't:' + subj.code + ':' + gradeCode + ':' + lang + ':' + typeObj.code + ':' + (safePage - 1)
      });
    }
    if (safePage < totalPages - 1) {
      navRow.push({
        text: lang === 'RU' ? 'След. ▶️' : 'Кийинки ▶️',
        callback_data: 't:' + subj.code + ':' + gradeCode + ':' + lang + ':' + typeObj.code + ':' + (safePage + 1)
      });
    }
    if (navRow.length) keyboard.push(navRow);
  }

  keyboard.push([
    { text: lang === 'RU' ? '⬅️ К типам' : '⬅️ Түрлөргө', callback_data: 'l:' + subj.code + ':' + gradeCode + ':' + lang },
    { text: lang === 'RU' ? '🏠 В начало' : '🏠 Башына', callback_data: 'h' }
  ]);

  if (CATALOG_WEB_URL) {
    keyboard.push([{ text: lang === 'RU' ? '🌐 Открыть веб-каталог' : '🌐 Веб-каталогду ачуу', url: CATALOG_WEB_URL }]);
  }

  return { text: lines.join('\n').trim(), keyboard: keyboard };
}

// ============================================================================
// 6. БИР ЖОЛКУ ОРНОТУУ ЖАНА ТЕКШЕРҮҮ ФУНКЦИЯЛАРЫ
// ============================================================================
function testTelegramConnection() {
  const token = getTelegramBotToken_();
  if (!token) {
    Logger.log('КАТА: TELEGRAM_BOT_TOKEN коюла элек (Project Settings -> Script Properties).');
    return;
  }
  const res = callTelegramApi_(token, 'getMe', {}, false);
  if (res.ok) {
    Logger.log('ИЙГИЛИКТҮҮ: Бот туташты -> @' + (res.result && res.result.username));
  } else {
    Logger.log('КАТА: Бот туташкан жок -> ' + res.error);
  }
}

/**
 * Жаңы deployment түзбөй, Script Properties'теги WEBAPP_URL дарегине webhook байлайт.
 */
function setWebhook() {
  const token = getTelegramBotToken_();
  if (!token) {
    Logger.log('КАТА: TELEGRAM_BOT_TOKEN коюла элек (Project Settings -> Script Properties).');
    return;
  }
  const webAppUrl = String(PropertiesService.getScriptProperties().getProperty('WEBAPP_URL') || '').trim();
  if (/\/u\/\d+\//i.test(webAppUrl)) {
    Logger.log('ЭСКЕРТҮҮ: WEBAPP_URL ичинде «/u/0/» сыяктуу бөлүк бар! Аны алып таштап, таза https://script.google.com/macros/s/.../exec дарегин коюңуз.');
    return;
  }
  if (!webAppUrl || !/^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec$/i.test(webAppUrl)) {
    Logger.log('ЭСКЕРТҮҮ: Script Properties ичинде WEBAPP_URL туура эмес же /exec менен бүтпөйт! Учурдагы /exec дарегин коюңуз.');
    return;
  }

  const res = callTelegramApi_(token, 'setWebhook', {
    url: webAppUrl,
    allowed_updates: ['message', 'callback_query'],
    drop_pending_updates: true
  }, false);

  if (res.ok) {
    Logger.log('ИЙГИЛИКТҮҮ: Webhook байланды (күткөн кезек тазаланды) -> ' + webAppUrl);
  } else {
    Logger.log('КАТА: setWebhook ишке ашкан жок -> ' + res.error);
  }
}

/**
 * Telegram кезекте тыгылып калган бардык эски update'терди тазалоо үчүн жардамчы функция.
 */
function clearPendingUpdates() {
  setWebhook();
}

/**
 * Webhook абалын токенди көрсөтпөй логго чыгарат.
 */
function checkWebhook() {
  const token = getTelegramBotToken_();
  if (!token) {
    Logger.log('КАТА: TELEGRAM_BOT_TOKEN коюла элек.');
    return;
  }
  const res = callTelegramApi_(token, 'getWebhookInfo', {}, false);
  if (!res.ok) {
    Logger.log('КАТА: getWebhookInfo -> ' + res.error);
    return;
  }
  const info = res.result || {};
  Logger.log('Webhook URL: ' + (info.url || '(коюла элек)'));
  Logger.log('Pending updates: ' + (info.pending_update_count || 0));
  if (info.last_error_message) {
    Logger.log('Акыркы ката: ' + info.last_error_message);
  } else {
    Logger.log('Акыркы ката: жок');
  }
}

/**
 * Бот менюсуна /start («Материал издөө») командасын орнотот.
 */
function setupBotCommands() {
  const token = getTelegramBotToken_();
  if (!token) {
    Logger.log('КАТА: TELEGRAM_BOT_TOKEN коюла элек.');
    return;
  }
  const res = callTelegramApi_(token, 'setMyCommands', {
    commands: [
      { command: 'start', description: 'Материал издөө' }
    ]
  }, false);
  if (res.ok) {
    Logger.log('ИЙГИЛИКТҮҮ: /start командасы орнотулду.');
  } else {
    Logger.log('КАТА: setupBotCommands -> ' + res.error);
  }
}

// ============================================================================
// 7. ЖАРДАМЧЫ ФУНКЦИЯЛАР ЖАНА WEB APP JSON API (doGet)
// ============================================================================
function getOrCreateFolder_(parent, name) {
  const folders = parent.getFoldersByName(name);
  return folders.hasNext() ? folders.next() : parent.createFolder(name);
}

function doGet(e) {
  const cache = CacheService.getScriptCache();
  const bypassCache = Boolean(e && e.parameter && e.parameter._t);
  const cached = bypassCache ? null : cache.get(CATALOG_CACHE_KEY);

  if (cached) {
    return ContentService
      .createTextOutput(cached)
      .setMimeType(ContentService.MimeType.JSON);
  }

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheets()[0];
  const rows = sheet.getDataRange().getValues();

  if (rows.length < 2) {
    return ContentService
      .createTextOutput(JSON.stringify({ updatedAt: new Date().toISOString(), total: 0, items: [] }))
      .setMimeType(ContentService.MimeType.JSON);
  }

  const headers = rows[0].map(h => String(h).trim());
  const items = [];

  // 1-кадам: таблицада бар .pdf файлдардын аты боюнча шилтеме картасын түзүү
  const pdfByBaseName = {};
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (row.join('').trim() === '') continue;
    const rowName = String(row[1] || '').trim();
    const rowUrl = String(row[4] || '').trim();
    if (/\.pdf$/i.test(rowName)) {
      const pdfId = extractDriveFileId_(rowUrl);
      if (pdfId) {
        const base = rowName.replace(/\.pdf$/i, '').trim().toLowerCase();
        if (base && !pdfByBaseName[base]) {
          pdfByBaseName[base] = 'https://drive.google.com/file/d/' + pdfId + '/preview';
        }
      }
    }
  }

  const startMs = Date.now();
  let driveLookups = 0;

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (row.join('').trim() === '') continue;

    const obj = {};
    headers.forEach((key, colIndex) => {
      if (key) obj[key] = row[colIndex];
    });

    const fileName = String(obj['Файлдын аталышы'] || row[1] || '').trim();
    const rawSubject = String(obj['Предмет'] || row[2] || '').trim();
    const rawType = String(obj['Түрү'] || row[3] || '').trim();
    const fileUrl = String(obj['Шилтеме'] || row[4] || '').trim();
    const rawTags = String(obj['Хэштегтер'] || row[5] || '').trim();
    const sheetLang = String(obj['Тили'] || row[7] || '').trim();

    // Кошумча талаалар (эски кириллица талаалар толук сакталат!)
    const subjectObj = detectSubject_(fileName, rawSubject);
    const typeKey = detectTypeKey_(fileName, rawType);
    const gradeObj = detectGrade_(fileName, rawTags);
    const lang = detectMaterialLang_(fileName, typeKey, sheetLang);

    obj.lang = lang;
    obj.subject = subjectObj.label;
    obj.grade = gradeObj.label;

    // Word (.docx/.doc), PDF (.pdf) жана Google Doc файлдары үчүн previewUrl жана downloadUrl кошуу
    const docMatch = fileUrl.match(/docs\.google\.com\/document\/d\/([a-zA-Z0-9_-]+)/i);

    if (docMatch) {
      const docId = docMatch[1];
      obj.previewUrl = 'https://docs.google.com/document/d/' + docId + '/export?format=pdf';
      obj.downloadUrl = 'https://docs.google.com/document/d/' + docId + '/export?format=docx';
    } else if (/\.pdf$/i.test(fileName)) {
      const fileId = extractDriveFileId_(fileUrl);
      if (fileId) {
        obj.previewUrl = 'https://drive.google.com/file/d/' + fileId + '/preview';
        obj.downloadUrl = 'https://drive.google.com/uc?export=download&id=' + fileId;
      }
    } else if (/\.docx?$/i.test(fileName)) {
      const fileId = extractDriveFileId_(fileUrl);
      if (fileId) {
        const base = fileName.replace(/\.docx?$/i, '').trim().toLowerCase();
        let previewUrl = pdfByBaseName[base] || '';

        if (!previewUrl && driveLookups < 25 && (Date.now() - startMs) < 4000) {
          driveLookups++;
          previewUrl = findSiblingPdfPreviewUrl_(fileId, fileName.replace(/\.docx?$/i, '').trim());
          if (previewUrl) pdfByBaseName[base] = previewUrl;
        }

        obj.previewUrl = previewUrl || ('https://drive.google.com/file/d/' + fileId + '/preview');
        obj.downloadUrl = 'https://drive.google.com/uc?export=download&id=' + fileId;
      }
    }

    items.push(obj);
  }

  const jsonOutput = JSON.stringify({
    updatedAt: new Date().toISOString(),
    total: items.length,
    items: items
  });

  try {
    cache.put(CATALOG_CACHE_KEY, jsonOutput, CATALOG_CACHE_TTL_SEC);
  } catch (e) {}

  return ContentService
    .createTextOutput(jsonOutput)
    .setMimeType(ContentService.MimeType.JSON);
}

function extractDriveFileId_(url) {
  if (!url) return '';
  const m1 = String(url).match(/\/file\/d\/([a-zA-Z0-9_-]+)/i);
  if (m1) return m1[1];
  const m2 = String(url).match(/[?&]id=([a-zA-Z0-9_-]+)/i);
  if (m2) return m2[1];
  return '';
}

function findSiblingPdfPreviewUrl_(fileId, baseName) {
  if (!fileId || !baseName) return '';
  try {
    const file = DriveApp.getFileById(fileId);
    const parents = file.getParents();
    if (!parents.hasNext()) return '';
    const folder = parents.next();
    const pdfFiles = folder.getFilesByName(baseName + '.pdf');
    if (pdfFiles.hasNext()) {
      return 'https://drive.google.com/file/d/' + pdfFiles.next().getId() + '/preview';
    }
  } catch (e) {}
  return '';
}
