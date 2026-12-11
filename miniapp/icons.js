// Small UI icons (paths, 24×24) and the class badge as a DOM node.
import { classIcon } from '../src/shared/classes.js';

const P = {
  first: 'M6 6v12M18 6l-8 6 8 6',
  prev: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  last: 'M18 6v12M6 6l8 6-8 6',
  send: 'M4 12l16-8-6 16-3-6.5z',
  back: 'M10 6l-6 6 6 6M4 12h16',
  sync: 'M20 11a8 8 0 0 0-14.5-4.5L4 8M4 4v4h4M4 13a8 8 0 0 0 14.5 4.5L20 16M20 20v-4h-4',
};

export function uiIcon(name, size = 20) {
  const span = document.createElement('span');
  span.className = 'ui-icon';
  span.setAttribute('aria-hidden', 'true');
  span.innerHTML = `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="${P[name]}"/></svg>`;
  return span;
}

export function clsIcon(cls, size = 20) {
  const span = document.createElement('span');
  span.className = 'cls-icon';
  span.setAttribute('aria-hidden', 'true');
  span.innerHTML = classIcon(cls, { size });
  return span;
}
