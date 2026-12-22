// Built-in song lists and the pickers that draw from them. No browser APIs, so tests can import it.
import { norm, titleForms } from './match.js?v=202612222224-d12fd4';
import { GENRES as GENRE_TEXT } from './genres.js?v=202612222224-d12fd4';
import { ANIME_TEXT, ANIME_TOP } from './anime.js?v=202612222224-d12fd4';

// One song per line: year | title | artist; second artist
// The year is the first release (single or album, whichever came first) of that artist's own recording.
const VARIETY = `
1950 | Tennessee Waltz | Patti Page
1951 | Hey, Good Lookin' | Hank Williams
1951 | How High the Moon | Les Paul; Mary Ford
1952 | Singin' in the Rain | Gene Kelly
1952 | Jambalaya (On the Bayou) | Hank Williams
1953 | Your Cheatin' Heart | Hank Williams
1953 | That's Amore | Dean Martin
1954 | Rock Around the Clock | Bill Haley; The Comets
1954 | Mr. Sandman | The Chordettes
1954 | Sh-Boom | The Chords
1954 | Earth Angel | The Penguins
1955 | Tutti Frutti | Little Richard
1955 | Maybellene | Chuck Berry
1955 | Only You (And You Alone) | The Platters
1955 | Cry Me a River | Julie London
1956 | Heartbreak Hotel | Elvis Presley
1956 | Hound Dog | Elvis Presley
1956 | I Walk the Line | Johnny Cash
1956 | Day-O (The Banana Boat Song) | Harry Belafonte
1956 | Blueberry Hill | Fats Domino
1956 | I Put a Spell on You | Screamin' Jay Hawkins
1957 | Jailhouse Rock | Elvis Presley
1957 | Great Balls of Fire | Jerry Lee Lewis
1957 | Peggy Sue | Buddy Holly
1957 | You Send Me | Sam Cooke
1958 | Johnny B. Goode | Chuck Berry
1958 | La Bamba | Ritchie Valens
1958 | All I Have to Do Is Dream | The Everly Brothers
1958 | Fever | Peggy Lee
1959 | What'd I Say | Ray Charles
1959 | Put Your Head on My Shoulder | Paul Anka
1959 | Ne me quitte pas | Jacques Brel

1960 | The Twist | Chubby Checker
1960 | Georgia on My Mind | Ray Charles
1960 | Non, je ne regrette rien | Édith Piaf
1961 | Stand by Me | Ben E. King
1961 | Can't Help Falling in Love | Elvis Presley
1961 | Hit the Road Jack | Ray Charles
1963 | Ring of Fire | Johnny Cash
1963 | Be My Baby | The Ronettes
1963 | Twist and Shout | The Beatles
1964 | The House of the Rising Sun | The Animals
1964 | Oh, Pretty Woman | Roy Orbison
1964 | You Really Got Me | The Kinks
1964 | Fly Me to the Moon | Frank Sinatra
1964 | The Girl from Ipanema | Stan Getz; João Gilberto; Astrud Gilberto
1965 | (I Can't Get No) Satisfaction | The Rolling Stones
1965 | Like a Rolling Stone | Bob Dylan
1965 | Yesterday | The Beatles
1965 | Unchained Melody | The Righteous Brothers
1965 | La Bohème | Charles Aznavour
1966 | Good Vibrations | The Beach Boys
1966 | Paint It, Black | The Rolling Stones
1967 | Respect | Aretha Franklin
1967 | Light My Fire | The Doors
1967 | Purple Haze | Jimi Hendrix
1967 | What a Wonderful World | Louis Armstrong
1968 | Hey Jude | The Beatles
1968 | (Sittin' On) The Dock of the Bay | Otis Redding
1968 | Mrs. Robinson | Simon & Garfunkel
1969 | Space Oddity | David Bowie
1969 | Fortunate Son | Creedence Clearwater Revival
1969 | Suspicious Minds | Elvis Presley

1970 | Paranoid | Black Sabbath
1970 | Let It Be | The Beatles
1970 | Bridge over Troubled Water | Simon & Garfunkel
1971 | Imagine | John Lennon
1971 | Stairway to Heaven | Led Zeppelin
1971 | What's Going On | Marvin Gaye
1971 | Take Me Home, Country Roads | John Denver
1972 | Superstition | Stevie Wonder
1972 | Smoke on the Water | Deep Purple
1972 | Rocket Man | Elton John
1973 | Jolene | Dolly Parton
1973 | Killing Me Softly with His Song | Roberta Flack
1974 | Sweet Home Alabama | Lynyrd Skynyrd
1974 | Waterloo | ABBA
1975 | Wish You Were Here | Pink Floyd
1975 | Born to Run | Bruce Springsteen
1976 | Dancing Queen | ABBA
1976 | Hotel California | Eagles
1977 | Dreams | Fleetwood Mac
1977 | Stayin' Alive | Bee Gees
1977 | I Feel Love | Donna Summer
1977 | Three Little Birds | Bob Marley; The Wailers
1977 | Ti amo | Umberto Tozzi
1977 | God Save the Queen | Sex Pistols
1978 | September | Earth, Wind & Fire
1978 | I Will Survive | Gloria Gaynor
1978 | Wuthering Heights | Kate Bush
1979 | Another Brick in the Wall, Pt. 2 | Pink Floyd
1979 | Highway to Hell | AC/DC
1979 | London Calling | The Clash
1979 | Don't Stop 'Til You Get Enough | Michael Jackson

1980 | Back in Black | AC/DC
1980 | The Winner Takes It All | ABBA
1980 | Love Will Tear Us Apart | Joy Division
1981 | In the Air Tonight | Phil Collins
1981 | Under Pressure | Queen; David Bowie
1981 | Tainted Love | Soft Cell
1981 | Sarà perché ti amo | Ricchi e Poveri
1982 | Africa | Toto
1982 | Eye of the Tiger | Survivor
1982 | Should I Stay or Should I Go | The Clash
1983 | Sweet Dreams (Are Made of This) | Eurythmics
1983 | Blue Monday | New Order
1983 | 99 Luftballons | Nena
1983 | Girls Just Want to Have Fun | Cyndi Lauper
1984 | Wake Me Up Before You Go-Go | Wham!
1984 | Purple Rain | Prince
1984 | Like a Virgin | Madonna
1984 | Born in the U.S.A. | Bruce Springsteen
1985 | Running Up That Hill (A Deal with God) | Kate Bush
1985 | Rock Me Amadeus | Falco
1985 | Everybody Wants to Rule the World | Tears for Fears
1986 | Livin' on a Prayer | Bon Jovi
1986 | The Final Countdown | Europe
1987 | Never Gonna Give You Up | Rick Astley
1987 | I Wanna Dance with Somebody (Who Loves Me) | Whitney Houston
1987 | With or Without You | U2
1987 | Sweet Child O' Mine | Guns N' Roses
1988 | Fast Car | Tracy Chapman
1988 | Where Is My Mind? | Pixies
1989 | Like a Prayer | Madonna
1989 | Lambada | Kaoma

1990 | Nothing Compares 2 U | Sinéad O'Connor
1990 | Vogue | Madonna
1990 | Enjoy the Silence | Depeche Mode
1990 | U Can't Touch This | MC Hammer
1991 | Losing My Religion | R.E.M.
1991 | Under the Bridge | Red Hot Chili Peppers
1991 | Nothing Else Matters | Metallica
1992 | I Will Always Love You | Whitney Houston
1992 | Killing in the Name | Rage Against the Machine
1992 | Rhythm Is a Dancer | Snap!
1993 | Loser | Beck
1994 | Zombie | The Cranberries
1994 | All I Want for Christmas Is You | Mariah Carey
1994 | Juicy | The Notorious B.I.G.
1995 | Gangsta's Paradise | Coolio; L.V.
1995 | You Oughta Know | Alanis Morissette
1995 | Common People | Pulp
1995 | Con te partirò | Andrea Bocelli
1996 | Wannabe | Spice Girls
1996 | Killing Me Softly With His Song | Fugees
1997 | Bitter Sweet Symphony | The Verve
1997 | Around the World | Daft Punk
1997 | Barbie Girl | Aqua
1997 | My Heart Will Go On | Celine Dion
1998 | ...Baby One More Time | Britney Spears
1998 | Believe | Cher
1998 | Doo Wop (That Thing) | Lauryn Hill
1999 | I Want It That Way | Backstreet Boys
1999 | No Scrubs | TLC

2000 | The Real Slim Shady | Eminem
2000 | One More Time | Daft Punk
2000 | Ms. Jackson | OutKast
2001 | Can't Get You Out of My Head | Kylie Minogue
2001 | Clint Eastwood | Gorillaz
2001 | Me gustas tú | Manu Chao
2002 | Complicated | Avril Lavigne
2002 | Hurt | Johnny Cash
2003 | Crazy in Love | Beyoncé; JAY-Z
2003 | Seven Nation Army | The White Stripes
2003 | Hey Ya! | OutKast
2003 | In da Club | 50 Cent
2003 | Toxic | Britney Spears
2004 | Take Me Out | Franz Ferdinand
2004 | American Idiot | Green Day
2004 | Gasolina | Daddy Yankee
2005 | Feel Good Inc. | Gorillaz
2005 | Hung Up | Madonna
2006 | Hips Don't Lie | Shakira; Wyclef Jean
2006 | Crazy | Gnarls Barkley
2006 | Rehab | Amy Winehouse
2007 | Umbrella | Rihanna; JAY-Z
2007 | Stronger | Kanye West
2008 | Single Ladies (Put a Ring on It) | Beyoncé
2008 | Poker Face | Lady Gaga
2008 | Sex on Fire | Kings of Leon
2009 | Empire State of Mind | JAY-Z; Alicia Keys
2009 | I Gotta Feeling | Black Eyed Peas
2009 | Alors on danse | Stromae

2010 | Rolling in the Deep | Adele
2010 | Firework | Katy Perry
2010 | Danza Kuduro | Don Omar; Lucenzo
2011 | Levels | Avicii
2011 | Call Me Maybe | Carly Rae Jepsen
2011 | We Found Love | Rihanna; Calvin Harris
2011 | Video Games | Lana Del Rey
2011 | Midnight City | M83
2012 | Gangnam Style | PSY
2012 | Radioactive | Imagine Dragons
2013 | Get Lucky | Daft Punk; Pharrell Williams; Nile Rodgers
2013 | Wake Me Up | Avicii; Aloe Blacc
2013 | Happy | Pharrell Williams
2013 | Papaoutai | Stromae
2014 | Uptown Funk | Mark Ronson; Bruno Mars
2014 | Shake It Off | Taylor Swift
2014 | Chandelier | Sia
2015 | Hello | Adele
2015 | Hotline Bling | Drake
2015 | Can't Feel My Face | The Weeknd
2016 | Formation | Beyoncé
2017 | HUMBLE. | Kendrick Lamar
2017 | Despacito | Luis Fonsi; Daddy Yankee
2017 | New Rules | Dua Lipa
2017 | Havana | Camila Cabello; Young Thug
2018 | This Is America | Childish Gambino
2018 | thank u, next | Ariana Grande
2018 | MALAMENTE | ROSALÍA
2019 | Con Calma | Daddy Yankee; Snow

2020 | Dynamite | BTS
2020 | WAP | Cardi B; Megan Thee Stallion
2020 | Rain On Me | Lady Gaga; Ariana Grande
2020 | DÁKITI | Bad Bunny; JHAYCO
2021 | Easy On Me | Adele
2021 | MONTERO (Call Me By Your Name) | Lil Nas X
2021 | Bad Habits | Ed Sheeran
2021 | Kiss Me More | Doja Cat; SZA
2021 | ZITTI E BUONI | Måneskin
2022 | Anti-Hero | Taylor Swift
2022 | About Damn Time | Lizzo
2022 | BREAK MY SOUL | Beyoncé
2022 | Unholy | Sam Smith; Kim Petras
2022 | Tití Me Preguntó | Bad Bunny
2023 | vampire | Olivia Rodrigo
2023 | Paint The Town Red | Doja Cat
2023 | Padam Padam | Kylie Minogue
2023 | Dance The Night | Dua Lipa
2024 | Good Luck, Babe! | Chappell Roan
2024 | Not Like Us | Kendrick Lamar
2024 | TEXAS HOLD 'EM | Beyoncé
2024 | A Bar Song (Tipsy) | Shaboozey
2024 | APT. | ROSÉ; Bruno Mars
2025 | Golden | HUNTR/X; EJAE; AUDREY NUNA; REI AMI
2025 | Ordinary | Alex Warren
2025 | The Fate of Ophelia | Taylor Swift
2025 | Man I Need | Olivia Dean
2026 | I Just Might | Bruno Mars
2026 | Aperture | Harry Styles
`;

