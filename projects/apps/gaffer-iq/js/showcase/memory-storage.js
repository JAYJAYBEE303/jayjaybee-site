/**
 * js/showcase/memory-storage.js
 * Layer: showcase worker support. A worker has no localStorage or sessionStorage, and js/store.js and
 * js/squadImport.js both write to them. This gives the worker throwaway ones, so the app's own import
 * code runs unchanged and a visitor's saved squad and ledger are never touched from this page.
 * Import it before any module that touches storage.
 */

class MemoryStorage {
  #items = new Map();
  getItem(key) { return this.#items.get(key) ?? null; }
  setItem(key, value) { this.#items.set(key, String(value)); }
  removeItem(key) { this.#items.delete(key); }
}

globalThis.localStorage ??= new MemoryStorage();
globalThis.sessionStorage ??= new MemoryStorage();
