import { dbQuery } from '@/db/client';

export type TelegramLang = 'uz' | 'ru' | 'en';

export const TELEGRAM_STICKERS = {
  WELCOME: 'CAACAgIAAxUAAWsgT0-mJNOmPwLwadI_rzwpjD6XAAIBAQACVp29CiK-nw64wuY0PQQ',
  REQUEST_RECEIVED: 'CAACAgIAAxUAAWsgT09tkTA34P64yiZvAfgKq3S4AAJIAgACVp29Chz1cvjcKRTQPQQ',
  APPROVED: 'CAACAgIAAxUAAWsgT087srL2ylscGn-hITlLs-vvAAJKAgACVp29CslqxmhgGHrwPQQ',
  REJECTED: 'CAACAgIAAxUAAWsgT0-cm45kAamgmeIgzG7KX9CpAAJDGAACtsgpSHVLq0W9LDVYPQQ',
  INFO: 'CAACAgIAAxUAAWsgT09aEfbU-KvJ69Wz4e4YxZSQAAJNAgACVp29Cgul1e8_sZd_PQQ',
  THUMBS_UP: 'CAACAgIAAxUAAWsgT0-H9siRJPLoW73azGfc1vSMAAL-AANWnb0K2gRhMC751_89BA',
} as const;

export function normalizeTelegramLang(raw?: string | null): TelegramLang {
  const v = (raw || '').toLowerCase();
  if (v === 'ru' || v === 'en' || v === 'uz') return v;
  return 'uz';
}

export function escapeTgHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

const PLATFORM_BRIEF: Record<TelegramLang, string> = {
  uz:
    `🥛 <b>SutHACCP IoT platformasi haqida:</b>\n` +
    `<blockquote>• <b>Sut mahsulotlari</b> (ichimlik suti, qatiq, kefir, yogurt, tvorog) uchun xalqaro <b>HACCP</b> xavfsizlik tizimi\n` +
    `• 📡 <b>IoT sensorlar</b> orqali harorat, pH va namlikni real vaqtda kuzatish\n` +
    `• 📋 Elektron jurnallar, laboratoriya, og‘ishlar (CAPA) va audit izi — har bir korxona uchun alohida xavfsiz kabinet</blockquote>`,
  ru:
    `🥛 <b>О платформе SutHACCP IoT:</b>\n` +
    `<blockquote>• Международная система пищевой безопасности <b>HACCP</b> для <b>молочной продукции</b> (молоко, катык, кефир, йогурт, творог)\n` +
    `• 📡 Мониторинг температуры, pH и влажности в реальном времени через <b>IoT-датчики</b>\n` +
    `• 📋 Электронные журналы, лаборатория, отклонения (CAPA) и аудиторский след — изолированный кабинет для каждого предприятия</blockquote>`,
  en:
    `🥛 <b>About SutHACCP IoT Platform:</b>\n` +
    `<blockquote>• International <b>HACCP</b> food safety system for <b>dairy production</b> (milk, qatiq, kefir, yogurt, tvorog)\n` +
    `• 📡 Real-time <b>IoT sensor</b> monitoring for temperature, pH, and humidity\n` +
    `• 📋 Electronic logs, lab testing, deviations (CAPA), and immutable audit trail — isolated workspace per enterprise</blockquote>`,
};

const LANG_BUTTONS_PROMPT: Record<TelegramLang, string> = {
  uz: '🌐 <i>Tilni tanlash yoki almashtirish uchun tugmalardan birini bosing:</i>',
  ru: '🌐 <i>Нажмите кнопку ниже, чтобы выбрать или сменить язык:</i>',
  en: '🌐 <i>Tap a button below to choose or switch language:</i>',
};

const LANG_SELECTED_TOAST: Record<TelegramLang, string> = {
  uz: '✅ O‘zbek tili tanlandi!',
  ru: '✅ Выбран русский язык!',
  en: '✅ English language selected!',
};

export function getTelegramOwnerChatId(): string {
  return (process.env.TELEGRAM_OWNER_CHAT_ID || '7034211289').trim();
}

export function isTelegramOwner(chatId: string): boolean {
  const ownerId = getTelegramOwnerChatId();
  return Boolean(ownerId) && String(chatId || '').trim() === ownerId;
}

function formatTashkentDateTime(input: Date | string = new Date()): string {
  try {
    const dt = typeof input === 'string' ? new Date(input) : input;
    return new Intl.DateTimeFormat('uz-UZ', {
      timeZone: 'Asia/Tashkent',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(dt);
  } catch {
    return new Date().toISOString();
  }
}

export function buildLanguageKeyboard(activeLang?: TelegramLang, chatId?: string) {
  const rows: Array<Array<{ text: string; callback_data?: string; url?: string }>> = [
    [
      { text: `${activeLang === 'uz' ? '✅ ' : ''}🇺🇿 O‘zbekcha`, callback_data: 'set_lang:uz' },
      { text: `${activeLang === 'ru' ? '✅ ' : ''}🇷🇺 Русский`, callback_data: 'set_lang:ru' },
      { text: `${activeLang === 'en' ? '✅ ' : ''}🇬🇧 English`, callback_data: 'set_lang:en' },
    ],
  ];
  if (chatId && isTelegramOwner(chatId)) {
    rows.push([{ text: '🔐 Admin Panel (Faqat sizga)', callback_data: 'admin:menu' }]);
  }
  return { inline_keyboard: rows };
}

export function isTelegramBotEnabled(): boolean {
  return Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim());
}

export function getTelegramBotUsername(): string {
  return (process.env.TELEGRAM_BOT_USERNAME || 'HACCPManagerBot').replace(/^@/, '').trim();
}

function getTelegramApiUrl(method: string): string | null {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) return null;
  return `https://api.telegram.org/bot${token}/${method}`;
}

export async function getTelegramChatLang(chatId: string): Promise<TelegramLang> {
  const clean = (chatId || '').trim();
  if (!clean) return 'uz';
  const res = await dbQuery<{ lang: string }>(
    `SELECT lang FROM telegram_chat_prefs WHERE chat_id = $1 LIMIT 1`,
    [clean]
  );
  return normalizeTelegramLang(res.rows[0]?.lang);
}

export async function setTelegramChatLang(chatId: string, lang: TelegramLang): Promise<void> {
  const clean = (chatId || '').trim();
  if (!clean) return;
  await dbQuery(
    `INSERT INTO telegram_chat_prefs (chat_id, lang, updated_at)
     VALUES ($1, $2, NOW())
     ON CONFLICT (chat_id) DO UPDATE SET lang = EXCLUDED.lang, updated_at = NOW()`,
    [clean, lang]
  );
  await dbQuery(
    `UPDATE registration_requests SET telegram_lang = $1 WHERE telegram_chat_id = $2`,
    [lang, clean]
  );
  await dbQuery(
    `UPDATE tenants SET telegram_lang = $1 WHERE telegram_chat_id = $2`,
    [lang, clean]
  );
}

async function callTelegramMethod(method: string, body: Record<string, unknown>): Promise<boolean> {
  const url = getTelegramApiUrl(method);
  if (!url) return false;
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 5000);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ac.signal,
    });
    if (!res.ok) return false;
    const json = (await res.json()) as { ok?: boolean };
    return Boolean(json.ok);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function sendTelegramSticker(chatId: string, stickerId: string): Promise<boolean> {
  const target = (chatId || '').trim();
  if (!target || !stickerId) return false;
  return callTelegramMethod('sendSticker', { chat_id: target, sticker: stickerId });
}

export async function sendTelegramMessage(
  chatId: string,
  text: string,
  options?: { parseMode?: 'HTML'; stickerId?: string; replyMarkup?: Record<string, unknown> }
): Promise<boolean> {
  const target = (chatId || '').trim();
  if (!target) return false;

  if (options?.stickerId) {
    await sendTelegramSticker(target, options.stickerId);
  }

  const payload: Record<string, unknown> = {
    chat_id: target,
    text,
  };
  if (options?.parseMode) payload.parse_mode = options.parseMode;
  if (options?.replyMarkup) payload.reply_markup = options.replyMarkup;

  return callTelegramMethod('sendMessage', payload);
}

