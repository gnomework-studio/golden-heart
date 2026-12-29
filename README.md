# Golden Heart

A cozy 3D game set in Fairbanks, Alaska on the winter solstice. Ice fog has settled over the valley. Borrow a sled and a lead dog, relight four Heart Lanterns, and bring back the aurora. Each lantern lifts the fog a little, adds a dog to your team and adds a layer to the music.

Once the sky is back, Birdie has a longer trip for you. Chapter two carries a flame from the Heart Lanterns north by sled to Quill Creek, the one village still dark, in four legs with a cabin at the end of each: over Windy Ridge, through the pass, down the frozen Yukon, and across the White Mile behind a raven.

Away from the story there's skiing on Birch Hill, a snow maze at the botanical garden, ice fishing on Chena Lake, and a climb and glide at Angel Rocks. Between the landmarks there are seven animals to creep up on and sketch, and six timed runs with medals and a ghost of your best.

**Play it: https://gnomework-studio.github.io/golden-heart/**

Inspired by [Zwergenwald](https://github.com/gnomework-studio/zwergenwald). All code and art here are new; everything is drawn and played from code, with no asset files beyond the fonts, the app icons and one picture of the mountains.

The skyline is the real Alaska Range as it lies from Fairbanks, worked out from public elevation data and magnified so it reads on a phone. Elevation: [Terrain Tiles on AWS](https://registry.opendata.aws/terrain-tiles/) (Mapzen; sources include USGS 3DEP, SRTM and GMTED2010, ArcticDEM from the Polar Geospatial Center, and ETOPO1).

## Run it

```
npm install
npm run dev           # play while you edit
npm test              # world, movement, story and save tests
npm run build         # normal build in dist/
npm run build:single  # one self-contained page in dist-single/
```

## Controls

| Action | Keyboard | Gamepad and touch |
| --- | --- | --- |
| Move | WASD or arrows | Left stick |
| Jump, glide, sprint the team | Space | Jump button |
| Ride or call the sled | Shift | Sled button |
| Skis on or off | R | Skis button |
| Throw a snowball | F | Throw button |
| Talk, ring, light | E | On-screen prompt |
| Map | M | Map button |

## Install it

The web version installs as an app and plays offline after the first visit. On Android, open it in Chrome and choose **Add to Home screen**, then **Install**. On iPhone, use Safari's **Share**, then **Add to Home Screen**.

## Where things live

| Change | File |
| --- | --- |
| Places, trails, hills, pickups | `src/world/geography.ts` |
| Buildings and signs | `src/world/landmarks.ts` |
| People, dogs, dialogue, objectives | `src/data/story.ts` |
| Field notes, timed runs and medal times | `src/data/extras.ts` |
| Fishing and the snow maze | `src/play/fishing.ts`, `src/play/adventures.ts`, `src/world/maze.ts` |
| Chapter two: each leg's shape, weather and hazards | `LEGS` in `src/world/trek.ts` |
| Chapter two: hosts, favours, words and sky | `CHAPTERS` in `src/data/trek.ts` |
| Chapter two: cabins and scenery, animals and rules | `src/world/trekscape.ts`, `src/play/trek.ts` |
| Animals, timed run rules | `src/play/wildlife.ts`, `src/play/trials.ts` |
| Quest rules | `src/play/quests.ts` |
| Walking and sledding feel | `src/play/player.ts` |
| Sky, mountains and light for each act | `src/render/atmosphere.ts` |
| Snow, trails and ice | `src/render/landscape.ts` |
| Trees and undergrowth | `src/art/foliage.ts`, `src/render/forest.ts` |
| Hot-spring water | `src/render/water.ts` |
| What things are made of (wood, fur, rock, cloth) | `src/art/kit.ts` |
| Gnomes, dogs, sled, moose, ravens | `src/art/creatures.ts` |
| The other animals | `src/art/wildlife.ts` |
| Music and sound | `src/audio/audio.ts` |

The map, forest clearings and tests all read from `geography.ts`, so moving a place there moves it everywhere.

## Deploying

Every push to `main` runs the tests, builds the game and deploys it to GitHub Pages (`.github/workflows/pages.yml`).

## License

[MIT](LICENSE)
