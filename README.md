# Beamwrap

Projection mapping for macOS that anyone can use. Take a photo, mask the objects with a click or an SVG, drag four
corners until the light lands on them, and choose what they show. Everything runs on your Mac, with no account and no
cloud.

![How it works, as a short animation: a photo from where the projector stands, clicks that mask a guitar and boxes, an SVG that brings a mask for every book, corners dragged until the light fits, and an effect for each](docs/how-it-works.webp)

And on real things: a chair that switches between the effects and the alignment, and a bookshelf.

![On the left, a chair in a dark room: waves of light on its pillow and contour lines on its seat, then the projected photo with the outlines that line the light up. On the right, a bookshelf where the books and the edges of the shelves each have an effect of their own](docs/on-real-things.webp)

| Your photo, with a mask on every book | What the projector shows |
| --- | --- |
| ![A bookshelf in the app, every book outlined](docs/screenshots/12-outlines.png) | ![Only the books are lit, each with an effect of its own](docs/screenshots/15-projector-groups.png) |

[New in 0.10](#new-in-010) · [How it came about](#how-it-came-about) · [What it can do](#what-it-can-do) ·
[Install](#install) · [Use it](#use-it) · [Full guide](docs/guide.md) · [Develop](#develop)

## New in 0.10

### Masks that follow the music

Cut a wall into [a grid of bricks](docs/guide.md#a-grid), or take the books and boxes you have already masked, and they
become [an equalizer](docs/guide.md#react-to-music). The app listens to what your Mac plays (macOS 14.2 or newer) or to
the microphone.

![One mask full of moving color on a brick wall. It is cut into a grid of bricks, and then the bricks light up from the bottom like an equalizer](docs/grid-and-music.webp)

The wall is a drawing. The colors, the grid and the way the bricks light up come from the app.

### Nine new effects

![Nine moving effects with their names: Aurora, Fireworks, Sequins, Lasers, Tunnel, Lava lamp, Spiral, Dots and Falling code](docs/new-effects.webp)

### Four small games that play themselves

They stay inside the outline you drew. Here the maze goes up the neck of a guitar.

![Four games playing by themselves: Falling blocks, Maze chase inside the outline of a guitar, Alien rows and Brick breaker](docs/new-games.webp)

## How it came about

I was always looking for a projection mapping app that is easy to install and easy to use. In the end I decided to make
one for myself.

I tried it on a wall, a guitar and a bookshelf. Each of them showed what was still missing, and that is how the app
grew.

## What it can do

- **Mask** simple objects with a click. A brush, and shapes with curves, do the fine work.
- **Import an SVG** where a click is not enough: many objects, or fine details like the books on a shelf. Every outline
  becomes a mask of its own. No SVG yet? The app writes the request, and an AI of your choice
  [draws it from your photo](docs/guide.md#many-objects-at-once).
- **Align** by dragging four corners, on the Mac or right on the projected image. A bend grid is there for uneven
  surfaces, and objects in front of the wall get corners of their own.
- **Show** 26 moving effects, images, videos, text in any font on your Mac, or plain colors.
- **Set textures in motion.** A seamless image or video repeats across the surface and
  [runs in any direction](docs/guide.md#images-and-videos), in its own colors or in one you pick.
- **Follow the shape.** The app reads depth from your photo, so patterns sink into hollows and rise over bumps.
- **Combine.** Layers, a timeline with fades, masks split into parts or cut into a [grid](docs/guide.md#a-grid),
  groups, and masks that let the ones behind them shine through.
- **React to music.** Masks light up with what your Mac plays or what the microphone hears: all together, or as an
  [equalizer](docs/guide.md#react-to-music) made of the bricks, books or boxes in front of you.
- **Make your own effects** from the answer of an AI, or from Shadertoy, three.js, ISF and plain GLSL code.
- **Stay offline.** After the first launch it needs no internet connection, and it never sends your photo anywhere. Music
  is only measured, never recorded. Only *Check for updates* asks GitHub for a newer version, and only when you click it.

| Align it | Choose what it shows |
| --- | --- |
| ![Dragging corners and a grid in the control panel](docs/screenshots/3-align.png) | ![Aurora in a mask, with its sliders](docs/screenshots/6-content.png) |

| Let effects follow the object's shape | Make effects of your own |
| --- | --- |
| ![Contour lines on a guitar's body, with its depth map](docs/screenshots/10-surface.png) | ![Code from an AI, pasted and running](docs/screenshots/16-own-effect.png) |

More pictures are in the [guide](docs/guide.md).

## Install

Needs macOS 13 or newer, and a projector or any second display.

1. Download the `.dmg` from the [latest release](https://github.com/arinarici/beamwrap/releases/latest) and drag Beamwrap
   to Applications. It is for Macs with Apple silicon (M1 and newer). For an Intel Mac, build it yourself as shown under
   [Develop](#develop).
2. Open it. macOS blocks it the first time, because it is not signed with an Apple Developer certificate. Allow it in
   System Settings → Privacy & Security, then open it again.
3. On first launch the app downloads two AI models and keeps them: one to select objects (about 40 MB) and one to read
   their depth (about 50 MB). After that it needs no internet connection.

To update, open *About this app* on the first step, or *Check for Updates…* in the Beamwrap menu. The app downloads the
new version and opens it; drag it to Applications as before.

## Use it

1. **Connect the projector.** In System Settings → Displays, set it to *extend*, not mirror. If it straightens its
   picture by itself (automatic keystone), turn that off: it would shift everything after you have aligned.
2. **Photo.** Stand where the projector stands, photograph the wall or object, and drop the photo into the app.
3. **Mask.** Click the object. Click again on parts that were missed. For walls and boxes, draw a *Shape*. For many or
   detailed objects, use *Import SVG…*.
4. **Align.** Press *Start projecting* and drag points 1 to 4 to the same corners in real life.
5. **Content.** Pick an effect, an image, a video or text for each mask, and play with the sliders.
6. **Press Space** to switch between the guides and the show.

Your work is saved automatically and comes back when you reopen the app. *Save* writes a `.pmap` file you can keep or
move to another Mac.

The [guide](docs/guide.md) has the rest: [shapes](docs/guide.md#shapes),
[several things in one mask](docs/guide.md#several-things-in-one-mask),
[many objects at once](docs/guide.md#many-objects-at-once), [music](docs/guide.md#react-to-music), [your own effects](docs/guide.md#your-own-effects) and all
the [keys](docs/guide.md#keys).

## Develop

Needs macOS and Node.js 22 or newer.

```bash
npm install
npm run dev
```

| Script | Does |
| --- | --- |
| `npm run dev` | Run with live reload |
| `npm run build` | Build into `out/` |
| `npm run dist` | Build the `.dmg` into `release/` (for the Mac type you build on) |
| `npm test` | Unit tests |
| `npm run test:e2e` | Drive the real app from photo to projector; refreshes the screenshots |
| `npm run typecheck` | Check types |

### Where things are

- `src/shared`: the maths, with no UI. `geometry.ts` (homography), `surface.ts` (corner pin and
  bend grid), `align.ts` (which masks move together), `group.ts` (which masks show the same),
  `shape.ts` (drawn outlines), `svg.ts` (outlines from and to a drawing), `mask.ts` (layers, brush, distance
  field), `trace.ts` (from pixels to an outline), `content.ts` (what a mask shows and when), `shader.ts` (reads pasted shader code), `place.ts` (where a picture sits
  in its mask), `fonts.ts` (font families and their styles), `relief.ts` (from depth to the way a surface faces and how patterns bend over it),
  `bands.ts` (how loud each part of the music is), `react.ts` (how brightly that lights each mask),
  `history.ts` (undo), `update.ts` (where new versions come from, and who made the app).
- `src/main`: windows, displays, files, video streaming, model download, updates.
- `src/renderer/src`: control panel (`App.tsx`), projector window (`output.tsx`), WebGL drawing
  (`lib/gl.ts`), effects (`lib/effects.ts`), trying and keeping pasted ones (`lib/shaders.ts`), smart selection (`lib/segment.worker.ts`),
  depth (`lib/depth.worker.ts`), listening to music (`lib/sound.ts`), all interface text (`strings.ts`).

To build in another effect, write its GLSL in `src/renderer/src/lib/effects.ts`, put its name under a heading of `KINDS`
in `src/shared/content.ts`, and add it to `strings.ts`. It then appears in the app with its sliders. Effects can read
`normal` and `depth`; those that are made from them belong under `surface`.

## What was added when

| Version | What was added |
| --- | --- |
| 0.1 | Masks by clicking, brush and eraser, four corners and a bend grid, the projector window, shapes with curves |
| 0.2 | Content: twelve effects, images, videos, text, a timeline |
| 0.3 | Several pictures in one mask, moved and resized by hand; masks split into parts; timing on the timeline |
| 0.4 | Depth: six effects made from the object's shape, and patterns that follow its surface; merging masks |
| 0.5 | Masks that move with another mask; turning pictures and text; patterns that sink into hollows |
| 0.6 | Many masks at once from an SVG, groups, a different effect on each mask |
| 0.7 | Your own effects from pasted shader code; corners outside the projector's picture |
| 0.8 | Every font on the Mac; rectangles, circles, and shapes resized as a whole; copies and stacking, with see-through dark parts; moving textures; masks saved as an SVG |
| 0.9 | The name Beamwrap, an About window, and updates from inside the app |
| 0.10 | Masks that react to music, together or as an equalizer; 13 more effects, four of them small games that play themselves inside the outline you drew, while fire, water, lightning, smoke and stars are gone from the list; masks cut into a grid; shapes stretched with Shift; many masks run much more smoothly |

## What is left

- A Turkish interface
- A walkthrough on first launch

## License

[MIT](LICENSE). Selection uses [SlimSAM](https://huggingface.co/Xenova/slimsam-77-uniform)
(Apache 2.0) and depth
[Depth Anything V2 Small](https://huggingface.co/onnx-community/depth-anything-v2-small) (Apache 2.0),
both through [transformers.js](https://github.com/huggingface/transformers.js) (Apache 2.0).