function buildWelcomeText(lang: TelegramLang, firstName: string, linkedToSite: boolean): string {
  const name = escapeTgHtml(firstName || '');
  if (lang === 'ru') {
    const greet = `👋 <b>Здравствуйте${name ? `, ${name}` : ''}!</b>`;
    const statusLine = linkedToSite
      ? `✅ <b>Telegram-бот успешно подключён к платформе SutHACCP IoT!</b>\n\n` +
        `🚀 Теперь вы можете заполнить и отправить форму регистрации на сайте. Уведомление о доступе придёт прямо сюда.`
      : `🔗 Чтобы привязать аккаунт, перейдите по кнопке <b>«Telegram botga o‘tish va /start bosish»</b> на странице регистрации сайта.`;
    return `${greet}\n\n${statusLine}\n\n${PLATFORM_BRIEF.ru}\n\n${LANG_BUTTONS_PROMPT.ru}`;
  }
  if (lang === 'en') {
    const greet = `👋 <b>Hello${name ? `, ${name}` : ''}!</b>`;
    const statusLine = linkedToSite
      ? `✅ <b>Telegram bot is successfully connected to SutHACCP IoT!</b>\n\n` +
        `🚀 You can now submit the registration form on the website. Approval and login updates will arrive right here.`
      : `🔗 To link your registration, click <b>“Telegram botga o‘tish va /start bosish”</b> on the website registration page.`;
    return `${greet}\n\n${statusLine}\n\n${PLATFORM_BRIEF.en}\n\n${LANG_BUTTONS_PROMPT.en}`;
  }
  const greet = `👋 <b>Assalomu alaykum${name ? `, ${name}` : ''}!</b>`;
  const statusLine = linkedToSite
    ? `✅ <b>Telegram bot SutHACCP IoT platformasiga muvaffaqiyatli ulandi!</b>\n\n` +
      `🚀 Endi saytdagi ro‘yxatdan o‘tish formasini to‘ldirib yuborishingiz mumkin. Ruxsat berilganda xabar aynan shu botga keladi!`
    : `🔗 Saytga ulanish uchun ro‘yxatdan o‘tish sahifasidagi <b>«Telegram botga o‘tish va /start bosish»</b> tugmasini bosing.`;
  return `${greet}\n\n${statusLine}\n\n${PLATFORM_BRIEF.uz}\n\n${LANG_BUTTONS_PROMPT.uz}`;
}

function buildAboutText(lang: TelegramLang): string {
  if (lang === 'ru') {
    return (
      `${PLATFORM_BRIEF.ru}\n\n` +
      `📌 <b>Как зарегистрировать предприятие?</b>\n` +
      `1️⃣ На странице регистрации нажмите <i>«Telegram botga o‘tish va /start bosish»</i>.\n` +
      `2️⃣ Заполните данные предприятия и задайте свой <b>логин и пароль</b>.\n` +
      `3️⃣ После одобрения администратором вы сразу получите уведомление в этот бот!\n\n` +
      `${LANG_BUTTONS_PROMPT.ru}`
    );
  }
  if (lang === 'en') {
    return (
      `${PLATFORM_BRIEF.en}\n\n` +
      `📌 <b>How to register your enterprise?</b>\n` +
      `1️⃣ Click <i>“Telegram botga o‘tish va /start bosish”</i> on the registration page.\n` +
      `2️⃣ Fill in your enterprise details and create your <b>login and password</b>.\n` +
      `3️⃣ Once approved by the Platform Admin, you will receive instant access confirmation here!\n\n` +
      `${LANG_BUTTONS_PROMPT.en}`
    );
  }
  return (
    `${PLATFORM_BRIEF.uz}\n\n` +
    `📌 <b>Qanday ro‘yxatdan o‘tiladi?</b>\n` +
    `1️⃣ Saytdagi ro‘yxatdan o‘tish sahifasida <i>«Telegram botga o‘tish va /start bosish»</i> tugmasini bosing.\n` +
    `2️⃣ Korxona ma’lumotlari va kirish uchun o‘z <b>Login / Parolingizni</b> kiriting.\n` +
    `3️⃣ Platforma administratori ruxsat bergach, sizga shu bot orqali darhol tasdiq xabari keladi!\n\n` +
    `${LANG_BUTTONS_PROMPT.uz}`
  );
}

export interface TelegramUpdate {
  update_id: number;
  message?: {
    message_id?: number;
    text?: string;
    chat?: { id: number; username?: string; first_name?: string; last_name?: string };
    from?: { id: number; username?: string; first_name?: string; last_name?: string; language_code?: string };
  };
  callback_query?: {
    id: string;
    data?: string;
    from: { id: number; username?: string; first_name?: string; last_name?: string; language_code?: string };
    message?: { message_id?: number; chat?: { id: number } };
  };
}

export interface TelegramVerificationState {
  sessionCode: string;
  verified: boolean;
  chatId: string;
  telegramUsername: string;
  firstName: string;
  lang: TelegramLang;
}

const EVENT_LABELS_UZ: Record<string, string> = {
  START: '🟢 Botga /start bosdi',
  START_LINK: '🔗 Sayt orqali botga ulanish (/start code)',
  LANG_CHANGE: '🌐 Bot tilini o‘zgartirdi',
  ABOUT: 'ℹ️ Platforma haqida (/about / /help)',
  COMMAND: '⌨️ Buyruq yubordi',
  MESSAGE: '💬 Botga xabar yozdi',
  UNAUTHORIZED_ADMIN_ATTEMPT: '🚫 RUXSATSIZ ADMIN PANEL URINISHI!',
};

