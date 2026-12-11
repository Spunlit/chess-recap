// Waits for a report: shows real progress from the worker, then hands over the report.
import { api } from './api.js';
import { h, clear } from './dom.js';

export async function renderProgress(root, id, onReady) {
  clear(root);
  const label = h('p', { class: 'progress-label' }, 'Loading the report…');
  const fill = h('div', { class: 'progress-fill' });
  const box = h('section', { class: 'progress' }, label, h('div', { class: 'progress-track' }, fill));
  root.append(box);

  for (;;) {
    try {
      const report = await api.report(id).catch((e) => (e.code === 404 ? null : Promise.reject(e)));
      if (report) return onReady(report);
      const s = await api.status(id);
      if (s.status === 'unknown') { label.textContent = 'This report is not ready. Send the game to the bot again.'; return; }
      if (s.status === 'error') { label.textContent = `Analysis failed: ${s.error || 'unknown error'}.`; return; }
      if (s.status === 'queued') label.textContent = `Waiting in line, ${s.ahead} ahead`;
      if (s.total) {
        label.textContent = `Analyzing move ${Math.min(s.done, s.total)} of ${s.total}`;
        fill.style.width = `${(100 * s.done) / s.total}%`;
      }
    } catch (e) {
      label.textContent = e.message;
      return;
    }
    await new Promise((r) => setTimeout(r, 600));
  }
}
