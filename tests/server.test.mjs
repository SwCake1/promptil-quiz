import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createGame } from '../server.mjs';
import { loadDeck } from '../game/deck.mjs';

const deck = [1, 2, 3, 4].flatMap((round, i) => Array.from({ length: [7, 7, 5, 1][i] }, () => ({
  round, title: 'Вопрос', answerText: 'Решение', options: round === 4 ? [] : ['А', 'Б'],
  correct: 1, context: 'Из чата', sourceUrl: 'https://example.org/thread',
  accepted: ['вермишель', 'вермишелью', 'вермишелю'],
})));

function fixture(t, questions = deck) {
  const tmp = mkdtempSync(join(tmpdir(), 'promptil-game-'));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  let time = 1_000;
  const params = { deck: questions, stateFile: join(tmp, 'state.json'), clock: () => time };
  let game = createGame(params);
  const state = (role = 'screen', token = null) => game.state(role, token, 'http://192.168.1.9:8794/play');
  const next = () => game.host({ ...controls(), action: 'next' });
  const controls = () => {
    const {gameId, revision} = state();
    return {gameId, revision};
  };
  const enter = (name, clientId, avatar = state().playerCount) =>
    game.join({ gameId: state().gameId, name, avatar, clientId }).token;
  const answer = (token, response = {}) => {
    const { gameId, questionIndex } = state();
    return game.answer({ gameId, questionIndex, ...response }, token);
  };
  return { state, next, enter, answer, controls, get game() { return game; },
    restart: () => { game = createGame(params); }, wait: (ms) => { time += ms; } };
}

test('20 вопросов, три показа рейтинга, очки по скорости и удержание каждого раскрытия', t => {
  const f = fixture(t);
  const tokens = ['А', 'Б', 'В', 'Г'].map(name => f.enter(name));
  const screen = () => f.state();
  const person = i => f.state('player', tokens[i]).me;
  assert.equal(screen().players.length, 4);
  assert.ok(screen().players.every(p => !('token' in p)));
  f.next();
  let totalForWinner = 0;
  for (let i = 0; i < 20; i++) {
    assert.equal(screen().questionIndex, i);
    assert.equal(screen().phase, 'read');
    assert.equal(screen().question.options, undefined);
    assert.equal(screen().question.correct, undefined);
    assert.deepEqual(screen().leaders, []);
    const revision = screen().revision;
    f.next();
    assert.equal(screen().phase, 'vote');
    assert.equal(screen().revision, revision + 1);
    if (i === 19) {
      assert.equal(screen().deadline, null);
      f.wait(100_000);
      assert.equal(screen().phase, 'vote');
    } else {
      assert.equal(screen().deadline - screen().serverNow, 20_000);
    }
    for (const [p, token] of tokens.entries()) {
      const text = ['Пирог с вермишелью!', 'макарошки', 'не с вермишелью', 'с вермишелью и сыром'][p];
      f.answer(token, i === 19 ? {text} : {choice: p < 2 ? 1 : 0});
      assert.equal(screen().answeredCount, p+1);
      assert.equal(person(p).points, null);
      if (p === 0) assert.throws(() => f.answer(token, {choice: 0}), /уже принят/);
      f.wait(1_000);
    }
    assert.equal(screen().phase, 'closed');
    assert.equal(person(0).total, totalForWinner);
    f.wait(30_000);
    assert.equal(screen().phase, 'closed');
    if (i === 19) {
      f.next();
      assert.equal(screen().phase, 'entries');
      assert.equal(screen().entry.text, 'Пирог с вермишелью!');
      assert.deepEqual(screen().entries, []);
      assert.ok(!('accepted' in screen().entry));
      assert.equal(screen().question.answerText, undefined);
      const hostEntries = f.state('host').entries;
      assert.deepEqual(hostEntries.map(e => e.accepted), [true,false,false,false]);
      f.game.host({ ...f.controls(), action: 'judge', playerId: hostEntries[0].id, accepted: false });
      f.restart();
      assert.equal(f.state('host').entries[0].accepted, false);
      f.game.host({ ...f.controls(), action: 'judge', playerId: hostEntries[0].id, accepted: true });
      for (let j = 1; j < 4; j++) { f.next(); assert.equal(screen().entryIndex, j); }
    }
    const stale = f.controls();
    f.next();
    assert.equal(screen().phase, 'reveal');
    assert.equal(screen().question.answerText, 'Решение');
    assert.equal(screen().question.sourceUrl, undefined);
    const points = i === 19 ? 2000 : 1000;
    totalForWinner += points;
    assert.equal(person(0).points, points);
    assert.equal(person(0).total, totalForWinner);
    assert.equal(person(1).points, i === 19 ? 0 : 990);
    assert.throws(() => f.game.host({ ...stale, action: 'next' }), /уже изменился/);
    f.next();
    if ([6,13].includes(i)) {
      assert.equal(screen().phase, 'ranking');
      assert.equal(screen().leaders.length, 3);
      f.next();
    }
  }
  assert.equal(screen().phase, 'final');
  assert.equal(screen().leaders.length, 3);
  assert.equal(screen().leaders[0].score, 21_000);
  f.restart();
  assert.equal(person(0).total, 21_000);
  assert.throws(() => f.next(), /окончена/);
});

