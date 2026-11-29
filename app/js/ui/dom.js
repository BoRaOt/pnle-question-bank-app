// Tiny DOM helpers. Text is always set as text, never as HTML.

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
  append(el, children);
  return el;
}

export function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function clear(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
  return el;
}

export function announce(text) {
  const live = document.getElementById('live');
  if (!live) return;
  live.textContent = '';
  setTimeout(() => {
    live.textContent = text;
  }, 50);
}

// A bar with its number shown as text next to it (never colour alone).
export function bar(percent, label) {
  const fill = h('span');
  fill.style.width = `${Math.max(0, Math.min(100, percent))}%`;
  return h('div', { class: 'meter' },
    h('div', { class: 'label' }, h('span', { text: label }), h('span', { text: `${Math.round(percent)}%` })),
    h('div', { class: 'bar', 'aria-hidden': 'true' }, fill));
}

export function pct(x) {
  return `${Math.round(100 * x)}%`;
}

export function formatBytes(n) {
  if (n < 1024) return `${n} bytes`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

// A modal dialog. content: nodes; returns the dialog body.
export function openModal(title, ...content) {
  const dlg = document.getElementById('modal');
  const body = document.getElementById('modal-body');
  body.replaceChildren(h('h2', { id: 'modal-title', text: title }), ...content.flat());
  if (!dlg.open) {
    if (typeof dlg.showModal === 'function') dlg.showModal();
    else dlg.setAttribute('open', '');
  }
  const first = body.querySelector('[autofocus], button, input, select, a');
  if (first) first.focus();
  return body;
}

export function closeModal() {
  const dlg = document.getElementById('modal');
  if (dlg && dlg.open) {
    if (typeof dlg.close === 'function') dlg.close();
    else dlg.removeAttribute('open');
  }
}

let toastTimer = null;
export function toast(text) {
  const t = document.getElementById('toast');
  if (!t) return;
  t.textContent = text;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2800);
}

export function plural(n, one, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

export function fmtDate(key) {
  const d = new Date(`${key}T12:00:00`);
  return Number.isNaN(d.getTime()) ? key : d.toLocaleDateString(undefined, { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' });
}

// A "mode" tile: a big button with a title and a line of description.
export function tile(title, desc, onclick, { disabled = false, why = '' } = {}) {
  const b = h('button', { type: 'button', class: 'mode', disabled, onclick: disabled ? null : onclick },
    h('strong', { text: title }),
    h('span', { class: 'small muted', text: disabled && why ? why : desc }));
  return b;
}
