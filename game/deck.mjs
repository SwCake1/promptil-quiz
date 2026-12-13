import { readFileSync } from 'node:fs';

export function loadDeck(mode = 'full') {
  const deck = JSON.parse(readFileSync(new URL('./questions.json', import.meta.url), 'utf8'));
  if (mode === 'full') return deck;
  if (mode !== 'rehearsal') throw new Error('Неизвестный режим квиза: ' + mode);
  const numbers = [1, 8, 9, 14, 17, 19, 20];
  return numbers.map(number => deck[number - 1]);
}
