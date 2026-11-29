// Settings and About.

import { h, formatBytes, announce } from './dom.js';
import { app, saveSettings, update, go, loadProfile } from '../app.js';
import { exportProfile, readImport, mergeProgress } from '../engine/transfer.js';
import { PATHS } from '../engine/data.js';
import { renderMarkdown } from './md.js';
import { INTERVAL_DAYS } from '../engine/review.js';
import { PASS_AVERAGE, PASS_FLOOR, SUBJECT_WARN, AVERAGE_WARN, MIN_ANSWERS, RECENT } from '../engine/stats.js';
import { offlineReady, estimateBytes, downloadAll, storageUsed } from '../offline.js';
import { APP_VERSION } from '../app.js';

function radios(name, legend, options, current, onChange) {
  return h('fieldset', {}, h('legend', { text: legend }), options.map(([value, label]) => {
    const input = h('input', { type: 'radio', name, value, checked: value === current });
    input.addEventListener('change', () => onChange(value));
    return h('label', { class: 'choice' }, input, label);
  }));
}

function checkbox(label, checked, onChange, hint) {
  const input = h('input', { type: 'checkbox', checked });
  input.addEventListener('change', () => onChange(input.checked));
  return h('div', {}, h('label', { class: 'choice' }, input, label), hint ? h('p', { class: 'small muted', text: hint }) : null);
}

