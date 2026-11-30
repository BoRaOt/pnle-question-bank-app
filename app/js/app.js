// Shared app state. One object, read by every screen.

import { createStore } from './engine/store.js';

export const APP_VERSION = '2.4.0';

function safeStorage() {
  try {
    const t = '__pnleqb_test__';
    window.localStorage.setItem(t, t);
    window.localStorage.removeItem(t);
    return window.localStorage;
  } catch {
    return null;
  }
}

export const app = {
  storageOk: false,
  store: null,
  profile: null,
  progress: null,
  settings: null,
  tos: null,
  index: null,
  published: null,
  version: null,
  loader: null,
  videos: null,
  session: null,
  lastResult: null,
};

export async function initStore() {
  const storage = safeStorage();
  app.storageOk = !!storage;
  if (!storage) {
    const { memoryStorage } = await import('./engine/store.js');
    app.store = createStore(memoryStorage());
  } else {
    app.store = createStore(storage);
  }
  app.settings = app.store.settings();
  loadProfile();
}

export function loadProfile() {
  app.profile = app.store.current();
  app.progress = app.profile ? app.store.progress(app.profile.id) : null;
}

export function update(fn) {
  app.progress = fn(app.progress);
  if (app.profile) app.store.saveProgress(app.profile.id, app.progress);
}

export function saveSettings(patch) {
  app.settings = { ...app.settings, ...patch };
  app.store.saveSettings(app.settings);
  applySettings();
}

export function applySettings() {
  const root = document.documentElement;
  const s = app.settings;
  root.dataset.size = s.textSize;
  if (s.theme === 'light' || s.theme === 'dark') root.dataset.theme = s.theme;
  else delete root.dataset.theme;
  if (s.reduceMotion) root.dataset.motion = 'reduce';
  else delete root.dataset.motion;
}

export function go(hash) {
  if (location.hash === hash) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = hash;
}
