# Needle Drop

A guess-the-song game for two people. A few seconds of a song play from the start. If nobody knows it, the song plays on for fewer points. Then you both guess the year.

On one phone there are four more games with the same songs: Timeline, Bid, Quick pick and Older or newer. See "The other games" below.

The simplest way to play: one phone, both of you, real Spotify songs. You need no computer and no server of your own, only a free web page that holds the game's files.

## Set it up on your phone

You need a Spotify Premium account and a free GitHub account. All of this works in the phone's browser.

1. **Put the game online.** The `gh-pages` branch holds the files from the `public` folder. In this repository open Settings, then Pages, choose "Deploy from a branch", then `gh-pages` and `/ (root)`, and save.

   After a minute or two the game is at `https://YOUR-NAME.github.io/needle-drop/`. On a free GitHub account the repository has to be public for this. Your Spotify password is never in it.
2. **Create a Spotify app** at [developer.spotify.com/dashboard](https://developer.spotify.com/dashboard):
   - Redirect URI: `https://YOUR-NAME.github.io/needle-drop/` (your own address, with the slash at the end)
   - APIs used: Web API and Web Playback SDK
3. In the app's settings, open User Management and add the name and Spotify email of everyone who will sign in, yourself included.
4. **Connect the two.** Copy the app's Client ID. On the `gh-pages` branch choose Add file, then Create new file, name it `config.json` and paste this with your own ID:

   ```
   {"clientId":"paste-your-client-id-here","static":true}
   ```

   The Client ID is not a secret. Never put the Client Secret there, the game does not need it.
5. Wait a minute, open your game's address, choose "Play on this phone" and sign in to Spotify.

Without `config.json` the game still opens, but only with the demo tunes. If Spotify says that the redirect URI is invalid, compare the address in step 2 with the game's address letter by letter.

## Where the music plays

Under "Where does it play?" you can choose:

- **This browser.** The simplest, but it can stay silent on an iPhone.
- **The Spotify app** on the same phone. If it is not found, open the Spotify app, play any song and pause it. Then go back to the game and press Refresh devices.

The game remembers your choice. If a song will not start, choose Try again, Change sound or Skip song.

## Which songs

- **Big hits:** a fixed list of songs known to be among the most streamed. It is not a live chart, because Spotify does not offer one.
- **Both of you:** songs you both like, then a fair mix of the top and liked songs of each of you. Your friend has to be added as a user (step 3, up to five people). On two phones they sign in on their own phone. On one phone they sign in once on yours, and that sign-in is only used to read their songs and is not kept. If Spotify shows the wrong account, choose "Not you?".
- **By genre:** pick one or more of twelve genres. They take turns.
- **Anime:** openings, endings and film songs, from shows in MyAnimeList's top 250 or from all of them. You name the anime and the song instead of the artist.
- **Through the years:** songs from 1950 to 2026. Pick one decade, or a first and a last.
- **My music:** your liked songs, your top songs, or a playlist you made or collaborate on.
- **Demo tunes:** eight classical and traditional tunes, no Spotify needed.

## Rules and points

These are the rules of Classic, the first choice under "Which game?".

| Clip | Easy | Normal | Hard | Title | Artist |
| --- | --- | --- | --- | --- | --- |
| 1st | 5 s | 2 s | 1 s | 100 | 100 |
| 2nd | 10 s | 5 s | 2 s | 80 | 80 |
| 3rd | 15 s | 10 s | 4 s | 60 | 60 |
| 4th | 20 s | 20 s | 8 s | 40 | 40 |
| 5th | 30 s | 30 s | 16 s | 20 | 20 |

- **Clips:** the times are how much of the song you have heard in total. Each clip carries on where the last one stopped. Tap the record again to hear everything so far from the beginning.
- **Year:** exact 60, one year off 40, up to three off 20, up to five off 10.
- **Two phones:** each player has the whole screen. You both guess at every clip, and both can score. Once one of you has answered, the other has 13 seconds.
- **One phone:** buzz first and answer within 45 seconds. If you miss something, the other player can steal it. In the Random spot game, songs start somewhere in the middle. When the guessing is over, the chorus plays until the next song. It is found with timed lyrics from lrclib.net (title and artist are sent there), or guessed from the length of the song.

The last part keeps playing until one of you passes or taps Year, also after wrong answers. Skip goes to the next song at once. If you buzzed and have no idea, Give up lets the other one answer. On two phones, Give up leaves the song to the other player.

**Non-stop:** the song just plays and the first right answer takes it, without parts and without a year. It works on one phone and on two.

**Spotify for both of you:** connect on the main page. Player 2 can connect there too, or on their own phone. Player 2's song list stays on the phone until you tap Remove; their sign-in is not kept.

The other games keep the song playing until you both decide as well, and one pass gives the other player 5 seconds. "Skip this song" is in the menu of every game that can skip.

If you buzzed too early, Cancel takes it back and the song plays on. If one of you presses Pass while listening, the other has 5 seconds to buzz, then you both guess the year. If you both pass, or the other one guesses wrong, it goes there at once. On two phones a pass gives the other player 6 seconds instead of 13.

Tap Speak to answer by voice (the phone's own speech recognition, from Apple or Google), or type a few letters and pick a suggestion. When the far player answers, the screen turns to them.
- Typos are fine. One of title or artist is enough to score.
- If a year is wrong, fix it with "Wrong year?" after the answer. The points follow.

## Switching games

Tap the menu during a game, or "Switch game" at the end, and tap another game. It starts at once. Your names and song list stay, and the score starts again. On two phones both of you can do this, between Classic and Random spot. "Songs" at the end goes back to the setup.

## The other games

Pick one under "Which game?" when you play on one phone. The phone lies between you: player 1 sits at the near side, player 2 at the far side and reads upside down. The songs come from the same lists as in Classic. More are added while you play, and no song comes twice in a game. Two phones play Classic and Random spot.

The rules of the picked game are shown under the picker, and during a game under "How to play" in the menu. In every game a tap on the record plays the song, the tap that ends an answer starts the next song, and the title is only shown at the answer, where the chorus plays. "Skip song" appears when a song will not play.

**Bomb.** One of you holds a bomb with a hidden fuse, 20 to 45 seconds long.

- The holder hears a song and sees four titles. The right one passes the bomb, and the other player gets a new song at once.
- A wrong title burns 3 seconds. The fuse burns only while the song sounds, and ticks faster near the end.
- If it blows up on you, you lose a life. The last one with a life wins.

**Bluff.** You take turns lying, or not.

- One of you lifts the phone and holds "Hold to look": the real song and two false ones show only while the button is held. With another finger, tap the one you claim it is. Lay the phone down and play the song.
- The other player hears it and says True or Lie.
- A believed lie is 3 points for the liar, a doubted truth 2. Whoever judges right gets 2, and for a caught lie 1 more for naming the real song.
- First to 10.

**Blurry cover.** The album cover lies between you as a few huge pixels and gets sharper every 5 seconds while the song plays.

- Slam your side when you know it. The song freezes and you have 6 seconds to pick the title from four.
- Right: 5 points at the blurriest, down to 1. Wrong or too late: you sit this song out and it goes on for the other player.
- Songs without a cover are left out. If covers cannot be loaded, the game draws its own.

**Together.** You are one team and play for a record that is kept on the phone.

- Each song, one of you picks the title and the other the year, both from four, within 12 seconds. Then you swap.
- A right answer is 100 points and up to 50 more for speed. When both are right the combo grows, up to 5 times the points.
- Both wrong costs one of three hearts. Three songs in a row with both right bring a heart back.
- Every fifth song is a boss: 6 seconds, double points.

**Timeline.** Each of you has a row of year cards and starts with one.

- On your turn a song plays for up to 30 seconds. Tap the gap in your row where it belongs, then "Lock it in". The screen turns to whoever's turn it is.
- Right: the card is yours. Wrong, or "Pass": the other player may put it in their own row to steal it.
- A song from the same year as a card is right on either side of it.
- The first row of 5 or 7 cards wins. You both get the same number of turns, so two full rows are a tie.

**Bid.** You both see the song's decade and which list it is from. Nobody has heard it yet.

- Take turns daring lower on the ladder: "I can name it in 10 seconds", 7, 5, 3, 2 or 1. Every rung has an end for each of you, and you bid by tapping your own end. You may jump rungs. The one who opens may pass instead; two passes skip the song.
- When it is your move you can say "Prove it" instead of going lower. That tap plays exactly as many seconds as the other player bid.
- The bidder says or types the title or the artist within 13 seconds, on a screen turned to them. Typos are fine.
- Right: the bidder gets the points of that rung. Wrong or too late: you get them.
- The first to 10, 15 or 25 points wins.

| Bid | 10 s | 7 s | 5 s | 3 s | 2 s | 1 s |
| --- | --- | --- | --- | --- | --- | --- |
| Points | 1 | 2 | 3 | 4 | 5 | 6 |

**Quick pick.** A tug of war with no typing.

- When the song starts, both halves show the same four titles with their artists. After "Next song" the song plays for a second before they appear.
- The first right tap wins the song and pulls the record one step along the rope to that player. From your third song in a row you pull two steps.
- A wrong tap locks you out of that song and strikes that title for both. If you are both wrong, nobody pulls. If you both pass, the song is skipped.
- Pull the record into the ring at your end to win. The rope is 4, 5 or 7 pulls long from the middle.

**Older or newer.** A year card lies in the middle and a song plays.

- Each of you picks in secret on your own half: is the song older or newer than the card? A pick can be changed until the other one is in. The screen only shows "Locked", but hide your thumb.
- Both answers are turned over together. A song from the same year as the card is right for both.
- Wrong costs one of your three lives. Right scores 1 point, then 2, 3, 4 and at most 5 while you stay right.
- The song's year is the next card.
- Lose your last life and you lose the game. If you both lose it on the same song, or the songs run out, the most points win. With equal points, the one with more lives wins.
- "Pass" asks to skip the song: it is skipped when you both pass. If the other player answers instead, the song is played and you are asked again.
- With Big hits, this game and Timeline take songs from all decades in turn, because most of the hits are from the last few years.

Timeline, Bid and Older or newer judge by the year of the first release. If a year is wrong, fix it with "Wrong year?" at the answer: cards, lives and points follow.

The eight demo tunes are few. A game with them ends when they run out, and whoever is ahead wins.

## Good to know

- **Keep it private.** Spotify's developer policy does not allow games. Play it with friends only, and expect that Spotify could block the app.
- **Premium is required** for whoever plays the music and, under Spotify's 2026 rules, for the owner of the Spotify app.
- **There is a user limit.** Spotify currently allows about five people per app, and each has to be added by hand.
- **No peeking.** The Spotify app and the lock screen show the song's name.
- **Years can be off.** Spotify often gives the year of a reissue, so the game looks up the first release on MusicBrainz. The built-in lists use fixed years, mostly not checked against a source.
- **Tested with a stand-in, not the real Spotify.** The full games in the automated tests use fake Spotify and MusicBrainz replies. Try one song before you invite someone.

## Two phones

On GitHub Pages: choose Two phones, set up the game, open the room and send the link. The other player opens it, types a name and joins. Only the host needs Spotify.
The phones find each other through the free public broker of [PeerJS](https://peerjs.com) and then talk directly. The broker sees the room code, not the game.
Both phones on the same Wi-Fi works best. Some mobile networks block direct connections.

### With your own server (optional)

The small server in this folder does the same without PeerJS.

**With a computer, on the same Wi-Fi.** The computer plays the music, and your friend needs no Spotify.

1. Install [Node.js](https://nodejs.org), version 20.12 or newer.
2. Add `http://127.0.0.1:3000/` as another redirect URI in the Spotify app.
3. In this folder, create a file named `.env` with the line `SPOTIFY_CLIENT_ID=paste-your-client-id-here`.
4. Run `npm install`, then `npm start`. If the computer asks, let Node accept connections on private networks.
5. Open `http://127.0.0.1:3000`, choose Two phones and open the room. Your friend opens the address shown there and types the code.

If the phone cannot open the address, check that both are on the same Wi-Fi (not a guest network) and that any VPN is off.

**Without a computer, in different places.** You then both need Premium, because each phone plays its own sound.

1. Put this whole folder in a private GitHub repository.
2. On [Render](https://render.com), create a new Blueprint from that repository and enter your `SPOTIFY_CLIENT_ID` when asked.
3. Add your Render address with a slash at the end, such as `https://your-app.onrender.com/`, as another redirect URI in the Spotify app.

Free servers fall asleep when idle, so the first visit can take a minute. A restart closes open rooms.

## Tests

`npm test` checks the rules and the parts. `npm run test:e2e` plays full games in a browser and needs Playwright (`npm install -g playwright && npx playwright install chromium`).

The browser tests take several minutes. To run a part, give a piece of the test's name: `ONLY="game timeline:" node test/e2e.mjs` plays Timeline only, and `ONLY="hosted game" node test/e2e.mjs` plays each of the four other games once as GitHub Pages serves them.

## Folders

- `public`: the game with automatic playback. Copied to `gh-pages` when it changes, with its subfolder `modes`.
- `public/modes`: the other games of "Which game?". Each is one file with its rules and screens, listed in `index.js` and loaded when it is picked.
- `CONTRACT.md`: what a game file has to export and what the game shell gives it. Read it before you add or change a game.
- `dj`: a version without any Spotify setup, where one player plays the song by hand.
- `test`: `npm test` for the rules, `npm run test:e2e` for full games in a browser with a fake Spotify.