export function settingsScreen(main) {
  const s = app.settings;
  main.append(h('h1', { text: 'Settings' }));
  main.append(radios('size', 'Text size', [['small', 'Small'], ['medium', 'Medium'], ['large', 'Large']], s.textSize, (v) => saveSettings({ textSize: v })));
  main.append(radios('theme', 'Dark mode', [['system', 'Follow my phone or computer'], ['light', 'Light'], ['dark', 'Dark']], s.theme, (v) => saveSettings({ theme: v })));
  main.append(h('fieldset', {}, h('legend', { text: 'Other' }),
    checkbox('Reduce motion', s.reduceMotion, (v) => saveSettings({ reduceMotion: v }), 'The app already follows your device setting. This switch turns motion off here too.'),
    checkbox('Ask “How sure are you?” before showing the answer', s.confidence, (v) => saveSettings({ confidence: v }), 'Off at first. Its only use: answers you were sure of but got wrong are flagged for review.'),
    h('p', { class: 'small', text: 'Sound: there are no sounds in this version.' })));

  const date = h('input', { type: 'date', id: 'exam-date', value: app.progress.examDate || '' });
  date.addEventListener('change', () => {
    update((p) => ({ ...p, examDate: /^\d{4}-\d{2}-\d{2}$/.test(date.value) ? date.value : null }));
    announce('Exam date saved.');
  });
  main.append(h('fieldset', {}, h('legend', { text: 'Exam date (optional)' }),
    h('label', { for: 'exam-date', text: 'Your exam date' }), date,
    h('p', { class: 'small muted', text: 'Only used to show the days left on Home. It does not change your plan.' })));

  // Offline
  const offline = h('section', { class: 'card', 'aria-labelledby': 'off-h' }, h('h2', { id: 'off-h', text: 'Download for offline use' }));
  const meta = app.store.getMeta('offline');
  const have = meta && meta.version === app.version;
  offline.append(h('p', { text: `Saves all ${app.index.total} questions on this device, about ${formatBytes(estimateBytes())}. Then the app works with no connection.` }));
  if (have) offline.append(h('p', { class: 'notice', text: `✓ Downloaded (${formatBytes(meta.bytes)}).` }));
  const prog = h('progress', { max: '1', value: '0', hidden: true, 'aria-label': 'Download progress' });
  const msg = h('p', { 'aria-live': 'polite', class: 'small' });
  const dl = h('button', { type: 'button', class: 'primary' }, have ? 'Download again' : 'Download for offline use');
  dl.addEventListener('click', async () => {
    if (!offlineReady()) {
      msg.textContent = 'Offline use is not ready yet. Reload the page once, then try again.';
      return;
    }
    if (navigator.onLine === false) {
      msg.textContent = 'You are offline. Connect first, then download.';
      return;
    }
    dl.disabled = true;
    prog.hidden = false;
    try {
      const bytes = await downloadAll((d, t, b) => {
        prog.max = t;
        prog.value = d;
        msg.textContent = `${d} of ${t} files, ${formatBytes(b)}`;
      });
      msg.textContent = `✓ Done. ${formatBytes(bytes)} saved for offline use.`;
    } catch (err) {
      msg.textContent = `The download stopped: ${err.message}. You can try again.`;
    } finally {
      dl.disabled = false;
    }
  });
  offline.append(dl, prog, msg);
  const used = h('p', { class: 'small', text: 'Storage used: checking…' });
  offline.append(used);
  storageUsed().then((u) => {
    used.textContent = `Storage used: your progress ${formatBytes(u.progress)}${u.device !== null ? `; this app in all, about ${formatBytes(u.device)}` : ''}.`;
  });
  main.append(offline);

  // Export and import
  const box = h('section', { class: 'card', 'aria-labelledby': 'move-h' }, h('h2', { id: 'move-h', text: 'Move progress to another device' }));
  const exp = h('button', { type: 'button' }, `Save ${app.profile.name}’s progress as a file`);
  exp.addEventListener('click', () => {
    const data = JSON.stringify(exportProfile(app.profile, app.progress));
    const blob = new Blob([data], { type: 'application/json' });
    const a = h('a', { href: URL.createObjectURL(blob), download: `pnle-progress-${app.profile.name.replace(/[^A-Za-z0-9_-]+/g, '-') || 'profile'}.json` });
    document.body.append(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 1000);
    announce('Progress file saved.');
  });
  const file = h('input', { type: 'file', id: 'import-file', accept: 'application/json,.json' });
  let how = 'merge';
  const howBox = radios('import-how', 'When importing', [['merge', 'Merge with this profile’s progress'], ['replace', 'Replace this profile’s progress']], how, (v) => { how = v; });
  const imsg = h('p', { 'aria-live': 'polite' });
  const imp = h('button', { type: 'button' }, 'Import');
  imp.addEventListener('click', async () => {
    const f = file.files && file.files[0];
    if (!f) {
      imsg.textContent = 'Choose a progress file first.';
      return;
    }
    if (f.size > 5 * 1024 * 1024) {
      imsg.textContent = 'This file is too big to be a progress file.';
      return;
    }
    const r = readImport(await f.text());
    if (!r.ok) {
      imsg.textContent = `Not imported. ${r.error}`;
      return;
    }
    if (how === 'replace' && !window.confirm(`Replace ${app.profile.name}’s progress with the file? This cannot be undone.`)) return;
    update((p) => (how === 'replace' ? r.progress : mergeProgress(p, r.progress)));
    imsg.textContent = `✓ Imported ${Object.keys(r.progress.answers).length} answered questions from ${r.nickname}.`;
  });
  box.append(h('p', { text: 'The file holds your nickname and answers only. Send it to yourself, then import it on the other device.' }), exp,
    h('label', { for: 'import-file', text: 'Progress file to import' }), file, howBox, imp, imsg);
  main.append(box);

  // Reset
  const reset = h('section', { class: 'card' }, h('h2', { text: 'Reset all data' }));
  const confirmBox = h('div', { class: 'warn', hidden: true },
    h('p', { text: 'This deletes every profile and all progress on this device. It cannot be undone.' }),
    h('div', { class: 'row' },
      h('button', { type: 'button', class: 'danger', onclick: () => { app.store.resetAll(); loadProfile(); go('#/welcome'); } }, 'Yes, delete everything'),
      h('button', { type: 'button', onclick: () => { confirmBox.hidden = true; } }, 'Cancel')));
  reset.append(h('button', { type: 'button', class: 'danger', onclick: () => { confirmBox.hidden = false; } }, 'Reset all data'), confirmBox);
  main.append(reset);
  main.append(h('p', {}, h('a', { href: '#/profiles' }, 'Profiles: switch, rename or delete')));
}

