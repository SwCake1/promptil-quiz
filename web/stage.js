import { currentQuestion } from './question.js';
import { clipMarkup } from './clip.js';

const roundNames = ['', 'Было или не было?', 'Какой промпт мой?', 'Что ответил ChatGPT?', 'С чем был пирог?'];
const letters = ['А', 'Б', 'В', 'Г'];
const safe = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[c]);
const number = value => new Intl.NumberFormat('ru-RU').format(value);
const avatar = (n, cls = '') => `<img class="avatar ${cls}" src="/media/avatar-${Number(n)}.webp" alt="">`;
const symbols = {
  tv: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8m-4-4v4"/>',
  expand: '<path d="M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  play: '<path d="m7 4 13 8-13 8z" fill="currentColor" stroke="none"/>',
  members: '<circle cx="9" cy="8" r="3"/><path d="M2 20v-2a7 7 0 0 1 14 0v2m-1-15a3 3 0 0 1 0 6m3 3a5 5 0 0 1 4 5"/>',
  reset: '<path d="M4 10a8 8 0 1 1 0 5m0-12v7h7"/>',
  external: '<path d="M9 5H4v15h15v-5M12 4h8v8m0-8-10 10"/>',
};
const icon = (name, size = 20) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${symbols[name]}</svg>`;
function flash(size = 70) {
  return `<svg aria-hidden="true" viewBox="0 0 100 100" width="${size}" height="${size}" class="flash"><path fill="currentColor" d="M46 0l11 32 27-21-13 32 29 4-29 13 12 28-27-17-12 29-3-32-31 13 21-25L0 45l35-4-12-28 21 19z"/></svg>`;
}
function header(host) {
  return `<header class="stage-header"><div class="masthead"><img src="/icon.svg" alt="" width="34" height="34"><strong>${host ? 'Пульт ведущего' : 'Промптил?'}</strong></div>
    ${host ? `<a class="quiet-btn" target="_blank" rel="noopener" href="/screen">${icon('tv')} Экран для ТВ ${icon('external',14)}</a>` :
    `<button class="quiet-btn screen-full" data-action="fullscreen">${icon('expand',17)} <span>Во весь экран</span></button>`}</header>`;
}
function startButton(count) {
  return `<button class="action" data-action="next" ${count ? '' : 'disabled'}>${icon('play',16)} Начать игру</button>`;
}
function lobby(s, host) {
  return `<div class="lobby-board">
    <section class="poster">
      <h1>Он правда<br>это <em>промптил?</em></h1>
      <p class="poster-deck">День рождения Влада<br>в истории его запросов</p>
      <div class="photo-array" aria-hidden="true">
        <div class="photo photo-back"><img src="/media/avatar-1.webp" alt=""></div>
        <div class="photo photo-front"><img src="/media/avatar-0.webp" alt=""></div>
        ${flash(55)}
      </div>
      <p class="poster-count">3 раунда <i></i> ${s.questionCount} вопросов</p>
    </section>
    <section class="join-panel"><h2>Вход в игру</h2><div class="scan-code"><img src="/qr.svg" alt="QR-код для входа с телефона"></div>
      <p>${s.joinUrl.startsWith('https:') ? 'Наведи камеру телефона на код.' : 'Подключись к общему Wi-Fi<br>и наведи камеру на код.'}</p>
      <a class="join-url" href="${safe(s.joinUrl)}" target="_blank" rel="noopener">${safe(s.joinUrl.replace(/^https?:\/\//,''))} ${icon('external',14)}</a></section>
    </div>
    <section class="roster"><div class="roster-copy"><h2>${icon('members',23)} Игроки <span class="counter">${s.playerCount}</span></h2>
      ${s.playerCount ? `<ul class="guest-list">${s.players.map(p=>`<li>${avatar(p.avatar)}<span>${safe(p.name)}</span></li>`).join('')}</ul>` :
      ''}</div>${host ? startButton(s.playerCount) : ''}</section>`;
}
function questionNumber(s) {
  const r = s.question.round;
  if (r === 4) return 'Бонус · двойные очки';
  return `Раунд ${r} · Вопрос ${s.roundPosition} из ${s.roundSize}`;
}
function roundLine(s) {
  const r = s.question.round;
  return `<div class="round-line"><span>${questionNumber(s)}</span><span>${safe(roundNames[r])}</span></div>`;
}
function question(s) {
  const q = s.question;
  const bonus = q.round === 4;
  const isRead = s.phase === 'read';
  const options = !isRead && !bonus ? `<ol class="options-board">${(q.options || []).map((o,i)=>`<li><b>${letters[i]}</b><span>${safe(o)}</span></li>`).join('')}</ol>` : '';
  return `${roundLine(s)}<section class="question-board r${q.round} ${isRead ? 'reading' : ''}">
    <h1>${safe(q.title)}</h1>
    ${isRead ? `<p class="read-cue">${bonus ? '2 000 очков за верную начинку. Без таймера.' : '20 секунд на ответ'}</p>` : options}
    </section>`;
}
function receipt(s) {
  const q = s.question;
  return `${roundLine(s)}<section class="receipt ${q.image ? 'with-image' : ''}"><div class="receipt-copy">
    <h1>${safe(q.answerText)}</h1>
    ${q.context ? `<p class="transcript">${safe(q.context)}</p>` : ''}
    ${q.quip ? `<p class="punchline">${safe(q.quip)}</p>` : ''}</div>
    ${q.image ? `<figure class="photo-evidence"><img src="${safe(q.image)}" alt="${safe(q.imageAlt || q.imageCaption || 'Изображение из чата')}">${q.imageCaption ? `<figcaption>${safe(q.imageCaption)}</figcaption>` : ''}</figure>` : ''}
    ${clipMarkup(q.video, safe)}
  </section>`;
}
function guestVersion(s) {
  return `${roundLine(s)}<section class="entry-board">${avatar(s.entry.avatar)}<div><p>${safe(s.entry.name)} предлагает</p><h1>«${safe(s.entry.text)}»</h1></div><span>Версия ${s.entryIndex + 1} из ${s.entryCount}</span></section>`;
}
function standings(s) {
  const final = s.phase === 'final';
  return `<section class="standings"><div class="score-heading">${flash(54)}<h1>${final ? 'Победители!' : 'Тройка лидеров'}</h1>
    ${final ? '' : `<p>После ${s.question.round === 1 ? 'первого' : 'второго'} раунда</p>`}</div>
    <ol class="winners">${s.leaders.map((p,i)=>`<li><div class="winner-photo">${avatar(p.avatar)}<b>${i+1}</b></div>
    <div><h2>${safe(p.name)}</h2><span>${number(p.score)} очк.</span></div></li>`).join('')}</ol>
    ${(s.tieNotes || []).map(note=>`<p class="tie-note">${safe(note)}</p>`).join('')}</section>`;
}
function nextAction(s) {
  switch (s.phase) {
    case 'read': return s.question.round === 4 ? 'Открыть ввод начинки' : 'Открыть варианты';
    case 'vote': return 'Закрыть приём';
    case 'closed': return s.question.round === 4 && s.entryCount ? 'Показать первую версию' : 'Показать ответ';
    case 'entries': return s.entryIndex + 1 < s.entryCount ? 'Следующая версия' : 'Открыть оригинал';
    case 'reveal':
      if (s.question.round < 3 && s.roundPosition === s.roundSize) return 'Показать тройку';
      if (s.question.round === 3 && s.roundPosition === s.roundSize) return 'К бонусу';
      if (s.question.round === 4) return 'Объявить победителей';
      return 'Следующий вопрос';
    case 'ranking': return 'Начать раунд ' + (s.question.round + 1);
    default: return '';
  }
}
function voteStatus(s) {
  if (s.phase !== 'vote' && s.phase !== 'closed') return '';
  const stoppedEarly = s.phase === 'closed' && s.answeredCount < s.playerCount;
  return `<div class="vote-info"><strong>${s.answeredCount} из ${s.playerCount} ответили</strong>
    ${stoppedEarly ? '<span>Приём закрыт</span>' : ''}</div>
    ${s.deadline ? '<b class="clock" data-clock></b>' : ''}`;
}
function judgePanel(s) {
  if (!s.entries?.length) return '';
  return `<details class="judge-panel"><summary>Проверить зачёт · ${s.entries.length}</summary><p>Засчитывай формы слова «вермишель». Макароны и макарошки дают ноль.</p>
    ${s.entries.map(e=>`<label><input type="checkbox" data-judge="${safe(e.id)}" ${e.accepted?'checked':''}><span><b>${safe(e.name)}</b> · ${safe(e.text)}</span></label>`).join('')}</details>`;
}
function desk(s, host) {
  const next = nextAction(s);
  const bonus = s.question?.round === 4;
  const status = voteStatus(s);
  if (!host && !status) return '';
  return `<div class="desk${status ? '' : ' controls-only'}">${status}${host && next ? `<button class="action" data-action="next">${safe(next)} ${icon('arrow',18)}</button>` : ''}
    ${host && s.phase === 'final' ? '<button class="quiet-btn" data-action="reset">Новая игра</button>' : ''}</div>
    ${host && bonus ? judgePanel(s) : ''}`;
}
function hostNotes(s) {
  if (!s.question || !['vote','closed','read'].includes(s.phase)) return '';
  const q = s.question;
  return `<details class="host-notes"><summary>Заметка ведущего</summary><div><strong>${safe(q.answerText)}</strong>${q.quip ? `<p>${safe(q.quip)}</p>` : ''}${q.sourceUrl ? `<a href="${safe(q.sourceUrl)}" target="_blank" rel="noopener">Открыть исходный чат ${icon('external',13)}</a>` : ''}</div></details>`;
}
export function initStage(root, host) {
  const hostHeaders = {};
  if (host && location.protocol === 'https:') {
    const fromLink = new URLSearchParams(location.hash.slice(1)).get('key');
    if (fromLink) {
      sessionStorage.setItem('promptil.host', fromLink);
      history.replaceState(null, '', location.pathname);
    }
    const secret = sessionStorage.getItem('promptil.host');
    if (secret) hostHeaders.Authorization = 'Bearer ' + secret;
  }
  document.title = (host ? 'Пульт ведущего' : 'Экран шоу') + ' · Промптил?';
  document.body.className = host ? 'stage host-mode' : 'stage tv-mode';
  root.innerHTML = `<div class="stage-shell">${header(host)}<p id="notice" class="notice" role="status" hidden></p><div id="scene"><p class="loading">Подключаемся к игре…</p></div></div>`;
  const scene = document.getElementById('scene');
  const notice = document.getElementById('notice');
  let state, key, clockOffset = 0, working = false, reading = false, networkError = false;
  let readId = 0, accessDenied = false;
  const message = (str = '') => { notice.textContent = str; notice.hidden = !str; };
  function tick() {
    const timer = scene.querySelector('[data-clock]');
    if (timer && state.deadline) timer.textContent = Math.max(0, Math.ceil((state.deadline - Date.now() - clockOffset) / 1000)) + ' с';
  }
  function render(s) {
    s.question = currentQuestion(s.question);
    const previous = state;
    state = s;
    clockOffset = s.serverNow - Date.now();
    const nextKey = JSON.stringify([s.gameId, s.revision, s.playerCount, s.answeredCount, s.entries, s.players, s.leaders, s.entry]);
    if (key === nextKey) { tick(); return; }
    const sameScene = previous?.gameId === s.gameId && previous?.questionIndex === s.questionIndex;
    const open = sameScene && scene.querySelector('.judge-panel[open]');
    const notes = sameScene && scene.querySelector('.host-notes[open]');
    key = nextKey;
    const type = s.phase;
    if (type === 'lobby') scene.innerHTML = lobby(s, host);
    else {
      const body = ['ranking','final'].includes(type) ? standings(s) : type === 'reveal' ? receipt(s) :
        type === 'entries' ? guestVersion(s) : question(s);
      scene.innerHTML = `${body}${desk(s, host)}${host ? hostNotes(s) : ''}`;
      if (open) scene.querySelector('.judge-panel')?.setAttribute('open', '');
      if (notes) scene.querySelector('.host-notes')?.setAttribute('open', '');
    }
    if (host && type !== 'final' && (type !== 'lobby' || s.playerCount))
      scene.insertAdjacentHTML('beforeend', `<footer class="host-foot"><button class="reset-link" data-action="reset">${icon('reset',14)} Начать заново</button></footer>`);
    tick();
  }
  async function refresh(afterCommand = false) {
    if (accessDenied || ((reading || working) && !afterCommand)) return;
    const id = ++readId;
    reading = true;
    try {
      const res = await fetch('/api/state?role=' + (host ? 'host' : 'screen'), {cache:'no-store', headers:hostHeaders, signal:AbortSignal.timeout(6000)});
      const data = await res.json();
      if (id !== readId) return;
      if (res.status === 403 && host) {
        accessDenied = true;
        state = null;
        scene.replaceChildren();
        message(data.error);
        return;
      }
      if (!res.ok) throw new Error(data.error || 'Не удалось получить состояние игры.');
      if (networkError) { networkError = false; message(); }
      render(data);
    } catch {
      if (id !== readId) return;
      networkError = true;
      message('Нет связи с игрой. Проверь подключение. Пробуем подключиться…');
    } finally { if (id === readId) reading = false; }
  }
  async function command(action, extra = {}) {
    if (!state || working) return;
    working = true;
    ++readId;
    const controls = scene.querySelectorAll('button:not(:disabled), input[data-judge]:not(:disabled)');
    controls.forEach(control => { control.disabled = true; });
    message();
    scene.setAttribute('aria-busy','true');
    try {
      const res = await fetch('/api/host', {method:'POST',headers:{...hostHeaders,'Content-Type':'application/json'},
        body:JSON.stringify({action, gameId:state.gameId, revision:state.revision, ...extra}),signal:AbortSignal.timeout(6000)});
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Команда не принята.');
    } catch (err) {
      key = null;
      message(err.message === 'Failed to fetch' ? 'Не удалось передать команду. Проверь соединение.' : err.message);
    } finally {
      await refresh(true);
      controls.forEach(control => { control.disabled = false; });
      scene.removeAttribute('aria-busy');
      working = false;
    }
  }
  root.addEventListener('click', async e=>{
    const btn = e.target.closest('button[data-action]');
    if (!btn || btn.disabled) return;
    const a = btn.dataset.action;
    if (a === 'fullscreen') {
      try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); }
      catch { message('Включи полноэкранный режим через меню браузера.'); }
    } else if (a === 'reset') {
      if (confirm('Начать новую игру? Очки и список игроков текущей партии будут сброшены.')) await command('reset');
    } else if (a === 'next') await command(a);
  });
  root.addEventListener('change', e=>{
    if (e.target.matches('input[data-judge]')) command('judge', {playerId:e.target.dataset.judge, accepted:e.target.checked});
  });
  document.addEventListener('fullscreenchange', ()=>{
    const label = root.querySelector('.screen-full span');
    if (label) label.textContent = document.fullscreenElement ? 'Свернуть' : 'Во весь экран';
  });
  refresh();
  setInterval(refresh, location.protocol === 'https:' ? 1400 : 400);
  setInterval(tick, 150);
}
