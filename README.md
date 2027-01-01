# Cadence Quest ⚡

**Indoor cycling as an RPG, with a coach that plans your training.** Cadence Quest runs in the browser and connects
straight to a Bluetooth smart trainer and handlebar shifters. There's nothing to install, and you don't need an account
or a subscription.

**Ride it:** <https://svantreeck.github.io/cycling/>

## What it does

- **A guided start:** a short setup (about you, your plan, your trainer) leads to a 20-minute First Spin with on-screen
  tips. The Ramp Test that finds your FTP comes next. If you already know your FTP, the coach goes straight to training.
- **Levels and an avatar that gears up:** every minute you ride earns XP, and harder zones earn more. Your avatar's bike
  and kit improve as you level up, and it looks fresh or worn out depending on your recent training load. There are new
  titles all the way to level 100.
- **A garage:** choose the frame, wheels, paint, helmet, kit, colors, skin and hair of your 3D rider, and save outfits. Looks
  never change your speed. New parts and finishes come with levels, and achievements (100 miles, the height of Everest,
  8 good weeks in a row) bring one-of-a-kind ones. From level 50, every ten levels bring a whole new look, up to wheels of light
  at level 100.
- **Fitness stats:** Endurance, Tempo, Threshold, VO₂max and Anaerobic level up based on time spent in each power zone.
- **A coach that suggests today's ride:** set a goal (general fitness, base, raise FTP or an event) and the days you can
  ride. The coach picks each day's workout from your fitness, fatigue and form. It's waiting at the start line on Home,
  where **+** and **−** swap it for a harder or an easier one. Riding the suggestion earns a ×1.5 XP bonus.
- **Training blocks and promotions:** training runs in 4-week blocks (3 build weeks and 1 recovery week), ending with an
  FTP ramp test. Passing it promotes you to the next rank.
- **Over 40 structured workouts:** Zone 2, tempo, sweet spot, threshold, VO₂max, anaerobic and sprint sessions, plus
  an FTP ramp test. The trainer holds the target watts (ERG mode). Workouts adapt to how hard you say they felt.
- **The Grand Tour, a 3D world to ride:** a lake with a short steep climb in the middle, and round it a 6 km mountain, a
  flat river valley, rolling hills, and gardens with bamboo woods and a palace. Pick where to start, and choose your way
  at each junction: a countdown runs to where the roads part, and your way is painted on the road. Climbs, sprints and
  laps are timed, with a ghost of your best to chase.
- **Free ride with virtual gears:** 24 virtual gears that behave like a real cassette. Each shift changes how hard
  each pedal stroke is. Shift them with a Zwift Click or the keyboard.
- **A pacer to follow:** in a free ride, pick Pacer and someone your size rides ahead at the watts you choose. Sitting in
  their draft takes you a little less; come up short and they pull away, then wait for you. It works with any trainer or
  power meter. Times set in the draft don't count as your bests.
- **Realistic speed:** your speed comes from your power, height and weight (rolling resistance, air drag, momentum
  and the hills), so it builds and fades like a real bike: climbs slow you down, and you can coast down the other side. Leveling up brings bike and kit upgrades
  (tires, chain, aero wheels, position, a TT bike…), most of them before level 20, so the same watts go a few mph faster by level 40.
- **A ride screen made for riding hard:** your watts are the biggest thing on it, every number says what it is, and
  nothing that matters takes a small tap. With a Zwift Click connected, everything on the screen has the letter of the
  button that does it. Without one, you tap the same places.
- **Your workout, your way:** tap the steps in the corner (or press A) to skip ahead, start a step over, ride one once
  more, or go back to one you skipped. For 20 seconds after, one press undoes it.
- **Heart rate:** pair a Bluetooth heart-rate monitor to see it live during rides. Average and max appear in the ride
  summary, and heart rate is included in exported rides.
- **Nothing lost:** if the browser closes or crashes mid-ride, the ride so far is saved the next time you open the app.
- **Export your rides:** each ride is recorded second by second and can be exported as a `.tcx` file. Upload it to
  Strava, intervals.icu, TrainingPeaks or Garmin Connect.

## Hardware

| Device | Status |
| --- | --- |
| Wahoo KICKR CORE (v2) | ✅ Tested: ERG, simulation grade, power, cadence, speed |
| Zwift Click v2 (firmware 1.2) | ✅ Tested: shifting, workout controls, battery |
| Other smart trainers that use the standard Bluetooth FTMS protocol (most current Wahoo, Tacx, Elite, Saris and JetBlack models) | Should work, untested |
| Power meters or trainers with only the Bluetooth Cycling Power service | Should work read-only (no ERG), untested |
| Zwift Ride and Zwift Play controllers, original Zwift Click | Same protocol family, untested |
| Heart-rate monitors using the standard Bluetooth Heart Rate service (chest straps, arm bands, watches broadcasting HR) | Should work: shown live and saved in exported rides |