export async function aboutScreen(main) {
  const pub = app.published || {};
  main.append(h('h1', { text: 'About' }));
  main.append(h('p', { text: 'PNLE Question Bank is a free study app for the Philippine Nurse Licensure Examination (PNLE), Nursing Practice I to V. Every question is an original practice question. It is shared by link only. It is not sold, and it has no ads, no accounts and no tracking. Your progress stays on your device.' }));
  main.append(h('p', { text: `This version has ${pub.questions || app.index.total} questions, published on ${pub.date || 'an unknown date'}. App version ${APP_VERSION}.` }));
  main.append(h('p', { class: 'notice', text: 'This app does not replace review classes or official PRC announcements. It is for practice only and gives no advice for the care of real patients.' }));

  const notOfficial = h('section', { class: 'card' }, h('p', { class: 'loading', text: 'Loading…' }));
  main.append(notOfficial);

  main.append(h('h2', { text: 'How scoring works' }),
    h('ul', {},
      h('li', { text: `The readiness meter shows the share of right answers in your last ${RECENT} answers of a subject, weighted by the Table of Specifications (TOS): lines that carry more exam items count more.` }),
      h('li', { text: `It shows after ${MIN_ANSWERS} answers in a subject. It is a practice score, not a prediction of your exam result.` }),
      h('li', { text: `The PNLE passing rule: a general average of ${PASS_AVERAGE} percent, and no subject below ${PASS_FLOOR} percent. The app warns you when a subject's practice score is below ${SUBJECT_WARN} percent, or the general average is below ${AVERAGE_WARN} percent. These are warning lines only; they do not predict anything.` }),
      h('li', { text: 'Timed practices give 72 seconds per question. The licensure examination has 100 items and 2 hours per subject, 500 items in all, according to the PRC examination programs. The 100 items per subject are also in the Table of Specifications (TOS) listed in the sources.' })));
  main.append(h('h2', { text: 'How review works' }),
    h('ul', {},
      h('li', { text: `A question you get wrong comes back after ${INTERVAL_DAYS[0]} day. Each time you get it right, the gap grows: ${INTERVAL_DAYS[1]} days, then ${INTERVAL_DAYS[2]} days (a week), then ${INTERVAL_DAYS[3]} days (a month). After that it leaves review. A wrong answer starts it again.` }),
      h('li', { text: 'These gaps are a convention. Research supports spacing practice out over time, but it does not prove one exact schedule.' }),
      h('li', { text: 'Today’s plan has 20 questions: reviews that are due, then questions from your weakest TOS lines, then new questions.' })));
  main.append(h('h2', { text: 'Why the app works this way' }),
    h('ul', {},
      h('li', { text: 'Retrieval practice: trying to recall an answer helps you remember it better than reading it again.' }),
      h('li', { text: 'Spacing: coming back to a topic after a gap helps it last longer than cramming.' }),
      h('li', { text: 'Mixed practice: mixing topics helps you learn to tell which idea a question needs.' }),
      h('li', { text: 'Explaining why: putting the reason in your own words helps you understand, so the app offers a box after a wrong answer. It is never scored.' })));

  const attribution = h('section', { class: 'card' }, h('p', { class: 'loading', text: 'Loading…' }));
  main.append(h('h2', { text: 'Sources and licences' }), attribution);
  try {
    const [a, b] = await Promise.all([app.getText(PATHS.notOfficial), app.getText(PATHS.attribution)]);
    notOfficial.replaceChildren(renderMarkdown(a));
    attribution.replaceChildren(renderMarkdown(b, { headingStart: 3 }));
  } catch {
    notOfficial.replaceChildren(h('p', { text: 'Not official. Not affiliated with the Professional Regulation Commission (PRC). Original practice questions. (The full notice could not be opened right now.)' }));
    attribution.replaceChildren(h('p', { text: 'The list of sources could not be opened right now. Each question shows its own sources.' }));
  }
}
