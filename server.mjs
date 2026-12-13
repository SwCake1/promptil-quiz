import { ingredient } from './web/answers.mjs';
import { demoPage } from './game/demo-page.mjs';
import http from 'node:http';
import { loadDeck } from './game/deck.mjs';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const voteDuration = 20_000;
const maxBodyBytes = 8_192;
const avatarCount = 15;
const publicScorePhases = new Set(['ranking', 'final']);
const revealedPhases = new Set(['reveal', 'ranking', 'final']);

class GameError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function requireValue(condition, message, status = 400) {
  if (!condition) throw new GameError(status, message);
}

function cleanText(value, maxLength) {
  if (typeof value !== 'string') return '';
  const clean = value.replace(/[\u0000-\u001f\u007f]/gu, ' ').replace(/\s+/gu, ' ').trim();
  return [...clean].length <= maxLength ? clean : '';
}

export function newMatch(deck) {
  return {
    version: 1, gameId: randomUUID(), revision: 0, phase: 'lobby',
    deck, players: [], answers: {}, questionIndex: -1, openedAt: null, deadline: null,
    entryIndex: -1,
  };
}

function playerView({ id, name, avatar }) {
  return { id, name, avatar };
}

function checkAvatar(players, avatar, playerId) {
  requireValue(Number.isInteger(avatar) && avatar >= 0 && avatar < avatarCount, 'Выберите аватар.');
  requireValue(!players.some(p => p.id !== playerId && p.avatar === avatar),
    'Этот портрет уже занят. Выберите свободного зверя.', 409);
}

function bonusEntries(match) {
  return match.players.filter(p => Object.hasOwn(match.answers, p.id)).map(p => ({
    ...playerView(p), text: match.answers[p.id].text, accepted: match.answers[p.id].accepted,
  }));
}

function setPhase(match, phase) {
  match.phase = phase;
  match.revision++;
  if (phase !== 'vote') match.deadline = null;
}

function nextQuestion(match) {
  match.questionIndex++;
  match.answers = {};
  match.openedAt = null;
  match.entryIndex = -1;
  setPhase(match, 'read');
}

function reveal(match) {
  const question = match.deck[match.questionIndex];
  for (const player of match.players) {
    const answer = match.answers[player.id];
    if (!answer) continue;
    const correct = question.round === 4 ? answer.accepted : answer.choice === question.correct;
    answer.points = 0;
    if (correct) {
      answer.points = question.round === 4 ? 2_000 : 800 + Math.round(200 * (1 - answer.elapsed / voteDuration));
      player.score += answer.points;
      player.hits++;
      if (question.round !== 4) player.elapsedOnHits += answer.elapsed;
    }
  }
  setPhase(match, 'reveal');
}

function advance(match, now) {
  const question = match.deck[match.questionIndex];
  switch (match.phase) {
    case 'lobby':
      requireValue(match.players.length, 'Сначала пусть подключится хотя бы один игрок.', 409);
      nextQuestion(match);
      break;
    case 'ranking':
      nextQuestion(match);
      break;
    case 'read':
      setPhase(match, 'vote');
      match.openedAt = now;
      match.deadline = question.round === 4 ? null : now + voteDuration;
      break;
    case 'vote':
      setPhase(match, 'closed');
      break;
    case 'closed':
      if (question.round === 4 && bonusEntries(match).length) {
        match.entryIndex = 0;
        setPhase(match, 'entries');
      } else {
        reveal(match);
      }
      break;
    case 'entries':
      if (match.entryIndex + 1 < bonusEntries(match).length) {
        match.entryIndex++;
        match.revision++;
      } else {
        reveal(match);
      }
      break;
    case 'reveal':
      if (match.questionIndex === match.deck.length - 1) {
        setPhase(match, 'final');
      } else if ([1, 2].includes(question.round) && match.deck[match.questionIndex + 1].round !== question.round) {
        setPhase(match, 'ranking');
      } else {
        nextQuestion(match);
      }
      break;
    default:
      throw new GameError(409, 'Игра окончена. Для повтора начните новую игру.');
  }
}

function visibleQuestion(q, phase, host) {
  if (!q) return null;
  const view = { round: q.round, title: q.title };
  if (host || phase !== 'read') view.options = q.options ?? [];
  if (host || revealedPhases.has(phase)) {
    for (const key of ['correct', 'answerText', 'context', 'quip', 'image', 'imageAlt', 'imageCaption', 'video', 'sourceId', 'date']) {
      if (q[key] != null) view[key] = q[key];
    }
    if (host) view.sourceUrl = q.sourceUrl;
  }
  return view;
}