async function logAndAlertBotEvent(params: {
  chatId: string;
  username?: string;
  firstName?: string;
  lastName?: string;
  languageCode?: string;
  eventType: string;
  actionText: string;
  sessionCode?: string;
}): Promise<void> {
  const owner = isTelegramOwner(params.chatId);
  try {
    await dbQuery(
      `INSERT INTO telegram_bot_events (
         chat_id, telegram_username, first_name, last_name, language_code,
         event_type, action_text, session_code, is_owner
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        params.chatId,
        (params.username || '').trim(),
        (params.firstName || '').trim(),
        (params.lastName || '').trim(),
        (params.languageCode || 'uz').trim(),
        params.eventType,
        params.actionText.slice(0, 500),
        (params.sessionCode || '').trim(),
        owner,
      ]
    );
  } catch {
    // Do not break user flow if migration isn't applied yet
  }

  const ownerChatId = getTelegramOwnerChatId();
  if (!ownerChatId || owner) return;

  const fullName = [params.firstName, params.lastName].filter(Boolean).join(' ').trim() || 'Noma’lum';
  const userTag = params.username ? `@${escapeTgHtml(params.username)}` : '<i>username yo‘q</i>';
  const badge = EVENT_LABELS_UZ[params.eventType] || escapeTgHtml(params.eventType);
  const timeStr = formatTashkentDateTime(new Date());

  const alertHtml =
    `${badge}\n\n` +
    `<blockquote>👤 <b>Foydalanuvchi:</b> ${escapeTgHtml(fullName)} (${userTag})\n` +
    `🆔 <b>Chat ID:</b> <code>${escapeTgHtml(params.chatId)}</code>\n` +
    `📌 <b>Harakat:</b> <code>${escapeTgHtml(params.actionText.slice(0, 180))}</code>\n` +
    (params.sessionCode ? `🔑 <b>Sessiya:</b> <code>${escapeTgHtml(params.sessionCode)}</code>\n` : '') +
    `🕒 <b>Vaqt:</b> ${escapeTgHtml(timeStr)}</blockquote>`;

  await sendTelegramMessage(ownerChatId, alertHtml, {
    parseMode: 'HTML',
    replyMarkup: {
      inline_keyboard: [[{ text: '🔐 Admin Panelni ochish', callback_data: 'admin:open' }]],
    },
  });
}

async function sendOrEditAdminMessage(
  chatId: string,
  text: string,
  replyMarkup: Record<string, unknown>,
  editMessageId?: number
): Promise<void> {
  if (editMessageId) {
    const edited = await callTelegramMethod('editMessageText', {
      chat_id: chatId,
      message_id: editMessageId,
      text,
      parse_mode: 'HTML',
      reply_markup: replyMarkup,
    });
    if (edited) return;
  }
  await sendTelegramMessage(chatId, text, {
    parseMode: 'HTML',
    replyMarkup,
  });
}

function adminHomeKeyboard() {
  return {
    inline_keyboard: [
      [
        { text: '📊 Statistika', callback_data: 'admin:stats' },
        { text: '📱 Qurilmalar', callback_data: 'admin:devices:0' },
      ],
      [
        { text: '🌐 Sayt tashriflari', callback_data: 'admin:site:0' },
        { text: '🔑 Sayt loginlari', callback_data: 'admin:logins:0' },
      ],
      [
        { text: '📜 Bot harakatlari', callback_data: 'admin:recent:0' },
        { text: '👥 Bot odamlari', callback_data: 'admin:users:0' },
      ],
      [{ text: '🔄 Yangilash', callback_data: 'admin:menu' }],
    ],
  };
}

async function renderAdminMenu(chatId: string, editMessageId?: number): Promise<void> {
  const [statsRes, siteRes] = await Promise.all([
    dbQuery<{
      total_events: string;
      unique_users: string;
      total_starts: string;
      today_events: string;
    }>(
      `SELECT
         COUNT(*)::text AS total_events,
         COUNT(DISTINCT chat_id) FILTER (WHERE is_owner = FALSE)::text AS unique_users,
         COUNT(*) FILTER (WHERE event_type IN ('START', 'START_LINK') AND is_owner = FALSE)::text AS total_starts,
         COUNT(*) FILTER (WHERE created_at >= DATE_TRUNC('day', NOW()) AND is_owner = FALSE)::text AS today_events
       FROM telegram_bot_events`
    ).catch(() => ({
      rows: [{ total_events: '0', unique_users: '0', total_starts: '0', today_events: '0' }],
    })),
    dbQuery<{ visitors: string; logins: string; today_visitors: string }>(
      `SELECT
         COUNT(DISTINCT visitor_id)::text AS visitors,
         COUNT(*) FILTER (WHERE event_type = 'LOGIN')::text AS logins,
         COUNT(DISTINCT visitor_id) FILTER (WHERE created_at >= DATE_TRUNC('day', NOW()))::text AS today_visitors
       FROM site_visit_events`
    ).catch(() => ({ rows: [{ visitors: '0', logins: '0', today_visitors: '0' }] })),
  ]);

  const s = statsRes.rows[0] ?? { total_events: '0', unique_users: '0', total_starts: '0', today_events: '0' };
  const w = siteRes.rows[0] ?? { visitors: '0', logins: '0', today_visitors: '0' };
  const text =
    `🔐 <b>SutHACCP Bot — Shaxsiy Admin Panel</b>\n` +
    `<i>Faqat egasi (ID: ${escapeTgHtml(chatId)}) uchun ko‘rinadi</i>\n\n` +
    `<blockquote>🤖 <b>Bot foydalanuvchilari:</b> ${s.unique_users} ta (/start: ${s.total_starts})\n` +
    `📅 <b>Bugungi bot harakatlari:</b> ${s.today_events} ta (jami: ${s.total_events})</blockquote>\n\n` +
    `<blockquote>🌐 <b>Saytga kirgan qurilmalar:</b> ${w.visitors} ta (bugun: ${w.today_visitors})\n` +
    `🔑 <b>Sayt loginlari:</b> ${w.logins} marta</blockquote>\n\n` +
    `Kerakli bo‘limni tanlang:`;

  await sendOrEditAdminMessage(chatId, text, adminHomeKeyboard(), editMessageId);
}

async function renderAdminStats(chatId: string, editMessageId?: number): Promise<void> {
  const [evRes, tenantRes, siteRes] = await Promise.all([
    dbQuery<{
      unique_users: string;
      total_starts: string;
      linked_starts: string;
      today_users: string;
      unauth_attempts: string;
    }>(
      `SELECT
         COUNT(DISTINCT chat_id) FILTER (WHERE is_owner = FALSE)::text AS unique_users,
         COUNT(*) FILTER (WHERE event_type IN ('START', 'START_LINK') AND is_owner = FALSE)::text AS total_starts,
         COUNT(*) FILTER (WHERE event_type = 'START_LINK' AND is_owner = FALSE)::text AS linked_starts,
         COUNT(DISTINCT chat_id) FILTER (WHERE created_at >= DATE_TRUNC('day', NOW()) AND is_owner = FALSE)::text AS today_users,
         COUNT(*) FILTER (WHERE event_type = 'UNAUTHORIZED_ADMIN_ATTEMPT')::text AS unauth_attempts
       FROM telegram_bot_events`
    ).catch(() => ({
      rows: [{ unique_users: '0', total_starts: '0', linked_starts: '0', today_users: '0', unauth_attempts: '0' }],
    })),
    dbQuery<{ tenants: string; pending: string; users: string }>(
      `SELECT
         (SELECT COUNT(*)::text FROM tenants) AS tenants,
         (SELECT COUNT(*)::text FROM registration_requests WHERE status = 'PENDING') AS pending,
         (SELECT COUNT(*)::text FROM users) AS users`
    ).catch(() => ({ rows: [{ tenants: '0', pending: '0', users: '0' }] })),
    dbQuery<{ visitors: string; page_views: string; logins: string; today_visitors: string }>(
      `SELECT
         COUNT(DISTINCT visitor_id)::text AS visitors,
         COUNT(*)::text AS page_views,
         COUNT(*) FILTER (WHERE event_type = 'LOGIN')::text AS logins,
         COUNT(DISTINCT visitor_id) FILTER (WHERE created_at >= DATE_TRUNC('day', NOW()))::text AS today_visitors
       FROM site_visit_events`
    ).catch(() => ({ rows: [{ visitors: '0', page_views: '0', logins: '0', today_visitors: '0' }] })),
  ]);

  const e = evRes.rows[0];
  const t = tenantRes.rows[0];
  const w = siteRes.rows[0];
  const text =
    `📊 <b>Bot va Sayt Statistikasi</b>\n\n` +
    `<blockquote>🌐 <b>Sayt tashrifchilari (qurilmalar):</b> ${w.visitors} ta\n` +
    `📅 <b>Bugun saytga kirganlar:</b> ${w.today_visitors} ta\n` +
    `📄 <b>Jami ko‘rilgan sahifalar:</b> ${w.page_views} ta\n` +
    `🔑 <b>Tizimga login kirishlar:</b> ${w.logins} marta</blockquote>\n\n` +
    `<blockquote>👥 <b>Bot foydalanuvchilari:</b> ${e.unique_users} nafar\n` +
    `🟢 <b>Jami /start bosishlar:</b> ${e.total_starts} marta\n` +
    `🔗 <b>Sayt havolasi orqali /start:</b> ${e.linked_starts} marta\n` +
    `🚫 <b>Ruxsatsiz admin urinishi:</b> ${e.unauth_attempts} ta</blockquote>\n\n` +
    `<blockquote>🏢 <b>Platformadagi korxonalar:</b> ${t.tenants} ta | ⏳ So‘rovlar: ${t.pending} ta | 👤 Xodimlar: ${t.users}</blockquote>\n\n` +
    `🕒 Yangilandi: ${escapeTgHtml(formatTashkentDateTime(new Date()))}`;

  await sendOrEditAdminMessage(
    chatId,
    text,
    {
      inline_keyboard: [
        [
          { text: '🔄 Yangilash', callback_data: 'admin:stats' },
          { text: '⬅️ Orqaga', callback_data: 'admin:menu' },
        ],
      ],
    },
    editMessageId
  );
}

async function renderAdminRecent(chatId: string, page: number, editMessageId?: number): Promise<void> {
  const safePage = Math.max(0, page);
  const pageSize = 8;
  const offset = safePage * pageSize;

  const res = await dbQuery<{
    chat_id: string;
    telegram_username: string;
    first_name: string;
    last_name: string;
    event_type: string;
    action_text: string;
    created_at: string;
  }>(
    `SELECT chat_id, telegram_username, first_name, last_name, event_type, action_text, created_at
     FROM telegram_bot_events
     WHERE is_owner = FALSE
     ORDER BY created_at DESC
     LIMIT $1 OFFSET $2`,
    [pageSize + 1, offset]
  ).catch(() => ({ rows: [] }));

  const hasNext = res.rows.length > pageSize;
  const items = res.rows.slice(0, pageSize);

  const lines = items.map((r, idx) => {
    const num = offset + idx + 1;
    const name = [r.first_name, r.last_name].filter(Boolean).join(' ').trim() || 'Noma’lum';
    const tag = r.telegram_username ? ` (@${escapeTgHtml(r.telegram_username)})` : '';
    const tm = formatTashkentDateTime(r.created_at);
    return (
      `<b>${num}.</b> ${escapeTgHtml(name)}${tag} [<code>${escapeTgHtml(r.chat_id)}</code>]\n` +
      `   • ${escapeTgHtml(EVENT_LABELS_UZ[r.event_type] || r.event_type)}\n` +
      `   • <code>${escapeTgHtml((r.action_text || '').slice(0, 80))}</code> — <i>${escapeTgHtml(tm)}</i>`
    );
  });

  const text =
    `📜 <b>Oxirgi harakatlar (${safePage + 1}-sahifa)</b>\n\n` +
    (lines.length > 0 ? lines.join('\n\n') : '<i>Hozircha boshqa foydalanuvchilar harakati yo‘q.</i>');

  const navRow: Array<{ text: string; callback_data: string }> = [];
  if (safePage > 0) navRow.push({ text: '⬅️ Oldingi', callback_data: `admin:recent:${safePage - 1}` });
  if (hasNext) navRow.push({ text: 'Keyingi ➡️', callback_data: `admin:recent:${safePage + 1}` });

  const keyboard: Array<Array<{ text: string; callback_data: string }>> = [];
  if (navRow.length > 0) keyboard.push(navRow);
  keyboard.push([
    { text: '🔄 Yangilash', callback_data: `admin:recent:${safePage}` },
    { text: '🏠 Menyu', callback_data: 'admin:menu' },
  ]);

  await sendOrEditAdminMessage(chatId, text, { inline_keyboard: keyboard }, editMessageId);
}

async function renderAdminUsers(chatId: string, page: number, editMessageId?: number): Promise<void> {
  const safePage = Math.max(0, page);
  const pageSize = 8;
  const offset = safePage * pageSize;

  const res = await dbQuery<{
    chat_id: string;
    telegram_username: string;
    first_name: string;
    last_name: string;
    events_count: string;
    last_seen_at: string;
    last_action: string;
  }>(
    `SELECT
       chat_id,
       MAX(telegram_username) AS telegram_username,
       MAX(first_name) AS first_name,
       MAX(last_name) AS last_name,
       COUNT(*)::text AS events_count,
       MAX(created_at)::text AS last_seen_at,
       (ARRAY_AGG(action_text ORDER BY created_at DESC))[1] AS last_action
     FROM telegram_bot_events
     WHERE is_owner = FALSE
     GROUP BY chat_id
     ORDER BY MAX(created_at) DESC
     LIMIT $1 OFFSET $2`,
    [pageSize + 1, offset]
  ).catch(() => ({ rows: [] }));

  const hasNext = res.rows.length > pageSize;
  const items = res.rows.slice(0, pageSize);

  const lines = items.map((u, idx) => {
    const num = offset + idx + 1;
    const name = [u.first_name, u.last_name].filter(Boolean).join(' ').trim() || 'Noma’lum';
    const tag = u.telegram_username ? ` (@${escapeTgHtml(u.telegram_username)})` : '';
    const tm = formatTashkentDateTime(u.last_seen_at);
    return (
      `<b>${num}.</b> ${escapeTgHtml(name)}${tag}\n` +
      `   🆔 <code>${escapeTgHtml(u.chat_id)}</code> | Harakat: <b>${u.events_count}</b> ta\n` +
      `   🕒 Oxirgi: <i>${escapeTgHtml(tm)}</i> (<code>${escapeTgHtml((u.last_action || '').slice(0, 40))}</code>)`
    );
  });

  const text =
    `👥 <b>Bot foydalanuvchilari (${safePage + 1}-sahifa)</b>\n\n` +
    (lines.length > 0 ? lines.join('\n\n') : '<i>Hozircha boshqa foydalanuvchi kirmagan.</i>');

  const navRow: Array<{ text: string; callback_data: string }> = [];
  if (safePage > 0) navRow.push({ text: '⬅️ Oldingi', callback_data: `admin:users:${safePage - 1}` });
  if (hasNext) navRow.push({ text: 'Keyingi ➡️', callback_data: `admin:users:${safePage + 1}` });

  const keyboard: Array<Array<{ text: string; callback_data: string }>> = [];
  if (navRow.length > 0) keyboard.push(navRow);
  keyboard.push([
    { text: '🔄 Yangilash', callback_data: `admin:users:${safePage}` },
    { text: '🏠 Menyu', callback_data: 'admin:menu' },
  ]);

  await sendOrEditAdminMessage(chatId, text, { inline_keyboard: keyboard }, editMessageId);
}

export interface ParsedDeviceInfo {
  deviceType: string;
  osName: string;
  browserName: string;
  isBot: boolean;
}

export function parseDeviceInfo(userAgent: string): ParsedDeviceInfo {
  const ua = String(userAgent || '');
  const low = ua.toLowerCase();
  const isBot = /headlesschrome|playwright|puppeteer|curl|wget|python-requests|bot|crawler|spider|slurp/i.test(low);

  let deviceType = '💻 Kompyuter';
  if (isBot) {
    deviceType = '🤖 Avtomat / Bot';
  } else if (/ipad|tablet|playbook|silk|(android(?!.*mobile))/i.test(low)) {
    deviceType = '📱 Planshet';
  } else if (/iphone|ipod|android.*mobile|windows phone|blackberry|opera mini|iemobile/i.test(low)) {
    deviceType = '📱 Telefon';
  }

  let osName = 'Noma’lum OS';
  if (/iphone/i.test(low)) {
    const v = ua.match(/iPhone OS (\d+[_\d]*)/i)?.[1]?.replace(/_/g, '.');
    osName = v ? `iPhone (iOS ${v})` : 'iPhone (iOS)';
  } else if (/ipad/i.test(low)) {
    osName = 'iPad (iPadOS)';
  } else if (/android/i.test(low)) {
    const ver = ua.match(/Android\s+([0-9.]+)/i)?.[1];
    const modelRaw = ua.match(/Android[^;]*;\s*([^;)]+)/i)?.[1]?.replace(/\s+Build\/.*/i, '').trim();
    const model = modelRaw && modelRaw !== 'K' && modelRaw.length > 1 ? ` • ${modelRaw}` : '';
    osName = `Android${ver ? ` ${ver}` : ''}${model}`;
  } else if (/windows nt 10\.0/i.test(low)) {
    osName = 'Windows 10/11';
  } else if (/windows/i.test(low)) {
    osName = 'Windows';
  } else if (/mac os x|macintosh/i.test(low)) {
    osName = 'macOS';
  } else if (/linux/i.test(low)) {
    osName = 'Linux';
  }

  let browserName = 'Noma’lum brauzer';
  if (/telegram/i.test(low)) {
    browserName = 'Telegram WebView';
  } else if (/edg\//i.test(low)) {
    browserName = 'Microsoft Edge';
  } else if (/opr\/|opera/i.test(low)) {
    browserName = 'Opera';
  } else if (/samsungbrowser/i.test(low)) {
    browserName = 'Samsung Internet';
  } else if (/yabrowser/i.test(low)) {
    browserName = 'Yandex Browser';
  } else if (/firefox|fxios/i.test(low)) {
    browserName = 'Firefox';
  } else if (/chrome|crios/i.test(low) && !/edg/i.test(low)) {
    browserName = 'Chrome';
  } else if (/safari/i.test(low) && !/chrome|crios/i.test(low)) {
    browserName = 'Safari';
  }

  return { deviceType, osName, browserName, isBot };
}

export async function trackSiteActivityAndAlert(params: {
  visitorId: string;
  eventType: 'VISIT' | 'PAGE_VIEW' | 'LOGIN';
  path: string;
  ipAddress: string;
  userAgent: string;
  screenSize?: string;
  timezone?: string;
  userId?: string | null;
  userLogin?: string;
  userName?: string;
  userRole?: string;
  tenantName?: string;
  sendAlert?: boolean;
}): Promise<void> {
  const dev = parseDeviceInfo(params.userAgent);
  try {
    await dbQuery(
      `INSERT INTO site_visit_events (
         visitor_id, event_type, path, ip_address, device_type, os_name, browser_name,
         screen_size, timezone, user_id, user_login, user_name, user_role, tenant_name, user_agent
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
      [
        params.visitorId.slice(0, 80),
        params.eventType,
        (params.path || '/').slice(0, 200),
        (params.ipAddress || '').slice(0, 80),
        dev.deviceType,
        dev.osName.slice(0, 120),
        dev.browserName.slice(0, 80),
        (params.screenSize || '').slice(0, 40),
        (params.timezone || '').slice(0, 60),
        params.userId || null,
        (params.userLogin || '').slice(0, 80),
        (params.userName || '').slice(0, 150),
        (params.userRole || '').slice(0, 60),
        (params.tenantName || '').slice(0, 150),
        (params.userAgent || '').slice(0, 400),
      ]
    );
  } catch {
    // Non-blocking if migration hasn't run yet
  }

  if (!isTelegramBotEnabled()) return;
  if (dev.isBot) return;
  const shouldAlert = params.sendAlert ?? (params.eventType === 'VISIT' || params.eventType === 'LOGIN');
  if (!shouldAlert) return;

  const ownerChatId = getTelegramOwnerChatId();
  if (!ownerChatId) return;

  const devCountsRes = await dbQuery<{ total_devices: string; today_devices: string }>(
    `SELECT
       COUNT(DISTINCT visitor_id)::text AS total_devices,
       COUNT(DISTINCT visitor_id) FILTER (WHERE created_at >= DATE_TRUNC('day', NOW()))::text AS today_devices
     FROM site_visit_events`
  ).catch(() => ({ rows: [{ total_devices: '1', today_devices: '1' }] }));
  const devCounts = devCountsRes.rows[0] ?? { total_devices: '1', today_devices: '1' };

  const timeStr = formatTashkentDateTime(new Date());
  const title =
    params.eventType === 'LOGIN'
      ? '🔑 <b>Saytga foydalanuvchi kirdi (Login)!</b>'
      : '🌐 <b>Saytga yangi tashrif!</b>';

  const whoBlock = params.userLogin
    ? `👤 <b>Kim:</b> ${escapeTgHtml(params.userName || params.userLogin)} (<code>${escapeTgHtml(params.userLogin)}</code> • ${escapeTgHtml(params.userRole || '')})\n` +
      (params.tenantName ? `🏢 <b>Korxona:</b> ${escapeTgHtml(params.tenantName)}\n` : '')
    : `👤 <b>Kim:</b> <i>Hali login qilmagan mehmon</i>\n`;

  const msg =
    `${title}\n\n` +
    `<blockquote>${whoBlock}` +
    `${escapeTgHtml(dev.deviceType)}: <b>${escapeTgHtml(dev.osName)}</b> • ${escapeTgHtml(dev.browserName)}\n` +
    (params.screenSize ? `🖥 <b>Ekran:</b> ${escapeTgHtml(params.screenSize)}\n` : '') +
    `📍 <b>Sahifa:</b> <code>${escapeTgHtml(params.path || '/')}</code>\n` +
    `🌐 <b>IP:</b> <code>${escapeTgHtml(params.ipAddress || '—')}</code>\n` +
    `📊 <b>Jami kirgan qurilmalar:</b> ${devCounts.total_devices} ta (bugun: ${devCounts.today_devices} ta)\n` +
    `🕒 <b>Vaqt:</b> ${escapeTgHtml(timeStr)}</blockquote>`;

  await sendTelegramMessage(ownerChatId, msg, {
    parseMode: 'HTML',
    replyMarkup: {
      inline_keyboard: [[{ text: '🔐 Admin Panelni ochish', callback_data: 'admin:open' }]],
    },
  });
}

async function renderAdminDevices(chatId: string, page: number, editMessageId?: number): Promise<void> {
  const safePage = Math.max(0, page);
  const pageSize = 6;
  const offset = safePage * pageSize;

  const [countRes, res] = await Promise.all([
    dbQuery<{ total_devices: string; today_devices: string }>(
      `SELECT
         COUNT(DISTINCT visitor_id)::text AS total_devices,
         COUNT(DISTINCT visitor_id) FILTER (WHERE created_at >= DATE_TRUNC('day', NOW()))::text AS today_devices
       FROM site_visit_events`
    ).catch(() => ({ rows: [{ total_devices: '0', today_devices: '0' }] })),
    dbQuery<{
      visitor_id: string;
      device_type: string;
      os_name: string;
      browser_name: string;
      screen_size: string;
      ip_address: string;
      hits_count: string;
      logins_list: string;
      last_seen_at: string;
    }>(
      `SELECT
         visitor_id,
         MAX(device_type) AS device_type,
         MAX(os_name) AS os_name,
         MAX(browser_name) AS browser_name,
         MAX(screen_size) AS screen_size,
         (ARRAY_AGG(ip_address ORDER BY created_at DESC))[1] AS ip_address,
         COUNT(*)::text AS hits_count,
         COALESCE(
           STRING_AGG(DISTINCT NULLIF(user_login, ''), ', '),
           ''
         ) AS logins_list,
         MAX(created_at)::text AS last_seen_at
       FROM site_visit_events
       GROUP BY visitor_id
       ORDER BY MAX(created_at) DESC
       LIMIT $1 OFFSET $2`,
      [pageSize + 1, offset]
    ).catch(() => ({ rows: [] })),
  ]);

  const counts = countRes.rows[0] ?? { total_devices: '0', today_devices: '0' };
  const hasNext = res.rows.length > pageSize;
  const items = res.rows.slice(0, pageSize);

  const lines = items.map((d, idx) => {
    const num = offset + idx + 1;
    const scr = d.screen_size ? `, ${escapeTgHtml(d.screen_size)}` : '';
    const who = d.logins_list
      ? `<code>${escapeTgHtml(d.logins_list)}</code>`
      : `<i>Mehmon (login qilmagan)</i>`;
    return (
      `<b>${num}. ${escapeTgHtml(d.device_type)}</b> — ${escapeTgHtml(d.os_name)} (${escapeTgHtml(d.browser_name)}${scr})\n` +
      `   • 👤 Kimlar: ${who}\n` +
      `   • 🌐 IP: <code>${escapeTgHtml(d.ip_address || '—')}</code> | Ko‘rishlar: <b>${d.hits_count}</b> ta\n` +
      `   • 🕒 Oxirgi: <i>${escapeTgHtml(formatTashkentDateTime(d.last_seen_at))}</i>`
    );
  });

  const text =
    `📱 <b>Saytga kirgan qurilmalar — Jami: ${counts.total_devices} ta (bugun: ${counts.today_devices} ta)</b>\n` +
    `<i>${safePage + 1}-sahifa</i>\n\n` +
    (lines.length > 0 ? lines.join('\n\n') : '<i>Hozircha qurilmalar qayd etilmagan.</i>');

  const navRow: Array<{ text: string; callback_data: string }> = [];
  if (safePage > 0) navRow.push({ text: '⬅️ Oldingi', callback_data: `admin:devices:${safePage - 1}` });
  if (hasNext) navRow.push({ text: 'Keyingi ➡️', callback_data: `admin:devices:${safePage + 1}` });

  const keyboard: Array<Array<{ text: string; callback_data: string }>> = [];
  if (navRow.length > 0) keyboard.push(navRow);
  keyboard.push([
    { text: '🔄 Yangilash', callback_data: `admin:devices:${safePage}` },
    { text: '🏠 Menyu', callback_data: 'admin:menu' },
  ]);

  await sendOrEditAdminMessage(chatId, text, { inline_keyboard: keyboard }, editMessageId);
}

async function renderAdminSiteVisits(chatId: string, page: number, editMessageId?: number): Promise<void> {
  const safePage = Math.max(0, page);
  const pageSize = 7;
  const offset = safePage * pageSize;

  const res = await dbQuery<{
    visitor_id: string;
    event_type: string;
    path: string;
    ip_address: string;
    device_type: string;
    os_name: string;
    browser_name: string;
    screen_size: string;
    user_login: string;
    user_name: string;
    user_role: string;
    created_at: string;
  }>(
    `SELECT visitor_id, event_type, path, ip_address, device_type, os_name, browser_name,
            screen_size, user_login, user_name, user_role, created_at
     FROM site_visit_events
     ORDER BY created_at DESC
     LIMIT $1 OFFSET $2`,
    [pageSize + 1, offset]
  ).catch(() => ({ rows: [] }));

  const hasNext = res.rows.length > pageSize;
  const items = res.rows.slice(0, pageSize);

  const lines = items.map((r, idx) => {
    const num = offset + idx + 1;
    const who = r.user_login
      ? `${escapeTgHtml(r.user_name || r.user_login)} (<code>${escapeTgHtml(r.user_login)}</code>)`
      : `<i>Mehmon</i> [<code>${escapeTgHtml(r.visitor_id.slice(0, 8))}</code>]`;
    const icon = r.event_type === 'LOGIN' ? '🔑' : r.event_type === 'VISIT' ? '🟢' : '📄';
    const scr = r.screen_size ? ` • ${escapeTgHtml(r.screen_size)}` : '';
    return (
      `<b>${num}. ${icon}</b> ${who}\n` +
      `   • ${escapeTgHtml(r.device_type)} — ${escapeTgHtml(r.os_name)} (${escapeTgHtml(r.browser_name)}${scr})\n` +
      `   • <code>${escapeTgHtml(r.path)}</code> | IP: <code>${escapeTgHtml(r.ip_address || '—')}</code>\n` +
      `   • <i>${escapeTgHtml(formatTashkentDateTime(r.created_at))}</i>`
    );
  });

  const text =
    `🌐 <b>Sayt tashriflari va qurilmalar (${safePage + 1}-sahifa)</b>\n\n` +
    (lines.length > 0 ? lines.join('\n\n') : '<i>Hozircha saytga tashriflar qayd etilmagan.</i>');

  const navRow: Array<{ text: string; callback_data: string }> = [];
  if (safePage > 0) navRow.push({ text: '⬅️ Oldingi', callback_data: `admin:site:${safePage - 1}` });
  if (hasNext) navRow.push({ text: 'Keyingi ➡️', callback_data: `admin:site:${safePage + 1}` });

  const keyboard: Array<Array<{ text: string; callback_data: string }>> = [];
  if (navRow.length > 0) keyboard.push(navRow);
  keyboard.push([
    { text: '🔄 Yangilash', callback_data: `admin:site:${safePage}` },
    { text: '🏠 Menyu', callback_data: 'admin:menu' },
  ]);

  await sendOrEditAdminMessage(chatId, text, { inline_keyboard: keyboard }, editMessageId);
}

async function renderAdminSiteLogins(chatId: string, page: number, editMessageId?: number): Promise<void> {
  const safePage = Math.max(0, page);
  const pageSize = 7;
  const offset = safePage * pageSize;

  const res = await dbQuery<{
    ip_address: string;
    device_type: string;
    os_name: string;
    browser_name: string;
    user_login: string;
    user_name: string;
    user_role: string;
    tenant_name: string;
    created_at: string;
  }>(
    `SELECT ip_address, device_type, os_name, browser_name, user_login, user_name, user_role, tenant_name, created_at
     FROM site_visit_events
     WHERE event_type = 'LOGIN'
     ORDER BY created_at DESC
     LIMIT $1 OFFSET $2`,
    [pageSize + 1, offset]
  ).catch(() => ({ rows: [] }));

  const hasNext = res.rows.length > pageSize;
  const items = res.rows.slice(0, pageSize);

  const lines = items.map((r, idx) => {
    const num = offset + idx + 1;
    return (
      `<b>${num}. 🔑</b> ${escapeTgHtml(r.user_name || r.user_login)} (<code>${escapeTgHtml(r.user_login)}</code> • ${escapeTgHtml(r.user_role)})\n` +
      `   • ${escapeTgHtml(r.device_type)} — ${escapeTgHtml(r.os_name)} (${escapeTgHtml(r.browser_name)})\n` +
      `   • IP: <code>${escapeTgHtml(r.ip_address || '—')}</code> | <i>${escapeTgHtml(formatTashkentDateTime(r.created_at))}</i>`
    );
  });

  const text =
    `🔑 <b>Saytga Login kirishlar (${safePage + 1}-sahifa)</b>\n\n` +
    (lines.length > 0 ? lines.join('\n\n') : '<i>Hozircha login kirishlari qayd etilmagan.</i>');

  const navRow: Array<{ text: string; callback_data: string }> = [];
  if (safePage > 0) navRow.push({ text: '⬅️ Oldingi', callback_data: `admin:logins:${safePage - 1}` });
  if (hasNext) navRow.push({ text: 'Keyingi ➡️', callback_data: `admin:logins:${safePage + 1}` });

  const keyboard: Array<Array<{ text: string; callback_data: string }>> = [];
  if (navRow.length > 0) keyboard.push(navRow);
  keyboard.push([
    { text: '🔄 Yangilash', callback_data: `admin:logins:${safePage}` },
    { text: '🏠 Menyu', callback_data: 'admin:menu' },
  ]);

  await sendOrEditAdminMessage(chatId, text, { inline_keyboard: keyboard }, editMessageId);
}

/**
 * Processes a single Telegram update (from either webhook or `getUpdates` polling).
 */
export async function processTelegramUpdate(
  upd: TelegramUpdate,
  options?: { fromWebhook?: boolean }
): Promise<void> {
  if (!isTelegramBotEnabled()) return;

  if (options?.fromWebhook && typeof upd.update_id === 'number') {
    const stateRes = await dbQuery<{ last_update_id: string | number }>(
      `SELECT last_update_id FROM telegram_bot_state WHERE id = 1 LIMIT 1`
    ).catch(() => ({ rows: [] as Array<{ last_update_id: string | number }> }));
    const lastId = Number(stateRes.rows[0]?.last_update_id || 0);
    if (upd.update_id <= lastId) return;
    await dbQuery(
      `INSERT INTO telegram_bot_state (id, last_update_id) VALUES (1, $1)
       ON CONFLICT (id) DO UPDATE SET last_update_id = GREATEST(telegram_bot_state.last_update_id, EXCLUDED.last_update_id)`,
      [upd.update_id]
    ).catch(() => undefined);
  }

  // 1. Handle inline button clicks
  if (upd.callback_query) {
    const cq = upd.callback_query;
    const data = (cq.data || '').trim();
    const chatId = String(cq.message?.chat?.id ?? cq.from.id);
    const messageId = cq.message?.message_id;
    const firstName = (cq.from.first_name || '').trim();
    const lastName = (cq.from.last_name || '').trim();
    const username = (cq.from.username || '').trim();

    if (data.startsWith('admin:')) {
      if (!isTelegramOwner(chatId)) {
        await callTelegramMethod('answerCallbackQuery', {
          callback_query_id: cq.id,
          text: 'Ruxsat berilmagan.',
          show_alert: true,
        });
        await logAndAlertBotEvent({
          chatId,
          username,
          firstName,
          lastName,
          languageCode: cq.from.language_code,
          eventType: 'UNAUTHORIZED_ADMIN_ATTEMPT',
          actionText: `callback:${data}`,
        });
        return;
      }

      await callTelegramMethod('answerCallbackQuery', { callback_query_id: cq.id });
      if (data === 'admin:open') {
        await renderAdminMenu(chatId);
      } else if (data === 'admin:menu') {
        await renderAdminMenu(chatId, messageId);
      } else if (data === 'admin:stats') {
        await renderAdminStats(chatId, messageId);
      } else if (data.startsWith('admin:recent:')) {
        await renderAdminRecent(chatId, Number(data.slice('admin:recent:'.length)) || 0, messageId);
      } else if (data.startsWith('admin:devices:')) {
        await renderAdminDevices(chatId, Number(data.slice('admin:devices:'.length)) || 0, messageId);
      } else if (data.startsWith('admin:site:')) {
        await renderAdminSiteVisits(chatId, Number(data.slice('admin:site:'.length)) || 0, messageId);
      } else if (data.startsWith('admin:logins:')) {
        await renderAdminSiteLogins(chatId, Number(data.slice('admin:logins:'.length)) || 0, messageId);
      } else if (data.startsWith('admin:users:')) {
        await renderAdminUsers(chatId, Number(data.slice('admin:users:'.length)) || 0, messageId);
      }
      return;
    }

    if (data.startsWith('set_lang:')) {
      const chosen = normalizeTelegramLang(data.slice('set_lang:'.length));
      await setTelegramChatLang(chatId, chosen);
      await callTelegramMethod('answerCallbackQuery', {
        callback_query_id: cq.id,
        text: LANG_SELECTED_TOAST[chosen],
      });

      await logAndAlertBotEvent({
        chatId,
        username,
        firstName,
        lastName,
        languageCode: chosen,
        eventType: 'LANG_CHANGE',
        actionText: `Til: ${chosen.toUpperCase()}`,
      });

      const linkedRes = await dbQuery<{ session_code: string }>(
        `SELECT session_code FROM telegram_verifications WHERE chat_id = $1 AND verified = TRUE LIMIT 1`,
        [chatId]
      );
      const isLinked = Boolean(linkedRes.rows[0]);
      await sendTelegramMessage(chatId, buildWelcomeText(chosen, firstName, isLinked), {
        parseMode: 'HTML',
        stickerId: TELEGRAM_STICKERS.THUMBS_UP,
        replyMarkup: buildLanguageKeyboard(chosen, chatId),
      });
    } else {
      await callTelegramMethod('answerCallbackQuery', { callback_query_id: cq.id });
    }
    return;
  }

  // 2. Handle incoming messages / commands
  const text = (upd.message?.text || '').trim();
  const chatIdNum = upd.message?.chat?.id ?? upd.message?.from?.id;
  if (!text || !chatIdNum) return;

  const chatId = String(chatIdNum);
  const tgUsername = (upd.message?.from?.username || upd.message?.chat?.username || '').trim();
  const firstName = (upd.message?.from?.first_name || upd.message?.chat?.first_name || '').trim();
  const lastName = (upd.message?.from?.last_name || upd.message?.chat?.last_name || '').trim();

  // Check existing saved preference; if none, check Telegram client's language_code once or default 'uz'
  const prefRes = await dbQuery<{ lang: string }>(
    `SELECT lang FROM telegram_chat_prefs WHERE chat_id = $1 LIMIT 1`,
    [chatId]
  );
  const activeLang: TelegramLang = prefRes.rows[0]
    ? normalizeTelegramLang(prefRes.rows[0].lang)
    : normalizeTelegramLang(
        upd.message?.from?.language_code === 'ru'
          ? 'ru'
          : upd.message?.from?.language_code === 'en'
            ? 'en'
            : 'uz'
      );
  if (!prefRes.rows[0]) {
    await setTelegramChatLang(chatId, activeLang);
  }

  if (text === '/admin' || text.startsWith('/admin@') || text === '/panel' || text.startsWith('/panel@')) {
    if (!isTelegramOwner(chatId)) {
      await logAndAlertBotEvent({
        chatId,
        username: tgUsername,
        firstName,
        lastName,
        languageCode: activeLang,
        eventType: 'UNAUTHORIZED_ADMIN_ATTEMPT',
        actionText: text,
      });
      await sendTelegramMessage(chatId, buildWelcomeText(activeLang, firstName, false), {
        parseMode: 'HTML',
        replyMarkup: buildLanguageKeyboard(activeLang, chatId),
      });
      return;
    }
    await renderAdminMenu(chatId);
    return;
  }

  const startMatch = text.match(/^\/start(?:@\w+)?\s+([A-Za-z0-9_-]{6,64})$/);
  const matchedCode = startMatch
    ? startMatch[1]
    : /^reg_[a-f0-9]{8,32}$/i.test(text)
      ? text
      : '';

  if (matchedCode) {
    const updated = await dbQuery<{ session_code: string; verified: boolean }>(
      `UPDATE telegram_verifications
       SET chat_id = $1,
           telegram_username = $2,
           first_name = $3,
           verified = TRUE,
           verified_at = COALESCE(verified_at, NOW())
       WHERE session_code = $4 AND verified = FALSE
       RETURNING session_code, verified`,
      [chatId, tgUsername, firstName, matchedCode]
    );
    await logAndAlertBotEvent({
      chatId,
      username: tgUsername,
      firstName,
      lastName,
      languageCode: activeLang,
      eventType: 'START_LINK',
      actionText: text,
      sessionCode: matchedCode,
    });
    if (updated.rows[0]) {
      await sendTelegramMessage(chatId, buildWelcomeText(activeLang, firstName, true), {
        parseMode: 'HTML',
        stickerId: TELEGRAM_STICKERS.WELCOME,
        replyMarkup: buildLanguageKeyboard(activeLang, chatId),
      });
    }
    return;
  }

  if (text === '/lang' || text.startsWith('/lang@')) {
    await logAndAlertBotEvent({
      chatId,
      username: tgUsername,
      firstName,
      lastName,
      languageCode: activeLang,
      eventType: 'COMMAND',
      actionText: text,
    });
    await sendTelegramMessage(
      chatId,
      `🌐 <b>Tilni tanlang / Выберите язык / Choose language:</b>`,
      {
        parseMode: 'HTML',
        replyMarkup: buildLanguageKeyboard(activeLang, chatId),
      }
    );
    return;
  }

  if (text === '/about' || text.startsWith('/about@') || text === '/help' || text.startsWith('/help@')) {
    await logAndAlertBotEvent({
      chatId,
      username: tgUsername,
      firstName,
      lastName,
      languageCode: activeLang,
      eventType: 'ABOUT',
      actionText: text,
    });
    await sendTelegramMessage(chatId, buildAboutText(activeLang), {
      parseMode: 'HTML',
      stickerId: TELEGRAM_STICKERS.INFO,
      replyMarkup: buildLanguageKeyboard(activeLang, chatId),
    });
    return;
  }

  if (text === '/start' || text.startsWith('/start@')) {
    await logAndAlertBotEvent({
      chatId,
      username: tgUsername,
      firstName,
      lastName,
      languageCode: activeLang,
      eventType: 'START',
      actionText: text,
    });
    await sendTelegramMessage(chatId, buildWelcomeText(activeLang, firstName, false), {
      parseMode: 'HTML',
      stickerId: TELEGRAM_STICKERS.WELCOME,
      replyMarkup: buildLanguageKeyboard(activeLang, chatId),
    });
    return;
  }

  await logAndAlertBotEvent({
    chatId,
    username: tgUsername,
    firstName,
    lastName,
    languageCode: activeLang,
    eventType: text.startsWith('/') ? 'COMMAND' : 'MESSAGE',
    actionText: text,
  });
}

let inFlightTelegramPoll: Promise<void> | null = null;
let lastTelegramPollAt = 0;

/**
 * Polls pending Telegram updates once (coalesced & throttled to prevent stacking network waits/DB locks),
 * handles language switching (`set_lang:uz|ru|en`), `/start <code...>`, `/lang`, `/about`, `/help`, `/admin`.
 */
export async function pollTelegramUpdates(): Promise<void> {
  if (!isTelegramBotEnabled()) return;
  if (inFlightTelegramPoll) return inFlightTelegramPoll;
  if (Date.now() - lastTelegramPollAt < 2500) return;

  inFlightTelegramPoll = runPollTelegramUpdatesOnce().finally(() => {
    lastTelegramPollAt = Date.now();
    inFlightTelegramPoll = null;
  });
  return inFlightTelegramPoll;
}

async function runPollTelegramUpdatesOnce(): Promise<void> {
  if (!isTelegramBotEnabled()) return;

  const stateRes = await dbQuery<{ last_update_id: string | number }>(
    `SELECT last_update_id FROM telegram_bot_state WHERE id = 1 LIMIT 1`
  );
  const lastUpdateId = Number(stateRes.rows[0]?.last_update_id || 0);
  const offsetParam = lastUpdateId > 0 ? `&offset=${lastUpdateId + 1}` : '';
  const updatesUrl = getTelegramApiUrl(
    `getUpdates?limit=50&allowed_updates=${encodeURIComponent('["message","callback_query"]')}${offsetParam}`
  );
  if (!updatesUrl) return;

  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 5000);
  let maxSeenId = lastUpdateId;

  try {
    const res = await fetch(updatesUrl, { signal: ac.signal, cache: 'no-store' });
    if (!res.ok) return;
    const json = (await res.json()) as { ok?: boolean; result?: TelegramUpdate[] };
    const updates = Array.isArray(json.result) ? json.result : [];
    if (updates.length === 0) return;

    for (const upd of updates) {
      if (upd.update_id > maxSeenId) maxSeenId = upd.update_id;
      await processTelegramUpdate(upd);
    }

    if (maxSeenId > lastUpdateId) {
      await dbQuery(`UPDATE telegram_bot_state SET last_update_id = $1 WHERE id = 1`, [maxSeenId]);
    }
  } catch {
    // Offline / network / webhook-active error — fail safely
  } finally {
    clearTimeout(timer);
  }
}

