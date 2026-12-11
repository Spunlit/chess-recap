import './style.css';
import { renderHome } from './home.js';
import { renderReport } from './report.js';
import { renderProgress } from './progress.js';

const tg = window.Telegram?.WebApp;
if (tg?.initData) document.documentElement.dataset.tg = '1';
tg?.ready();
tg?.expand();

const app = document.getElementById('app');

// Tiny router: ?r=<id> is a report, nothing is the home screen.
export function go(params, { replace = false } = {}) {
  const q = new URLSearchParams(params).toString();
  history[replace ? 'replaceState' : 'pushState'](null, '', q ? `?${q}` : location.pathname);
  route();
}

function route() {
  const q = new URLSearchParams(location.search);
  const id = q.get('r');
  window.scrollTo(0, 0);
  if (id) {
    tg?.BackButton.show();
    renderProgress(app, id, (report) => renderReport(app, report));
  } else {
    tg?.BackButton.hide();
    renderHome(app);
  }
}

tg?.BackButton.onClick(() => (history.length > 1 ? history.back() : go({})));
window.addEventListener('popstate', route);
route();
