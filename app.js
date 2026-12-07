(function () {
  'use strict';

  var ORDER = { wait: 0, review: 1, ok: 2, no: 2 };
  var NOTES = {
    wait: 'Заявка получена и ждёт, когда её возьмут в работу.',
    review: 'Администрация читает заявку. С вами могут связаться в Discord или Telegram, которые вы указали.',
    ok: 'Заявка принята. Ждите сообщения от администрации.',
    no: 'Заявка отклонена. Новую заявку можно подать позже.',
  };

  var form = document.getElementById('search');
  var input = document.getElementById('nick');
  var result = document.getElementById('result');
  var tpl = document.getElementById('card-tpl');
  var button = form.querySelector('button');

  var dateFmt = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
  var timeFmt = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

  function fmt(iso, f) {
    var d = iso ? new Date(iso) : null;
    return d && !isNaN(d) ? f.format(d) : '';
  }

  function message(text, kind) {
    result.innerHTML = '';
    var p = document.createElement('p');
    p.className = 'message' + (kind ? ' message-' + kind : '');
    p.textContent = text;
    result.appendChild(p);
  }

  function renderCard(item) {
    var node = tpl.content.cloneNode(true);
    var card = node.querySelector('.card');
    var step = ORDER[item.status] != null ? ORDER[item.status] : 0;

    card.dataset.status = item.status;
    card.style.setProperty('--progress', step / 2);
    node.querySelector('.card-role').textContent = item.role || 'Персонал';
    node.querySelector('.card-meta').textContent = item.server || '';

    node.querySelectorAll('.node').forEach(function (li, i) {
      if (i < step) li.classList.add('is-done');
      if (i === step) {
        li.classList.add('is-current');
        li.setAttribute('aria-current', 'step');
      }
    });
    if (step === 2) {
      node.querySelector('[data-step="final"] .label').textContent = item.statusName;
    }

    node.querySelector('.card-note').textContent = NOTES[item.status] || '';

    if (item.status === 'no' && item.comment) {
      var reason = node.querySelector('.card-reason');
      reason.querySelector('.reason-text').textContent = item.comment;
      reason.hidden = false;
    }

    var dates = 'Подана ' + fmt(item.submitted, dateFmt);
    var upd = fmt(item.updated, timeFmt);
    if (item.status !== 'wait' && upd) dates += ', статус изменён ' + upd;
    node.querySelector('.card-dates').textContent = dates;
    return node;
  }

  // Принятая заявка в верхней карточке: вспышка искр из узла «Принята», когда провод дозарядится.
  function celebrate() {
    var first = result.querySelector('.card');
    if (!first || first.dataset.status !== 'ok' || !window.TMFX) return;
    setTimeout(function () {
      var dot = first.querySelector('.node.is-current .dot');
      if (!dot) return;
      var r = dot.getBoundingClientRect();
      window.TMFX.burst(r.left + r.width / 2, r.top + r.height / 2, window.TMFX.GREEN);
    }, 1100);
  }

  function lookup(nick) {
    var API = (window.TM_CONFIG || {}).apiUrl;
    if (!API) {
      message('Страница ещё не подключена к таблице заявок.', 'error');
      return;
    }
    button.disabled = true;
    message('Ищем заявку…', 'loading');

    fetch(API + '?nick=' + encodeURIComponent(nick))
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function (data) {
        if (!data.ok) throw new Error(data.error || 'bad response');
        if (!data.items.length) {
          message('На ник «' + nick + '» заявок нет. Проверьте, что ник написан так же, как в форме.', 'empty');
          return;
        }
        result.innerHTML = '';
        var title = document.createElement('h2');
        title.className = 'result-title';
        title.textContent = data.items.length === 1
          ? 'Заявка игрока ' + data.items[0].nick
          : 'Заявки игрока ' + data.items[0].nick + ': ' + data.items.length;
        result.appendChild(title);
        data.items.forEach(function (item, i) {
          var node = renderCard(item);
          node.querySelector('.card').style.setProperty('--i', i);
          result.appendChild(node);
        });
        celebrate();
      })
      .catch(function () {
        message('Не удалось получить статус. Попробуйте ещё раз через минуту.', 'error');
      })
      .then(function () { button.disabled = false; });
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var nick = input.value.trim();
    if (!nick) return;
    var url = new URL(location.href);
    url.searchParams.set('nick', nick);
    history.replaceState(null, '', url);
    lookup(nick);
  });

  var initial = new URLSearchParams(location.search).get('nick');
  if (initial) {
    input.value = initial;
    lookup(initial.trim());
  }
})();