export async function syncTelegramVerifications(targetCode: string): Promise<TelegramVerificationState | null> {
  const cleanCode = (targetCode || '').trim();
  if (!cleanCode) return null;

  await pollTelegramUpdates();

  const rowRes = await dbQuery<{
    session_code: string;
    chat_id: string;
    telegram_username: string;
    first_name: string;
    verified: boolean;
  }>(
    `SELECT session_code, chat_id, telegram_username, first_name, verified
     FROM telegram_verifications
     WHERE session_code = $1
     LIMIT 1`,
    [cleanCode]
  );
  const row = rowRes.rows[0];
  if (!row) return null;

  const lang = row.chat_id ? await getTelegramChatLang(row.chat_id) : 'uz';
  return {
    sessionCode: row.session_code,
    verified: row.verified,
    chatId: row.chat_id,
    telegramUsername: row.telegram_username,
    firstName: row.first_name,
    lang,
  };
}

export async function notifyTelegramRequestReceived(
  chatId: string,
  params: { companyName: string; stirCode: string; desiredLogin: string }
): Promise<{ sent: boolean; lang: TelegramLang }> {
  await pollTelegramUpdates();
  const lang = await getTelegramChatLang(chatId);

  let text = '';
  if (lang === 'ru') {
    text =
      `📩 <b>Заявка на регистрацию принята!</b>\n\n` +
      `<blockquote>🏢 <b>Предприятие:</b> ${escapeTgHtml(params.companyName)}\n` +
      `🔢 <b>ИНН:</b> <code>${escapeTgHtml(params.stirCode)}</code>\n` +
      `👤 <b>Выбранный логин:</b> <code>${escapeTgHtml(params.desiredLogin)}</code></blockquote>\n\n` +
      `⏳ После проверки и одобрения администратором платформы уведомление о доступе придёт в этот бот.\n\n` +
      `${PLATFORM_BRIEF.ru}`;
  } else if (lang === 'en') {
    text =
      `📩 <b>Registration request received!</b>\n\n` +
      `<blockquote>🏢 <b>Enterprise:</b> ${escapeTgHtml(params.companyName)}\n` +
      `🔢 <b>Tax ID:</b> <code>${escapeTgHtml(params.stirCode)}</code>\n` +
      `👤 <b>Chosen login:</b> <code>${escapeTgHtml(params.desiredLogin)}</code></blockquote>\n\n` +
      `⏳ Once the Platform Admin reviews and approves your application, confirmation will arrive here.\n\n` +
      `${PLATFORM_BRIEF.en}`;
  } else {
    text =
      `📩 <b>Ro‘yxatdan o‘tish so‘rovingiz qabul qilindi!</b>\n\n` +
      `<blockquote>🏢 <b>Korxona:</b> ${escapeTgHtml(params.companyName)}\n` +
      `🔢 <b>STIR:</b> <code>${escapeTgHtml(params.stirCode)}</code>\n` +
      `👤 <b>Tanlangan login:</b> <code>${escapeTgHtml(params.desiredLogin)}</code></blockquote>\n\n` +
      `⏳ Platforma administratori ma’lumotlaringizni tekshirib ruxsat bergach, tasdiq xabari aynan shu botga yuboriladi.\n\n` +
      `${PLATFORM_BRIEF.uz}`;
  }

  const sent = await sendTelegramMessage(chatId, text, {
    parseMode: 'HTML',
    stickerId: TELEGRAM_STICKERS.REQUEST_RECEIVED,
    replyMarkup: buildLanguageKeyboard(lang),
  });
  return { sent, lang };
}

