import test from 'node:test';
import assert from 'node:assert/strict';
import { demoPage } from '../game/demo-page.mjs';
import { loadDeck } from '../game/deck.mjs';
import { afterReveal, points, roundStats, totals, validProgress } from '../web/solo.mjs';

const deck = loadDeck();
const answers = deck.map(q => q.round === 4 ? 'пирог с вермишелью!' : q.correct);

test('Демо использует полную колоду, не публикует поля ведущего и экранирует разметку', () => {
  const html = demoPage([{...deck[0], title: '</script>', sourceUrl: 'private-link'}, ...deck.slice(1)]);
  assert.doesNotMatch(html, /sourceUrl|private-link|sourceId|chatgpt\.com\/c\//);
  const parsed = JSON.parse(html.match(/id="questions">([\s\S]+?)<\/script>/)[1]);
  assert.equal(parsed.length, 20);
  assert.equal(parsed[0].title, '</script>');
  assert.deepEqual(parsed.map(q => q.options), deck.map(q => q.options));
});

test('Личный результат без времени, за бонус двойные очки', () => {
  assert.deepEqual(totals(deck, answers), {hits: 20, misses: 0, score: 21000});
  assert.deepEqual(totals(deck, [1 - answers[0], answers[1]]), {hits: 1, misses: 1, score: 1000});
  assert.equal(points(deck.at(-1), 'С вермишелю'), 2000);
  assert.equal(points(deck.at(-1), 'макароны'), 0);
});

test('Возобновление демо на вопросе, показе ответа или в финале', () => {
  const valid = (phase, values) => validProgress(deck, {name:'Саша', avatar: 14, answers: values, phase}, 15);
  assert.ok(valid('vote', []));
  assert.ok(valid('reveal', answers));
  assert.ok(valid('final', answers));
  assert.ok(!valid('vote', answers));
  assert.ok(!valid('final', []));
  assert.ok(!valid('reveal', []));
  assert.ok(!valid('vote', [99]));
});

test('Итоги после 8 и 15 вопросов, бонус сразу после 19, затем финал', () => {
  const transitions = deck.map((_, i) => afterReveal(deck, i + 1));
  assert.deepEqual(transitions.flatMap((phase, i) => phase === 'vote' ? [] : [[i + 1, phase]]),
    [[8, 'summary'], [15, 'summary'], [19, 'brief'], [20, 'final']]);
  const second = answers.slice(0, 15);
  second[8] = (second[8] + 1) % 4;
  assert.deepEqual(roundStats(deck, second), {hits: 6, misses: 1, score: 6000});
  assert.equal(totals(deck, second).score, 14000);
});

test('Заставки и промежуточные итоги восстанавливаются только на границах этапов', () => {
  for (const phase of ['brief', 'summary']) {
    const valid = phase === 'brief' ? [0, 8, 15, 19] : [8, 15];
    for (let n = 0; n <= deck.length; n++) {
      assert.equal(validProgress(deck, {name:'Лиза', avatar: 0, answers: answers.slice(0, n), phase}, 15),
        valid.includes(n));
    }
  }
});
