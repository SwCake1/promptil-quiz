import { timingSafeEqual } from 'node:crypto';
import { cloudGame } from '../game/cloud-state.mjs';
import { loadDeck } from '../game/deck.mjs';
import { qrSvg } from '../game/qr.mjs';

const mode = process.env.QUIZ_MODE || 'rehearsal';
const run = cloudGame(loadDeck(mode), mode);

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

function requireHost(token) {
  const secret = Buffer.from(process.env.QUIZ_HOST_KEY || '');
  const supplied = Buffer.from(token);
  if (!secret.length || secret.length !== supplied.length || !timingSafeEqual(secret, supplied)) {
    fail(403, 'Открой личную ссылку ведущего.');
  }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  try {
    const url = new URL(req.url, 'https://' + req.headers.host);
    const op = url.searchParams.get('op') || url.pathname.split('/').pop();
    const joinUrl = new URL('/play', url.origin).href;
    const token = (req.headers.authorization || '').replace(/^Bearer /, '');
    if (req.method === 'GET' && op === 'qr') {
      res.setHeader('Content-Type', 'image/svg+xml');
      return res.end(qrSvg(joinUrl));
    }
    if (req.method === 'GET' && op === 'state') {
      const role = url.searchParams.get('role') || 'player';
      if (!['player', 'host', 'screen'].includes(role)) fail(400, 'Неизвестный экран.');
      if (role === 'host') requireHost(token);
      return res.status(200).json(await run('state', [role, token, joinUrl]));
    }
    if (req.method !== 'POST' || !['host', 'join', 'avatar', 'answer'].includes(op)) fail(404, 'Адрес не найден.');
    if (req.headers.origin && req.headers.origin !== url.origin) fail(403, 'Недопустимый источник запроса.');
    if (op === 'host') requireHost(token);
    if (req.headers['content-type']?.split(';')[0] !== 'application/json') fail(415, 'Ожидается JSON.');
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) fail(400, 'Ожидается объект.');
    if (Buffer.byteLength(JSON.stringify(body)) > 8192) fail(413, 'Слишком длинный запрос.');
    return res.status(200).json(await run(op, [body, token]));
  } catch (error) {
    if (!error.status) console.error('Quiz request failed:', error.name, error.message);
    res.status(error.status || 500).json({error: error.status ? error.message : 'Не удалось связаться с игрой.'});
  }
}
