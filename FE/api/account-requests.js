import { requestApi } from "./records.js";

const cacheLifetime = 30_000;
const cacheLimit = 24;

export function createAccountRequests(prefix, token, onUnauthorized) {
  const entries = new Map();

  async function request(path, options) {
    try {
      return await requestApi(prefix + path, options, token);
    } catch (error) {
      if (error.status === 401 && !options?.signal?.aborted) {
        entries.clear();
        onUnauthorized(token);
      }
      throw error;
    }
  }

  function read(path) {
    const existing = entries.get(path);
    if (existing && (!existing.data || existing.expires > Date.now())) return existing.promise;

    const entry = {};
    entry.promise = request(path).then(data => {
      entry.data = data;
      entry.expires = Date.now() + cacheLifetime;
      return data;
    }, error => {
      if (entries.get(path) === entry) entries.delete(path);
      throw error;
    });
    entries.delete(path);
    entries.set(path, entry);
    if (entries.size > cacheLimit) entries.delete(entries.keys().next().value);
    return entry.promise;
  }

  return {
    request,
    read,
    peek(path) {
      const entry = entries.get(path);
      return entry?.expires > Date.now() ? entry.data : undefined;
    },
    prefetch(path) { read(path).catch(() => {}); },
    clear() { entries.clear(); },
  };
}
