# Army Rush City

Build your own city from the Stone Age to the AI Empire: it makes the army that stops the silly enemy, in 2D, 3D or FPS. A game for kids that used to live in [kids-games](https://github.com/julientru/kids-games) (`games/armycity/`) and now has its own repo.

The pages are `index.html` (the game), `login.html` and `scores.html`. All the code is strict TypeScript in `src/`, built with Vite (see "Code layout" below). A few modules started as copies of kids-games files and still talk to the same Supabase project: `src/core/i18n.ts` (languages), `src/core/sound.ts` (sounds and music), `src/core/config.ts`, `src/core/accounts.ts` and `src/core/badges.ts` (player accounts, best scores and badges), `src/core/version.ts` and `src/styles/style.css`. They are now TypeScript modules, so they can no longer be copied file for file to or from kids-games' plain scripts: a change made in one repo has to be ported by hand to the other. Wins are still sent as `army` with a `-city` level, so they keep showing in the kids-games Best scores page, and the same browser storage keys are used, so a player signed in on kids-games is signed in here too when both are served from the same site. three.js comes from npm (`three`), not a copied `three.min.js`.

The "Julien's projects" button (the same four-squares icon as in the other games) goes to `../index.html`, the landing page of all of Julien's projects on public-pages.

The browser icon (`public/icons/favicon.svg`, `icons/favicon-32.png` for older browsers, and `icons/apple-touch-icon.png` for phones' home screens) shows three fighters behind a sandbag wall on the striped battle field: a Stone Age stone thrower, a soldier and, in front, the horned robot (the Big Big Boss's look in the Boss parade wave). The all-projects landing page uses the same icon for this game's card.


## One battle, three views: 2D / 3D / FPS

Army Rush, Army Rush 3D and Army Rush FPS used to be three games; they are now one game with a **2D / 3D / FPS** switch under the top bar on the right. It changes the whole picture, the battle and the city, at any time, even in the middle of a battle, and everything goes on as it was: the wave, your army, the enemies on the field, the city.

- **2D**: the field seen from above, drawn on a canvas. Slide your finger on the field (or hold ⬅️ ➡️, or the arrow keys / A D) to move your army.
- **3D**: the same battle in 3D from behind your army (Three.js). Same controls as 2D.
- **FPS**: through your own eyes from behind the wall. Tap or drag to move the cross-hair (or use the mouse); your army shoots at it. Hold ⬅️ ➡️ (or the arrow keys, or keep your finger at a side) to turn and see your soldiers beside you. 85° wide view upright, 135° on its side. Quick knock-outs in a row make a combo.

The view picked last is kept in the browser (`localStorage`, key `army-rush-view`), and `?view=2d`, `?view=3d` or `?view=fps` in the address opens that view. If the device can't show 3D, the 3D and FPS buttons are turned off and the game stays in 2D.

The rules all run in `src/game/army.ts` (the numbers in `src/game/data.ts`), on the same flat 480 × 640 field in every view (x across, y down the field toward you, h = height above the grass for what flies). Each view only draws the battle and turns taps into aiming: `src/views/view2d.ts`, `view3d.ts` and `viewfps.ts`, which all give the same `BattleView` interface (`src/types/view.ts`). The 3D and FPS views share one Three.js battle, `src/views/battle3d.ts`, and only differ in their camera, their depth and their HUD. A view is made the first time it is picked, and kept.

## How to play cards

The first time someone plays Army Rush, a few big cards explain it: the army shoots by itself, how to aim, the 2D / 3D / FPS switch, the boxes, the wall and ❤️, and the King Tank. The first time someone plays Army Rush City, a few more cards explain the city. Only the card about aiming changes with the view (sliding in 2D and 3D, the cross-hair in FPS), so switching to FPS the first time shows just that card. Someone who played before the views were one game sees the card about the switch once. Skip closes the cards, the yellow ❓ button shows them all again, and the battle waits while a card is up. What was seen is kept in the browser (`localStorage`). The code is in `src/game/tutorial.ts`, `src/styles/tutorial.css` and `src/game/strings/tutorial.ts`.

## Army Rush City

Army Rush City is the full Army Rush: the same battle, plus your own city, and the city makes your army. Its sister game, the battle alone (🪖 Army Rush), stays in kids-games. `index.html` has `data-city` on its `<body>`, which turns the city on for good (`always` in `src/city/city.ts`). Its saved battle is `army-city-save` in `localStorage`; the tutorial and the view picked are shared with Army Rush.

In Army Rush City, tap the 🏘️ button to open a map of your own city while the battle goes on. The 2D view shows it in 2D; the 3D and FPS views show it in 3D, in the same cartoon style as the 3D battle (slide sideways on the map to turn around the town). In 3D and FPS, **🔭 Explore my city** (or a tap on the map) opens the city full screen to explore it: **🦅 Fly** over it like a bird or **🚶 Walk** in the streets as the commander, among your people (you go round the houses and through the wall only at its gates). On a phone, the joystick under the left thumb moves, sliding anywhere else looks around, pinch or ➕ ➖ zoom, ⬆️ ⬇️ fly up and down. On a computer, WASD / ZQSD or the arrow keys move, drag the mouse to look, the wheel zooms, Space / Shift fly up and down, V switches Fly / Walk and Esc goes back to the city. It starts as a village with one hut and one person. Give people jobs (🌾 farmer, 👷 brick maker, ⛏️ miner, 🛒 trader, 🐄 cow herder, 🧪 scientist), build houses so more people come, and the city moves up through 20 ages as it grows: Stone Age, First Farmers, Egyptian Empire, Ancient Greece, Roman Empire, Chinese Empire, Viking Age, Middle Ages, Renaissance, Age of Explorers, Industrial Age, Railway Age, Electric Age, Age of Cars, Jet Age, Space Age, Computer Age, Internet Age, Robot Age and AI Empire.

The bigger the city, the more food each person eats. In every new age you can upgrade your houses (one more person in each, and the look of the age), labs (more ideas) and barracks (faster training) in the Build tab.

The ground and walls change with every age, each age leaves its landmark beside the road at the bottom of the map, from the Railway Age the road gets the vehicles of the age and flying machines cross the sky, and day turns to night (windows light up). The main gate leads down to the road, the only way the enemy comes in; the fields and the mine have their own gate on the left of the wall, and the pasture and the brick yard one on the right. The people are all different (men and women, many skin tones, clothes and hats), and each worker carries the tool of their job.

The battle follows your age: its waves come from your age and repeat until you reach the next one, and the AI Empire's waves keep coming until you knock out the King Tank: that wins the game. The city helps: barracks train soldiers, traders' gold buys soldiers, the lab finds the next weapon (each one only once its age is reached), towers on the wall shoot at the enemy (upgrade them in Build, but they always stay one weapon behind your army, so never the mega bomb; the enemy goes for them first, each has its own life bar, you fix them in Build and build a new one when one falls), and bricks make the wall stronger or fix it. A red bar warns you when the enemy attacks or hits your wall or towers, the enemy plants its silly flag in the middle of your town when you lose, and there are 15 calm seconds between waves. With the city on, the battle has no weapon, army or wall boxes: your city makes all that. Only a shield box comes now and then, less often on harder levels. The code is in `src/city/city.ts` (its numbers in `src/city/data.ts`), `src/styles/city.css` and `src/game/strings/city.ts`; `src/city/city3d.ts` only draws the same city in 3D (the city itself stays in `city.ts`), and `src/city/explore.ts` and `src/styles/explore.css` fly and walk in it. The 2D map and the 3D map each have their own canvas, and the one for the current view shows. If the device can't show 3D, the 2D map comes back.

## Sound and music

Old strategy-game style: a war horn at every wave, a galloping battle march with war drums and brass, a calm flute and lute tune on the start screen and in the city, a fanfare when you win and a sad tune when you lose. Every weapon has its own shot sound, enemies go BOING when knocked out, boxes, walls and explosions have theirs, and the city has sounds for building, hiring, a new age, a new weapon from the lab and new soldiers. Every page opens with the sound **off** (🔇): tap the button in the top bar to turn it on (🔊) or off again. Like YouTube, sound that you turned on plays even when the phone is on silent: `src/core/sound.ts` asks for "playback" audio (`navigator.audioSession`, Safari 16.4+) and keeps a silent `<audio>` loop going while the sound is on, because iPhones mute web page sound on silent but not media. The same button and rules work in every game with sound (Army Rush, Hong Kong Ferries, Math Rocket, Times Table Eggs, Wobbly Tower, Deep Sea Adventure, Legoworld and Copy Me). The sound stops while the page is hidden or the battle is paused.

There are no sound files: everything is played on the fly with the Web Audio API by `src/core/sound.ts`, so nothing is copied from another game. The game calls `play("boom")` for an effect, `shot(kind)` for a weapon, `music("battle" | "town" | "epic<age>" | null)` every frame (only a change does something) and puts `soundButton()` in its top bar. The tunes are written as notes in `src/core/sound.ts` (`BATTLE` and `TOWN`), and the music of every age of the city in `src/game/epic-music.ts`.

## Pause and save

During a battle, the ⏸️ button next to the Julien's projects button (or P / Escape on a computer) pauses the battle and the city, with **▶️ Keep playing**, **🔄 Start again** and **Julien's projects**. The city view has its own ⏸️ next to ⚔️ Battle. The battle also pauses by itself when the page is hidden (the phone goes to sleep or you switch app).

While a battle is on, it is saved in the browser every second (`localStorage`, key `army-city-save`, nothing is sent anywhere): the level, the battle and the whole city. When the page opens again with a saved battle, it asks **▶️ Keep playing** or **🔄 Start again**. There is no view in the save: a saved battle comes back in the view you are in. A lost or won battle is not kept. The things flying around (shots, sparks) are not saved, so a battle comes back without them. The code is in `src/game/pause.ts`, `src/styles/pause.css` and `src/game/strings/pause.ts`; `src/city/city.ts` gives its city with `city.save()` and `city.load()`.


## Log in and Best scores

The start, lose and win screens have two buttons under them: **👤 Log in** (or the player's name once signed in) and **🏆 Best scores**.

- `login.html` (code in `src/pages/login.ts`) signs in with the same name and PIN as kids-games, in the same Supabase project, so a player made here plays in kids-games too and the other way round. **▶️ Log in** is for a player who already exists, **🆕 I'm new** makes a new player (the PIN is typed twice so a typo doesn't lock a kid out). Once signed in it goes back to the game (or to the Best scores page with `login.html?next=scores.html`); opened while signed in it shows who it is, with **👋 Log out**. `login.html#new` opens on "I'm new".
- `scores.html` (code in `src/pages/scores.ts`) shows only Army Rush City: **📅 This week** (the top 10 of each level since Monday) and **🏆 All time** (my best on each level, the top 10 of each level, and the bests on this device). The score is the time to win, so the fastest is first.
- Wins made while signed out stay on the device and go to whoever signs in next (as in kids-games). No new table or SQL is needed: everything uses the `players`, `scores` and `best_scores` of kids-games' `supabase/setup.sql`.

Both pages use `src/styles/pages.css` on top of the shared `src/styles/style.css` for the game's darker look. `src/core/accounts.ts` gives `logIn(name, pin)` and `signUp(name, pin)` for a page with its own form.

## Play offline

Once the game has been opened one time with the internet, it works with no internet: the game, the city, all three views, the sounds, the Log in page and the Best scores page all open and play. A service worker (`src/sw/sw.ts`, built to `dist/sw.js`) keeps every file of the site in the browser.

- Wins made offline stay on the device and are sent when the internet is back (`src/core/accounts.ts` already did this). Logging in, **📅 This week** and the Top 10 need the internet and say so; **🏆 All time** still shows the bests on this device.
- Pages come from the network first (so a new version shows as soon as it is published) and from the kept copy if the network fails or takes more than 3 seconds. Scripts, styles and icons come from the kept copy first.
- Every build writes the list of its files and a hash of their contents into `dist/sw.js` (the plugin in `scripts/offline-plugin.ts`). When a new version is published, the next visit with the internet downloads the new files and deletes the old ones.
- The worker is only turned on in the built site (`npm run build-standalone`, `npm run preview` or public-pages), never in `npm run dev`. The "Julien's projects" button leads outside the game, so it only works offline if that page is kept too.

## Code layout

Everything is strict TypeScript (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noPropertyAccessFromIndexSignature` and the other strict flags in `tsconfig.base.json`), linted with typescript-eslint's strictest type-checked rules (`eslint.config.js`), and built by Vite. Each page loads one module from `src/pages/`.

- `src/pages/`: one entry per page (`game.ts`, `login.ts`, `scores.ts`).
- `src/types/`: the shared types and interfaces: the battle (`game.ts`), the city (`city.ts`), what a view gets and gives (`view.ts`), accounts and scores (`accounts.ts`) and the music (`audio.ts`).
- `src/game/`: the battle's rules (`army.ts`), its numbers (`data.ts`), pause and save, the tutorial, the epic music and the translated strings (`strings/`).
- `src/city/`: the city (`city.ts`, `data.ts`), its 3D map (`city3d.ts`) and the explorer (`explore.ts`).
- `src/views/`: the 2D, 3D and FPS views, and the 3D battle the last two share (`battle3d.ts`).
- `src/three/`: the Three.js building blocks every 3D picture shares (`kit.ts`), the soldiers and tanks (`units3d.ts`) and the 2D pictures made from them (`sprites2d.ts`).
- `src/core/`: languages, sound, accounts, badges, the version, the "still playing" ping and turning on offline play (`offline.ts`).
- `src/sw/`: the service worker, type-checked on its own (`tsconfig.sw.json`, with the WebWorker types).
- `src/utils/`: small helpers used everywhere (DOM, 2D canvas drawing, storage, type guards, maths, number and time formatting, Supabase calls).
- `src/styles/`: the stylesheets. `public/`: the icons and `.nojekyll`, copied as they are.

## Run locally

```sh
npm install      # once
npm run dev      # http://localhost:5173 with live reload
```

`?debug` in the address gives `window.armyDebug` to fast-forward the battle from the browser console.

## Version

The version is kept in one place: `APP_VERSION` in `src/core/version.ts` (now **1.4.0**).

## Build and publish

```sh
npm install            # once
npm run ci             # type-checks, lints and builds
npm run build-standalone   # builds everything into ./dist
npm run publish-dist   # empties ../public-pages/docs/army-rush and copies ./dist into it
```

`npm run publish-dist` expects the public-pages repo checked out next to this one (`../public-pages`); it stops without touching anything if `./dist` has not been built or `../public-pages/docs` is missing. It deletes everything inside `docs/army-rush` first, so no old hashed file stays behind. It then also copies the game icon to `docs/army-rush/icon.svg`, `icon-32.png` and `apple-touch-icon.png`, the names the all-projects landing page uses for this game's card (emptying the folder used to delete them, and the card lost its icon). It stops if those icons are missing from `./dist`. Then commit and push public-pages yourself.

Vite bundles and minifies the three pages into `./dist`. Each script and stylesheet gets a hash of its content in its name, so after a new version the browser downloads exactly the files that changed. Links stay relative (`base: "./"`), so the site works from `docs/army-rush` or any other folder.
