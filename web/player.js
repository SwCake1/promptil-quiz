import { currentQuestion } from './question.js'
import { clipMarkup } from './clip.js'

const TOKEN_KEY = 'promptil.player.v1'
const JOIN_KEY = TOKEN_KEY + '.pending'
const LETTERS = ['А', 'Б', 'В', 'Г', 'Д', 'Е']
const ICONS = {
  ticket: '<path d="M4 5h16v4a3 3 0 0 0 0 6v4H4v-4a3 3 0 0 0 0-6z"/><path d="M14 6v2m0 3v2m0 3v2"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  check: '<path d="m5 12 4 4 10-10"/>',
  cross: '<path d="m6 6 12 12M18 6 6 18"/>',
  minus: '<path d="M5 12h14"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  pencil: '<path d="m4 16-1 5 5-1 12-12-4-4zM14 6l4 4"/>',
  group: '<circle cx="9" cy="9" r="3"/><path d="M3 19v-1a6 6 0 0 1 12 0v1m0-13a3 3 0 0 1 0 6m3 2a5 5 0 0 1 3 5"/>',
}
const numberFormat = new Intl.NumberFormat('ru-RU')
const number = value => numberFormat.format(Number(value) || 0)
const pointForms = { one: 'очко', few: 'очка', many: 'очков' }
const plurals = new Intl.PluralRules('ru')
const verdicts = {
  win: { title: 'Верно!', icon: 'check' },
  lose: { title: 'Неверно', icon: 'cross' },
  skip: { title: 'Пропуск', icon: 'minus' },
}
const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[ch])
const icon = name => `<svg class="pp-icon" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`
const avatar = (id, cls = '') => `<img class="pp-avatar ${cls}" src="/media/avatar-${Number.isInteger(id) && id >= 0 && id < ANIMALS.length ? id : 0}.webp" alt="" draggable="false">`
const ANIMALS = ['Кот', 'Лягушка', 'Альпака', 'Енот', 'Капибара', 'Попугай', 'Уиппет', 'Жаба', 'Фенек', 'Квокка', 'Овца', 'Филин', 'Тюлень', 'Сурикат', 'Бульдог']
const avatarName = id => ANIMALS[id]
const photo = path => /^\/media\/[a-z\d_-]+\.(?:webp|png|jpe?g)$/i.test(path || '') ? path : ''

function readStored(key) {
  for (const store of ['localStorage', 'sessionStorage']) {
    try {
      const item = window[store].getItem(key)
      if (item) return item
    } catch { /* Storage can be disabled in a private browser. */ }
  }
  return ''
}

function writeStored(key, value) {
  for (const store of ['localStorage', 'sessionStorage']) {
    try {
      window[store].setItem(key, value)
    } catch { /* The live page retains its credentials. */ }
  }
}

function heading(title, small = false) {
  return `<h1 class="pp-heading${small ? ' pp-heading--question' : ''}" tabindex="-1">${escape(title)}</h1>`
}

function feedbackArea() {
  return '<p class="pp-form-error" data-pp-error role="alert" hidden></p>'
}

function portraitPicker(label, initialAvatar) {
  return `<fieldset class="pp-portraits"><legend class="pp-label">${label}</legend>
    <div class="pp-portraits-grid">${ANIMALS.map((name, i) => `<label class="pp-portrait" title="${escape(name)}">
      <input type="radio" name="avatar" value="${i}" aria-label="${escape(name)}" ${i === initialAvatar ? 'checked' : ''}>
      ${avatar(i)}<span class="pp-check">${icon('check')}</span><span class="pp-taken" aria-hidden="true">Занят</span>
    </label>`).join('')}</div>
    <p class="pp-picker-status" role="status" hidden></p></fieldset>`
}

function joinView(state) {
  const firstFree = ANIMALS.findIndex((_, i) => !state.occupiedAvatars.includes(i))
  return `<div class="pp-join">
    ${heading('Он правда это промптил?')}
    <form data-pp-join>
      <label class="pp-label" for="pp-name">Как тебя зовут?</label>
      <input class="pp-input" type="text" id="pp-name" name="name" autocomplete="nickname" autocapitalize="words" maxlength="32" required enterkeyhint="done">
      ${portraitPicker('Выбери свой портрет', firstFree)}
      ${feedbackArea()}
      <button class="pp-action" type="submit">Войти в игру ${icon('arrow')}</button>
    </form>
  </div>`
}

function meter(state) {
  return `<div class="pp-meter">
    <span>${icon('group')}<span data-pp-count></span></span>
    ${state.deadline && state.question?.round !== 4 && state.phase === 'vote'
      ? `<span class="pp-time" data-pp-timer>${icon('clock')}<b></b></span>` : ''}
  </div>`
}

