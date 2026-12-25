# Projection Mapper

Projection mapping for macOS that anyone can use. Take a photo, click the object, drag four
corners until the light lands on it. Everything runs on your Mac, with no account and no cloud.

> **Status.** Masking, alignment, content and effects that follow an object's shape work.

## Screenshots

| Make a mask | Align it |
| --- | --- |
| ![Selecting a guitar and a box in the photo](docs/screenshots/2-mask.png) | ![Dragging corners in the control panel](docs/screenshots/3-align.png) |

| Choose what it shows | Play several things in turn |
| --- | --- |
| ![Fire on the box, with its sliders](docs/screenshots/6-content.png) | ![Four items on the timeline](docs/screenshots/7-timeline.png) |

| Show things on top of each other | Split a mask into parts |
| --- | --- |
| ![A turned picture with its handles over a grid effect](docs/screenshots/8-layers.png) | ![Four parts, one of them playing a video](docs/screenshots/9-split.png) |

| Outline many objects at once | Give each one a different effect |
| --- | --- |
| ![Twelve books on two shelves, each with its own mask, in two groups](docs/screenshots/12-outlines.png) | ![A group with mixed effects and its sliders](docs/screenshots/14-groups.png) |

| Let effects follow the object's shape | The same on the projector |
| --- | --- |
| ![Contour lines on a guitar, with its depth map](docs/screenshots/10-surface.png) | ![Contour lines on the projector](docs/screenshots/11-projector-surface.png) |

| Write in any font on your Mac | Drag the words where you want them |
| --- | --- |
| ![Text on the wall, with the list of fonts next to it](docs/screenshots/18-fonts.png) | ![Text at the top edge of its mask, with a handle to turn it](docs/screenshots/19-text.png) |

| Make effects of your own | Change them with sliders |
| --- | --- |
| ![Code from an AI, pasted and running](docs/screenshots/16-own-effect.png) | ![An own effect on a mask, with the sliders found in its code](docs/screenshots/17-own-sliders.png) |

| Projector, Align mode | Projector, Show mode |
| --- | --- |
| ![Photo, outlines and points on the projector](docs/screenshots/4-projector-align.png) | ![Only the masks are lit](docs/screenshots/5-projector-show.png) |

## Use it

1. **Connect the projector.** In System Settings → Displays, set it to *extend*, not mirror.
2. **Photo.** Stand where the projector stands and photograph the wall or object. Drop the photo
   into the app. JPG, PNG, WebP, TIFF and iPhone HEIC all work. Only what the projector's light
   reaches can be mapped.