test('перезапуск закрывает просроченный вопрос, пропуски и сброс матча', t => {
  const f = fixture(t);
  const id = f.state().gameId;
  const clientId = 'random-client-identifier-000001';
  const token = f.enter('Ведущий кот', clientId);
  assert.equal(token, f.enter('Ведущий кот', clientId));
  const second = f.enter('Енот');
  assert.throws(() => f.enter('енот'), /уже в игре/);
  f.next(); f.next();
  assert.throws(() => f.enter('Опоздал'), /началась/);
  f.answer(token, { choice: 1 });
  const oldControls = f.controls();
  f.wait(20_000); f.restart();
  assert.throws(() => f.game.answer({ gameId:id, questionIndex:0, choice:1 }, second), /закрыт/);
  assert.equal(f.state().phase, 'closed');
  assert.throws(() => f.game.host({ ...oldControls, action:'next' }), /уже изменился/);
  f.next();
  assert.equal(f.state('player', second).me.points, 0);
  assert.equal(f.state('player', token).me.points, 1000);
  f.game.host({ ...f.controls(), action: 'reset' });
  assert.notEqual(f.state().gameId, id);
  assert.equal(f.state().phase, 'lobby');
  assert.equal(f.state('player', token).me, null);
  assert.throws(() => f.game.answer({ gameId:id, questionIndex:0, choice:1 }, token), /другая игра/);
});

test('ручное закрытие бонуса с пропусками, опечатки в оригинале и варианты вермишели', t => {
  const f = fixture(t, [deck.at(-1)]);
  const guesses = ['с ВЕРМИШЕЛЬЮ.', 'вермишелю', 'вермишель', 'пирог с вермишелью', 'макароны', 'вермишель или сыр', 'не вермишель'];
  const tokens = guesses.map((_,i) => f.enter('Гость '+i));
  f.enter('Отошёл');
  f.next(); f.next();
  guesses.forEach((text, i) => f.answer(tokens[i], {text}));
  f.next();
  assert.equal(f.state().phase, 'closed');
  const flags = f.state('host').entries.map(e => e.accepted);
  assert.deepEqual(flags, [true, true, true, true, false, false, false]);
  assert.equal(f.state().entry, null);
});

test('15 уникальных портретов, одновременный выбор, смена и возврат в лобби', async t => {
  const f = fixture(t);
  const gameId = f.state().gameId;
  const clientId = 'random-client-identifier-000002';
  const token = f.enter('Енот', clientId, 14);
  await Promise.all([
    Promise.resolve().then(() => f.enter('Мышь', undefined, 2)),
    Promise.resolve().then(() => assert.throws(() => f.enter('Кошка', undefined, 2), /уже занят/)),
  ]);
  const occupied = f.state().occupiedAvatars;
  assert.deepEqual(occupied, [14,2]);
  assert.equal(f.enter('Енот', clientId, 14), token);
  assert.throws(() => f.game.avatar({gameId, avatar:2}, token), /уже занят/);
  assert.throws(() => f.game.avatar({gameId, avatar:1}, 'unknown'), /войдите/);
  const revision = f.state().revision;
  f.game.avatar({gameId, avatar:12}, token);
  f.game.avatar({gameId, avatar:12}, token);
  assert.deepEqual(f.state().occupiedAvatars, [12,2]);
  assert.equal(f.state().revision, revision);
  f.enter('Лис', undefined, 14);
  f.restart();
  assert.equal(f.enter('Енот', clientId, 14), token);
  assert.equal(f.state('player', token).me.avatar, 12);
  for (let i = 0; i < 15; i++) {
    if (![12,2,14].includes(i)) f.enter('Гость ' + i, undefined, i);
  }
  assert.throws(() => f.enter('Шестнадцатый', undefined, 14), /заполнено/);
  assert.equal(f.enter('Енот', clientId, 14), token);
});

