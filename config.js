/**
- Мугалимдер платформасы — борбордук конфигурация файлы.
- GitHub Pages'ке жүктөөдөн мурун төмөнкү шилтемелерди өзүңүздүн маалыматтарга алмаштырыңыз.
 */
window.APP_CONFIG = {
  // Google Apps Script Web App (/exec) API шилтемеси
  API_URL: "https://script.google.com/macros/s/AKfycbyWCy0dVJ1TRRckDujEMX9Itnme98uGCumFYaGocfl4VwfI8WiR2ez_n8Tf3WsfTFCC/exec",

  // Платформанын аталышы жана сүрөттөмөсү
  SITE_TITLE: "Билим текчеси",
  SITE_SUBTITLE: "Окуу материалдарынын бирдиктүү санарип каталогу",

  // Негизги тышкы же локалдык шилтемелер
  // Сырткы GitHub Pages шилтемеси жаңы вкладкада ачылат; ушул папкага кошулса "./ilim-jolu.html" деп жазсаңыз болот
  ILIM_JOLU_URL: "https://raimbekovnurbol93-create.github.io/ilim-jolu-app-99sjn/",
  ILIM_JOLU_LABEL: "Илим жолу",

  TELEGRAM_CHANNEL_URL: "https://t.me/bilimtekchesi",
  TELEGRAM_CHANNEL_LABEL: "Telegram топ",

  // Telegram издөө ботунун username (@ белгисиз). https://t.me/<botUsername>?start=search шилтемесин түзөт.
  botUsername: "bilimtekchesi_bot",

  // 🎬 «❓ Нускама» модалынын ичиндеги видео шилтемеси (YouTube «Доступ по ссылке» же Google Drive /preview).
  // Бул видео каталогко жана Telegram'га кошулбайт; бош калса «жакында кошулат» эскертүүсү чыгат.
  GUIDE_VIDEO_URL: "https://drive.google.com/file/d/1BbiCtIW3VajHEgvJdCeAWl5idIx7k_3s/preview",

  // Бир баракта көрсөтүлүүчү материалдардын саны
  ITEMS_PER_PAGE: 12,

  // true кылсаңыз «Жарыялана элек» статусундагы файлдар жашырылат
  ONLY_PUBLISHED: false
};