function whenAnswering(state, showMeter = true) {
  const q = state.question
  if (state.me.answered) {
    return `${heading('Ответ принят!')}<p class="pp-answer-slip">${escape(personalAnswer(state))}</p>
      ${meter(state)}`
  }
  const fields = q.round === 4
    ? `<form data-pp-bonus><label for="pp-filling" class="pp-label">Твоя начинка</label>
      <input id="pp-filling" name="text" class="pp-input" maxlength="120" autocomplete="off" required enterkeyhint="send">
      ${feedbackArea()}<button class="pp-action" type="submit">Отправить версию ${icon('arrow')}</button></form>`
    : `<div class="pp-options">${q.options.map((option, i) =>
      `<button class="pp-option" data-pp-choice="${i}"><span class="pp-letter">${LETTERS[i] || (i + 1)}</span><span>${escape(option)}</span></button>`
    ).join('')}</div>${feedbackArea()}`
  return `${heading(q.title, true)}${showMeter ? meter(state) : ''}${fields}`
}

function personalAnswer(state) {
  return state.me.text || state.question?.options?.[state.me.choice] || 'Ответ отправлен'
}

function lobbyView(state) {
  return `<div class="pp-lobby-ticket"><div class="pp-lobby-photo">${avatar(state.me.avatar)}</div>
    ${heading('Ты в игре!')}</div>
    <p class="pp-ready-total">${icon('group')} В игре <strong data-pp-players></strong></p>`
}

function revealView(state, { photoAnswer = false } = {}) {
  const q = currentQuestion(state.question)
  const points = Number(state.me.points) || 0
  const outcome = !state.me.answered ? 'skip' : points > 0 ? 'win' : 'lose'
  const verdict = verdicts[outcome]
  const banner = `<div class="pp-result pp-result--${outcome}">
    <span class="pp-result-mark">${icon(verdict.icon)}</span>
    <div>${heading(verdict.title)}
      <p class="pp-points">${points > 0 ? '+' : ''}${number(points)} <span>${pointForms[plurals.select(points)] || 'очков'}</span></p>
    </div></div>`
  const answer = q.answerText || q.options?.[q.correct] || ''
  const imagePath = photo(q.image)
  if (imagePath && (photoAnswer || (q.round === 1 && !q.context))) {
    return `${banner}${photoAnswer ? '<p class="pp-photo-label">Правильный ответ</p>' : ''}<h2 class="pp-photo-answer">${escape(answer)}</h2>
      <figure class="pp-media pp-cat-photo"><img src="${escape(imagePath)}" alt="${escape(q.imageAlt || 'Изображение из чата')}"></figure>`
  }
  const own = state.me.answered ? personalAnswer(state) : ''
  const showOwn = outcome === 'lose' || (q.round === 4 && own && own.toLocaleLowerCase('ru') !== answer.toLocaleLowerCase('ru'))
  return `${banner}
    <dl class="pp-answer-data">
      ${showOwn ? `<div><dt>Твой ответ</dt><dd>${escape(own)}</dd></div>` : ''}
      <div><dt>Правильный ответ</dt><dd>${escape(answer)}</dd></div>
    </dl>
    ${q.context ? `<p class="pp-context">${escape(q.context)}</p>` : ''}
    ${clipMarkup(q.video, escape)}
    ${imagePath ? `<figure class="pp-media"><img src="${escape(imagePath)}" alt="${escape(q.imageAlt || q.imageCaption || 'Иллюстрация к вопросу')}">${q.imageCaption ? `<figcaption>${escape(q.imageCaption)}</figcaption>` : ''}</figure>` : ''}`
}

function podium(state) {
  return `${heading(state.phase === 'final' ? 'Победители шоу' : 'Тройка лидеров')}
    <ol class="pp-leaders">${(state.leaders || []).slice(0, 3).map((p, i) =>
      `<li><span class="pp-place">${i + 1}</span>${avatar(p.avatar)}<span class="pp-leader-name">${escape(p.name)}</span><b>${number(p.score)}</b></li>`
    ).join('')}</ol>${(state.tieNotes || []).map(note => `<p class="pp-aside">${escape(note)}</p>`).join('')}<p class="pp-aside">${state.phase === 'final' ? 'Твой итог' : 'Твой счёт'} · <b>${number(state.me.total)} очков</b></p>`
}

