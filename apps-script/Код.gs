// Скрипт формы «Форма подачи заявки в персонал TechnoMagic».
//
// В редакторе Apps Script этот код идёт сразу после двух строк, которых нет в репозитории:
//   const BOT_TOKEN = '...';   // токен бота
//   const CHAT_ID = '...';     // id админ-чата
//
// Что делает:
//   onFormSubmit   — новая заявка: строка на листе «Статусы» и сообщение в админ-чат с кнопками статуса.
//   doPost         — Telegram присылает нажатия кнопок; статус пишется в лист, сообщение обновляется.
//   doGet          — страница на GitHub Pages спрашивает статус по нику: ?nick=...
//   setupWebhook   — запустить один раз: направляет кнопки Telegram на воркер Cloudflare
//                    (cloudflare-worker/worker.js), который сразу отвечает Telegram «200 OK».
//   importExisting — запустить один раз: переносит уже поданные заявки на лист «Статусы».

const SPREADSHEET_ID = '1CyIDOW_OjSVnygQdF8MfxT535Dqh4pXKjUnXD2xjDP8';
const STATUS_SHEET = 'Статусы';
const HEADER = ['№', 'Ник', 'Должность', 'Сервер', 'Подана', 'Статус', 'Обновлено', 'Кем', 'ID ответа'];
const COL = { id: 1, nick: 2, role: 3, server: 4, date: 5, status: 6, updated: 7, who: 8, resp: 9 };

const STATUSES = {
  wait:   { name: 'Ожидание',        icon: '🕓' },
  review: { name: 'На рассмотрении', icon: '🔎' },
  ok:     { name: 'Принята',         icon: '✅' },
  no:     { name: 'Отклонена',       icon: '❌' },
};
const STATUS_MARK = '\n\n📌 Статус: ';

// ---------- Новая заявка ----------

function onFormSubmit(e) {
  const resp = e.response;
  let app = null;
  try {
    app = addApplication_(parseResponse_(resp));
  } catch (err) {
    console.error('Не удалось записать заявку на лист «Статусы»: ' + err);
  }

  const items = resp.getItemResponses();
  let message = buildMessage_(items, 0);
  if (message.length > 3800) message = buildMessage_(items, 250); // лимит Telegram — 4096 символов

  const payload = {
    chat_id: CHAT_ID,
    text: message,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
  };
  if (app) {
    payload.text += STATUS_MARK + statusText_('wait');
    payload.reply_markup = keyboard_(app.id);
  } else {
    payload.text += '\n\n⚠️ Заявку не удалось записать в таблицу статусов.';
  }
  tg_('sendMessage', payload);
}

function buildMessage_(items, maxAnswer) {
  let message = '📋 <b>Новый ответ в форме!</b>\n\n';
  items.forEach(function (ir, i) {
    const question = escapeHtml(ir.getItem().getTitle());
    let answer = ir.getResponse();
    if (Array.isArray(answer)) answer = answer.join(', ');
    answer = String(answer || '');
    if (maxAnswer && answer.length > maxAnswer) answer = answer.slice(0, maxAnswer) + '…';
    message += '<b>' + (i + 1) + ') ' + question + ':</b> ' + escapeHtml(answer) + '\n\n';
  });
  return message.trim();
}

/** Из ответа формы — только то, что можно показывать публично. */
function parseResponse_(resp) {
  let nick = '', role = '', server = '';
  resp.getItemResponses().forEach(function (ir) {
    const title = ir.getItem().getTitle().toLowerCase();
    let ans = ir.getResponse();
    if (Array.isArray(ans)) ans = ans.join(', ');
    ans = String(ans || '').trim();
    if (!ans) return;
    if (!nick && title.indexOf('никнейм') !== -1) nick = ans;
    if (title.indexOf('на каком сервере') !== -1) {
      server = ans;
      role = title.indexOf('строител') !== -1 ? 'Строитель' : 'Хелпер';
    }
  });
  return { respId: resp.getId(), nick: nick, role: role || 'Хелпер', server: server, date: resp.getTimestamp() };
}

// ---------- Лист «Статусы» ----------

