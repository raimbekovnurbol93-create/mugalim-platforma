// ============================================================================
// «БИЛИМ ТЕКЧЕСИ» — GOOGLE APPS SCRIPT (Авто-сорттоо + Telegram + JSON API)
// ============================================================================
// Маанилүү коопсуздук эрежеси:
// Telegram Bot Token'ди Apps Script редакторунда:
//   Project Settings (⚙️) → Script Properties → Add script property
//   Property: TELEGRAM_BOT_TOKEN | Value: <сиздин BotFather токениңиз>
// түрүндө сактаңыз. Токенди GitHub репозиторийине ачык жазбаңыз!
const TELEGRAM_BOT_TOKEN_FALLBACK = 'БУЛ_ЖЕРГЕ_BOT_TOKEN_КОЙ';
const TELEGRAM_CHAT_ID = '@bilimtekchesi';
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

// ============================================================================
// 1. ФАЙЛДАРДЫ АВТОМАТТЫК СОРТТОО ЖАНА КАТТОО (00_ЖАНЫ_ФАЙЛДАР -> Drive + Sheet)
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

    // Google_synch_papka папкасын таблицанын өзүнөн автоматтык түрдө табат
    const rootFolder = DriveApp.getFileById(ss.getId()).getParents().next();
    const inboxFolder = getOrCreateFolder_(rootFolder, '00_ЖАНЫ_ФАЙЛДАР');
    const otherFolder = getOrCreateFolder_(rootFolder, 'Башка_материалдар');

    // Предметтер жана аларды таануучу ачкыч сөздөр
    const subjects = [
      { folder: 'тарых_АЖК', label: 'Тарых / АЖК', tag: '#Тарых #АЖК', keys: ['тарых', 'ажк', 'адам', 'коом', 'дин', 'мен жана', 'дүйнө', 'history'] },
      { folder: 'Кыргыз_тили_адабият', label: 'Кыргыз тили жана адабияты', tag: '#КыргызТили #Адабият', keys: ['кыргыз', 'адабият', 'тил', 'манас'] },
      { folder: 'орус_тили_адабияты', label: 'Орус тили жана адабияты', tag: '#ОрусТили #Литература', keys: ['орус', 'рус', 'литер'] },
      { folder: 'англис_тили', label: 'Англис тили', tag: '#АнглисТили #English', keys: ['англис', 'англ', 'english'] },
      { folder: 'биология', label: 'Биология', tag: '#Биология', keys: ['биология', 'биолог', 'bio'] },
      { folder: 'география', label: 'География', tag: '#География', keys: ['география', 'географ', 'geo'] },
      { folder: 'Математика_геометрия', label: 'Математика / Геометрия', tag: '#Математика #Геометрия', keys: ['матем', 'геометр', 'алгебра', 'math'] },
      { folder: 'Химия_физика', label: 'Химия / Физика', tag: '#Химия #Физика', keys: ['химия', 'физика', 'chem', 'phys'] }
    ];

    // Хэштегтер
    const typeTags = {
      'Презентация': '#Презентация',
      'Видеолор': '#Видео',
      'Сабак_пландары': '#СабакПланы',
      'Көргөзмө_куралдар': '#КөргөзмөКурал',
      'Кейс': '#Кейс',
      'Бланк': '#Бланк',
      'Оюндар_жана_тесттер': '#Оюн #Тест'
    };

    // Telegram_База_Каталогу таблицасында мурун бар файл аттарын чогултуу (B тилкеси — "Файлдын аталышы")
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

      // 0.2. Ушул эле аттагы файл таблицада мурун бар болсо, кайра кошпой өткөрүп жиберүү
      if (existingNames.has(lowerName)) {
        Logger.log('Дубликат файл өткөрүлдү (таблицада мурун бар): ' + fileName);
        continue;
      }

      const ext = fileName.includes('.') ? fileName.split('.').pop().toLowerCase() : '';

      // 1. Предметти аныктоо
      let matchedSubject = null;
      for (const s of subjects) {
        if (s.keys.some(k => lowerName.includes(k))) {
          matchedSubject = s;
          break;
        }
      }

      // 2. Түрүн аныктоо (PDF жана HTML файлдар ачкыч сөздөр боюнча так категорияларга бөлүнөт)
      let matchedType = null;
      if (/видео|ролик|мультик|video/.test(lowerName) || ['mp4', 'mov', 'avi', 'mkv', 'webm'].includes(ext)) {
        matchedType = 'Видеолор';
      } else if (/презентация|слайд|slide/.test(lowerName) || ['pptx', 'ppt', 'key'].includes(ext)) {
        matchedType = 'Презентация';
      } else if (/(?:^|[^а-яёөүңa-z0-9])(?:кейс(?:тер|ти|те|и)?|case)(?=$|[^а-яёөүңa-z0-9])/i.test(lowerName)) {
        matchedType = 'Кейс';
      } else if (/(?:^|[^а-яёөүңa-z0-9])(?:бланк(?:ы|тар|тары|а)?|шаблон(?:дор|дору|у)?|форма(?:сы|лар|лары)?)(?=$|[^а-яёөүңa-z0-9])/i.test(lowerName)) {
        matchedType = 'Бланк';
      } else if (/план|конспект|ктп|программа/.test(lowerName)) {
        matchedType = 'Сабак_пландары';
      } else if (/көргөзмө|шпаргалка|сүрөт|плакат|схема|карточка|инфографика/.test(lowerName)) {
        matchedType = 'Көргөзмө_куралдар';
      } else if (/тест|оюн|викторина|квиз|quiz|game/.test(lowerName) || ['html', 'json'].includes(ext)) {
        matchedType = 'Оюндар_жана_тесттер';
      } else if (['jpg', 'jpeg', 'png', 'webp', 'svg'].includes(ext)) {
        matchedType = 'Көргөзмө_куралдар';
      } else if (['docx', 'doc', 'pdf', 'txt', 'md'].includes(ext)) {
        matchedType = 'Сабак_пландары';
      }

      // 3. Тиешелүү предметтик + ички папкага жылдыруу
      let targetFolder = otherFolder;
      let subjectLabel = 'Аныкталган жок';
      let typeLabel = matchedType || 'Аныкталган жок';
      let hashtagText = '#БашкаМатериалдар';

      if (matchedSubject && matchedType) {
        const subjectFolder = getOrCreateFolder_(rootFolder, matchedSubject.folder);
        targetFolder = getOrCreateFolder_(subjectFolder, matchedType + '_' + matchedSubject.folder);
        subjectLabel = matchedSubject.label;
        hashtagText = matchedSubject.tag + ' ' + typeTags[matchedType];
      } else if (matchedSubject) {
        subjectLabel = matchedSubject.label;
        hashtagText = matchedSubject.tag + ' #БашкаМатериалдар';
      } else if (matchedType) {
        hashtagText = typeTags[matchedType];
      }

      file.moveTo(targetFolder);
      try {
        file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      } catch (e) {}

      // 4. Классты аныктап хэштегке кошуу (мисалы: 6-класс -> #6класс)
      const gradeMatch = lowerName.match(/(\d{1,2})\s*[-_ ]?\s*класс/);
      if (gradeMatch) {
        hashtagText += ' #' + gradeMatch[1] + 'класс';
      }

      // 5. Google Sheets таблицасына каттоо
      const now = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd.MM.yyyy HH:mm');
      const fileUrl = file.getUrl();
      let statusText = 'Жарыялана элек';

      // 6. Эгер AUTO_PUBLISH_ON_SORT күйүк болсо, дароо @bilimtekchesi топигине жөнөтүү
      if (telegramEnabledForRun) {
        const sent = sendToTelegramTopic_({
          file: file,
          fileName: fileName,
          subjectLabel: subjectLabel,
          typeLabel: typeLabel,
          fileUrl: fileUrl,
          hashtagText: hashtagText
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
        statusText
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
    }

    try {
      CacheService.getScriptCache().remove('catalog_data');
    } catch (e) {}
  } finally {
    lock.releaseLock();
  }
}