// Long-running members of Spotify's most-streamed list. Fixed, not live.
const HITS = `
1975 | Bohemian Rhapsody | Queen
1981 | Don't Stop Believin' | Journey
1982 | Billie Jean | Michael Jackson
1983 | Every Breath You Take | The Police
1991 | Smells Like Teen Spirit | Nirvana
1992 | Creep | Radiohead
1995 | Wonderwall | Oasis
1998 | Iris | The Goo Goo Dolls
2000 | Yellow | Coldplay
2000 | In the End | Linkin Park
2002 | Without Me | Eminem
2002 | Lose Yourself | Eminem
2003 | Mr. Brightside | The Killers
2003 | Numb | Linkin Park
2008 | Viva La Vida | Coldplay
2011 | Somebody That I Used to Know | Gotye; Kimbra
2012 | Sweater Weather | The Neighbourhood
2012 | Another Love | Tom Odell
2012 | Let Her Go | Passenger
2013 | I Wanna Be Yours | Arctic Monkeys
2013 | Do I Wanna Know? | Arctic Monkeys
2013 | Riptide | Vance Joy
2013 | Take Me to Church | Hozier
2013 | All of Me | John Legend
2013 | Counting Stars | OneRepublic
2014 | Photograph | Ed Sheeran
2014 | Thinking Out Loud | Ed Sheeran
2015 | The Night We Met | Lord Huron
2015 | Stressed Out | Twenty One Pilots
2015 | Love Yourself | Justin Bieber
2015 | The Hills | The Weeknd
2016 | Starboy | The Weeknd; Daft Punk
2016 | One Dance | Drake; Wizkid; Kyla
2016 | Closer | The Chainsmokers; Halsey
2016 | Say You Won't Let Go | James Arthur
2016 | goosebumps | Travis Scott
2017 | Shape of You | Ed Sheeran
2017 | Perfect | Ed Sheeran
2017 | Believer | Imagine Dragons
2017 | rockstar | Post Malone; 21 Savage
2017 | Something Just Like This | The Chainsmokers; Coldplay
2017 | Unforgettable | French Montana; Swae Lee
2018 | Someone You Loved | Lewis Capaldi
2018 | Sunflower (Spider-Man: Into the Spider-Verse) | Post Malone; Swae Lee
2018 | lovely | Billie Eilish; Khalid
2018 | God's Plan | Drake
2018 | SAD! | XXXTENTACION
2018 | Shallow | Lady Gaga; Bradley Cooper
2018 | Happier | Marshmello; Bastille
2019 | Blinding Lights | The Weeknd
2019 | Dance Monkey | Tones And I
2019 | Señorita | Shawn Mendes; Camila Cabello
2019 | Don't Start Now | Dua Lipa
2019 | Circles | Post Malone
2019 | bad guy | Billie Eilish
2019 | Watermelon Sugar | Harry Styles
2019 | Cruel Summer | Taylor Swift
2020 | Heat Waves | Glass Animals
2020 | Levitating | Dua Lipa
2020 | Save Your Tears | The Weeknd
2021 | STAY | The Kid LAROI; Justin Bieber
2021 | good 4 u | Olivia Rodrigo
2021 | drivers license | Olivia Rodrigo
2022 | As It Was | Harry Styles
2022 | Kill Bill | SZA
2023 | Flowers | Miley Cyrus
2024 | BIRDS OF A FEATHER | Billie Eilish
2024 | Die With A Smile | Lady Gaga; Bruno Mars
`;