export async function notifyTelegramApproved(
  chatId: string,
  params: {
    adminFullName: string;
    companyName: string;
    login: string;
    tempPassword: string;
    usedApplicantPassword: boolean;
  }
): Promise<boolean> {
  await pollTelegramUpdates();
  const lang = await getTelegramChatLang(chatId);
  const fullName = escapeTgHtml(params.adminFullName || 'Admin');
  const company = escapeTgHtml(params.companyName);
  const login = escapeTgHtml(params.login);

  let text = '';
  if (lang === 'ru') {
    const passNote = params.usedApplicantPassword
      ? '<i>Пароль, который вы создали при регистрации</i>'
      : `<code>${escapeTgHtml(params.tempPassword)}</code>`;
    text =
      `🥳 <b>Поздравляем, ${fullName}!</b>\n\n` +
      `✅ Предприятие <b>${company}</b> одобрено — доступ к платформе <b>SutHACCP IoT</b> открыт!\n\n` +
      `<blockquote>👤 <b>Логин:</b> <code>${login}</code>\n` +
      `🔐 <b>Пароль:</b> ${passNote}\n` +
      `🛡 <b>Роль:</b> Администратор предприятия</blockquote>\n\n` +
      `🚀 <b>Что дальше?</b>\n` +
      `• Войдите на странице <b>Login</b> с указанными данными.\n` +
      `• Настройте цеха, IoT-датчики и добавьте сотрудников.\n\n` +
      `${PLATFORM_BRIEF.ru}`;
  } else if (lang === 'en') {
    const passNote = params.usedApplicantPassword
      ? '<i>The password you created during registration</i>'
      : `<code>${escapeTgHtml(params.tempPassword)}</code>`;
    text =
      `🥳 <b>Congratulations, ${fullName}!</b>\n\n` +
      `✅ <b>${company}</b> has been approved and granted access to <b>SutHACCP IoT</b>!\n\n` +
      `<blockquote>👤 <b>Login:</b> <code>${login}</code>\n` +
      `🔐 <b>Password:</b> ${passNote}\n` +
      `🛡 <b>Role:</b> Enterprise Administrator</blockquote>\n\n` +
      `🚀 <b>Next steps:</b>\n` +
      `• Sign in on the <b>Login</b> page using the credentials above.\n` +
      `• Set up your production lines, IoT sensors, and staff accounts.\n\n` +
      `${PLATFORM_BRIEF.en}`;
  } else {
    const passNote = params.usedApplicantPassword
      ? '<i>Ro‘yxatdan o‘tishda o‘zingiz yaratgan parol</i>'
      : `<code>${escapeTgHtml(params.tempPassword)}</code>`;
    text =
      `🥳 <b>Tabriklaymiz, ${fullName}!</b>\n\n` +
      `✅ <b>${company}</b> korxonangiz tasdiqlandi va <b>SutHACCP IoT</b> platformasiga kirish ruxsati berildi!\n\n` +
      `<blockquote>👤 <b>Login:</b> <code>${login}</code>\n` +
      `🔐 <b>Parol:</b> ${passNote}\n` +
      `🛡 <b>Rol:</b> Korxona administratori</blockquote>\n\n` +
      `🚀 <b>Endi nima qilasiz?</b>\n` +
      `• Saytning <b>Login</b> sahifasiga o‘tib yuqoridagi ma’lumotlar bilan kiring.\n` +
      `• Korxona sexlari, IoT sensorlar va xodimlar (HACCP menejeri, laboratoriya, operatorlar)ni ulang.\n\n` +
      `${PLATFORM_BRIEF.uz}`;
  }

  return sendTelegramMessage(chatId, text, {
    parseMode: 'HTML',
    stickerId: TELEGRAM_STICKERS.APPROVED,
    replyMarkup: buildLanguageKeyboard(lang),
  });
}