function stageView(state) {
  if (!state.me) {
    return state.phase === 'lobby' ? joinView(state) :
      `${heading(state.phase === 'final' ? 'Игра завершена' : 'Игра уже началась')}
      <p class="pp-aside">Если ты уже играешь, открой ссылку в том браузере, где вводил имя. Новые игроки смогут войти в следующей игре.</p>`
  }
  switch (state.phase) {
    case 'lobby': return lobbyView(state)
    case 'read': return `${heading(state.question.title, true)}<div class="pp-read-note">
      <span class="pp-read-icon">${icon('clock')}</span><p>${state.question.round === 4
        ? 'За верную начинку — 2 000 очков. Без таймера.'
        : 'Варианты появятся по сигналу ведущего.'}</p></div>`
    case 'vote': return whenAnswering(state)
    case 'closed': return `${heading('Голосование закрыто')}
      ${state.me.answered ? `<p class="pp-note">Твой ответ</p><p class="pp-answer-slip">${escape(personalAnswer(state))}</p>` : ''}
      ${meter(state)}`
    case 'entries': return state.entry
      ? `${heading('Что в пироге?')}<blockquote class="pp-answer-slip">«${escape(state.entry.text)}»</blockquote>
        <p class="pp-entry-author">${avatar(state.entry.avatar)}${escape(state.entry.name)}</p>`
      : heading('Версии гостей')
    case 'reveal': return revealView(state)
    case 'ranking':
    case 'final': return podium(state)
    default: return heading('Ждём ведущего')
  }
}

function progress(state) {
  if (state.phase === 'final') return ''
  const q = state.question
  if (!q) return ''
  if (q.round === 4) return 'Финал · Двойные очки'
  if (state.phase === 'ranking') return `Итоги раунда ${q.round}`
  return `Раунд ${q.round} · Вопрос ${state.roundPosition} из ${state.roundSize}`
}

