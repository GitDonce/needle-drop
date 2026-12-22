// The games on offer, in the order of the picker. No browser APIs, so tests can import it.
// Classic, Random spot and Non-stop (`classic: true`) live in engine.js and app.js, and are the ones for two phones too. Every other game is one file, modes/<id>.js with modes/<id>.css,
// that is only loaded once somebody picks it: a game that fails to load cannot break the others.
import { html } from '../html.js?v=202612222224-d12fd4';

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
  { id: 'nonstop', classic: true, name: 'Non-stop', line: 'The song just plays. First right answer wins',
    art: picture(TOMATO, html`<path d="M0 42h160v42H0z" fill="${INK}"/><circle cx="58" cy="42" r="28" fill="${YELLOW}" stroke="${INK}" stroke-width="4"/>
      <path d="M50 28v28l22-14z" fill="${INK}"/><path d="M96 24l18 18-18 18M118 24l18 18-18 18" fill="none" stroke="#fff" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>`) },
  { id: 'bomb', name: 'Bomb', line: 'Name the song to pass the bomb before it blows',
    how: 'One of you holds a bomb with a hidden fuse. A song plays: tap the right one of four titles and the bomb goes to the other player with a new song. A wrong tap burns 3 seconds. If it blows up on you, you lose a life. Last one alive wins.',
    art: picture(TOMATO, html`<path d="M0 42h160v42H0z" fill="${COBALT}"/><path d="M92 26c2-12 12-18 26-14" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/>
      <rect x="80" y="20" width="20" height="12" rx="3" transform="rotate(12 90 26)" fill="${INK}"/><circle cx="80" cy="50" r="26" fill="${INK}" stroke="#fff" stroke-width="3"/>
      <ellipse cx="72" cy="50" rx="5" ry="7" fill="#fff"/><ellipse cx="89" cy="50" rx="5" ry="7" fill="#fff"/><circle cx="73" cy="52" r="2.5" fill="${INK}"/><circle cx="88" cy="52" r="2.5" fill="${INK}"/>
      <path d="m120 2 3 7 8-2-4 7 6 5-8 1 1 8-6-5-6 5 1-8-8-1 6-5-4-7 8 2z" fill="${YELLOW}" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>`) },
  { id: 'bluff', name: 'Bluff', line: 'Only one of you sees the song. Truth or lie?',
    how: 'In turn one of you lifts the phone and sees the song and two false ones. Say one of them, lay the phone down and play it. The other says True or Lie. Fooled: 2, with a lie 3. Seen through: 2, plus 1 for the real song. First to 10.',
    art: picture(TOMATO, html`<rect x="58" y="38" width="96" height="13" rx="6.5" fill="#ffb21f" stroke="${INK}" stroke-width="3.5"/>
      <circle cx="52" cy="42" r="31" fill="${YELLOW}" stroke="${INK}" stroke-width="4"/>
      <circle cx="40" cy="35" r="7.5" fill="#fff" stroke="${INK}" stroke-width="2.5"/><circle cx="62" cy="35" r="7.5" fill="#fff" stroke="${INK}" stroke-width="2.5"/>
      <circle cx="43" cy="36" r="3.2" fill="${INK}"/><circle cx="65" cy="36" r="3.2" fill="${INK}"/>
      <path d="M38 58q12 7 25 -3" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>
      <rect x="104" y="8" width="44" height="20" rx="6" fill="#fff"/><path d="M112 26l-4 9 12-8z" fill="#fff"/>
      <path d="m118 18 5 5 9-10" fill="none" stroke="${COBALT}" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>`) },
  { id: 'cover', name: 'Blurry cover', line: 'The album cover clears up while the song plays',
    how: 'The cover starts as a few huge pixels and gets sharper while the song plays. Know it? Slam your side and pick the title from four. Early is worth 5 points, late only 1. A wrong pick locks you out of that song.',
    art: picture(INK, html`<g transform="rotate(-12 74 42)"><rect x="41" y="9" width="66" height="66" rx="4" fill="#fff"/>
      ${[TOMATO, YELLOW, COBALT, YELLOW, COBALT, TOMATO, COBALT, '#fff', YELLOW].map((c, i) => html`<rect x="${45 + i % 3 * 19.4}" y="${13 + Math.floor(i / 3) * 19.4}" width="19.4" height="19.4" fill="${c}"/>`)}</g>
      ${[0, 1, 2, 3, 4].map(i => html`<rect x="134" y="${13 + i * 12}" width="9" height="9" rx="2" fill="${YELLOW}" opacity="${i ? 1 : .3}"/>`)}`) },
  { id: 'team', name: 'Together', line: 'You two against the game. Beat your record',
    how: 'You are one team. Each song, one of you picks the title and the other the year, in 12 seconds. Then you swap. Both right builds the combo up to x5. Both wrong costs one of three hearts. Every fifth song is a boss. Beat your record.',
    art: picture(COBALT, html`<path d="M0 42h160v42H0z" fill="${TOMATO}"/><rect y="27" width="160" height="30" fill="${INK}"/><path d="M18 27h124" stroke="${YELLOW}" stroke-width="4"/>
      ${[52, 80, 108].map((x, i) => html`<path transform="translate(${x - 11} 31) scale(.92)" d="M12 21C5 15.5 2 12 2 8.2 2 5.3 4.2 3 7 3c2 0 3.8 1 5 2.9C13.2 4 15 3 17 3c2.8 0 5 2.3 5 5.2 0 3.8-3 7.3-10 12.8z" fill="${i < 2 ? TOMATO : 'none'}" stroke="#fff" stroke-width="2"/>`)}
      <rect x="112" y="62" width="36" height="16" rx="5" fill="${YELLOW}"/>${year(130, 74.5, 'x3', 12)}`) },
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
