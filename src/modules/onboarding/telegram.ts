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

export function buildLanguageKeyboard(activeLang?: TelegramLang) {
  return {
    inline_keyboard: [
      [
        { text: `${activeLang === 'uz' ? '✅ ' : ''}🇺🇿 O‘zbekcha`, callback_data: 'set_lang:uz' },
        { text: `${activeLang === 'ru' ? '✅ ' : ''}🇷🇺 Русский`, callback_data: 'set_lang:ru' },
        { text: `${activeLang === 'en' ? '✅ ' : ''}🇬🇧 English`, callback_data: 'set_lang:en' },
      ],
    ],
  };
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

interface TelegramUpdate {
  update_id: number;
  message?: {
    text?: string;
    chat?: { id: number; username?: string; first_name?: string };
    from?: { id: number; username?: string; first_name?: string; language_code?: string };
  };
  callback_query?: {
    id: string;
    data?: string;
    from: { id: number; username?: string; first_name?: string };
    message?: { chat?: { id: number } };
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

let inFlightTelegramPoll: Promise<void> | null = null;
let lastTelegramPollAt = 0;

/**
 * Polls pending Telegram updates once (coalesced & throttled to prevent stacking network waits/DB locks),
 * handles language switching (`set_lang:uz|ru|en`), `/start <code...>`, `/lang`, `/about`, `/help`.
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

      // 1. Handle inline language button clicks
      if (upd.callback_query) {
        const cq = upd.callback_query;
        const data = (cq.data || '').trim();
        const chatId = String(cq.message?.chat?.id ?? cq.from.id);
        const firstName = (cq.from.first_name || '').trim();

        if (data.startsWith('set_lang:')) {
          const chosen = normalizeTelegramLang(data.slice('set_lang:'.length));
          await setTelegramChatLang(chatId, chosen);
          await callTelegramMethod('answerCallbackQuery', {
            callback_query_id: cq.id,
            text: LANG_SELECTED_TOAST[chosen],
          });

          const linkedRes = await dbQuery<{ session_code: string }>(
            `SELECT session_code FROM telegram_verifications WHERE chat_id = $1 AND verified = TRUE LIMIT 1`,
            [chatId]
          );
          const isLinked = Boolean(linkedRes.rows[0]);
          await sendTelegramMessage(chatId, buildWelcomeText(chosen, firstName, isLinked), {
            parseMode: 'HTML',
            stickerId: TELEGRAM_STICKERS.THUMBS_UP,
            replyMarkup: buildLanguageKeyboard(chosen),
          });
        } else {
          await callTelegramMethod('answerCallbackQuery', { callback_query_id: cq.id });
        }
        continue;
      }

      // 2. Handle incoming messages / commands
      const text = (upd.message?.text || '').trim();
      const chatIdNum = upd.message?.chat?.id ?? upd.message?.from?.id;
      if (!text || !chatIdNum) continue;

      const chatId = String(chatIdNum);
      const tgUsername = (upd.message?.from?.username || upd.message?.chat?.username || '').trim();
      const firstName = (upd.message?.from?.first_name || upd.message?.chat?.first_name || '').trim();

      // Check existing saved preference; if none, check Telegram client's language_code once or default 'uz'
      const prefRes = await dbQuery<{ lang: string }>(
        `SELECT lang FROM telegram_chat_prefs WHERE chat_id = $1 LIMIT 1`,
        [chatId]
      );
      let activeLang: TelegramLang = prefRes.rows[0]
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
        if (updated.rows[0]) {
          await sendTelegramMessage(chatId, buildWelcomeText(activeLang, firstName, true), {
            parseMode: 'HTML',
            stickerId: TELEGRAM_STICKERS.WELCOME,
            replyMarkup: buildLanguageKeyboard(activeLang),
          });
        }
        continue;
      }

      if (text === '/lang' || text.startsWith('/lang@')) {
        await sendTelegramMessage(
          chatId,
          `🌐 <b>Tilni tanlang / Выберите язык / Choose language:</b>`,
          {
            parseMode: 'HTML',
            replyMarkup: buildLanguageKeyboard(activeLang),
          }
        );
        continue;
      }

      if (text === '/about' || text.startsWith('/about@') || text === '/help' || text.startsWith('/help@')) {
        await sendTelegramMessage(chatId, buildAboutText(activeLang), {
          parseMode: 'HTML',
          stickerId: TELEGRAM_STICKERS.INFO,
          replyMarkup: buildLanguageKeyboard(activeLang),
        });
        continue;
      }

      if (text === '/start' || text.startsWith('/start@')) {
        await sendTelegramMessage(chatId, buildWelcomeText(activeLang, firstName, false), {
          parseMode: 'HTML',
          stickerId: TELEGRAM_STICKERS.WELCOME,
          replyMarkup: buildLanguageKeyboard(activeLang),
        });
      }
    }

    if (maxSeenId > lastUpdateId) {
      await dbQuery(`UPDATE telegram_bot_state SET last_update_id = $1 WHERE id = 1`, [maxSeenId]);
    }
  } catch {
    // Offline / network error — fail safely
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