const parse = (text, extra) => text.split('\n').filter(line => line.trim()).map(line => {
  const [year, title, artists] = line.split(' | ').map(part => part.trim());
  return { title, artists: artists.split('; '), year: Number(year), ...extra };
});

export const SONGS = [...parse(VARIETY), ...parse(HITS, { hits: true })];
export const GENRES = GENRE_TEXT.map(({ id, name, songs }) => ({ id, name, songs: parse(songs) }));

// anime.js: year | title = other spelling | artist = other spelling; second artist | anime; other name
// `anime` holds every accepted name of the show, the usual one first. `alts` and `artistAlts` are how Spotify may write them.
const famous = new Set(ANIME_TOP.split('\n').filter(Boolean));
export const ANIME = ANIME_TEXT.split('\n').filter(line => line.trim()).map(line => {
  const [year, titles, who, shows] = line.split(' | ').map(part => part.trim()), [title, ...alts] = titles.split(' = ');
  const names = who.split('; ').map(name => name.split(' = '));
  return { title, alts, artists: names.map(n => n[0]), artistAlts: names.flatMap(n => n.slice(1)), anime: shows.split('; '), year: Number(year), best: famous.has(shows.split('; ')[0]) };
});

// Titles and names made only of symbols normalise to nothing, so those are compared as written.
const titleKey = title => titleForms(title)[0] ?? title.toLowerCase();
const nameKey = name => norm(name) || name.toLowerCase();

