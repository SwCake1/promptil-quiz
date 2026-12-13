import { avatar, escape, heading, icon, number, portraitPicker, revealView, whenAnswering, ANIMALS } from './player.js';
import { afterReveal, points, roundStats, totals, validProgress } from './solo.mjs';

const root = document.querySelector('#app');
const deck = JSON.parse(document.querySelector('#questions').textContent);
const key = 'promptil.solo.v1';
const rounds = [null, {
  title: 'Было или не было?',
  rules: 'Перед тобой запрос к ChatGPT. Если думаешь, что Влад правда его отправил, жми «Было». Если мы его придумали — «Не было».',
  portraits: [1, 3],
}, {
  title: 'Какой промпт Влада?',
  rules: 'Теперь у тебя четыре варианта на одну тему. Только один запрос есть в истории Влада. Выбери его.',
  portraits: [8, 11],
}, {
  title: 'Что ответил ChatGPT?',
  rules: 'Все запросы в этом раунде настоящие. Прочитай, что спросил Влад, и угадай, какой ответ дал ChatGPT.',
  portraits: [2, 9],
}, {
  title: 'С чем был пирог?',
  rules: 'Помнишь кота из первого вопроса? Впиши начинку его пирога по памяти. Вариантов ответа не будет.',
  portraits: [6, 0],
}];

function brief(round) {
  const {title, rules, portraits} = rounds[round];
  const size = deck.filter(q => q.round === round).length;
  const noun = {one: 'вопрос', few: 'вопроса', many: 'вопросов'}[new Intl.PluralRules('ru').select(size)];
  const bonus = round === 4;
  return `<section class="solo-brief">
    <div class="question-board r${round} solo-cover">
      <div class="solo-kicker">${bonus ? 'Бонус' : 'Раунд ' + round + ' из 3'}</div>
      ${heading(title)}
      <div class="solo-stakes">${size} ${noun}<br>${bonus ? 'за 2 000 очков' : 'по 1 000 очков'}</div>
      <div class="photo-array" aria-hidden="true">
        <div class="photo photo-back">${avatar(portraits[0])}</div>
        <div class="photo photo-front">${avatar(portraits[1])}</div>
      </div>
    </div>
    <p>${rules}</p>
    <form data-begin>${action(bonus ? 'Открыть бонус' : 'Начать раунд ' + round)}</form>
  </section>`;
}

function counts({hits, misses}) {
  return `<dl class="solo-counts">
    <div><dt>${icon('check')} Верно</dt><dd>${hits}</dd></div>
    <div><dt>${icon('cross')} Неверно</dt><dd>${misses}</dd></div>
  </dl>`;
}

function summary(stats) {
  const round = deck[game.answers.length - 1].round;
  const earned = roundStats(deck, game.answers);
  return `<section class="solo-summary">
    <div class="standings">
      ${heading('Итоги раунда ' + round)}
      <div class="pp-lobby-photo">${avatar(game.avatar)}</div>
      <div class="solo-name">${escape(game.name)}</div>
      <strong>+${number(earned.score)} очков</strong>
      <p>Всего в игре — ${number(stats.score)} очков</p>
    </div>
    ${counts(earned)}
    <form data-continue>${action('К раунду ' + (round + 1))}</form>
  </section>`;
}
let game;

try {
  const saved = JSON.parse(localStorage.getItem(key));
  if (validProgress(deck, saved, ANIMALS.length)) game = saved;
} catch { /* In-app browsers can disable storage. Gameplay stays in memory. */ }

function save() {
  try {
    if (game) localStorage.setItem(key, JSON.stringify(game));
    else localStorage.removeItem(key);
  } catch { /* Continue without saving. */ }
}

function action(label) {
  return `<button class="pp-action" type="submit">${label} ${icon('arrow')}</button>`;
}

function intro() {
  return `<section class="solo-intro">
    <div class="solo-poster">
      <h1 tabindex="-1">Он правда<br>это промптил?</h1>
      <span>${deck.length} вопросов · 18+</span>
      <div class="solo-photo">${avatar(0)}</div>
    </div>
    <p>Влад собрал свои самые странные запросы к ChatGPT и добавил выдуманные. Впереди три раунда и бонус. Угадаешь, где правда?</p>
    <form data-start>
      <label for="name" class="pp-label">Как тебя зовут?</label>
      <input id="name" name="name" class="pp-input" placeholder="Имя или ник" autocomplete="nickname" maxlength="32" required>
      ${portraitPicker('Выбери свой портрет', 0)}
      ${action('Начать квиз')}
    </form></section>`;
}

