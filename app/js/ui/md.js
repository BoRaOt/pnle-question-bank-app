// A small, safe Markdown reader for the two notices in docs/.
// Supports headings, bullet lists, paragraphs, **bold** and web addresses.
// Everything is built as DOM nodes with text, never as HTML.
// Web addresses become links that open in a new tab, shown by site name.

import { h } from './dom.js';

const URL_RE = /\bhttps?:\/\/[^\s<>()]+[^\s<>().,;:]/g;

// Every web address the reader would turn into a link.
export function findUrls(text) {
  return [...String(text || '').matchAll(URL_RE)].map((m) => m[0]);
}

function inline(text) {
  const out = [];
  const parts = String(text).split(/(\*\*[^*]+\*\*)/g);
  for (const part of parts) {
    if (!part) continue;
    if (part.startsWith('**') && part.endsWith('**')) {
      out.push(h('strong', {}, ...links(part.slice(2, -2))));
    } else {
      out.push(...links(part));
    }
  }
  return out;
}

function siteName(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'link';
  }
}

function links(text) {
  const out = [];
  let last = 0;
  for (const m of text.matchAll(URL_RE)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const url = m[0];
    const site = siteName(url);
    out.push(h('a', { href: url, target: '_blank', rel: 'noopener noreferrer', 'aria-label': `${site} (opens in a new tab)` }, site));
    last = m.index + url.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function renderMarkdown(src, { headingStart = 2 } = {}) {
  const root = h('div', { class: 'md' });
  const lines = String(src || '').replace(/\r/g, '').split('\n');
  let para = [];
  let list = null;
  let item = null;
  const flushPara = () => {
    if (para.length) root.append(h('p', {}, ...inline(para.join(' '))));
    para = [];
  };
  const flushList = () => {
    if (item) list.append(h('li', {}, ...inline(item.join(' '))));
    if (list) root.append(list);
    list = null;
    item = null;
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    const head = line.match(/^(#{1,6})\s+(.*)$/);
    const bullet = line.match(/^\s*[-*]\s+(.*)$/);
    if (!line.trim()) {
      flushPara();
      flushList();
    } else if (head) {
      flushPara();
      flushList();
      const level = Math.min(6, head[1].length - 1 + headingStart);
      root.append(h(`h${level}`, {}, ...inline(head[2])));
    } else if (bullet) {
      flushPara();
      if (!list) list = h('ul');
      if (item) list.append(h('li', {}, ...inline(item.join(' '))));
      item = [bullet[1]];
    } else if (item && /^\s+/.test(raw)) {
      item.push(line.trim());
    } else {
      flushList();
      para.push(line.trim());
    }
  }
  flushPara();
  flushList();
  return root;
}