export async function notifyTelegramRejected(
  chatId: string,
  params: { contactName: string; companyName: string; reason?: string }
): Promise<boolean> {
  await pollTelegramUpdates();
  const lang = await getTelegramChatLang(chatId);
  const contact = escapeTgHtml(params.contactName);
  const company = escapeTgHtml(params.companyName);
  const reasonClean = (params.reason || '').trim();

  let text = '';
  if (lang === 'ru') {
    text =
      `❌ <b>К сожалению, заявка отклонена</b>\n\n` +
      `Уважаемый(ая) <b>${contact}</b>, заявка предприятия <b>${company}</b> на подключение к платформе <b>SutHACCP IoT</b> отклонена.\n` +
      (reasonClean ? `<blockquote>📌 <b>Причина:</b> ${escapeTgHtml(reasonClean)}</blockquote>\n` : '') +
      `\nℹ️ Для уточнения деталей обратитесь в администрацию платформы.`;
  } else if (lang === 'en') {
    text =
      `❌ <b>Application declined</b>\n\n` +
      `Dear <b>${contact}</b>, the registration request for <b>${company}</b> on <b>SutHACCP IoT</b> was declined.\n` +
      (reasonClean ? `<blockquote>📌 <b>Reason:</b> ${escapeTgHtml(reasonClean)}</blockquote>\n` : '') +
      `\nℹ️ Please contact platform administration for more details or to reapply.`;
  } else {
    text =
      `❌ <b>Afsuski, arizangiz rad etildi</b>\n\n` +
      `Hurmatli <b>${contact}</b>, <b>${company}</b> korxonasining <b>SutHACCP IoT</b> platformasiga ro‘yxatdan o‘tish so‘rovi rad etildi.\n` +
      (reasonClean ? `<blockquote>📌 <b>Sabab:</b> ${escapeTgHtml(reasonClean)}</blockquote>\n` : '') +
      `\nℹ️ Qo‘shimcha ma’lumot yoki qayta topshirish uchun platforma ma’muriyatiga murojaat qiling.`;
  }

  return sendTelegramMessage(chatId, text, {
    parseMode: 'HTML',
    stickerId: TELEGRAM_STICKERS.REJECTED,
    replyMarkup: buildLanguageKeyboard(lang),
  });
}