export const songKey = song => `${titleKey(song.title)}|${nameKey(song.artists[0])}`;

function shuffle(list) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// `avoid` holds SONGS entries or songKey strings, the latest last. Avoided songs come after all others,
// and the half that was played longest ago comes before the rest.
function freshFirst(songs, avoid, order) {
  const place = new Map([...avoid].map((x, i) => [x, i]));
  const played = s => place.get(s) ?? place.get(songKey(s)) ?? -1;
  const fresh = songs.filter(s => played(s) < 0), used = songs.filter(s => played(s) >= 0).sort((a, b) => played(a) - played(b));
  const half = Math.ceil(used.length / 2);
  return [fresh, used.slice(0, half), used.slice(half)].flatMap(order);
}

// Most of the hits are from the last fifteen years. With `spread` they come one from each decade in turn, for as long
// as the older ones last: the games about years would otherwise ask whether a song is from 2018 or 2019.
export function pickHits(n, avoid = new Set(), spread = false) {
  return freshFirst(SONGS.filter(s => s.hits), avoid, spread ? acrossDecades : shuffle).slice(0, n);
}

// Shows from MyAnimeList's top 250, unless `all` is asked for.
export const pickAnime = (n, avoid = new Set(), all = false) => freshFirst(all ? ANIME : ANIME.filter(s => s.best), avoid, shuffle).slice(0, n);

