import { get, head, put, BlobNotFoundError, BlobPreconditionFailedError } from '@vercel/blob';
import { gameFromSnapshot, newMatch } from '../server.mjs';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export function cloudGame(deck, mode) {
  const path = 'matches/' + mode + '-v1.json';
  let cached;
  return async function run(method, args) {
    const receivedAt = Date.now();
    let needVersion = method !== 'state';
    for (let attempt = 0; attempt < 20; attempt++) {
      let record;
      if (!needVersion && args[0] !== 'host' && cached && Date.now() - cached.time < 650 && !attempt) {
        record = cached;
      } else {
        // Conditional writes use the storage API's version from head(), not
        // the CDN response ETag. Read the version before reading the body.
        let version;
        if (needVersion) {
          try { version = (await head(path)).etag; }
          catch (error) { if (!(error instanceof BlobNotFoundError)) throw error; }
        }
        const file = await get(path, { access: 'private', useCache: false });
        record = file && { match: await new Response(file.stream).json(), etag: version, time: Date.now() };
        if (record) cached = record;
      }
      const initial = record?.match ?? newMatch(deck);
      let pending = record ? null : initial;
      const game = gameFromSnapshot({ deck, initial, clock: () => receivedAt, save: next => { pending = next; } });
      let result, actionError;
      try { result = game[method](...args); }
      catch (error) { actionError = error; }
      if (pending) {
        if (record && !record.etag) {
          needVersion = true;
          continue;
        }
        try {
          const file = await put(path, JSON.stringify(pending), {
            access: 'private', addRandomSuffix: false, contentType: 'application/json',
            ...(record ? { ifMatch: record.etag } : { allowOverwrite: false }),
          });
          cached = { match: pending, etag: file.etag, time: Date.now() };
        } catch (error) {
          if (!(error instanceof BlobPreconditionFailedError) && (record || !/already exists/i.test(error.message))) throw error;
          cached = null;
          await sleep(15 + Math.random() * Math.min(220, 20 * (attempt + 1)));
          continue;
        }
      }
      if (actionError) throw actionError;
      return result;
    }
    throw Object.assign(new Error('Много одновременных ответов. Попробуй ещё раз.'), { status: 503 });
  };
}