test('смена портрета в голосовании, версиях гостей и финальной тройке сохраняет очки и ревизию', t => {
  const f = fixture(t, [deck.at(-1)]);
  const token = f.enter('Сова', undefined, 8);
  const gameId = f.state().gameId;
  f.next(); f.next();
  f.game.avatar({gameId, avatar:6}, token);
  f.answer(token, {text:'с вермишелью'});
  f.next();
  const revision = f.state().revision;
  f.game.avatar({gameId, avatar:9}, token);
  assert.equal(f.state().revision, revision);
  assert.equal(f.state().entry.avatar, 9);
  assert.equal(f.state('host').entries[0].avatar, 9);
  f.next(); f.next();
  f.game.avatar({gameId, avatar:13},token);
  assert.equal(f.state().leaders[0].avatar,13);
  assert.equal(f.state().leaders[0].score,2000);
});

test('при равном счёте тройка объясняет решающий критерий каждой соседней пары', t => {
  const f = fixture(t, [deck[0], deck[14], deck[19]]);
  const names = ['Мышь', 'Кот', 'Лось', 'Кит'];
  const players = names.map(name => f.enter(name));
  assert.deepEqual(f.state().tieNotes, []);
  function ordinaryQuestion() {
    f.next(); f.next();
    f.answer(players[1], {choice:1});
    f.wait(1);
    f.answer(players[0], {choice:1}); // Счёт округлён, но суммарное время отличается.
    f.answer(players[2], {choice:0});
    f.answer(players[3], {choice:0});
    f.next();
    assert.deepEqual(f.state().tieNotes, []);
    f.next();
  }
  ordinaryQuestion();
  assert.equal(f.state().phase, 'ranking');
  assert.deepEqual(f.state().tieNotes, ['«Кот» выше «Мышь» по меньшему суммарному времени верных ответов с таймером.']);
  ordinaryQuestion();
  assert.equal(f.state().phase, 'read');
  f.next();
  players.forEach((token, i) => f.answer(token, {text: i >= 2 ? 'вермишель' : 'сыр'}));
  f.next();
  for (let i = 0; i < 4; i++) f.next();
  f.next();
  assert.equal(f.state().phase, 'final');
  assert.deepEqual(f.state().leaders.map(p => [p.name, p.score]), [['Кот',2000],['Мышь',2000],['Лось',2000]]);
  assert.deepEqual(f.state().tieNotes, [
    '«Кот» выше «Мышь» по меньшему суммарному времени верных ответов с таймером.',
    '«Мышь» выше «Лось» по числу верных ответов (2 против 1).',
  ]);
});

test('при полной ничьей объясняется порядок входа только среди трёх лидеров', t => {
  const f = fixture(t, [deck[0]]);
  for (const name of ['Мышь','Кот','Лось','Кит']) f.enter(name);
  f.next(); f.next(); f.next(); f.next(); f.next();
  assert.deepEqual(f.state().tieNotes, [
    '«Мышь» выше «Кот» по порядку входа в игру.',
    '«Кот» выше «Лось» по порядку входа в игру.',
  ]);
});

test('репетиция показывает по два вопроса, бонус и рейтинги на границах коротких раундов', t => {
  assert.equal(loadDeck('full').length, 20);
  const cards = loadDeck('rehearsal');
  assert.deepEqual(cards.map(q => q.round), [1, 1, 2, 2, 3, 3, 4]);
  const f = fixture(t, cards);
  const player = f.enter('Репетиция');
  assert.equal(f.state().questionCount, 7);
  f.next();
  for (const [i, card] of cards.entries()) {
    const state = f.state();
    assert.equal(state.phase, 'read');
    assert.equal(state.roundPosition, i % 2 + 1);
    assert.equal(state.roundSize, card.round === 4 ? 1 : 2);
    f.next();
    f.answer(player, card.round === 4 ? { text: 'вермишелью' } : { choice: card.correct });
    f.next();
    if (card.round === 4) f.next();
    assert.equal(f.state().phase, 'reveal');
    f.next();
    if (i === 1 || i === 3) {
      assert.equal(f.state().phase, 'ranking');
      f.next();
    }
  }
  assert.equal(f.state().phase, 'final');
  assert.equal(f.state().leaders[0].score, 8000);
});