function tieNotes(leaders) {
  const notes = [];
  for (let i = 1; i < leaders.length; i++) {
    const higher = leaders[i - 1];
    const lower = leaders[i];
    if (higher.score !== lower.score) continue;
    const pair = `«${higher.name}» выше «${lower.name}»`;
    if (higher.hits !== lower.hits) {
      notes.push(`${pair} по числу верных ответов (${higher.hits} против ${lower.hits}).`);
    } else if (higher.elapsedOnHits !== lower.elapsedOnHits) {
      notes.push(`${pair} по меньшему суммарному времени верных ответов с таймером.`);
    } else {
      notes.push(`${pair} по порядку входа в игру.`);
    }
  }
  return notes;
}

function snapshot(match, role, token, joinUrl, now) {
  const { gameId, revision, phase, questionIndex, deadline, entryIndex } = match;
  const q = match.deck[questionIndex];
  const host = role === 'host';
  const player = role === 'player' && token && match.players.find(p => p.token === token);
  const answer = player && match.answers[player.id];
  const reviewing = q?.round === 4 && ['closed', 'entries'].includes(phase);
  const entries = reviewing ? bonusEntries(match) : [];
  const current = phase === 'entries' && entries[entryIndex];
  const ranked = publicScorePhases.has(phase) ? [...match.players].sort((a, b) =>
    b.score - a.score || b.hits - a.hits || a.elapsedOnHits - b.elapsedOnHits
  ).slice(0, 3) : [];

  return {
    gameId, revision, phase, serverNow: now, questionIndex, deadline, joinUrl,
    questionCount: match.deck.length,
    roundSize: q ? match.deck.filter(card => card.round === q.round).length : 0,
    roundPosition: q ? match.deck.slice(0, questionIndex + 1).filter(card => card.round === q.round).length : 0,
    players: phase === 'lobby' ? match.players.map(playerView) : [],
    occupiedAvatars: match.players.map(p => p.avatar),
    playerCount: match.players.length, answeredCount: Object.keys(match.answers).length,
    question: visibleQuestion(q, phase, host),
    leaders: ranked.map(p => ({ ...playerView(p), score: p.score })), tieNotes: tieNotes(ranked),
    me: player ? { ...playerView(player), answered: Boolean(answer), choice: answer?.choice ?? null,
      text: answer?.text ?? null, points: revealedPhases.has(phase) ? answer?.points ?? 0 : null,
      total: player.score } : null,
    entry: current ? { name: current.name, avatar: current.avatar, text: current.text } : null,
    entries: host ? entries : [], entryIndex, entryCount: entries.length,
  };
}

// Each request commits its transition and score together. A failed disk write
// leaves the previous snapshot live and safe to retry.
export function createGame({ deck, stateFile, clock = Date.now }) {
  function save(next) {
    const temp = stateFile + '.tmp';
    writeFileSync(temp, JSON.stringify(next), { mode: 0o600 });
    renameSync(temp, stateFile);
  }
  const exists = existsSync(stateFile);
  const match = exists ? JSON.parse(readFileSync(stateFile, 'utf8')) : newMatch(deck);
  if (!exists) save(match);
  return gameFromSnapshot({ deck, initial: match, save, clock });
}

