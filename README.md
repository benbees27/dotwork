# dotwork

A pixel sprite and animation editor for the browser. Draw a small sprite, animate it frame by frame, and export it as a PNG, a sprite sheet or an animated GIF. The GIF encoder is dotwork's own.

**Live:** https://benbees27.github.io/dotwork/

No install, no dependencies, no build step: plain HTML, CSS and JavaScript modules.

## Run it

```
npm start
```

Then open http://127.0.0.1:8800 (any static file server works).

```
npm test
```

The GIF test needs Python 3 with Pillow (`pip install pillow`).

## What it does

- **Canvas:** 16×16 up to 64×64, with an optional pixel grid.
- **Tools, each with a key:**
  - pencil (B), eraser (E), fill (G);
  - line (L), rectangle (R), ellipse (O), with Shift for filled shapes;
  - colour picker (I);
  - mirror drawing (M) for symmetric sprites.
- **Colour:** a 24-colour palette including transparent, plus a free colour picker.
- **Frames:** add, duplicate, move left and delete. Onion skin shows the previous frame faintly while you draw.
- **Preview:** the animation plays in the side panel at 4 to 24 fps.
- **Export:**
  - the current frame as PNG;
  - all frames side by side as a sprite sheet;
  - an animated GIF that loops, with transparency kept.

  Each export can be scaled 1× to 16× with hard pixel edges.
- **Import:** open a PNG up to 128×128 as a new sprite.
- **Undo and redo:** Ctrl+Z and Ctrl+Shift+Z.
- **Saving:** your sprite is kept in the browser between visits. The first visit opens a 4-frame slime to play with.

## How it works

- **`src/gif.js`** (about 80 lines) writes GIF89a:
  - a global colour table, with index 0 reserved for transparency;
  - the NETSCAPE2.0 extension, so the animation loops;
  - per-frame graphic control blocks for delay and disposal;
  - variable-width LZW compression that sends a clear code when the 4,096-entry table fills.
- **`src/draw.js`** has Bresenham lines, rectangles, ellipses that keep only pixels whose centres fall inside, and a flood fill that uses a queue instead of recursion, so large areas can't overflow the stack.

## Tests

3 tests, all passing (about 7 seconds):

- **GIF round trip:** about 24 random GIFs are decoded by Pillow and compared pixel for pixel, plus each frame's delay.
  - Sizes run 1×1 to 40×40, with 1 to 255 colours, transparent holes and 1 to 4 frames.
  - Some are scaled 3×.
  - Noisy frames overflow the LZW table and force clear codes.
- **Shapes:** lines (including steep ones), outline and filled rectangles, and ellipses checked for symmetry.
- **Fill:** flood fill stays inside its region.

## Limits

- One layer per frame.
- Up to 255 colours in a GIF, because the format allows 256 and one is used for transparency.
- Every frame of a GIF has the same delay; there are no per-frame timings.
