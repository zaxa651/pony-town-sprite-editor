# Pony Town Sprite Editor

[Русский](README.md) · **English**

An editor for sprites, collisions and game objects for Pony Town and similar projects. It opens a game folder, shows its sprites using the game's own rendering, and produces ready-to-use code for `entities.ts`.

[![Demo: library, held item, night, automatic collision, walk test and code](docs/media/demo.en.gif)](docs/media/demo.en.mp4)

**[Watch the full-quality video (43 seconds, MP4)](docs/media/demo.en.mp4)**

[Quick start](#quick-start) · [Features](#features) · [All sprites](#all-sprites) · [Your own project](#your-own-project) · [Shortcuts](#shortcuts) · [Details](#details) · [Art sources](#art-sources) · [License](#license)

## Quick start

1. Install Python 3.10 or newer.
2. Run `start.bat`. The editor finds the game by itself if its folder is next to the editor folder. Otherwise it asks for the path and remembers it. You can also pass the path straight away: `start.bat "D:\Games\My game"`.
3. The editor opens at `http://127.0.0.1:8080/`.

The game's sprites and atlases are not in this repository: the editor takes them from your game folder, which it only reads. Your settings are saved in the browser, as JSON and as code.

The interface is available in English and Russian. The editor follows your browser's language at first; the `RU` / `EN` button at the top switches it, and your choice is remembered. On a phone, use **Project files and folder → Interface language**. You can also add `?lang=en` to the address.

## Features

### Collision in one click

The wand button or the `A` key works out a shape from a similar game object or from the sprite's pixels. You can then resize it with the mouse right on the canvas.

![Fruit box with a collision area and an interaction area](docs/media/collision.en.png)

### An item in the pony's mouth

Clicking a sprite opens the settings it already has in the game. The **In mouth** button shows how a pony holds the item.

![A pony holding an apple](docs/media/pony.en.png)

### Surroundings, day and night

Grass, stone, snow and water come from the game itself. You can change the season, time of day, light and shadows.

| Day | Night |
| --- | --- |
| ![House on grass by day](docs/media/scene.en.png) | ![Glowing pumpkin lantern at night](docs/media/night.en.png) |

### Ready-to-use code

The code updates with every change, ready to copy into `entities.ts`.

![Object code for entities.ts](docs/media/code.en.png)

### Works on a phone

<img src="docs/media/phone.en.png" width="560" alt="The canvas and the sprite library on a phone screen">

## All sprites

This is the library of the demo project, ServerTown: 687 entries and 683 game objects. The sheets below show all 642 entries that have an image. The other 45 are invisible in the game too: colliders, triggers, signpost areas and service entries. Click a sheet to enlarge it.

![Sprites, sheet 1 of 5](docs/media/sprites-1.png)

![Sprites, sheet 2 of 5](docs/media/sprites-2.png)

![Sprites, sheet 3 of 5](docs/media/sprites-3.png)

![Sprites, sheet 4 of 5](docs/media/sprites-4.png)

![Sprites, sheet 5 of 5](docs/media/sprites-5.png)

Animations are shown as a single frame. Emotes are grey on the sheets because in the game their colour depends on the pony.

## Your own project

The editor adapts to the game: it takes the game's name, logo and icon, and picks the interface colours from the logo. Without a logo it keeps the "Stone City" look.

There are three ways to open another game:

- `start.bat "D:\Games\Another game"` or `python server.py "D:\Games\Another game"`;
- a `GAME_PROJECT_PATH=path` line in the `.env` file, which release and Docker builds also use;
- **Project files and folder → Whole project** on the page itself. The files stay in your browser.

The project needs `generated/sprites.ts` (inside `packages/game-core/src`, `src/ts` or `src`) and `assets/images/pony.png`, `pony2.png` and `pony2a.png`. The editor looks for the logo at `assets/images/logo-large.png`, `logo.png` and other usual places, for the icon in `favicons` or `public`, and for the name in `favicons/manifest.json` or `package.json`. If there is no logo, the name is shown instead. The editor does not read the game server's settings (`config.json`).

To set any of this by hand, put an `editor-theme.json` file in the game's root folder. Every field is optional:

```json
{
  "title": "Moon Harbor",
  "logo": "assets/images/logo.png",
  "icon": "favicons/icon.png",
  "colors": {"accent": "#6ebeff", "base": "#182042", "pixel": true}
}
```

`accent` sets the button colour, `base` the tint of the panels, and `pixel` chooses pixel corners instead of rounded ones. To return to the original colours, use **Project files and folder → Editor colours**.

Each project has its own drafts. The live preview and the list of game objects appear if the game's source code is compatible with the editor and builds successfully. Otherwise sprites, collisions and export still work. Bats are optional: in a game without `batDraw.ts` their mode is hidden. A folder chosen on the page gets no live preview of another game.

## Shortcuts

- `R`: draw; `V`: select; `F`: fit the object to the view.
- `Space` + drag, or the middle mouse button: move the camera; wheel: zoom.
- Arrow keys: move an area by 1 px; `Del`: delete it.
- `Ctrl+Z` / `Ctrl+Y`: undo / redo; `Ctrl+D`: duplicate.
- `Ctrl+S`: download JSON.
- `A`: find a collision automatically.
- `?`: help for all keys and mouse actions.

## Details

### Starting and building

No new npm packages are needed. On start, the server rebuilds `generated/game-engine.js` with Node.js and the game's already installed dependencies. This file contains game code, so it is not in the repository. If the build tools are not available, the last build from this computer is used; without one, sprites, collisions and export still work, but there is no live preview or list of game objects. Restart `start.bat` after changing the game's source code.

By default the server reads sprites from the neighbouring `game` folder: `packages/game-core/src/generated/sprites.ts` and `assets/images/pony*.png`. If that folder does not exist, it takes the only game next to the editor. If there are several games or none, `start.bat` asks for the path in its window and saves it to `.env` as `GAME_PROJECT_PATH`; that file is not in git. To switch games, change that line. You can also choose the files by hand on the page. Without a game, or on an ordinary static server, your own `praca` folder works with `sprites.ts`, `pony.png`, `pony2.png` and `pony2a.png`; it is not in git either.

For Docker, a VPS and a public HTTPS link through Cloudflare Tunnel, see the [deployment guide](DEPLOYMENT.md) (in Russian). `python scripts/create-release.py` or `build-release.bat` creates a portable release.

### Object library

The catalogue contains all registered types of the game and extra variants of whole trees made of several parts. The library holds sprites and composite images. Choosing an object loads its constructor, coordinates, palette, areas and behaviour from the game. Invisible colliders and triggers have no picture on purpose: you can see them as areas.

Clicking a sprite in the library opens the settings of the game object that uses it: areas, the (0, 0) point, grip and light. The **Object settings** list on the right switches between objects that share a sprite, such as `apple` and `apple-green`, or starts a new one. If a sprite has no object of its own but its whole family shares one grip in `entities.ts` (like `applePickable`), a new object gets that grip straight away. Your own changes are saved separately, and sprites you have changed are marked with a spark.

### Scene

The editor uses the game's draw and update functions, its pony and bat rendering, seasonal palettes and grip coordinates. The **Collisions** panel holds the geometry and the code generator. The **Scene** panel offers:

- The object on the ground, in a pony's mouth or in a bat's claws. The grip uses the game's `pickableX/Y`, `batGrip` and the claw movement of each frame.
- Animation, pause, jumping to a moment, single frames, FPS and object states. A torch with `OnOff` changes the state of its fire and light.
- Coloured light, a glowing sprite, day and night, light radius and shadows. Light falloff follows the formula in the game's `light.glsl`.
- Seasons, full and half walls, signpost plates, spider height, bobbing on water, reflection, outline and minimap.
- A background of game tiles and a walk test against your collisions. In the walk test use WASD or the arrow keys, or drag a finger on the canvas on a phone: a joystick appears, as in the game. Double-tap a region to move it or drag its corners, and tap elsewhere to walk again. When regions overlap, another double tap picks the one below; the flight checkbox takes `tall` into account.

The **Item and light** panel edits the grip and the light source: colour, coordinates and size. These values are included in the JSON and TypeScript. The scene mode and the character's pose are saved for the preview.

The parameters of added mixins are edited in their cards under **Extra game functions**. Changes apply at once to the preview, code and autosave, with undo and redo.

### Collisions

Choose a shape on the right, press **Draw** and drag on the canvas. Move areas with the mouse and resize them by their corners. The **Mask** button shows obstacles expanded by the character's size, as in `region.ts`. `tall` also blocks flight, and `exact` turns the expansion off. A platform marks a walkable surface but does not remove a collision by itself. With **On water** turned on, a character in the walk test does not swim while standing on it. The tile grid is 32 × 24 pixels.

**Automatic collision** finds collision shapes and flight blocking. Use the wand button to the left of the canvas, the **Find automatically** button on the **Collisions** tab, or the `A` key. It takes a similar game object as a sample, or the sprite's pixels if there is none. If the sample has a platform or an interaction area, those are added too. A new sprite without areas also gets its (0, 0) point. You can then change the sample, shape and depth; one `Ctrl+Z` undoes the click together with the adjustments. Locked areas do not change. The result is a starting point, so check the depth of the base by eye.

### Export and saving

All colliders are exported in a single `mixColliders`, because separate `mixColliderRect` and `mixColliderRounded` calls overwrite the previous geometry. The palette number is a local variant of the sprite. Exporting a game object creates a new variant based on the original constructor. **Add this code after the original declarations in `entities.ts`**: this keeps special draw and update functions, seasons and composite parts. New variants get the `Edited` suffix.

Settings are saved automatically for each game type and each standalone sprite. **Save** downloads JSON, and **Open JSON** restores the settings and the game preview. Older JSON files are supported. Use separate JSON files for several variants of one type.

### Preview limits

The preview isolates one object and adapts the game's draw commands to Canvas. It has no network server, NPC controllers or full map. The surroundings and reflection are for a visual check, without a depth map or the shadows and reflections of neighbouring objects. Mixin expressions are handled by a limited parser that does not run arbitrary JavaScript; an unsupported expression is shown as a parameter error.

### Development

Styles are in `editor.css`; the icons and fonts are in `ui/`. The Handjet, Golos Text and JetBrains Mono fonts are stored locally with their OFL licenses. New files in `ui/` must be added to the `publicFiles` list in `scripts/pack-site.cjs`, or they will be left out of the release.

Interface text is written in Russian in the code and wrapped in `tr`; the English translations are in `i18n.js`. A test fails if a new string has no translation.

Tests:

```bash
node --test tests/editor-core.test.cjs tests/engine-preview.test.cjs tests/pack-site.test.cjs tests/project-theme.test.cjs tests/i18n.test.cjs
python -m unittest discover -s tests -p "test_*.py"
```

The engine and export tests use the sources and `node_modules` of the game in `../game` or in the `GAME_PROJECT_PATH` variable, and `generated/game-engine.js`: build it first with `node scripts/build-engine-preview.cjs`. For the browser test, run `python server.py --no-browser --port 8093`, then `node tests/browser-smoke.cjs http://127.0.0.1:8093`. It needs Chrome and the `ws` package from the neighbouring game. Screenshots are saved to `.qa`.

## Art sources

The art in the screenshots and video belongs to its authors and is not part of the editor's code.

- **The Pixel Horse logo** comes from the [scottoss/pixel.horse repository, assets/images folder](https://github.com/scottoss/pixel.horse/tree/main/assets/images). Its art is also licensed under CC BY-NC 4.0.
- **The sprites, ponies and tiles** also come from [scottoss/pixel.horse](https://github.com/scottoss/pixel.horse) and were captured in the ServerTown project. This is Pony Town art under the [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/) license: it may not be used commercially without permission. The artists are listed in [docs/media/LICENSE_ART.txt](docs/media/LICENSE_ART.txt).

The images for this README were arranged into sheets and captured in the editor. The sprites themselves were not redrawn.

## License

© 2026 [zaxa651](https://github.com/zaxa651). All rights to the code belong to the author. Full text: [LICENSE.md](LICENSE.md#pony-town-sprite-editor-license-1).

- **You may** use, study, modify and share the editor free of charge.
- **You may** use it to make your own games, sprites and JSON files, including ones you sell. You keep the rights to them.
- **You may not**, without the author's written permission, sell the editor or a modified version of it, charge for access to it, show ads in it or build it into a commercial product.
- **Forks and modified versions** that you share must stay under this same license, with public source code, a description of the changes, the author's name and a link to this repository. If the editor runs on a website, the link to the source must be on that website. Changes you make only for yourself do not have to be published.

The art, fonts and game code belong to other authors and are covered by their own terms: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). This means that work containing Pony Town art may not be used commercially without permission from its rights holders.

This is a summary; the terms in [LICENSE.md](LICENSE.md#pony-town-sprite-editor-license-1) are what applies.
