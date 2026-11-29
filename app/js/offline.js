// "Download for offline use": asks for every question file once, so the
// service worker stores it. Only files of this site are requested.

import { app } from './app.js';
import { allDataPaths, browserFetchSize } from './engine/data.js';

export const BYTES_PER_QUESTION = 1500; // a rough guide for the size shown before download
export const BYTES_PER_CARD = 450;
export const BYTES_PER_DIAGRAM = 3500;

export function offlineReady() {
  return 'serviceWorker' in navigator && !!navigator.serviceWorker.controller;
}

export function offlineCounts(index = app.index) {
  return {
    questions: (index && index.total) || 0,
    cards: (index && index.flashcards && index.flashcards.total) || 0,
    diagrams: (index && index.diagrams && index.diagrams.total) || 0,
  };
}

export function estimateBytes() {
  const c = offlineCounts();
  return c.questions * BYTES_PER_QUESTION + c.cards * BYTES_PER_CARD + c.diagrams * BYTES_PER_DIAGRAM;
}

export async function downloadAll(onProgress) {
  const paths = allDataPaths(app.index);
  const fetchSize = browserFetchSize(app.version);
  let done = 0;
  let bytes = 0;
  const queue = paths.slice();
  async function worker() {
    while (queue.length) {
      const p = queue.shift();
      bytes += await fetchSize(p);
      done += 1;
      onProgress(done, paths.length, bytes);
    }
  }
  await Promise.all([worker(), worker(), worker(), worker()]);
  app.store.setMeta('offline', { version: app.version, bytes, at: Date.now() });
  return bytes;
}

export async function storageUsed() {
  let device = null;
  try {
    if (navigator.storage && navigator.storage.estimate) device = (await navigator.storage.estimate()).usage || 0;
  } catch {
    device = null;
  }
  return { device, progress: app.store.bytesUsed() };
}