// ============================================================================
// 2. ЭСКИ / ЖАРЫЯЛАНА ЭЛЕК ФАЙЛДАРДЫ TELEGRAM'ГА ЖӨНӨТҮҮ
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
      Logger.log('TELEGRAM_BOT_TOKEN коюла элек! Project Settings -> Script Properties бөлүмүнө кошуңуз.');
      return;
    }

    const limit = (typeof maxPerRun === 'number' && maxPerRun > 0) ? maxPerRun : 15;
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheets()[0];
    const lastRow = sheet.getLastRow();
    if (lastRow < 2) return;

    const rows = sheet.getRange(2, 1, lastRow - 1, 7).getValues();
    const startMs = Date.now();
    let publishedCount = 0;

    for (let i = 0; i < rows.length; i++) {
      // Apps Script 6 мүнөттүк чегине жетпей токтотуу (4 мүнөт коопсуз чек)
      if (publishedCount >= limit || (Date.now() - startMs) > 240000) {
        break;
      }

      const row = rows[i];
      const fileName = String(row[1] || '').trim();
      const subjectLabel = String(row[2] || '').trim();
      const typeLabel = String(row[3] || '').trim();
      const fileUrl = String(row[4] || '').trim();
      const hashtagText = String(row[5] || '').trim();
      const status = String(row[6] || '').trim().toLowerCase();

      if (!fileName || !fileUrl) continue;
      if (status.includes('жарыяланды')) continue;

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
        subjectLabel: subjectLabel,
        typeLabel: typeLabel,
        fileUrl: fileUrl,
        hashtagText: hashtagText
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
      try {
        CacheService.getScriptCache().remove('catalog_data');
      } catch (e) {}
    }

    Logger.log('publishOldFilesToTelegram аяктады. Жөнөтүлдү: ' + publishedCount);
  } finally {
    lock.releaseLock();
  }
}

