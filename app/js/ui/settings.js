// Settings and About.

import { h, formatBytes, announce } from './dom.js';
import { app, saveSettings, update, go, loadProfile } from '../app.js';
import { exportProfile, readImport, mergeProgress } from '../engine/transfer.js';
import { PATHS } from '../engine/data.js';
import { renderMarkdown } from './md.js';
import { LADDER, RETIRE_AFTER, SURE_MIN_DAYS } from '../engine/review.js';
import { DAY_NAMES, MIN_MINUTES, MAX_MINUTES, minutesOf } from '../engine/plan.js';
import { dayKey } from '../engine/util.js';
import { TAB_HELP } from './tabs.js';
import { openModal, closeModal } from './dom.js';
import { PASS_AVERAGE, PASS_FLOOR, SUBJECT_WARN, AVERAGE_WARN, MIN_ANSWERS, RECENT } from '../engine/stats.js';
import { offlineReady, estimateBytes, downloadAll, storageUsed, offlineCounts } from '../offline.js';
import { APP_VERSION } from '../app.js';
import { SUBJECTS } from '../engine/tos.js';

// The video channel: a link the learner can open. Nothing is requested from it.
export const CHANNEL_URL = 'https://www.youtube.com/@PNLE-Reviewer';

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
  const p = app.progress;
  main.append(h('h1', { text: 'Settings' }));

  // Profile
  const nick = h('input', { type: 'text', id: 'set-nick', maxlength: '30', value: app.profile.name, autocomplete: 'off' });
  const nickMsg = h('p', { class: 'small', 'aria-live': 'polite' });
  main.append(h('fieldset', {}, h('legend', { text: 'Profile' }),
    h('label', { for: 'set-nick' }, 'Nickname', h('span', { class: 'desc', text: 'A nickname only. Do not use your full name.' })), nick,
    h('div', { class: 'row' },
      h('button', { type: 'button', onclick: () => { if (app.store.renameProfile(app.profile.id, nick.value)) { loadProfile(); document.getElementById('profile-chip').textContent = app.profile.name; nickMsg.textContent = 'Nickname saved.'; } else nickMsg.textContent = 'Type a nickname first.'; } }, 'Save nickname'),
      h('a', { class: 'btn ghost', href: '#/profiles' }, 'Switch or add a profile')), nickMsg));

  // Study plan
  const date = h('input', { type: 'date', id: 'exam-date', value: p.examDate || '' });
  date.addEventListener('change', () => {
    const v = /^\d{4}-\d{2}-\d{2}$/.test(date.value) ? date.value : null;
    const today = dayKey(Date.now());
    update((x) => ({ ...x, examDate: v, startDate: v && !(x.startDate && x.startDate <= today) ? today : x.startDate, planCache: null }));
    announce(v ? 'Exam date saved.' : 'Exam date cleared.');
  });
  const clearDate = h('button', { type: 'button', class: 'small ghost', onclick: () => { date.value = ''; update((x) => ({ ...x, examDate: null, planCache: null })); announce('Exam date cleared.'); } }, 'Clear the date');
  const mins = h('select', { id: 'set-min' }, [15, 30, 45, 60, 75, 90, 105, 120].map((m) => h('option', { value: String(m), selected: m === minutesOf(p) }, `${m} minutes`)));
  mins.addEventListener('change', () => { update((x) => ({ ...x, dailyMinutes: Number(mins.value), planCache: null })); announce('Daily time saved.'); });
  const restMsg = h('p', { class: 'small', 'aria-live': 'polite' });
  const rest = h('div', { class: 'days' }, DAY_NAMES.map((d, i) => {
    const box = h('input', { type: 'checkbox', name: 'rest', value: String(i), checked: (p.restDays || []).includes(i) });
    box.addEventListener('change', () => {
      const chosen = [...document.querySelectorAll('input[name="rest"]:checked')].map((x) => Number(x.value));
      if (chosen.length > 4) {
        box.checked = false;
        restMsg.textContent = 'At most 4 rest days a week.';
        return;
      }
      update((x) => ({ ...x, restDays: chosen, restDaysChosen: true, planCache: null }));
      restMsg.textContent = 'Rest days saved.';
    });
    return h('label', {}, box, d);
  }));
  main.append(h('fieldset', {}, h('legend', { text: 'Study plan' }),
    h('label', { for: 'exam-date' }, 'Exam date', h('span', { class: 'desc', text: 'Empty at first: the PNLE date for your batch comes from the PRC. With a date, Today shows a plan in phases up to it.' })), date, clearDate,
    h('label', { for: 'set-min' }, 'Time per day', h('span', { class: 'desc', text: `Between ${MIN_MINUTES} and ${MAX_MINUTES} minutes. The plan never goes past it.` })), mins,
    h('p', { id: 'rest-l', class: 'small', text: 'Rest days (no tasks planned). None at first; choose up to 4:' }), h('div', { role: 'group', 'aria-labelledby': 'rest-l' }, rest), restMsg));

  main.append(radios('size', 'Text size', [['small', 'Small'], ['medium', 'Medium'], ['large', 'Large']], s.textSize, (v) => saveSettings({ textSize: v })));
  main.append(radios('theme', 'Dark mode', [['system', 'Follow my phone or computer'], ['light', 'Light'], ['dark', 'Dark']], s.theme, (v) => saveSettings({ theme: v })));
  main.append(h('fieldset', {}, h('legend', { text: 'Questions' }),
    checkbox('Reduce motion', s.reduceMotion, (v) => saveSettings({ reduceMotion: v }), 'The app already follows your device setting. This switch turns motion off here too.'),
    checkbox('Rate each answer (Sure, Unsure or Guess) before seeing the result', s.confidence, (v) => saveSettings({ confidence: v }), 'On at first. The rating is used to schedule your reviews: unsure and guessed answers come back sooner. Turned off, a right answer counts as sure.'),
    h('p', { class: 'small', text: 'Sound: there are no sounds in this version.' })));

  // Offline
  const offline = h('section', { class: 'card', 'aria-labelledby': 'off-h' }, h('h2', { id: 'off-h', text: 'Download for offline use' }));
  const meta = app.store.getMeta('offline');
  const have = meta && meta.version === app.version;
  const oc = offlineCounts();
  offline.append(h('p', { text: `Saves all ${oc.questions} questions, ${oc.cards} flashcards and ${oc.diagrams} diagrams on this device, about ${formatBytes(estimateBytes())}. Then the app works with no connection.` }));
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
  main.append(h('p', {}, h('a', { href: '#/profiles' }, 'Profiles: switch, rename or delete'), ' · ', h('a', { href: '#/about' }, 'About')));
}