/**
 * Notify all Platform Admins (`SUPER_ADMIN`) who connected their Telegram account
 * when a new company applies on `/register`.
 */
export async function notifyPlatformAdminsNewRegistration(params: {
  companyName: string;
  stirCode: string;
  contactName: string;
  contactEmail: string;
  desiredLogin: string;
}): Promise<void> {
  if (!isTelegramBotEnabled()) return;
  try {
    const adminsRes = await dbQuery<{ telegram_chat_id: string }>(
      `SELECT DISTINCT u.telegram_chat_id
       FROM users u
       JOIN tenant_memberships m ON m.user_id = u.id
       WHERE m.role IN ('SUPER_ADMIN', 'PLATFORM_ADMIN')
         AND m.status = 'ACTIVE'
         AND u.is_active = TRUE
         AND COALESCE(u.telegram_chat_id, '') <> ''`
    );
    const chatIds = adminsRes.rows.map((r) => r.telegram_chat_id.trim()).filter(Boolean);
    if (chatIds.length === 0) return;

    await pollTelegramUpdates();
    for (const chatId of chatIds) {
      const lang = await getTelegramChatLang(chatId);
      const text =
        lang === 'ru'
          ? `🏢 <b>Новая заявка от предприятия!</b>\n\n` +
            `<blockquote><b>Предприятие:</b> ${escapeTgHtml(params.companyName)}\n` +
            `<b>ИНН:</b> <code>${escapeTgHtml(params.stirCode)}</code>\n` +
            `<b>Ответственный:</b> ${escapeTgHtml(params.contactName)}\n` +
            `<b>Email:</b> ${escapeTgHtml(params.contactEmail)}\n` +
            `<b>Логин:</b> <code>${escapeTgHtml(params.desiredLogin)}</code></blockquote>\n\n` +
            `📋 Проверьте заявку в разделе <b>Sozlamalar</b> администратора платформы.`
          : lang === 'en'
            ? `🏢 <b>New Enterprise Registration Request!</b>\n\n` +
              `<blockquote><b>Enterprise:</b> ${escapeTgHtml(params.companyName)}\n` +
              `<b>Tax ID:</b> <code>${escapeTgHtml(params.stirCode)}</code>\n` +
              `<b>Contact:</b> ${escapeTgHtml(params.contactName)}\n` +
              `<b>Email:</b> ${escapeTgHtml(params.contactEmail)}\n` +
              `<b>Login:</b> <code>${escapeTgHtml(params.desiredLogin)}</code></blockquote>\n\n` +
              `📋 Review and approve in Platform Admin <b>Settings</b>.`
            : `🏢 <b>Yangi korxona ro‘yxatdan o‘tish so‘rovi!</b>\n\n` +
              `<blockquote><b>Korxona:</b> ${escapeTgHtml(params.companyName)}\n` +
              `<b>STIR:</b> <code>${escapeTgHtml(params.stirCode)}</code>\n` +
              `<b>Mas’ul:</b> ${escapeTgHtml(params.contactName)}\n` +
              `<b>Email:</b> ${escapeTgHtml(params.contactEmail)}\n` +
              `<b>Login:</b> <code>${escapeTgHtml(params.desiredLogin)}</code></blockquote>\n\n` +
              `📋 Ko‘rib chiqish va ruxsat berish uchun Platforma administratori <b>Sozlamalar</b> bo‘limiga kiring.`;

      await sendTelegramMessage(chatId, text, {
        parseMode: 'HTML',
        stickerId: TELEGRAM_STICKERS.REQUEST_RECEIVED,
        replyMarkup: buildLanguageKeyboard(lang),
      });
    }
  } catch {
    // Non-blocking alert failure
  }
}

