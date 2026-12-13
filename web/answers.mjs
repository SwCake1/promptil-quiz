export function ingredient(text) {
  return text.toLocaleLowerCase('ru').replace(/ё/g, 'е')
    .replace(/^[\s«“„"(]+|[\s».!?,;:”")]+$/gu, '').trim()
    .replace(/^(?:пирог\s+)?со?\s+/u, '').trim();
}