export function gameFromSnapshot({ deck, initial, save, clock = Date.now }) {
  let match = initial;
  if (match.version !== 1 || !Array.isArray(match.deck)) throw new Error('Неподдерживаемый файл состояния игры.');
  function store(next) {
    save(next);
    match = next;
  }
  function change(action) {
    const next = structuredClone(match);
    const result = action(next);
    store(next);
    return result ?? { ok: true };
  }
  function expire(now) {
    if (match.phase === 'vote' && match.deadline !== null && now >= match.deadline) {
      change(next => setPhase(next, 'closed'));
    }
  }
  function checkGame(data) {
    requireValue(data.gameId === match.gameId, 'Уже началась другая игра. Обновите экран.', 409);
  }
  return {
    state(role, token, joinUrl) {
      const now = clock();
      expire(now);
      return snapshot(match, role, token, joinUrl, now);
    },
    join(data) {
      checkGame(data);
      const name = cleanText(data.name, 32);
      const avatar = data.avatar;
      requireValue(name, 'Введите имя длиной до 32 символов.');
      const clientId = data.clientId;
      if (clientId !== undefined) {
        requireValue(typeof clientId === 'string' && /^[\w-]{24,128}$/.test(clientId), 'Обновите страницу входа.');
        const existing = match.players.find(p => p.clientId === clientId);
        if (existing) return { token: existing.token };
      }
      requireValue(match.phase === 'lobby', 'Игра уже началась. Новые игроки смогут войти в следующую игру.', 409);
      requireValue(match.players.length < avatarCount, 'Все 15 портретов заняты. Лобби заполнено.', 409);
      checkAvatar(match.players, avatar);
      requireValue(!match.players.some(p => p.name.toLocaleLowerCase('ru') === name.toLocaleLowerCase('ru')),
        'Такое имя уже в игре. Добавьте фамилию или выберите другое.', 409);
      return change(next => {
        const token = randomBytes(24).toString('base64url');
        next.players.push({ id: randomUUID(), token, clientId, name, avatar, score: 0, hits: 0, elapsedOnHits: 0 });
        return { token };
      });
    },
    avatar(data, token) {
      checkGame(data);
      const player = match.players.find(p => p.token === token);
      requireValue(player, 'Сначала войдите в игру.', 401);
      checkAvatar(match.players, data.avatar, player.id);
      if (player.avatar === data.avatar) return { ok: true };
      return change(next => { next.players.find(p => p.id === player.id).avatar = data.avatar; });
    },
    answer(data, token) {
      const now = clock();
      expire(now);
      checkGame(data);
      const player = match.players.find(p => p.token === token);
      requireValue(player, 'Сначала войдите в игру.', 401);
      requireValue(data.questionIndex === match.questionIndex, 'На экране уже другой вопрос.', 409);
      requireValue(match.phase === 'vote', 'Приём ответов закрыт.', 409);
      requireValue(!match.answers[player.id], 'Ваш ответ уже принят.', 409);
      const question = match.deck[match.questionIndex];
      const submission = { elapsed: Math.max(0, now - match.openedAt) };
      if (question.round === 4) {
        const text = cleanText(data.text, 120);
        requireValue(text, 'Введите начинку длиной до 120 символов.');
        submission.text = text;
        submission.accepted = question.accepted.some(value => ingredient(value) === ingredient(text));
      } else {
        requireValue(Number.isInteger(data.choice) && data.choice >= 0 && data.choice < question.options.length,
          'Выберите один из предложенных вариантов.');
        submission.choice = data.choice;
      }
      return change(next => {
        next.answers[player.id] = submission;
        if (Object.keys(next.answers).length === next.players.length) setPhase(next, 'closed');
      });
    },
    host(data) {
      const now = clock();
      expire(now);
      checkGame(data);
      requireValue(data.revision === match.revision, 'Экран уже изменился. Проверьте текущий этап.', 409);
      if (data.action === 'reset') {
        store(newMatch(deck));
        return { ok: true };
      }
      if (data.action === 'next') return change(next => advance(next, now));
      requireValue(data.action === 'judge', 'Неизвестная команда.');
      requireValue(['closed', 'entries'].includes(match.phase) && match.deck[match.questionIndex]?.round === 4,
        'Решение можно изменить до раскрытия начинки.', 409);
      requireValue(typeof data.accepted === 'boolean' && Object.hasOwn(match.answers, data.playerId),
        'Выберите полученный ответ.');
      return change(next => { next.answers[data.playerId].accepted = data.accepted; });
    },
  };
}

function chooseLanHost() {
  const candidates = Object.entries(networkInterfaces()).flatMap(([name, entries]) =>
    entries.filter(ip => ip.family === 'IPv4' && !ip.internal).map(ip => ({ name, address: ip.address }))
  );
  const priority = ({name, address}) => (/^en\d+$/.test(name) ? 4 : 0)
    + (/^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address) ? 2 : 0)
    + (name === 'en0' ? 1 : 0);
  return candidates.sort((a, b) => priority(b) - priority(a))[0]?.address || '127.0.0.1';
}

const loopback = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
function checkHost(req) {
  const allowedHost = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(req.headers.host || '');
  requireValue(allowedHost && loopback.has(req.socket.remoteAddress),
    'Пульт ведущего открывается на Mac по адресу 127.0.0.1.', 403);
}
async function readBody(req) {
  if (req.headers.origin !== undefined) {
    requireValue(req.headers.origin === 'http://' + req.headers.host, 'Недопустимый источник запроса.', 403);
  }
  requireValue(req.headers['content-type']?.split(';')[0].trim() === 'application/json',
    'Ожидается JSON.', 415);
  let size = 0;
  const pieces = [];
  for await (const piece of req) {
    size += piece.length;
    requireValue(size <= maxBodyBytes, 'Слишком длинный запрос.', 413);
    pieces.push(piece);
  }
  let parsed;
  try { parsed = JSON.parse(Buffer.concat(pieces).toString('utf8')); }
  catch { throw new GameError(400, 'Некорректный JSON.'); }
  requireValue(parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed), 'Ожидается объект.');
  return parsed;
}