/**
 * Send critical CCP / IoT / Director alert notifications to company & admin Telegram chats.
 */
export async function notifyTenantTelegramAlert(
  tenantId: string,
  params: { severity: 'INFO' | 'WARNING' | 'CRITICAL'; title: string; body: string }
): Promise<void> {
  if (!isTelegramBotEnabled() || !tenantId) return;
  try {
    const tRes = await dbQuery<{ name: string; telegram_chat_id: string }>(
      `SELECT name, telegram_chat_id FROM tenants WHERE id = $1 LIMIT 1`,
      [tenantId]
    );
    const tenantName = tRes.rows[0]?.name || 'Korxona';
    const tenantChat = (tRes.rows[0]?.telegram_chat_id || '').trim();

    const adminRes = await dbQuery<{ telegram_chat_id: string }>(
      `SELECT DISTINCT u.telegram_chat_id
       FROM users u
       JOIN tenant_memberships m ON m.user_id = u.id
       WHERE m.tenant_id = $1
         AND m.role IN ('COMPANY_ADMIN', 'TENANT_ADMIN', 'DIRECTOR')
         AND m.status = 'ACTIVE'
         AND u.is_active = TRUE
         AND COALESCE(u.telegram_chat_id, '') <> ''`,
      [tenantId]
    );

    const targets = new Set<string>();
    if (tenantChat) targets.add(tenantChat);
    for (const r of adminRes.rows) {
      if (r.telegram_chat_id?.trim()) targets.add(r.telegram_chat_id.trim());
    }
    if (targets.size === 0) return;

    const icon = params.severity === 'CRITICAL' ? '🚨' : params.severity === 'WARNING' ? '⚠️' : 'ℹ️';
    const stickerId =
      params.severity === 'CRITICAL' || params.severity === 'WARNING'
        ? TELEGRAM_STICKERS.INFO
        : undefined;

    for (const chatId of targets) {
      const lang = await getTelegramChatLang(chatId);
      const header =
        lang === 'ru'
          ? `${icon} <b>Уведомление: ${escapeTgHtml(tenantName)}</b>`
          : lang === 'en'
            ? `${icon} <b>Alert: ${escapeTgHtml(tenantName)}</b>`
            : `${icon} <b>Ogohlantirish: ${escapeTgHtml(tenantName)}</b>`;

      const text =
        `${header}\n\n` +
        `<blockquote><b>${escapeTgHtml(params.title)}</b>\n` +
        `${escapeTgHtml(params.body)}</blockquote>`;

      await sendTelegramMessage(chatId, text, {
        parseMode: 'HTML',
        stickerId,
        replyMarkup: buildLanguageKeyboard(lang),
      });
    }
  } catch {
    // Non-blocking alert failure
  }
}
