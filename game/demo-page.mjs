import { loadDeck } from './deck.mjs';

// Only fields intended for players may go into the standalone public page.
export function demoPage(deck = loadDeck('full')) {
  const questions = deck.map(({round, title, options, correct, answerText, context, quip,
    image, imageAlt, imageCaption, video, accepted}) => ({
    round, title, options, correct, answerText, context, quip,
    image, imageAlt, imageCaption, video, accepted,
  }));
  const origin = process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? 'https://' + process.env.VERCEL_PROJECT_PRODUCTION_URL : '';
  const description = 'Угадай, что Влад на самом деле спрашивал у ChatGPT. ' + questions.length + ' вопросов, кот и пирог. Играй в своём темпе.';
  return `<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="theme-color" content="#fff8e9">
  <title>Он правда это промптил? — Квиз для одного</title>
  <meta name="description" content="${description}">
  <meta property="og:title" content="Он правда это промптил?">
  <meta property="og:description" content="${description}">
  <meta property="og:type" content="website">
  <meta property="og:image" content="${origin}/media/demo-cover.jpg">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <link rel="icon" href="/icon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/base.css">
  <link rel="stylesheet" href="/player.css">
  <link rel="stylesheet" href="/demo.css">
  <script type="application/json" id="questions">${JSON.stringify(questions).replaceAll('<', '\\u003c')}</script>
  <script type="module" src="/demo.js"></script>
</head>
<body>
  <main class="pp-root solo" id="app"><p class="loading">Загружаем квиз…</p></main>
  <noscript>Для игры нужен JavaScript.</noscript>
</body></html>`;
}
