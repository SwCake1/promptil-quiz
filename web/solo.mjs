import { ingredient } from './answers.mjs';

export function points(question, answer) {
  const bonus = question.round === 4;
  const correct = bonus
    ? typeof answer === 'string' && question.accepted.some(value => ingredient(value) === ingredient(answer))
    : answer === question.correct;
  return correct ? (bonus ? 2000 : 1000) : 0;
}

export function totals(deck, answers) {
  const scores = answers.map((answer, i) => points(deck[i], answer));
  const hits = scores.filter(Boolean).length;
  return { hits, misses: answers.length - hits, score: scores.reduce((a, b) => a + b, 0) };
}

// The third round leads straight to the bonus, as on the TV screen.
export function afterReveal(deck, count) {
  if (count === deck.length) return 'final';
  if (deck[count].round === deck[count - 1].round) return 'vote';
  return deck[count].round === 4 ? 'brief' : 'summary';
}

export function roundStats(deck, answers) {
  const round = deck[answers.length - 1].round;
  const start = deck.findIndex(q => q.round === round);
  return totals(deck.slice(start), answers.slice(start));
}

export function validProgress(deck, state, animalCount) {
  if (!state || typeof state.name !== 'string' || !state.name.trim() || state.name.length > 32 ||
      !Number.isInteger(state.avatar) || state.avatar < 0 || state.avatar >= animalCount ||
      !Array.isArray(state.answers) || state.answers.length > deck.length ||
      !['brief', 'summary', 'vote', 'reveal', 'final'].includes(state.phase)) return false;
  const n = state.answers.length;
  if (state.phase === 'final' && n !== deck.length) return false;
  if (state.phase === 'vote' && n >= deck.length) return false;
  if (state.phase === 'reveal' && !n) return false;
  if (state.phase === 'brief' && (!deck[n] || deck[n - 1]?.round === deck[n].round)) return false;
  if (state.phase === 'summary' && (!n || afterReveal(deck, n) !== 'summary')) return false;
  return state.answers.every((a, i) => deck[i].round === 4
    ? typeof a === 'string' && a.trim() && a.length <= 120
    : Number.isInteger(a) && a >= 0 && a < deck[i].options.length);
}
