// Прокладка между Telegram и веб-приложением Apps Script.
//
// Apps Script на любой анонимный POST отвечает редиректом 302. Telegram считает это ошибкой
// и повторяет нажатия кнопок с паузами в минуту-две. Воркер сразу отвечает Telegram «200 OK»,
// а нажатие передаёт в Apps Script в фоне. Строка запроса (?secret=...) передаётся как есть:
// секрет проверяет сам скрипт, воркеру его знать не нужно.

const TARGET = 'https://script.google.com/macros/s/AKfycbwSsC0_PDxQ2nDFn6i5f9ydhrir78cSmLmq_CgnD-D6T9mnso9zgi_xXpmW_jYvYp4B/exec';

export default {
  async fetch(request, env, ctx) {
    if (request.method !== 'POST') return new Response('ok');

    const search = new URL(request.url).search;
    const body = await request.text();

    ctx.waitUntil(
      fetch(TARGET + search, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: body,
        redirect: 'manual', // скрипт уже выполнился, ответ-редирект нам не нужен
      }).catch(function (err) { console.error('Apps Script недоступен: ' + err); })
    );

    return new Response('ok');
  },
};
