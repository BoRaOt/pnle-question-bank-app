// Start-up and screen routing.

import { app, initStore, applySettings, APP_VERSION, loadProfile } from './app.js';
import { h, clear } from './ui/dom.js';
import { buildTos } from './engine/tos.js';
import { createLoader, browserGetJson, dataVersion, PATHS } from './engine/data.js';
import { drillScreen, mistakesScreen, flaggedScreen, profilesScreen } from './ui/screens.js';
import { quizScreen, resultScreen, leaveQuiz } from './ui/quiz.js';
import { examScreen, examResultScreen, leaveExam } from './ui/exam.js';
import { rapidScreen, leaveRapid } from './ui/rapid.js';
import { cardsScreen, leaveCards } from './ui/cards.js';
import { todayScreen, practiceScreen, reviewScreen } from './ui/tabs.js';
import { learnScreen } from './ui/learn.js';
import { progressScreen } from './ui/progress.js';
import { settingsScreen, aboutScreen, openHelp } from './ui/settings.js';
import { closeModal } from './ui/dom.js';

const main = document.getElementById('main');

function fatal(message, detail) {
  clear(main);
  main.append(h('div', { class: 'error', role: 'alert' },
    h('h1', { text: 'Something went wrong' }),
    h('p', { text: message }),
    detail ? h('p', { class: 'small muted', text: String(detail) }) : null,
    h('div', { class: 'actions' },
      h('button', { type: 'button', onclick: () => location.reload() }, 'Try again'),
      h('a', { class: 'btn', href: '#/today' }, 'Go to Today'))));
}

window.addEventListener('error', (e) => {
  if (main.querySelector('.error')) return;
  fatal('The app hit a problem. Your progress is safe on this device.', e.message);
});
window.addEventListener('unhandledrejection', (e) => {
  if (main.querySelector('.error')) return;
  fatal('The app hit a problem. Your progress is safe on this device.', e.reason && e.reason.message ? e.reason.message : e.reason);
});

async function boot() {
  await initStore();
  applySettings();

  // The data version comes from PUBLISHED-FROM.json and the app version.
  const plain = browserGetJson(null);
  let publishedText = '';
  try {
    publishedText = await plain(PATHS.published, { text: true });
    app.published = JSON.parse(publishedText);
  } catch {
    app.published = null;
  }
  app.version = dataVersion(publishedText, APP_VERSION);
  const previous = app.store.getMeta('dataVersion');
  if (previous !== app.version) app.store.setMeta('dataVersion', app.version); // progress is kept; ids are matched as they load
  const getJson = browserGetJson(app.version);
  app.getText = (p) => getJson(p, { text: true });
  app.loader = createLoader(getJson);

  try {
    const [tosJson, index] = await Promise.all([getJson(PATHS.tos), app.loader.getIndex()]);
    app.tos = buildTos(tosJson);
    app.index = index;
    // "Covered in" pointers: loaded once in the background and kept.
    app.loader.getVideos().then((v) => { app.videos = v; }).catch(() => { app.videos = null; });
  } catch (err) {
    fatal(navigator.onLine === false
      ? 'You are offline, and the app has not been saved on this device yet. Open it once with a connection.'
      : 'The question list could not be opened. Please try again.', err.message);
    return;
  }

  registerWorker();
  window.addEventListener('hashchange', route);
  document.getElementById('btn-settings').addEventListener('click', () => { closeModal(); location.hash = '#/settings'; });
  document.getElementById('btn-help').addEventListener('click', () => openHelp(currentTab));
  const dlg = document.getElementById('modal');
  dlg.addEventListener('click', (e) => { if (e.target === dlg) closeModal(); });
  route();
}

function registerWorker() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('sw.js').then(() => {
    const tell = () => navigator.serviceWorker.controller && navigator.serviceWorker.controller.postMessage({ type: 'data-version', version: app.version });
    tell();
    navigator.serviceWorker.addEventListener('controllerchange', tell);
    document.documentElement.dataset.sw = 'registered';
  }).catch(() => {
    document.documentElement.dataset.sw = 'failed';
  });
}