function sheet_() {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  let sh = ss.getSheetByName(STATUS_SHEET);
  if (!sh) {
    sh = ss.insertSheet(STATUS_SHEET);
    sh.getRange(1, 1, 1, HEADER.length).setValues([HEADER]).setFontWeight('bold');
    sh.setFrozenRows(1);
    const names = Object.keys(STATUSES).map(function (k) { return STATUSES[k].name; });
    sh.getRange(2, COL.status, sh.getMaxRows() - 1, 1).setDataValidation(
      SpreadsheetApp.newDataValidation().requireValueInList(names, true).build());
    sh.getRange(2, COL.date, sh.getMaxRows() - 1, 1).setNumberFormat('dd.mm.yyyy hh:mm');
    sh.getRange(2, COL.updated, sh.getMaxRows() - 1, 1).setNumberFormat('dd.mm.yyyy hh:mm');
  }
  return sh;
}

function rows_(sh) {
  const n = sh.getLastRow() - 1;
  return n > 0 ? sh.getRange(2, 1, n, HEADER.length).getValues() : [];
}

/** Добавляет заявку со статусом «Ожидание». Повторный вызов для того же ответа формы ничего не дублирует. */
function addApplication_(info) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = sheet_();
    const rows = rows_(sh);
    let maxId = 0;
    for (let i = 0; i < rows.length; i++) {
      if (rows[i][COL.resp - 1] === info.respId) return { id: rows[i][COL.id - 1] };
      maxId = Math.max(maxId, Number(rows[i][COL.id - 1]) || 0);
    }
    const id = maxId + 1;
    sh.appendRow([id, info.nick, info.role, info.server, info.date, STATUSES.wait.name, new Date(), '', info.respId]);
    return { id: id };
  } finally {
    lock.releaseLock();
  }
}

/** Вызывать под блокировкой скрипта (её держит handleCallback_). */
function setStatus_(id, code, who) {
  const sh = sheet_();
  const rows = rows_(sh);
  for (let i = 0; i < rows.length; i++) {
    if (Number(rows[i][COL.id - 1]) === id) {
      sh.getRange(i + 2, COL.status, 1, 3).setValues([[STATUSES[code].name, new Date(), who]]);
      return { id: id, nick: rows[i][COL.nick - 1] };
    }
  }
  return null;
}

// ---------- Telegram: кнопки ----------

function keyboard_(id) {
  const b = function (code, label) { return { text: label, callback_data: 'st:' + id + ':' + code }; };
  return {
    inline_keyboard: [
      [b('review', '🔎 На рассмотрении')],
      [b('ok', '✅ Принять'), b('no', '❌ Отклонить')],
      [b('wait', '🕓 Ожидание')],
    ],
  };
}

function statusText_(code, who) {
  let s = STATUSES[code].icon + ' ' + STATUSES[code].name;
  if (who) s += ' — ' + who + ', ' + Utilities.formatDate(new Date(), 'Europe/Moscow', 'dd.MM HH:mm') + ' МСК';
  return s;
}

function doPost(e) {
  try {
    const secret = PropertiesService.getScriptProperties().getProperty('WEBHOOK_SECRET');
    if (!secret || (e.parameter || {}).secret !== secret) return ok_();

    const upd = JSON.parse(e.postData.contents);
    // Telegram может прислать то же обновление ещё раз — второй раз не обрабатываем.
    const cache = CacheService.getScriptCache();
    const key = 'upd_' + upd.update_id;
    if (cache.get(key)) return ok_();
    cache.put(key, '1', 21600);

    if (upd.callback_query) handleCallback_(upd.callback_query, upd.update_id);
  } catch (err) {
    console.error(err);
  }
  return ok_();
}

function handleCallback_(cq, updateId) {
  const m = /^st:(\d+):(\w+)$/.exec(cq.data || '');
  if (!m || !STATUSES[m[2]]) return answer_(cq.id, 'Неизвестная кнопка');
  if (!cq.message || String(cq.message.chat.id) !== String(CHAT_ID)) return answer_(cq.id, 'Нет доступа');

  const id = Number(m[1]);
  const code = m[2];
  const from = cq.from || {};
  const who = from.username ? '@' + from.username : [from.first_name, from.last_name].filter(Boolean).join(' ');

  // Под одной блокировкой: проверка порядка, запись в лист и правка сообщения.
  // Так при быстрых нажатиях подряд и в таблице, и в чате остаётся последнее нажатие.
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const props = PropertiesService.getScriptProperties();
    const lastKey = 'last_upd_' + id;
    if (updateId <= (Number(props.getProperty(lastKey)) || 0)) {
      return answer_(cq.id, 'Нажатие устарело: статус уже изменён позже');
    }

    const app = setStatus_(id, code, who);
    if (!app) return answer_(cq.id, 'Заявка не найдена на листе «Статусы»');
    props.setProperty(lastKey, String(updateId));

    answer_(cq.id, app.nick + ': ' + STATUSES[code].name);

    // Меняем только строку статуса в конце сообщения, форматирование выше сохраняется.
    const msg = cq.message;
    const text = msg.text || '';
    let cut = text.lastIndexOf(STATUS_MARK);
    if (cut === -1) cut = text.length;
    const entities = (msg.entities || []).filter(function (en) { return en.offset + en.length <= cut; });
    tg_('editMessageText', {
      chat_id: msg.chat.id,
      message_id: msg.message_id,
      text: text.slice(0, cut) + STATUS_MARK + statusText_(code, who),
      entities: entities,
      disable_web_page_preview: true,
      reply_markup: keyboard_(app.id),
    });
  } finally {
    lock.releaseLock();
  }
}