// ============================================================================
// 3. TELEGRAM API АРКЫЛУУ ТИЕШЕЛҮҮ ТОПИККЕ ЖӨНӨТҮҮ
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
  const driveFile = item.file || null;

  const topicId = resolveTelegramTopicId_(typeLabel);
  const caption = buildTelegramCaption_(fileName, subjectLabel, typeLabel, fileUrl, hashtagText);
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
    const desc = (parsed && parsed.description) ? parsed.description : ('HTTP ' + code + ': ' + raw.slice(0, 200));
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

function buildTelegramCaption_(fileName, subjectLabel, typeLabel, fileUrl, hashtagText) {
  const typeIcons = {
    'Сабак_пландары': '📝 Сабак планы',
    'Презентация': '📊 Презентация',
    'Видеолор': '🎬 Видео',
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
  const safeHashtags = hashtagText.length > 240 ? hashtagText.slice(0, 240).trim() : hashtagText;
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

function getTelegramBotToken_() {
  let token = '';
  try {
    token = String(PropertiesService.getScriptProperties().getProperty('TELEGRAM_BOT_TOKEN') || '').trim();
  } catch (e) {}

  if (!token && TELEGRAM_BOT_TOKEN_FALLBACK && TELEGRAM_BOT_TOKEN_FALLBACK !== 'БУЛ_ЖЕРГЕ_BOT_TOKEN_КОЙ') {
    token = String(TELEGRAM_BOT_TOKEN_FALLBACK).trim();
  }

  if (token && /[^\x21-\x7E]/.test(token)) {
    Logger.log('ЭСКЕРТҮҮ: TELEGRAM_BOT_TOKEN ичинде латын эмес символ (мисалы, кириллица) бар — @BotFather токенин текшериңиз!');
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

// Apps Script редакторунан боттун байланышын текшерүү үчүн кошумча функция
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

// ============================================================================
// 4. ЖАРДАМЧЫ ФУНКЦИЯЛАР ЖАНА WEB APP JSON API (doGet)
// ============================================================================
function getOrCreateFolder_(parent, name) {
  const folders = parent.getFoldersByName(name);
  return folders.hasNext() ? folders.next() : parent.createFolder(name);
}

function doGet(e) {
  const cache = CacheService.getScriptCache();
  const bypassCache = Boolean(e && e.parameter && e.parameter._t);
  const cached = bypassCache ? null : cache.get('catalog_data');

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
      .createTextOutput(JSON.stringify({ items: [] }))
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

    // Word (.docx/.doc), PDF (.pdf) жана Google Doc файлдары үчүн previewUrl жана downloadUrl кошуу
    const fileName = String(obj['Файлдын аталышы'] || row[1] || '').trim();
    const fileUrl = String(obj['Шилтеме'] || row[4] || '').trim();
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
    cache.put('catalog_data', jsonOutput, 300);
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
