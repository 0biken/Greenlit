import { renderFilm, SUBS, buildEvents, textsAt, DUR } from './film.js';

const cv = document.getElementById('c');
const g = cv.getContext('2d');

await Promise.all(
  [400, 500, 600, 700]
    .flatMap((w) => [`${w} 40px Inter`, `${w} 40px InterTight`, `${w} 40px JBMono`])
    .map((f) => document.fonts.load(f))
);

window.DUR = DUR;
window.EV = buildEvents();
window.SUBS = SUBS;
window.TEXTS = textsAt;

const Q = new URLSearchParams(location.search);
window.render = (t) => renderFilm(g, t, { nosub: Q.has('nosub') });
window.READY = true;