If you try something on the untested list, please open an issue to say whether it worked.

### Browsers

Cadence Quest needs **Web Bluetooth**:

- **Mac, Windows, Linux, Android:** Chrome or Edge.
- **iPad or iPhone:** Safari doesn't support Web Bluetooth, so use the free [Bluefy](https://apps.apple.com/app/id1492822055)
  browser. The 3D world takes iOS or iPadOS 26 or later.
- **Firefox:** not supported.

### Connecting

1. Close Zwift, the Wahoo app and anything else connected to the trainer. A trainer accepts only one controlling app at
   a time.
2. Tap **No trainer** at the upper right of any page, then **Connect**, and pick it from the list.
3. Optional, for Zwift Clicks: if they are paired to your trainer (for example through the KICKR CORE's Zwift bridge),
   unpair them there first. Press a button on the right (+) side to wake it, tap **Connect** at Zwift Click, then
   **Add the other side**.
   - The right side always works, and does everything: **+** and **B** go up and down whatever is in the column at the right
     (gears, watts or a workout's steps), **Y** and **Z** make it harder or easier, and **A** does whatever has an A on the
     screen. Holding **A** pauses a workout, and in a free ride it switches between shifting, ERG and the pacer.
   - The left side needs the Zwift app to unlock it about once a day. Without that it stops after about a minute, so the
     screen shows the right side's buttons.
4. Optional: connect a heart-rate monitor. Wear it first so it wakes up.
5. Next time, the app remembers your devices, and one tap on each connects it again. Chrome can also do that by itself if
   you enable `chrome://flags/#enable-web-bluetooth-new-permissions-backend`.

There's also a built-in **simulator** (trainer, controller and heart rate) if you want to look around without a bike. You
set its watts where you connect it. Its buttons show in browsers without Bluetooth; elsewhere, open the app once with
`?dev` to show them (`?dev=0` hides them again).

## Your data

Everything stays in your browser's local storage. There are no accounts, servers or analytics. Clearing your browser
data deletes your progress, so use **Settings → Data → Save a backup** now and then. Nothing is uploaded anywhere unless
you upload a ride file yourself.

The app asks the browser not to clear your data by itself, and **Settings** says whether it agreed. If
progress can't be saved, the app tells you so you can export a backup first. When storage fills up, the recordings used
for `.tcx` exports are dropped, oldest first, before anything else.

## Development

You need Node 24 or later.

```sh
npm install
npm run dev       # local dev server at http://localhost:5173
npm test          # unit tests (vitest)
npm run build     # type-check, work out the world ahead of time, and production build into dist/
npm run starts    # take the pictures of the starts again (needs Chrome and a graphics card)
npm run workshop  # and the one of the garage's workshop
```

Every push to `main` builds the app and deploys it to GitHub Pages with
[.github/workflows/deploy.yml](.github/workflows/deploy.yml).

Main areas of the code:

| Path | What's there |
| --- | --- |
| `src/ble/` | Bluetooth: FTMS and Cycling Power trainers, the Zwift controller protocol, the simulator |
| `src/game/` | Workouts and the ramp test, the engine that runs them, the coach (training load, blocks, suggestions), XP and stats |
| `src/store/` | App state (zustand) and saving to local storage |
| `src/strava/` | Ride recording and `.tcx` export |
| `src/components/` | The screens, each in a folder with its styles: `ride/` over the 3D view, `home/`, `train/`, `garage/`, `settings/`, and what comes up over them |
| `src/look/` | What the screens share: the font, colors and sizes, the blocks, buttons and bars |
| `src/ride3d/` | The 3D rides: routes, scenery, riders, light and water |

### Adding to the screens

- **Sizes** are in points of the design, `calc(N * var(--u))`: it was drawn for an iPad held sideways, 1180 by 820 of them.
  Text that has to stay readable on a phone, and whatever is tapped, get a smallest size too (`look.css`).
- **A page's style sheet** is fetched with the page and stays from then on, so every selector in it begins with the page's
  own class. `styles.test.ts` fails if one reaches another page.
- **On the ride screen** nothing is drawn by React with each frame, there's no blur behind the blocks, and no shadow on them
  moves: the browser would draw it all again with every frame of the 3D view.
- **A press** of the Click, the keyboard or a finger all come to `controllerAction` (`src/store/controlSlice.ts`), and a page
  says what they do on it with `usePresses`.
- **Where the rider stands** in the 3D view follows from where the numbers begin at the bottom of the screen (`useRoom.ts`,
  `chase.ts`), so a change to those moves the camera too.

### Adding to the 3D rides

They're drawn with three.js's WebGPU renderer; a browser without WebGPU shows a flat rider instead (`src/has3d.ts`).
What stands still, thousands of things, doesn't go through three.js one by one. All their shapes, and where each stands,
lie in a few long lists on the graphics card (`heap.ts`), where shaders look them up (`pulled.ts`). three.js is shown one
of each material, and what it does to draw that is played for all the others (`batches.ts`, `scenery.ts`), so each costs
next to nothing. A few things follow from that:

- **Import** three.js from `three/webgpu`, and its shader language from `src/ride3d/tsl.ts`.
- **Something that moves** has to be marked with `moves(...)` (`scenery.ts`), or it stands still.
- **Changing a material:** use its plain kind (`MeshLambertMaterial` and so on), with `extend(...)` (`shaders.ts`) to
  change how it's drawn. The key has to hold whatever makes two such materials differ.
- **Numbers in shaders that change as you ride** have to be made with `shared(...)` (`tsl.ts`).
- **In shaders, write** `matrix.element(0)`, not `matrix[0]`: see `src/fastArrays.ts`.
- **Many small things in one mesh** that isn't instanced, such as railway sleepers, say how big one is in
  `userData.each` (m), so they're left out once they're too far off to see (`scenery.ts`).
- **A new kind of thing** is drawn a moment after it first comes into view, once the graphics card is ready for it
  (`Later` in `renderer.ts`). Full-screen steps (`passes.ts`) are waited for. Neither shows if the shader is on the list
  that `npm run build` makes (`build/bake.mjs`): the graphics card goes through that while the rider is still on another
  page (`ahead.ts`). The list is made by building the world and drawing it in Node (`bake.ts`), and what's not always there,
  such as a ghost, has to be brought up in it. The build then rides every road, and fails if that asks for anything else.
- **Things there are many of** (`InstancedMesh`) can have eight attributes in all, with where each stands and its color:
  with more, three.js writes another shader for every number of them. Four numbers fit in one (`crowd.ts`).
- **Something along a whole road** is cut into `stretches(...)` (`stretches.ts`), so only what's in view is drawn.
- **Hundreds of the same thing** in different places: `manyLater(...)` (`late.ts`), filled in when you come near.
- **Asking what's near a spot**, for every tree or square of ground: put it in a `Near` (`near.ts`) rather than going
  through a list. The world is five lands big.
- **Every new shader** costs a phone up to half a second when the app is new to it, most of that for the kinds of texture
  it reads. Plain materials share one whatever their color, sides, corner colors, glow or shadows, and one more with a
  picture. Have others differ by a number they're told (`uniform`, `shared`, `tinted`, or an attribute that says it at each
  corner) rather than by their text: `everyRoute.test.ts` names any two that differ only in a number.
- **Changes to three.js itself** belong in `renderer.ts`, and in `texts.ts` for how it writes shaders, so there's one
  place to look when it's updated.

Building the world takes a phone a long time, and most of it comes out the same everywhere. So `npm run build` does it
once, in Node, with a page and a graphics card that only seem to be there (`bake.ts`), for each sky and level of
graphics. What takes long to work out goes into a book: how high the land is, what stands where, and the shapes of it
all (`book.ts`, `packed.ts`). That's some 22 MB, which the app fetches while the rider is still on another page
(`ahead.ts`). A ride then runs the same code, which reads from the book instead of working things out, and works out
whatever hasn't come in time (`shelf.ts`). In development there's no book, so you always see what you've just changed.
For that to go well:

- **Something that takes long to work out** goes through `ready(said, make)`. `said` is a little about how it came to be,
  such as how many parts it has, so that it shows if the book is about something else. `make` can give plain values,
  lists, colors, points and shapes. A `Kit` or a `Sweep` does this by itself. Give it what makes a shape,
  `k.cover('stone', () => ...)`, rather than the shape: with the book there, none of that is made.
- **It has to come out the same on every device and each time:** no `Math.random()`, no clock, and nothing left behind by
  the world before it; what's made once and kept for the next goes in `aside(...)`. Browsers also differ in the last digit
  of a sine, so round a number before anything is decided by it.
- **If it doesn't,** the ride throws away what it has built (`Astray`), and builds the world without the book.

An iPad has no memory of its own for graphics: what's on the card is taken from all there is, and when that's short, Safari
loses its graphics in the middle of a ride. The world is then built again, which takes a few seconds (`card.ts`). So that
it doesn't come to that, `npm run build` also rides every road on a pretend iPad that counts what's on its card, and fails if
it's ever more than a level of graphics may take. Whatever there's much of has to be let go of again once you're far away,
and come back when you do: the shapes of all that stands still (`heap.ts`), the pictures of signs (`signs.ts`) and the plants
in the fields (`farmland.ts`) are. Safari also takes more and more by itself for every view of a picture that stays in use, so
there's a new one now and then (`views.ts`).

**What a ride may cost** is in `budget.ts`: that memory, the triangles and draws of a frame, how much there is to the shaders,
and what's downloaded. Each build prints what it has counted next to that, with where there's most of it, such as `lake@5583`
(5583 m along the lake's road), and fails if anything is over. `budget.ts` says what to do then. The last column says how long
a scene takes to build from the book, as a share of without it: that's by the clock, so it's only there to look at. After a
few new looks, hold the table against the one from before them: each may cost next to nothing, and all of them together not.

The world is there before there's a ride, too: once Home shows, with the rider on it, it's built behind it, out of sight, and
drawn there until nothing is missing (`src/worldAhead.ts`, `RideScene.tsx`). So Start takes you right into it. It's put away
when the app has been in the background for a while, and only built once you press Start on a device that saves data, that
has its JavaScript compiler turned off, or where the page once broke down over it (`crashes.ts`). The rider is using the page
meanwhile, so:

- **Building goes in steps:** whatever takes longer than about 10 ms is a generator with a `yield` here and there
  (`steps.ts`). What isn't in a hurry waits until the rider has stopped tapping (`quiet.ts`). `everyRoute.test.ts` fails if
  a picture is painted in too few of them.
- **What's worked out for every corner, leaf or spot of ground** makes no lists or objects there, not even to take them
  apart right away (`const [a, b] = ...`): with them, Safari takes up to four times as long.
- **What's made once for all worlds,** such as a painted picture, is a `Once`, so that it can be made in steps as well.

`everyRoute.test.ts` builds and draws every route on a pretend graphics card, and fails if a shader can't be written,
something moves that isn't marked, or anything stands on a road. `written(...)` gives a test the shaders of a single
material. To look around a route with `npm run dev` running, open `/route-check.html?route=lake&quality=ultra&d=450`.

Everyone rides in the world, the Grand Tour (`src/game/world/`): four routes joined up with junctions, and a fifth land
that's only there, Jadewater Gardens (`src/ride3d/jade/`). The four are still routes of their own (`src/game/routes.ts`):
the world is made of them, rides from before it was there are on them, and they're quicker to build while working on one
land. To look around the world, open `/route-check.html?route=world&start=valley&d=6300`.

**The pictures of the starts** that Home shows (`src/assets/starts/`) are taken ahead of time by `npm run starts`
(`build/pictures.mjs`, `startPictures.ts`), as GitHub's build machine has no graphics card. A ride begins with the very
same view (`startShot` in `chase.ts`), and the app puts the rider in, in what they're wearing (`startRider.ts`). Once a
start, its road or a landmark near it has moved, `startPictures.test.ts` fails until they've been taken again. After any
other change to what's seen from a start, take them again yourself. The workshop behind the rider in the garage is such
a picture too (`npm run workshop`, `workshopPicture.ts`), so that only the rider has to be drawn there.

## Disclaimers

- Cadence Quest is an independent hobby project. It is **not affiliated with, endorsed by or sponsored by** Zwift, Wahoo,
  Strava, Garmin, TrainingPeaks or any other company it mentions.
  - Zwift, Zwift Click, Zwift Ride and Zwift Play are trademarks of Zwift, Inc. Wahoo and KICKR are trademarks of Wahoo
    Fitness. Strava is a trademark of Strava, Inc.
  - Other names are trademarks of their owners and appear only to describe compatibility.
- Zwift controller support was written from publicly documented, community reverse-engineered protocol descriptions. It
  contains no code or assets from Zwift or other apps. It doesn't bypass the controllers' Zwift unlock.
- Training guidance in the app is general information, not medical advice. Check with a doctor before starting hard
  training, and stop if something feels wrong.

## License

[BSD 3-Clause](LICENSE) © 2026 Steve van Treeck.