function profile() {
  return `<span class="solo-person">${avatar(game.avatar)}<b>${escape(game.name)}</b></span>`;
}

function result({hits, misses, score}) {
  const max = deck.reduce((sum, q) => sum + (q.round === 4 ? 2000 : 1000), 0);
  return `<section class="solo-final">
    <div class="pp-lobby-ticket">
      <div class="pp-lobby-photo">${avatar(game.avatar)}</div>
      <div class="solo-name">${escape(game.name)}</div>
      ${heading(number(score) + ' очков')}
      <p>из ${number(max)} возможных</p>
    </div>
    ${counts({hits, misses})}
    <form data-restart>${action('Сыграть ещё раз')}</form>
  </section>`;
}

function play() {
  const stats = totals(deck, game.answers);
  if (game.phase === 'final') return result(stats);
  if (game.phase === 'brief') return brief(deck[game.answers.length].round);
  if (game.phase === 'summary') return summary(stats);
  const reveal = game.phase === 'reveal';
  const i = game.answers.length - Number(reveal);
  const question = deck[i];
  const answer = game.answers[i];
  const me = { answered: reveal, points: reveal ? points(question, answer) : 0,
    ...(question.round === 4 ? { text: answer } : { choice: answer }) };
  const round = question.round;
  const start = deck.findIndex(q => q.round === round);
  const questions = deck.filter(q => q.round === round);
  const nextLabel = reveal && {
    vote: 'Следующий вопрос', summary: 'Итоги раунда', brief: 'К бонусу', final: 'Мой результат',
  }[afterReveal(deck, game.answers.length)];
  const bonusPhoto = round === 4 && Boolean(question.image);
  const shown = bonusPhoto && question.answerText === 'С вермишелю'
    ? { ...question, answerText: 'С вермишелью!' } : question;
  const body = reveal
    ? `${revealView({ question: shown, me }, { photoAnswer: bonusPhoto })}
       ${!bonusPhoto && question.quip ? `<p class="solo-quip">${escape(question.quip)}</p>` : ''}
       <form data-next>${action(nextLabel)}</form>`
    : whenAnswering({ question, me }, false);
  return `<header class="solo-top">${profile()}<strong>${number(stats.score)} очков</strong></header>
    <div class="solo-progress" aria-hidden="true">${questions.map((q, offset) => {
      const j = start + offset;
      return `<i class="${j < game.answers.length ? (points(q, game.answers[j]) ? 'hit' : 'miss') : j === i ? 'current' : ''}"></i>`; }).join('')}</div>
    <section class="pp-stage solo-round-${round}">
      <div class="solo-position"><strong>${round === 4 ? 'Бонус · двойные очки' : 'Раунд ' + round}</strong><span>${round === 4 ? 'Финал' : 'Вопрос ' + (i - start + 1) + ' из ' + questions.length}</span></div>
      ${body}
    </section>`;
}

function render(focus = true) {
  root.innerHTML = `<div class="pp-shell">${game ? play() : intro()}</div>`;
  if (focus) {
    window.scrollTo(0, 0);
    root.querySelector('h1')?.focus({preventScroll: true});
  }
}

function respond(answer) {
  if (game?.phase !== 'vote') return;
  game.answers.push(answer);
  game.phase = 'reveal';
  save();
  render();
}

root.addEventListener('click', event => {
  const choice = event.target.closest('[data-pp-choice]');
  if (choice) respond(Number(choice.dataset.ppChoice));
});

root.addEventListener('input', event => event.target.setCustomValidity?.(''));
root.addEventListener('submit', event => {
  event.preventDefault();
  const form = event.target;
  const input = form.querySelector('input:not([type=radio])');
  if (input && !input.value.trim()) {
    input.setCustomValidity(input.name === 'name' ? 'Введи имя или ник.' : 'Впиши свой ответ.');
    input.reportValidity();
    return;
  }
  if (form.matches('[data-start]')) {
    game = { name: input.value.trim(), avatar: Number(form.elements.avatar.value), answers: [], phase: 'brief' };
  } else if (form.matches('[data-begin]') && game.phase === 'brief') {
    game.phase = 'vote';
  } else if (form.matches('[data-continue]') && game.phase === 'summary') {
    game.phase = 'brief';
  } else if (form.matches('[data-pp-bonus]')) {
    return respond(input.value.trim());
  } else if (form.matches('[data-next]') && game.phase === 'reveal') {
    game.phase = afterReveal(deck, game.answers.length);
  } else if (form.matches('[data-restart]')) {
    game = null;
  } else return;
  save();
  render();
});

render(false);