// Counts come from PUBLISHED-FROM.json, else from the question index; never typed in.
function perSubject(pub, s) {
  if (pub.per_subject && Number.isFinite(pub.per_subject[s])) return pub.per_subject[s];
  const x = app.index && app.index.subjects && app.index.subjects[s];
  return (x && x.questions) || 0;
}
const num = (n) => Number(n || 0).toLocaleString('en-US');

export async function aboutScreen(main) {
  const pub = app.published || {};
  main.append(h('h1', { text: 'About' }));
  main.append(h('p', { text: 'PNLE Question Bank is a free study app for the Philippine Nurse Licensure Examination (PNLE), Nursing Practice I to V. Every question is an original practice question. It is shared by link only. It is not sold, and it has no ads, no accounts and no tracking. Your progress stays on your device.' }));
  main.append(h('p', { text: `This version has ${num(pub.questions || app.index.total)} questions, published on ${pub.date || 'an unknown date'}. App version ${APP_VERSION}.` }));
  main.append(h('p', { text: `Questions per subject: ${SUBJECTS.map((s) => `${s} ${num(perSubject(pub, s))}`).join(', ')}. Flashcards: ${num(offlineCounts().cards)}. Diagrams: ${num(offlineCounts().diagrams)}.` }));
  main.append(h('p', { class: 'notice', text: 'This app does not replace review classes or official PRC announcements. It is for practice only and gives no advice for the care of real patients.' }));

  const notOfficial = h('section', { class: 'card' }, h('p', { class: 'loading', text: 'Loading…' }));
  main.append(notOfficial);

  main.append(h('h2', { text: 'How scoring works' }),
    h('ul', {},
      h('li', { text: `The readiness meter shows the share of right answers in your last ${RECENT} answers of a subject, weighted by the Table of Specifications (TOS): lines that carry more exam items count more.` }),
      h('li', { text: `It shows after ${MIN_ANSWERS} answers in a subject. It is a practice score, not a prediction of your exam result.` }),
      h('li', { text: `The PNLE passing rule: a general average of ${PASS_AVERAGE} percent, and no subject below ${PASS_FLOOR} percent. The app warns you when a subject's practice score is below ${SUBJECT_WARN} percent, or the general average is below ${AVERAGE_WARN} percent. These are warning lines only; they do not predict anything.` }),
      h('li', { text: 'Timed practices give 72 seconds per question. The licensure examination has 100 items and 2 hours per subject, 500 items in all, according to the PRC examination programs. The 100 items per subject are also in the Table of Specifications (TOS) listed in the sources.' }),
      h('li', { text: 'The full mock follows the two-day pattern of the PRC programs we found: Day 1 is NP1, NP2 and NP3, and Day 2 is NP4 and NP5, with breaks between subjects. Each day can be taken on its own, or one subject at a time; all of it counts toward the same mock. The PRC sets each year\u2019s schedule; check your notice of admission.' }),
      h('li', { text: 'The full mock uses the same pass rule, as reported (RA 9173, Section 15). The number of options and how items are grouped in the licensure examination are not published; this app uses four options.' })));
  main.append(h('h2', { text: 'Flashcards and videos' }),
    h('ul', {},
      h('li', { text: `Flashcards are written from our own video lessons. Flip a card, then rate it Knew it, Not sure or Missed. Cards climb the same ${LADDER.join(', ')}-day ladder as questions; Knew it doubles the gap (at least ${SURE_MIN_DAYS} days), and after ${RETIRE_AFTER} Knew it in a row a card retires.` }),
      h('li', { text: 'Under each answer and on each card, "Covered in" names the playlist and the video where the topic is taught.' }),
      h('li', { text: 'Videos are released over time. If you cannot find a video yet, it is not out yet.' })),
    h('p', {}, h('a', { href: CHANNEL_URL, target: '_blank', rel: 'noopener noreferrer' }, 'PNLE Reviewer on YouTube')));
  main.append(h('h2', { text: 'How review works' }),
    h('ul', {},
      h('li', { text: `A question you miss comes back after ${LADDER[0]} day. A question you get right but mark Unsure or Guess also climbs this ladder: ${LADDER.join(', ')} days.` }),
      h('li', { text: `A right answer marked Sure doubles the gap (at least ${SURE_MIN_DAYS} days). After ${RETIRE_AFTER} Sure and right answers in a row, the question leaves review; with an exam date set, it comes back once 30 days before the exam and once in the final week.` }),
      h('li', { text: 'Two misses on the same Table of Specifications (TOS) line within 7 days add 3 new questions from that line to your reviews, one a day over the next 3 days.' }),
      h('li', { text: 'These gaps are a convention. Research supports spacing practice out over time, but it does not prove one exact schedule.' }),
      h('li', { text: 'Without an exam date, Today’s plan is due reviews, then questions from your weakest TOS lines, then new questions. With an exam date, it moves through four phases: Build, Mix and space, Timed practice and Final week.' })));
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

// "?" help: one line per tab, the current one first, and a link to About.
export function openHelp(tab) {
  const order = ['today', 'learn', 'practice', 'review', 'progress'];
  const first = order.includes(tab) ? tab : 'today';
  const lines = [first, ...order.filter((t) => t !== first)];
  openModal('Help',
    h('ul', {}, lines.map((t, i) => h('li', {}, i === 0 ? h('strong', { text: TAB_HELP[t] }) : TAB_HELP[t]))),
    h('p', { class: 'small', text: 'On a question: choose an answer, then rate how sure you are; the reasons come after. On a flashcard: flip it (Space), then rate it (1, 2 or 3). The full mock runs on two days like the PRC programs: Day 1 NP1 to NP3, Day 2 NP4 and NP5. The gear opens Settings.' }),
    h('div', { class: 'actions' },
      h('a', { class: 'btn', href: '#/about', onclick: () => closeModal() }, 'About this app'),
      h('button', { type: 'button', class: 'primary', onclick: closeModal, autofocus: true }, 'Close')));
}