const TITLES = { today: 'Today', learn: 'Learn', practice: 'Practice', review: 'Review', progress: 'Progress', settings: 'Settings', about: 'About', profiles: 'Profiles', mistakes: 'Review mistakes', flagged: 'Flagged questions and my notes', drill: 'Topic drill', quiz: 'Practice', result: 'Results', exam: 'Timed exam', 'exam-result': 'Exam results', rapid: 'Rapid fire', cards: 'Flashcards' };
// Which tab is lit for each screen.
const TAB_OF = { today: 'today', learn: 'learn', drill: 'learn', practice: 'practice', quiz: 'practice', result: 'practice', exam: 'practice', 'exam-result': 'practice', rapid: 'practice', cards: 'learn', review: 'review', mistakes: 'review', flagged: 'review', progress: 'progress' };
// Links of the first version.
const OLD = { '': 'today', home: 'today', subject: 'learn' };
let currentTab = 'today';

async function route() {
  const view = h('div', { class: 'view' });
  const parts = (location.hash.replace(/^#\/?/, '') || '').split('/').map(decodeURIComponent);
  let name = parts[0] || '';
  if (name in OLD) {
    name = OLD[name];
    history.replaceState(null, '', `#/${name}${parts[1] ? `/${parts[1]}` : ''}`);
  }
  if (name !== 'quiz') leaveQuiz();
  if (name !== 'exam') leaveExam();
  if (name !== 'rapid') leaveRapid();
  if (name !== 'cards') leaveCards();
  closeModal();
  loadProfile();
  main.replaceChildren(view);
  window.scrollTo(0, 0);
  currentTab = TAB_OF[name] || currentTab;
  document.querySelectorAll('[data-nav]').forEach((a) => {
    if (a.dataset.nav === TAB_OF[name]) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  const chip = document.getElementById('profile-chip');
  if (chip) chip.textContent = app.profile ? app.profile.name : '';

  const needsProfile = !['about', 'welcome', 'profiles'].includes(name);
  if (!app.profile && needsProfile) {
    profilesScreen(view, { first: true });
    focusTitle('Welcome');
    return;
  }
  try {
    switch (name) {
      case 'today': todayScreen(view); break;
      case 'learn': learnScreen(view, parts[1]); break;
      case 'practice': practiceScreen(view); break;
      case 'review': reviewScreen(view); break;
      case 'progress': progressScreen(view); break;
      case 'drill': drillScreen(view, parts[1], parts[2]); break;
      case 'mistakes': mistakesScreen(view); break;
      case 'flagged': await flaggedScreen(view); break;
      case 'settings': settingsScreen(view); break;
      case 'about': await aboutScreen(view); break;
      case 'profiles': profilesScreen(view, { first: !app.profile }); break;
      case 'welcome': profilesScreen(view, { first: true }); break;
      case 'quiz': quizScreen(view); break;
      case 'result': resultScreen(view); break;
      case 'exam': await examScreen(view); break;
      case 'exam-result': examResultScreen(view); break;
      case 'rapid': rapidScreen(view); break;
      case 'cards': cardsScreen(view); break;
      default:
        view.append(h('h1', { text: 'Page not found' }), h('p', {}, h('a', { href: '#/today' }, 'Go to Today')));
    }
  } catch (err) {
    fatal('This screen could not be shown. Your progress is safe on this device.', err.message);
  }
  if (view.isConnected) focusTitle(TITLES[name], !['quiz', 'exam', 'rapid', 'cards'].includes(name));
}

function focusTitle(title, focus = true) {
  document.title = title ? `${title} · PNLE Question Bank` : 'PNLE Question Bank';
  const h1 = main.querySelector('h1');
  if (h1 && focus) {
    h1.tabIndex = -1;
    h1.focus({ preventScroll: true });
  }
}
boot().catch((err) => fatal('The app could not start. Please try again.', err && err.message));