// The chosen genres take turns, so each gets its share. A song that belongs to two of them comes once.
export function pickGenres(n, ids, avoid = new Set()) {
  const lists = shuffle(GENRES.filter(g => ids.includes(g.id))).map(g => freshFirst(g.songs, avoid, shuffle).reverse()), out = [], had = new Set();
  while (out.length < n && lists.some(l => l.length)) for (const list of lists) {
    let song; do song = list.pop(); while (song && had.has(songKey(song)));
    if (song && out.length < n) { had.add(songKey(song)); out.push(song); }
  }
  return out;
}

// Every round takes one song from each decade in random order, so any first k songs are spread evenly too.
function acrossDecades(songs) {
  const byDecade = new Map(), out = [];
  for (const song of shuffle(songs)) {
    const decade = Math.floor(song.year / 10);
    byDecade.set(decade, [...(byDecade.get(decade) ?? []), song]);
  }
  while (out.length < songs.length) {
    for (const list of shuffle(byDecade.values())) if (list.length) out.push(list.pop());
  }
  return out;
}

// `from` and `to` are years; a `to` ending in 0 means that whole decade, so (1980, 1990) is 1980-1999.
export function pickYears(n, from = 1950, to = 2026, avoid = new Set()) {
  const first = Math.min(from, to), last = Math.max(from, to);
  const end = last % 10 === 0 ? last + 9 : last;
  return freshFirst(SONGS.filter(s => s.year >= first && s.year <= end), avoid, acrossDecades).slice(0, n);
}

// Matches a song across releases, whose uris differ.
const describe = track => ({ track, title: titleKey(track.title), names: track.artists.map(nameKey) });
const sameSong = (a, b) => a.title === b.title && a.names.some(name => b.names.includes(name));
const unique = list => list.map(describe).reduce((out, t) => out.some(o => sameSong(o, t)) ? out : [...out, t], []);

// Shared songs first, then one from each player in turn; a random player goes first.
// Songs in `avoid` (see freshFirst) wait until their owner has nothing new left. Shared ones wait until the very end.
export function mixPools(a, b, n, avoid = new Set()) {
  const mine = unique(a ?? []), theirs = unique(b ?? []);
  const shared = [], onlyMine = [];
  for (const song of mine) {
    const i = theirs.findIndex(t => sameSong(t, song));
    if (i < 0) { onlyMine.push(song.track); continue; }
    const [twin] = theirs.splice(i, 1);
    const year = Math.min(song.track.year, twin.track.year);   // the later one is a reissue
    shared.push({ ...song.track, year, from: 'both' });
  }
  const played = t => avoid.has(songKey(t));
  const out = shuffle(shared.filter(t => !played(t)));
  const left = [onlyMine, theirs.map(t => t.track)].map(list => freshFirst(list, avoid, shuffle).reverse());
  let turn = Math.random() < 0.5 ? 0 : 1;
  while (left[0].length || left[1].length) {
    if (left[turn].length) out.push({ ...left[turn].pop(), from: turn });
    turn = 1 - turn;
  }
  out.push(...freshFirst(shared.filter(played), avoid, shuffle));
  return out.slice(0, n);
}
