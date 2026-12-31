# Beamwrap guide

Everything the app can do, in the order you need it. For a quick start, see the [README](../README.md).

[Before you start](#before-you-start) · [Photo](#1-photo) · [Mask](#2-mask) · [Align](#3-align) ·
[Content](#4-content) · [Many objects at once](#many-objects-at-once) · [React to music](#react-to-music) ·
[Your own effects](#your-own-effects) · [Keys](#keys)

## Before you start

- In System Settings → Displays, set the projector to *extend*, not mirror.
- If the projector straightens its picture by itself (automatic keystone), turn that off, or let it finish before
  you align. A correction afterwards shifts everything.
- Put the projector where it can stay. When it moves, even a little, the corners have to be dragged again.
- Dim the room. A projector cannot make black: the dark parts of its picture still glow a little.

No projector at hand? *Open preview window* shows what it would show.

## 1. Photo

Stand where the projector stands and photograph the wall or object. Drop the photo into the app. JPG, PNG,
WebP, TIFF and iPhone HEIC all work. Only what the projector's light reaches can be mapped.

## 2. Mask

A mask says where light may fall. Click the object. Click again on parts that were missed, or use *Click to
remove* on parts that should not be included. Brush, eraser and the edge sliders do the fine work.

![A guitar that was clicked and a box drawn with the pen](screenshots/2-mask.png)

### Shapes

For walls, boxes and round things, *Shape* is often quicker. *Rectangle* and *Circle* are drawn in one drag;
Shift makes them even, Option starts from the middle. With the *Pen*, click for a corner, or hold and drag for
a curve, and click the first point to finish.

Shapes stay editable:

- Drag a point to move it, drag a line to bend it, click a line to add a point, double-click a point to switch
  between corner and curve.
- Click inside a shape for the whole of it: drag it to move it, a corner of its frame to resize it, the round
  handle to turn it. Hold Shift at a corner to change width and height separately.
- *Done* or Esc hides the points again; double-click a shape to bring them back.

### Which mask is in front

The mask at the top of the list is in front of the others, and covers them where they overlap. Drag a mask or a
group up or down to change that.

The copy button puts a copy right in front, with the same shape and content, and the copy moves with the
original when you align it. Shrink its edge and give it another effect, and the one behind shows around it. To
blend them, set *Dark parts* to *See-through* in *Content*: the masks behind then show wherever the one in front
is dark, such as fireworks in front of an aurora.

*Merge with…* makes two masks into one. Shapes that touch get a single outline, so an effect or a game fills them as
one piece. *Group masks…* keeps masks apart but handles them together; see [Groups](#groups).

## 3. Align

Press *Start projecting*. Points 1 to 4 sit on the corners of your mask: drag each one to the same corner in real
life, in the control panel or directly on the projected image.

- **A corner lies outside the projector's picture?** Drag its point there. The view zooms out until every point is
  in sight, and the frame shows what the projector reaches.
- **The surface is not flat?** Turn on the *Bend grid* and pull it into place.
- **An object stands in front of the wall?** Under *What to align*, set its mask to *On its own* and it gets
  corners of its own. Every mask can move with everything, with another mask, or on its own, and the masks that
  move together are outlined. A mask you draw on an object joins that object.

*Start alignment over*, below the picture, puts the points back to where they began. It only touches what is picked under
*What to align*, and undo brings your alignment back.

| In the control panel | On the projector |
| --- | --- |
| ![Dragging corners in the control panel](screenshots/3-align.png) | ![Photo, outlines and points on the projector](screenshots/4-projector-align.png) |

**Space** switches between the alignment guides and the show at any time.

## 4. Content

Choose what each mask shows: one of 26 moving effects, [one of your own](#your-own-effects), an image, a video,
text or a plain color. You can also drop an image or video onto the window. Everything takes on the surface's
perspective by itself. While you edit an item, it stays on screen.

*Outlines* above the preview shows where the masks are, so that you see what to line things up with. The lines are
never on the projector.

![Aurora on a mask, with its sliders](screenshots/6-content.png)

### Move, resize and turn

Drag an image or video in the preview to move it, drag a corner or scroll to resize it, drag the round handle to
turn it. It snaps to the middle and the edges of the mask, and to quarter turns. Text can be moved and turned the
same way. The arrow keys move in small steps, and so does *Turn* in the panel, for effects as well: blocks can fall
in from the side, waves can run upwards.

The small games play inside the outline you drew: the maze goes up the neck of a guitar, and two shelves in one mask
get a game each. They can be placed by hand like pictures too. Hold Shift while dragging a corner to change width and
height separately. *Fill the mask* lets the game use the whole mask again.

### Images and videos

Videos can be MP4, MOV or WebM, up to what your Mac can decode. H.264 is the safe choice; ProRes does not play.
They loop, without sound. A project remembers where a video is rather than copying it, so keep the file in place.
Images are stored in the project.

Both can repeat and run on without an end. *Tile* sets how many times one repeats from side to side, *Horizontal
speed* and *Vertical speed* send it right or left, up or down. Use a seamless texture, or the places where it
repeats show. With *Colors* set to *One I pick*, white takes your color and black stays black.

### Text

Type it, then pick any font on this Mac from a list that shows your own words in each one; the arrow keys go
through them while you watch the wall. *Style* has the font's light, bold, italic or condensed versions. Set the
size, the room between the letters and the side it stands on. *Horizontal* and *Vertical* put it in an exact spot,
and *Scroll* lets it run to the left, right, up or down.

| Any font on your Mac | Drag the words where you want them |
| --- | --- |
| ![Text on the wall, with the list of fonts next to it](screenshots/18-fonts.png) | ![Text at the top edge of its mask, with a handle to turn it](screenshots/19-text.png) |

### Several things in one mask

- **At the same time.** *On top* adds a row that shows in front of the others. Drop several files on the right half
  of the window and they lie side by side.
- **One after another.** *Next* adds an item that plays after the others in its row. On the timeline, drag an item
  to reorder it or put it in another row, drag its right edge to change how long it stays, and click the small icon
  in front of it to change how it appears. *Play all* runs the show from the start.
- **In parts.** *Split* cuts a mask into two, three or four parts, each with its own content. The same menu merges
  the parts back, also after you reopen the project. The part you have selected keeps its content.

| On top of each other | Split into four |
| --- | --- |
| ![A turned picture with its handles over a grid effect](screenshots/8-layers.png) | ![Four parts, one of them playing a video](screenshots/9-split.png) |

![Four items on the timeline](screenshots/7-timeline.png)

### A grid

*Split* > *Grid…* cuts a mask into many at once: windows on a wall, tiles, or the lights of an equalizer. Set *Columns*,
*Rows* and the *Gap* between them, and choose whether every other row is shifted, like bricks. The preview shows the
lines before anything is cut; they follow the perspective of the surface.

*Make … masks* turns every cell into a mask, up to 200 of them, all in one group. Together they go on showing what the
mask showed, as one picture. Then choose an effect for the group, *A different effect on each*, or an
[equalizer](#react-to-music). *Merge back into …* above the picture makes one mask of them again.

### Follow the object's shape

The app reads from the photo how near each spot of the object is and which way it faces. Six effects are made from
that: contours, depth scan, liquid, chrome, moving light and rainbow.

With the *Follow the surface* slider, the patterns of the other effects sink into hollows and rise over bumps.
Images and videos have the same slider, and *Light and shadow* to light them by the object's shape. Both start at 0:
they suit waves, an aurora and textures more than faces and logos.

The panel shows what was read. It works best on objects with some shape to them, photographed large and evenly lit;
on a flat wall there is little to follow.

| Contours, with the depth that was read | The same on the projector |
| --- | --- |
| ![Contour lines on a guitar's body, with its depth map](screenshots/10-surface.png) | ![Contour lines on the projector](screenshots/11-projector-surface.png) |

## Many objects at once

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

![The Import SVG window, with the request for the AI and its answer](screenshots/13-ask-an-ai.png)

The app itself never sends your photo anywhere. The SVG should have the same proportions as the photo.

Things that stand far in front of the shelf land slightly off, because the photo and the projector see
them from different spots. Take the photo from right beside the projector's lens, or set those masks to
*On its own* in *Align*.

### Groups

A group shows the same thing on all its masks. In *Content*, select it in the list and pick an effect, or
*A different effect on each*: they share the sliders, and *Shuffle again* deals them anew. *One across
all* spreads a single image, video or effect over the whole group instead of putting it in every mask. To
let one mask differ, open the group with its arrow, select the mask and choose *Give it something of its
own*.

| Twelve books, two groups | A different effect on each |
| --- | --- |
| ![Twelve books on two shelves, each with its own mask, in two groups](screenshots/12-outlines.png) | ![A group with mixed effects and its sliders](screenshots/14-groups.png) |

### Masks as a drawing

*Export SVG…* goes the other way: it saves the masks you can see as a drawing with their names, groups and
order. The drawing has the pixel size of your photo's file, so it lies exactly over the photo in a drawing
program, and in this app when you import it again. Shapes keep their points and curves; masks that were
clicked or painted become outlines. *Grow or shrink edge* is included, *Soften edge* is not, as an outline
has no soft edge. In a project from before version 0.8.9 the size of the photo's file is not known; there the
drawing has the right proportions, but you may have to scale it up.

## React to music

Any mask can follow the music, whatever it shows: a color, an effect, a picture, a video or text. In *Content*, under
*React to music*, choose

- *Together*: everything lights up at once, with all of the music or only its bass, mids or treble.
- *Equalizer*: for a group. Its masks become the bars, or the lights in them.

The app starts listening by itself, and macOS asks for your permission the first time. It hears whatever this Mac
plays, in any app. The *Music* button at the bottom shows what it hears, and lets you listen to the microphone instead.
This needs macOS 14.2 or newer; on older versions only the microphone works.

**The sound is only measured. Nothing is recorded, played back or sent anywhere.**

![A wall of bricks as an equalizer: bass red, mids yellow, treble blue](screenshots/20-music.png)

An equalizer finds the rows and columns by where the masks are on the projector. It copes with brick walls, where
every other row is shifted, and with books that are all different. For a moment the preview shows who follows what:
bass red, mids yellow, treble blue, and darker where it takes more to light up.

| Direction | What happens |
| --- | --- |
| Up, Down | Every column is a tone. The louder it is, the more of the column is lit. Good for walls. |
| Right, Left | The same with rows: the bottom one is the bass. |
| From middle | Opens from the middle with how loud the music is. |
| One by one | Every mask is a tone and changes its brightness. Good for a row of books. |

It begins with *Up*, or with *One by one* when there is only one row or column. After that it stays as you set it.

- *Bands* is how finely the music is split. It starts with one for each column, row or mask.
- *Bass side* swaps low and high.
- *Light when quiet* is what is left when there is nothing to hear.

Select a mask inside the group to give it a band of its own, or to choose *Not at all*. A mask that shows something of
its own still reacts like its group. One that leaves the group goes on with *Together*.

No bricks or books to follow? Cut any mask into a [grid](#a-grid), and select its group.

Drew all your shapes in one mask? *Make masks and an equalizer* turns every shape into a mask, in a new group. Bricks
and books are quicker with *Import SVG…*, see [Many objects at once](#many-objects-at-once).

Three settings are for the whole project, under *Music*: *Sensitivity* lights up more at quieter moments, *Fade
slowly* lets the light linger, and *Delay* holds it back, for Bluetooth speakers that are late.

A dark mask still hides what lies behind it. If that should show, set its *Dark parts* to *See-through*.

## Your own effects

Effects are small programs called shaders. Any AI that writes code can make one, and the app turns it into
an effect with sliders:

1. In *Content*, choose *My effects* → *Add your own…*. Say what you want, press *Copy request* and paste
   the request into the AI of your choice.
2. Paste its answer back. The effect runs right there, and the app lists the sliders it found in the code.
   If the code has a mistake, *Copy this for the AI* tells the AI what to fix.
3. Give it a name and add it.

| Paste the answer | Change it with sliders |
| --- | --- |
| ![Code from an AI, pasted and running](screenshots/16-own-effect.png) | ![An own effect on a mask, with the sliders found in its code](screenshots/17-own-sliders.png) |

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

## Keys

| Key | Does |
| --- | --- |
| Space | Switch between Align and Show mode |
| 1 to 4 | Select a corner |
| Arrow keys | Move the selected point by 1 projector pixel (Shift: 10) |
| Option-click, right-click | Opposite of the current click tool |
| Pinch, or Cmd + scroll | Zoom the photo, or the projector's picture in *Align* |
| Enter / Esc | Finish / cancel a shape |
| Shift, Option while drawing a rectangle or circle | Even sides, from the middle |
| Shift while resizing a shape | Change its width and height separately |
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