export function initPlayer(root) {
  document.title = 'Пульт игрока · Он правда это промптил?'
  root.classList.add('pp-root')
  root.innerHTML = `<div class="pp-shell"><header class="pp-header" hidden>
      <span class="pp-symbol">${icon('ticket')}</span>
      <span data-pp-progress></span>
      <button type="button" class="pp-profile-toggle" data-pp-person aria-controls="pp-picker" aria-expanded="false" hidden>
        <img class="pp-avatar" alt=""><span></span>${icon('pencil')}</button></header>
    <div id="pp-picker" class="pp-picker" hidden>
      ${portraitPicker('Сменить портрет')}
      <p class="pp-form-error" data-pp-avatar-error role="alert" hidden></p>
      <button class="pp-cancel" data-pp-close type="button">Закрыть</button>
    </div>
    <p class="pp-connection" data-pp-network role="status" hidden></p>
    <section class="pp-stage" data-pp-stage>${heading('Подключаемся…')}</section></div>`
  const stage = root.querySelector('[data-pp-stage]')
  const network = root.querySelector('[data-pp-network]')
  const toggle = root.querySelector('[data-pp-person]')
  const picker = root.querySelector('#pp-picker')
  let changingAvatar = false
  let token = readStored(TOKEN_KEY)
  let joinIdentity = null
  let pendingJoin = null
  try { pendingJoin = JSON.parse(readStored(JOIN_KEY) || 'null') } catch { /* A new join is always available. */ }

  function rememberJoin(data) {
    pendingJoin = data
    writeStored(JOIN_KEY, data ? JSON.stringify(data) : '')
  }

  async function joinPlayer(data) {
    try {
      const result = await api('/api/join', data)
      token = result.token
      writeStored(TOKEN_KEY, token)
      rememberJoin(null)
    } catch (error) {
      if (error.status >= 400 && error.status < 500) rememberJoin(null)
      throw error
    }
  }

  function clientId(gameId) {
    if (joinIdentity?.gameId !== gameId) {
      const key = TOKEN_KEY + '.join.' + gameId
      const id = readStored(key) || Array.from(crypto.getRandomValues(new Uint8Array(16)),
        value => value.toString(16).padStart(2, '0')).join('')
      joinIdentity = {gameId, id}
      writeStored(key, id)
    }
    return joinIdentity.id
  }
  let current = null
  let screenKey = ''
  let busy = false
  let fetching = false
  let wantsRefresh = false
  let pollId
  let clockOffset = 0
  let failedReads = 0

  async function api(path, body) {
    const headers = { Accept: 'application/json' }
    if (token) headers.Authorization = 'Bearer ' + token
    if (body) headers['Content-Type'] = 'application/json'
    const controller = new AbortController()
    // A full room can send all 15 answers together. Keep the write alive
    // while the server serializes them; the score uses their arrival times.
    const timeoutMs = body && location.protocol === 'https:' ? 25000 : 5000
    const timeout = window.setTimeout(() => controller.abort(), timeoutMs)
    try {
      const response = await fetch(path, {
        headers, signal: controller.signal, cache: 'no-store',
        method: body ? 'POST' : 'GET', body: body ? JSON.stringify(body) : undefined,
      })
      const payload = await response.json()
      if (!response.ok) {
        const error = new Error(payload.error || payload.message || 'Не удалось отправить. Попробуй ещё раз.')
        error.status = response.status
        throw error
      }
      return payload
    } catch (error) {
      if (error instanceof TypeError || error.name === 'AbortError') {
        throw new Error('Нет связи с игрой. Проверь подключение и попробуй ещё раз.')
      }
      throw error
    } finally {
      window.clearTimeout(timeout)
    }
  }

  function updateClock() {
    const timer = stage.querySelector('[data-pp-timer]')
    if (!timer || !current?.deadline) return
    const seconds = Math.max(0, Math.ceil((current.deadline - Date.now() - clockOffset) / 1000))
    timer.querySelector('b').textContent = seconds + ' с'
    timer.classList.toggle('pp-time--last', seconds <= 5)
    if (seconds === 0) stage.querySelectorAll('[data-pp-choice]').forEach(button => { button.disabled = true })
  }

  function setPickerOpen(open, focus = false) {
    picker.hidden = !open
    toggle.setAttribute('aria-expanded', String(open))
    if (open) {
      const message = picker.querySelector('[data-pp-avatar-error]')
      message.hidden = true
      message.textContent = ''
      syncPortraits()
      if (focus) picker.querySelector('input:checked')?.focus({preventScroll: true})
    } else if (focus) toggle.focus({preventScroll: true})
  }

  function syncPortraits() {
    if (!current) return
    const {me, occupiedAvatars} = current
    toggle.hidden = !me
    if (me) {
      const src = '/media/avatar-' + me.avatar + '.webp'
      for (const img of [toggle.querySelector('img'), stage.querySelector('.pp-lobby-photo img')]) {
        if (img && img.getAttribute('src') !== src) img.src = src
      }
      toggle.querySelector('span').textContent = me.name
      toggle.setAttribute('aria-label', 'Сменить портрет. Текущий портрет — ' + avatarName(me.avatar))
      toggle.title = 'Сменить портрет'
    } else if (!picker.hidden) setPickerOpen(false)

    const form = me ? picker : stage.querySelector('[data-pp-join]')
    if (!form || form.hidden) return
    const status = form.querySelector('.pp-picker-status')
    const radios = [...form.querySelectorAll('input[name="avatar"]')]
    let available = 0
    let lostChoice = false
    for (const radio of radios) {
      const id = Number(radio.value)
      const taken = occupiedAvatars.includes(id) && id !== me?.avatar
      if (!taken) available++
      const label = radio.closest('label')
      label.classList.toggle('pp-portrait--taken', taken)
      label.title = avatarName(id) + (taken ? ' — занят' : '')
      radio.setAttribute('aria-label', label.title)
      radio.disabled = taken || (me ? changingAvatar : busy)
      if (me) radio.checked = id === me.avatar
      else if (taken && radio.checked) { radio.checked = false; lostChoice = true }
    }
    if (me) return
    const selection = form.querySelector('input[name="avatar"]:checked')
    let notice = ''
    if (!available) notice = 'Все 15 портретов заняты.'
    else if (lostChoice || !selection) notice = 'Выбери свободный портрет.'
    status.hidden = !notice
    if (status.textContent !== notice) status.textContent = notice
    form.querySelector('button[type="submit"]').disabled = busy || !selection
  }

  async function changeAvatar(id) {
    if (changingAvatar || !current?.me || current.me.avatar === id) return
    changingAvatar = true
    const gameId = current.gameId
    const message = picker.querySelector('[data-pp-avatar-error]')
    message.hidden = true
    syncPortraits()
    try {
      await api('/api/avatar', {gameId, avatar: id})
      if (current.gameId === gameId) setPickerOpen(false, true)
    } catch (error) {
      message.textContent = error.message
      message.hidden = false
    } finally {
      changingAvatar = false
      await refresh()
      syncPortraits()
    }
  }

  function render(state) {
    const prevKey = screenKey
    const key = JSON.stringify([state.gameId, state.phase, state.questionIndex, state.me?.id,
      state.me?.answered, state.entryIndex, state.entry?.text, state.entry?.avatar,
      state.leaders?.map(player => player.avatar)])
    current = state
    clockOffset = state.serverNow - Date.now()
    if (key !== screenKey) {
      screenKey = key
      stage.innerHTML = stageView(state)
      stage.dataset.phase = state.phase
      root.querySelector('.pp-header').hidden = !state.me
      root.querySelector('[data-pp-progress]').textContent = state.me ? progress(state) : ''
      // Phase changes never interrupt text entry while that input is still open.
      if (prevKey && picker.hidden) {
        window.scrollTo(0, 0)
        stage.querySelector('h1')?.focus({preventScroll: true})
      }
    }
    syncPortraits()
    const count = stage.querySelector('[data-pp-count]')
    if (count) count.textContent = `Ответили ${state.answeredCount} из ${state.playerCount}`
    const players = stage.querySelector('[data-pp-players]')
    if (players) players.textContent = number(state.playerCount)
    updateClock()
  }

  async function refresh() {
    if (fetching) { wantsRefresh = true; return }
    window.clearTimeout(pollId)
    fetching = true
    const requestToken = token
    try {
      const next = await api('/api/state?role=player')
      if (pendingJoin && pendingJoin.gameId !== next.gameId) rememberJoin(null)
      if (requestToken === token && !next.me && pendingJoin && !busy) {
        // A lost join response can still be recovered after the host starts the show.
        await joinPlayer(pendingJoin)
        wantsRefresh = true
      } else if (requestToken === token) render(next)
      network.hidden = true
      failedReads = 0
    } catch {
      failedReads++
      if (!current || failedReads >= 2) {
        network.hidden = false
        network.textContent = 'Связь прервалась. Проверь подключение — пульт подключится сам.'
      }
    } finally {
      fetching = false
      const delay = wantsRefresh ? 0 : document.hidden ? 5000 : location.protocol === 'https:' ? 1400 : 400
      wantsRefresh = false
      pollId = window.setTimeout(refresh, delay)
    }
  }

  function showError(text) {
    const area = stage.querySelector('[data-pp-error]')
    if (!area) return
    area.hidden = !text
    area.textContent = text
  }

  async function send(kind, body) {
    if (busy || !current) return
    busy = true
    const gameId = current.gameId
    const actionKey = screenKey
    showError('')
    const controls = [...stage.querySelectorAll('button, input')]
    controls.forEach(control => { control.disabled = true })
    stage.setAttribute('aria-busy', 'true')
    try {
      if (kind === 'join') {
        rememberJoin({gameId, clientId: clientId(gameId), ...body})
        await joinPlayer(pendingJoin)
      } else {
        await api('/api/answer', {gameId, questionIndex: current.questionIndex, ...body})
      }
      await refresh()
    } catch (error) {
      if (screenKey === actionKey) showError(error.message)
      await refresh()
    } finally {
      controls.forEach(control => { control.disabled = false })
      stage.removeAttribute('aria-busy')
      busy = false
      syncPortraits()
      updateClock()
    }
  }

  stage.addEventListener('submit', event => {
    event.preventDefault()
    const form = event.target
    const fields = new FormData(form)
    if (form.matches('[data-pp-join]')) {
      const name = String(fields.get('name') || '').trim()
      if (!name) { showError('Введи имя для игры.'); form.elements.name.focus(); return }
      if (!fields.has('avatar')) { showError('Выбери свободный портрет.'); return }
      send('join', {name, avatar: Number(fields.get('avatar'))})
    } else if (form.matches('[data-pp-bonus]')) {
      const answer = String(fields.get('text') || '').trim()
      if (!answer) { showError('Впиши начинку для пирога.'); form.elements.text.focus(); return }
      send('answer', {text: answer})
    }
  })
  stage.addEventListener('change', event => {
    if (event.target.matches('input[name="avatar"]')) {
      showError('')
      syncPortraits()
    }
  })
  toggle.addEventListener('click', () => setPickerOpen(picker.hidden, true))
  picker.querySelector('[data-pp-close]').addEventListener('click', () => setPickerOpen(false, true))
  picker.addEventListener('change', event => {
    if (event.target.matches('input[name="avatar"]')) changeAvatar(Number(event.target.value))
  })
  root.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !picker.hidden) setPickerOpen(false, true)
  })
  stage.addEventListener('click', event => {
    const button = event.target.closest('[data-pp-choice]')
    if (button) send('answer', {choice: Number(button.dataset.ppChoice)})
  })
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh() })
  window.addEventListener('online', refresh)
  window.addEventListener('pageshow', refresh)
  window.setInterval(updateClock, 160)
  refresh()
}

// The standalone game uses the same controls and verdicts, without starting live polling.
export { avatar, escape, heading, icon, number, portraitPicker, revealView, whenAnswering, ANIMALS }