3. **Mask.** Click the object. Click again on parts that were missed, or use *Click to remove* on
   parts that should not be included. Brush, eraser and the edge sliders do the fine work.

   For walls, boxes and round things, *Shape* is often quicker. *Rectangle* and *Circle* are drawn in one
   drag; Shift makes them even, Option starts from the middle. With the *Pen*, click for a corner, or hold
   and drag for a curve, and click the first point to finish. Shapes stay editable: drag a point to move
   it, drag a line to bend it, click a line to add a point, double-click a point to switch between corner
   and curve. Click inside a shape for the whole of it: drag it to move it, a corner of its frame to resize
   it, the round handle to turn it.
   *Done* or Esc hides the points again; double-click a shape to bring them back.

   The mask at the top of the list is in front of the others, and covers them where they overlap. Drag a mask
   or a group up or down to change that. The copy button puts a copy right in front, with the same shape and
   content, and the copy moves with the original when you align it. Shrink its edge and give it another effect,
   and the one behind shows around it. To blend them, set *Dark parts* to *See-through* in *Content*: the masks
   behind then show wherever the one in front is dark, such as waves between flashes of lightning.

   *Merge with…* makes two masks into one. *Group masks…* keeps them apart but handles them together;
   see [Many objects at once](#many-objects-at-once).
4. **Align.** Press *Start projecting*. Points 1 to 4 sit on the corners of your mask: drag each one
   to the same corner in real life, in the control panel or directly on the projected image.
   - A corner lies outside the projector's picture? Drag its point there. The view zooms out until every
     point is in sight, and the frame shows what the projector reaches.
   - Surface not flat? Turn on the *Bend grid* and pull it into place.
   - Object in front of the wall? Under *What to align*, set its mask to *On its own* and it gets
     corners of its own. Every mask can move with everything, with another mask, or on its own, and
     the masks that move together are outlined. A mask you draw on an object joins that object.
5. **Content.** Choose what each mask shows: one of 18 moving effects, [one of your
   own](#your-own-effects), an image, a video, text or a plain color. You can also drop an image or
   video onto the window. Everything takes on the
   surface's perspective by itself.
   - *Move, resize and turn.* Drag an image or video in the preview to move it, drag a corner or
     scroll to resize it, drag the round handle to turn it. It snaps to the middle and the edges of the
     mask, and to quarter turns. Text can be moved and turned the same way. The arrow keys move in small
     steps, and so does *Turn* in the panel, for effects as well: fire can come from the side, waves can run
     upwards.
   - *Moving textures.* An image or video can repeat and run on without an end. *Tile* sets how many times it
     repeats from side to side, *Horizontal speed* and *Vertical speed* send it right or left, up or down.
     Use a seamless texture, or the places where it repeats show. With *Colors* set to *One I pick*, white
     takes your color and black stays black.
   - *Text.* Type it, then pick any font on this Mac from a list that shows your own words in each one;
     the arrow keys go through them while you watch the wall. *Style* has the font's light, bold, italic or
     condensed versions. Set the size, the room between the letters and the side it stands on. *Horizontal*
     and *Vertical* put it in an exact spot, and *Scroll* lets it run to the left, right, up or down.
   - *Outlines* above the preview shows where the masks are, so that you see what to line things up with. The
     lines are never on the projector.
   - *Several at once.* *On top* adds a row that shows at the same time, in front of the others. Drop
     several files on the right half of the window and they lie side by side.
   - *One after another.* *Next* adds an item that plays after the others in its row. On the timeline,
     drag an item to reorder it or put it in another row, drag its right edge to change how long it
     stays, and click the small icon in front of it to change how it appears. *Play all* runs the show
     from the start.
   - *Split* cuts a mask into two, three or four parts, each with its own content. The same menu merges
     the parts back, also after you reopen the project. The part you have selected keeps its content.
   - *Follow the shape.* The app reads from the photo how near each spot of the object is and which way
     it faces. Six effects are made from that: contours, depth scan, liquid, chrome, moving light and
     rainbow. With the *Follow the surface* slider, the patterns of the other effects sink into hollows
     and rise over bumps. Images and videos have the same slider, and *Light and shadow* to light them by
     the object's shape. Both start at 0: they suit smoke, water and textures more than faces and logos.
     The panel shows what was read. It works best on objects with some shape to them, photographed large
     and evenly lit; on a flat wall there is little to follow.
   - While you edit an item, it stays on screen.
6. **Space** switches between the show and the alignment guides at any time.

Videos: MP4, MOV and WebM, up to what your Mac can decode (H.264 is the safe choice; ProRes does not
play). They loop, without sound. A project remembers where a video is rather than copying it, so
keep the file in place. Images are stored in the project.

### Many objects at once

Outlining every book on a shelf by hand takes long. An AI that can look at pictures can do it, and
the app takes its answer as an SVG:

1. Mask the whole shelf roughly and align that one mask.
2. In *Mask*, click *Import SVG…*. If you have the file, choose it or drop it there. If not, the same
   window gives you the photo with a ruler on it and a ready-made request: paste both into the AI of your
   choice, then paste its answer back. A drawing made on the photo in Illustrator, Figma or Inkscape works
   as well. You can also drop an `.svg` file straight onto the app, or paste one with Cmd+V.
3. Every outline becomes a mask with the name it has in the drawing, and every layer or group becomes a
   group. They move with the mask they lie on, so nothing has to be aligned again. That first mask is
   hidden, as it would cover them, and still moves them all.

The app itself never sends your photo anywhere. The SVG should have the same proportions as the photo.

*Export SVG…* goes the other way: it saves the masks you can see as a drawing with their names, groups and
order. The drawing has the pixel size of your photo's file, so it lies exactly over the photo in a drawing
program, and in this app when you import it again. Shapes keep their points and curves; masks that were
clicked or painted become outlines. *Grow or shrink edge* is included, *Soften edge* is not, as an outline
has no soft edge. In a project from before version 0.8.9 the size of the photo's file is not known; there the
drawing has the right proportions, but you may have to scale it up.

A group shows the same thing on all its masks. In *Content*, select it in the list and pick an effect, or
*A different effect on each*: they share the sliders, and *Shuffle again* deals them anew. *One across
all* spreads a single image, video or effect over the whole group instead of putting it in every mask. To
let one mask differ, open the group with its arrow, select the mask and choose *Give it something of its
own*.

Things that stand far in front of the shelf land slightly off, because the photo and the projector see
them from different spots. Take the photo from right beside the projector's lens, or set those masks to
*On its own* in *Align*.

### Your own effects

Effects are small programs called shaders. Any AI that writes code can make one, and the app turns it into
an effect with sliders:

1. In *Content*, choose *My effects* → *Add your own…*. Say what you want, press *Copy request* and paste
   the request into the AI of your choice.
2. Paste its answer back. The effect runs right there, and the app lists the sliders it found in the code.
   If the code has a mistake, *Copy this for the AI* tells the AI what to fix.
3. Give it a name and add it.

Every effect gets *Speed*, *Intensity*, *Size*, *Turn* and *Follow the surface*, like the built-in ones, and a
color of your choice. Numbers, switches and colors in the code become controls of their own.

Code from elsewhere works too: Shadertoy, three.js (`ShaderMaterial`), ISF and plain GLSL. Paste it, drop a
`.glsl`, `.frag` or `.fs` file onto the window, or press Cmd+V. Two things do not carry over: shaders that
need pictures get random dots instead, and of shaders in several passes only the first one runs. Mind the
license of code you did not write.

The app tries every effect before it adds it. One that would freeze the projector is turned away, and a
heavy one comes with a warning.

*My effects* is there in every project on this Mac. A project also carries the ones it shows, so it looks the
same on another Mac; *Keep in My effects* adds them to the list there.

### Keys

| Key | Does |
| --- | --- |
| Space | Switch between Align and Show mode |
| 1 to 4 | Select a corner |
| Arrow keys | Move the selected point by 1 projector pixel (Shift: 10) |
| Option-click, right-click | Opposite of the current click tool |
| Pinch, or Cmd + scroll | Zoom the photo, or the projector's picture in *Align* |
| Enter / Esc | Finish / cancel a shape |
| Shift, Option while drawing a rectangle or circle | Even sides, from the middle |
| Option while resizing a shape | Resize it from the middle |
| Esc | Put the tool away: points hide, and clicks only pick a mask |
| Delete | Remove the selected point, or the whole shape |
| Arrow keys, on a shape | Move the selected point or shape by 1 photo pixel (Shift: 10) |
| Arrow keys, on content | Nudge the selected image or video (Shift: 10 times as far) |
| Delete, on content | Remove the selected item |
| Option-arrow, on the timeline | Move the item earlier or later |
| Option-up, Option-down, in the list of masks | Move the mask or group one place forward or back |
| Option-drag a curve handle | Move it without the opposite one |
| Esc on the projector | Stop projecting |
| Cmd+Z / Shift+Cmd+Z | Undo / redo |
| Cmd+V | Make masks from a copied SVG, or an effect from copied shader code |
| Cmd+S, Cmd+O, Cmd+N | Save, open, new project |

Your work is saved automatically and comes back when you reopen the app. *Save* writes a `.pmap`
file you can keep or move to another Mac.

## Install

Build the `.dmg` as shown below and drag the app to Applications. It is not signed with an Apple
Developer certificate, so a copy downloaded from the internet is blocked the first time: open it
once, then allow it in System Settings → Privacy & Security.

On first launch the app downloads two AI models and keeps them: one to select objects (about 40 MB)
and one to read their depth (about 50 MB). After that it needs no internet connection.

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
  `history.ts` (undo).
- `src/main`: windows, displays, files, video streaming, model download.
- `src/renderer/src`: control panel (`App.tsx`), projector window (`output.tsx`), WebGL drawing
  (`lib/gl.ts`), effects (`lib/effects.ts`), trying and keeping pasted ones (`lib/shaders.ts`), smart selection (`lib/segment.worker.ts`),
  depth (`lib/depth.worker.ts`), all interface text (`strings.ts`).

To build in another effect, write its GLSL in `src/renderer/src/lib/effects.ts` and add its name to `EFFECTS` in
`src/shared/content.ts` and to `strings.ts`. It then appears in the app with its sliders. Effects can read
`normal` and `depth`; list those that are made from them under `SURFACE` too.

## Roadmap

- [x] Phase 1: automatic masking, perspective matching
- [x] Content per mask: images, text, video, effects, timeline
- [x] Layout: several pictures at once, moved, resized and turned by hand, or a mask split into parts
- [x] Depth and normal maps from the photo, with effects, images and videos that follow them
- [x] Many masks at once: outlines from an SVG and back to one, groups, mixed effects
- [x] Your own effects: paste shader code, for example from an AI, and get the same sliders
- [ ] First-run walkthrough, Turkish interface
- [ ] Updates from inside the app: *Check for updates…* looks for a newer version on GitHub, only when clicked

## License

[MIT](LICENSE). Selection uses [SlimSAM](https://huggingface.co/Xenova/slimsam-77-uniform)
(Apache 2.0) and depth
[Depth Anything V2 Small](https://huggingface.co/onnx-community/depth-anything-v2-small) (Apache 2.0),
both through [transformers.js](https://github.com/huggingface/transformers.js) (Apache 2.0).
