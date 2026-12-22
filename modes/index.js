// The games on offer, in the order of the picker. No browser APIs, so tests can import it.
// Classic and Random spot (`classic: true`) live in engine.js and app.js, and are the ones for two phones too. Every other game is one file, modes/<id>.js with modes/<id>.css,
// that is only loaded once somebody picks it: a game that fails to load cannot break the others.
import { html } from '../html.js?v=202612222043-d84e72';

const INK = '#14110f', TOMATO = '#ff5a3c', COBALT = '#1f3fd6', YELLOW = '#ffd23f';
const year = (x, y, text, size = 13, fill = INK) => html`<text x="${x}" y="${y}" text-anchor="middle" font-family="'Dela Gothic One','Arial Black',sans-serif" font-size="${size}" fill="${fill}">${text}</text>`;
const picture = (back, inside) => html`<svg viewBox="0 0 160 84" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="160" height="84" fill="${back}"/>${inside}</svg>`;

// `line` is the rule on the picker's card, `how` the longer one under "How to play".
export const GAMES = [
  { id: 'classic', classic: true, name: 'Classic', line: 'Buzz first, name the song, then guess its year',
    art: picture(COBALT, html`<path d="M0 42h160v42H0z" fill="${TOMATO}"/><circle cx="80" cy="42" r="31" fill="${INK}"/>
      <circle cx="80" cy="42" r="23" fill="none" stroke="#3b342e" stroke-width="1.5"/><circle cx="80" cy="42" r="17" fill="none" stroke="#3b342e" stroke-width="1.5"/>
      <circle cx="80" cy="42" r="11" fill="${YELLOW}"/><circle cx="80" cy="42" r="2.4" fill="${INK}"/>
      <path d="M118 12v30l-12 17" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="118" cy="12" r="6" fill="#fff"/>`) },
  { id: 'random', classic: true, name: 'Random spot', line: 'Classic, but the song starts somewhere in the middle',
    art: picture(YELLOW, html`<path d="M12 42h136" stroke="${INK}" stroke-width="5" stroke-linecap="round" opacity=".25"/>
      ${[8, 20, 12, 28, 16, 34, 22, 40, 26, 14, 32, 18, 10].map((h, i) => html`<rect x="${14 + i * 10.5}" y="${42 - h / 2}" width="5" height="${h}" rx="2.5" fill="${i >= 7 ? TOMATO : INK}"/>`)}
      <path d="M86 6v72" stroke="${INK}" stroke-width="3"/><path d="M78 4h16l-8 11z" fill="${INK}"/>`) },
  { id: 'timeline', name: 'Timeline', line: 'Put each song in the right place in your row of years',
    how: 'Take turns. A song plays and you put it where it belongs in your row of years. Right: the card is yours. Wrong: the other player may steal it into their row. The first full row wins.',
    art: picture(COBALT, html`<path d="M10 62h140" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".5"/>
      ${[[12, '1969'], [112, '2004']].map(([x, y]) => html`<rect x="${x}" y="34" width="36" height="42" rx="5" fill="#fff"/>${year(x + 18, 60, y, 11)}`)}
      <g transform="rotate(-8 80 34)"><rect x="60" y="8" width="40" height="46" rx="5" fill="${YELLOW}" stroke="${INK}" stroke-width="3"/>${year(80, 38, '?', 22)}</g>`) },
  { id: 'bid', name: 'Bid', line: 'Dare to name it in fewer seconds, then prove it',
    how: 'You both see the decade, then take turns daring lower, from 10 seconds to 1, each on your own end of the ladder. When the other says Prove it, you hear exactly that much and name the song or the artist. A miss gives them the points.',
    art: picture(INK, html`${[['10', 124, '#fff'], ['7', 96, '#fff'], ['5', 70, '#fff'], ['3', 46, YELLOW]].map(([n, w, fill], i) => html`
      <rect x="${80 - w / 2}" y="${6 + i * 19}" width="${w}" height="15" rx="4" fill="${fill}"/>${year(80, 18.5 + i * 19, `${n}s`, 11)}`)}`) },
  { id: 'quick', name: 'Quick pick', line: 'Four titles, one song. The first right tap pulls the rope',
    how: 'The song plays and you both see the same four titles. The first right tap pulls the record one step your way, a wrong tap locks you out of that song. From your third song in a row you pull double. Pull the record to your end to win.',
    art: picture(TOMATO, html`${[[14, 10, '#fff'], [84, 10, '#fff'], [14, 30, YELLOW], [84, 30, '#fff']].map(([x, y, fill]) => html`<rect x="${x}" y="${y}" width="62" height="15" rx="5" fill="${fill}"/>`)}
      <path d="m24 38 5 5 9-10" fill="none" stroke="${INK}" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M0 66h160" stroke="${INK}" stroke-width="6"/><path d="M0 66h160" stroke="#fff" stroke-width="2" stroke-dasharray="7 5"/><circle cx="58" cy="66" r="9" fill="${YELLOW}" stroke="${INK}" stroke-width="3"/>`) },
  { id: 'older', name: 'Older or newer', line: 'Is this song older or newer than the year on the card?',
    how: 'A year card lies on the table. You both pick in secret: is the song older or newer? Wrong costs one of three lives, a run of right answers scores more. Lose your last life and you lose. Both out on the same song: the most points win.',
    art: picture(COBALT, html`<rect x="46" y="12" width="68" height="60" rx="8" fill="#fff"/>${year(80, 50, '1987', 19)}
      <path d="M12 34h22L23 54z" fill="${TOMATO}"/><path d="M126 50h22l-11-20z" fill="${YELLOW}"/>`) },
];

export const gameById = id => GAMES.find(g => g.id === id) ?? null;
// What a game file has to export. See CONTRACT.md in the main folder.
export const NEEDED = ['newGame', 'apply', 'screen'];