const mime = {
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff': 'font/woff', '.woff2': 'font/woff2',
  '.ttf': 'font/ttf', '.otf': 'font/otf', '.ico': 'image/x-icon', '.gif': 'image/gif',
};

export function createQuizServer({game, lanHost, webDir, qrSvg}) {
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      const path = url.pathname;
      const joinUrl = 'http://' + lanHost + ':' + server.address().port + '/play';
      const token = (req.headers.authorization || '').replace(/^Bearer /, '');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-store');
      const send = (type, data) => { res.setHeader('Content-Type', type); res.end(data); };
      const sendJSON = value => send('application/json; charset=utf-8', JSON.stringify(value));
      if (req.method === 'GET' && path === '/api/state') {
        const role = url.searchParams.get('role') || 'player';
        requireValue(['host', 'screen', 'player'].includes(role), 'Неизвестный экран.');
        if (role === 'host') checkHost(req);
        return sendJSON(game.state(role, token, joinUrl));
      }
      if (req.method === 'POST' && ['/api/host', '/api/answer', '/api/join', '/api/avatar'].includes(path)) {
        if (path === '/api/host') checkHost(req);
        const data = await readBody(req);
        if (path === '/api/host') return sendJSON(game.host(data));
        if (path === '/api/answer') return sendJSON(game.answer(data, token));
        if (path === '/api/avatar') return sendJSON(game.avatar(data, token));
        return sendJSON(game.join(data));
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') throw new GameError(405, 'Метод недоступен.');
      if (path === '/demo' || path === '/demo/') return send('text/html; charset=utf-8', demoPage());
      if (path === '/qr.svg') return send('image/svg+xml', qrSvg(joinUrl));
      if (['/', '/play', '/screen', '/host', '/index.html'].includes(path)) {
        if (path === '/host') checkHost(req);
        return send('text/html; charset=utf-8', readFileSync(join(webDir, 'index.html')));
      }
      let decoded;
      try { decoded = decodeURIComponent(path); } catch { throw new GameError(400, 'Некорректный адрес.'); }
      const file = resolve(webDir, '.' + decoded);
      const type = mime[extname(file).toLowerCase()];
      requireValue(file.startsWith(webDir + sep) && !decoded.includes('\0') && !decoded.split('/').some(p => p.startsWith('.')) && type,
        'Файл не найден.', 404);
      const bytes = readFileSync(file);
      if (type.startsWith('image/') || type.startsWith('font/')) res.setHeader('Cache-Control', 'private, max-age=300');
      return send(type, bytes);
    } catch (error) {
      const status = error.status || (['ENOENT', 'EISDIR', 'ENOTDIR'].includes(error.code) ? 404 : 500);
      if (status === 500) console.error(error);
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: error.status ? error.message : status === 404 ? 'Файл не найден.' : 'Ошибка локального сервера.' }));
    }
  });
  server.requestTimeout = 15_000;
  return server;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const mode = process.env.QUIZ_MODE || 'full';
  const deck = loadDeck(mode);
  // Optional host-only links stay outside the public deck and Vercel bundle.
  const linkFile = join(root, '.quiz-links.json');
  if (existsSync(linkFile)) {
    const links = JSON.parse(readFileSync(linkFile, 'utf8'));
    for (const question of deck) {
      const link = links[question.sourceId];
      if (typeof link === 'string' && link.startsWith('https://')) question.sourceUrl = link;
    }
  }
  const { qrSvg } = await import('./game/qr.mjs');
  const lanHost = process.env.LAN_HOST || chooseLanHost();
  const game = createGame({ deck, stateFile: process.env.STATE_FILE || join(root, mode === 'full' ? '.quiz-state.json' : '.quiz-rehearsal.json') });
  const server = createQuizServer({ game, lanHost, webDir: join(root, 'web'), qrSvg });
  server.on('error', err => {
    console.error(err.code === 'EADDRINUSE' ? 'Порт уже занят. Откройте запущенную игру или выберите другой PORT.' : err.message);
    process.exitCode = 1;
  });
  server.listen(Number(process.env.PORT || 8794), process.env.BIND_ADDRESS || '0.0.0.0', () => {
    const port = server.address().port;
    console.log('Пульт ведущего   http://127.0.0.1:' + port + '/host');
    console.log('Экран телевизора http://127.0.0.1:' + port + '/screen');
    console.log('Вход с телефона  http://' + lanHost + ':' + port + '/play');
  });
}
