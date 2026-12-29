function sortTelegramFiles() {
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

  const files = inboxFolder.getFiles();
  while (files.hasNext()) {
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

    // 4. Классты аныктап хэштегке кошуу (мисалы: 6-класс -> #6класс)
    const gradeMatch = lowerName.match(/(\d{1,2})\s*[-_ ]?\s*класс/);
    if (gradeMatch) {
      hashtagText += ' #' + gradeMatch[1] + 'класс';
    }

    // 5. Google Sheets таблицасына каттоо
    const now = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd.MM.yyyy HH:mm');
    sheet.appendRow([
      now,
      fileName,
      subjectLabel,
      typeLabel,
      file.getUrl(),
      hashtagText,
      'Жарыялана элек'
    ]);
    existingNames.add(lowerName);
  }

  try {
    CacheService.getScriptCache().remove("catalog_data");
  } catch (e) {}
}

function getOrCreateFolder_(parent, name) {
  const folders = parent.getFoldersByName(name);
  return folders.hasNext() ? folders.next() : parent.createFolder(name);
}
function doGet(e) {
  const cache = CacheService.getScriptCache();
  const bypassCache = Boolean(e && e.parameter && e.parameter._t);
  const cached = bypassCache ? null : cache.get("catalog_data");
  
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
    if (row.join("").trim() === "") continue;
    const rowName = String(row[1] || "").trim();
    const rowUrl = String(row[4] || "").trim();
    if (/\.pdf$/i.test(rowName)) {
      const pdfId = extractDriveFileId_(rowUrl);
      if (pdfId) {
        const base = rowName.replace(/\.pdf$/i, "").trim().toLowerCase();
        if (base && !pdfByBaseName[base]) {
          pdfByBaseName[base] = "https://drive.google.com/file/d/" + pdfId + "/preview";
        }
      }
    }
  }

  const startMs = Date.now();
  let driveLookups = 0;

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (row.join("").trim() === "") continue;

    const obj = {};
    headers.forEach((key, colIndex) => {
      if (key) obj[key] = row[colIndex];
    });

    // Word (.docx/.doc), PDF (.pdf) жана Google Doc файлдары үчүн previewUrl жана downloadUrl кошуу
    const fileName = String(obj["Файлдын аталышы"] || row[1] || "").trim();
    const fileUrl = String(obj["Шилтеме"] || row[4] || "").trim();
    const docMatch = fileUrl.match(/docs\.google\.com\/document\/d\/([a-zA-Z0-9_-]+)/i);

    if (docMatch) {
      const docId = docMatch[1];
      obj.previewUrl = "https://docs.google.com/document/d/" + docId + "/export?format=pdf";
      obj.downloadUrl = "https://docs.google.com/document/d/" + docId + "/export?format=docx";
    } else if (/\.pdf$/i.test(fileName)) {
      const fileId = extractDriveFileId_(fileUrl);
      if (fileId) {
        obj.previewUrl = "https://drive.google.com/file/d/" + fileId + "/preview";
        obj.downloadUrl = "https://drive.google.com/uc?export=download&id=" + fileId;
      }
    } else if (/\.docx?$/i.test(fileName)) {
      const fileId = extractDriveFileId_(fileUrl);
      if (fileId) {
        const base = fileName.replace(/\.docx?$/i, "").trim().toLowerCase();
        let previewUrl = pdfByBaseName[base] || "";

        if (!previewUrl && driveLookups < 25 && (Date.now() - startMs) < 4000) {
          driveLookups++;
          previewUrl = findSiblingPdfPreviewUrl_(fileId, fileName.replace(/\.docx?$/i, "").trim());
          if (previewUrl) pdfByBaseName[base] = previewUrl;
        }

        obj.previewUrl = previewUrl || ("https://drive.google.com/file/d/" + fileId + "/preview");
        obj.downloadUrl = "https://drive.google.com/uc?export=download&id=" + fileId;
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
    cache.put("catalog_data", jsonOutput, 300);
  } catch (e) {}

  return ContentService
    .createTextOutput(jsonOutput)
    .setMimeType(ContentService.MimeType.JSON);
}

function extractDriveFileId_(url) {
  if (!url) return "";
  const m1 = String(url).match(/\/file\/d\/([a-zA-Z0-9_-]+)/i);
  if (m1) return m1[1];
  const m2 = String(url).match(/[?&]id=([a-zA-Z0-9_-]+)/i);
  if (m2) return m2[1];
  return "";
}

function findSiblingPdfPreviewUrl_(fileId, baseName) {
  if (!fileId || !baseName) return "";
  try {
    const file = DriveApp.getFileById(fileId);
    const parents = file.getParents();
    if (!parents.hasNext()) return "";
    const folder = parents.next();
    const pdfFiles = folder.getFilesByName(baseName + ".pdf");
    if (pdfFiles.hasNext()) {
      return "https://drive.google.com/file/d/" + pdfFiles.next().getId() + "/preview";
    }
  } catch (e) {}
  return "";
}