function answer_(id, text) {
  tg_('answerCallbackQuery', { callback_query_id: id, text: text });
}

function tg_(method, payload) {
  const res = UrlFetchApp.fetch('https://api.telegram.org/bot' + BOT_TOKEN + '/' + method, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify(payload),
    muteHttpExceptions: true,
  });
  const body = JSON.parse(res.getContentText());
  if (!body.ok) console.warn(method + ': ' + body.description);
  return body;
}

// ---------- Страница статуса ----------

function doGet(e) {
  const nick = String((e.parameter || {}).nick || '').trim().toLowerCase();
  if (!nick) return json_({ ok: false, error: 'Укажите ник' });

  const codeByName = {};
  Object.keys(STATUSES).forEach(function (k) { codeByName[STATUSES[k].name] = k; });

  const items = rows_(sheet_())
    .filter(function (r) { return String(r[COL.nick - 1]).trim().toLowerCase() === nick; })
    .map(function (r) {
      const name = String(r[COL.status - 1]).trim() || STATUSES.wait.name;
      return {
        id: r[COL.id - 1],
        nick: r[COL.nick - 1],
        role: r[COL.role - 1],
        server: r[COL.server - 1],
        submitted: iso_(r[COL.date - 1]),
        status: codeByName[name] || 'wait',
        statusName: name,
        updated: iso_(r[COL.updated - 1]),
      };
    })
    .sort(function (a, b) { return String(b.submitted).localeCompare(String(a.submitted)); });

  return json_({ ok: true, items: items });
}

function iso_(v) {
  return v instanceof Date ? v.toISOString() : (v ? String(v) : '');
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// Внимание: на анонимный POST веб-приложение Apps Script всегда отвечает редиректом 302
// (и с ContentService, и с HtmlService). Telegram считает это ошибкой доставки и повторяет нажатие.
function ok_() {
  return ContentService.createTextOutput('ok');
}

/** Диагностика: что Telegram знает о вебхуке (очередь, последняя ошибка). */
function webhookInfo() {
  Logger.log(JSON.stringify(tg_('getWebhookInfo', {})));
}

// ---------- Запускать вручную ----------

/**
 * Направляет нажатия кнопок из Telegram на воркер Cloudflare (свойство WORKER_URL),
 * а без него — прямо на веб-приложение (свойство WEBAPP_URL).
 */
function setupWebhook() {
  const props = PropertiesService.getScriptProperties();
  const url = props.getProperty('WORKER_URL') || props.getProperty('WEBAPP_URL');
  if (!url || !/^https:\/\//.test(url)) {
    throw new Error('Укажите адрес воркера в свойстве скрипта WORKER_URL (или веб-приложения в WEBAPP_URL).');
  }
  let secret = props.getProperty('WEBHOOK_SECRET');
  if (!secret) {
    secret = Utilities.getUuid().replace(/-/g, '');
    props.setProperty('WEBHOOK_SECRET', secret);
  }
  Logger.log(JSON.stringify(tg_('setWebhook', {
    url: url + '?secret=' + secret,
    allowed_updates: ['callback_query'],
    drop_pending_updates: true,
  })));
  Logger.log(JSON.stringify(tg_('getWebhookInfo', {})));
}

/** Переносит уже поданные заявки на лист «Статусы» (статус «Ожидание»). Повторный запуск безопасен. */
function importExisting() {
  const responses = FormApp.getActiveForm().getResponses();
  responses.forEach(function (r) { addApplication_(parseResponse_(r)); });
  Logger.log('Заявок в форме: ' + responses.length + ', строк на листе: ' + rows_(sheet_()).length);
}

function escapeHtml(text) {
  if (!text) return '';
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
