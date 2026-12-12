# Feature Specification: Online build instructions and gift pages

**Feature Branch**: `019-build-online`

**Created**: 2026-12-12

**Status**: Built (owner request of 2026-12-12; a direct build, not a full speckit-run)

**Input**: Owner, 2026-12-12: a birthday page for Beth, who is building the ocean temperature map
on a used kit (ocean tiles removed; land plates and Earth Blue shadow tiles still on the squares;
the frames taken apart). She must be able to tell the squares apart by their land and shadow and
see each square's instructions on their own, from a phone, a tablet or a laptop, with no color
printer. Online instructions should eventually serve every map; the PDFs stay. The page opens
with a birthday celebration the first time, and the owner prints a card with a QR code to it.

## Requirements

- **FR-001** Every map variant with a `cells.json` (kit combinations A–E and template variants)
  has an instructions page, `/maps/<map>/<C>/build`, linked from the map page.
- **FR-002** The page draws the whole board with its 40 squares of 16 × 16 studs (labels A1–H5 as
  hung, build-sheet order A1, A2 … H5) and one square at a time, large, with stud numbers 1–16
  along both edges and a guide every four studs. Squares are chosen by tapping the board, with
  previous/next buttons, a swipe on touch screens, ← → keys, or a `#C3` address fragment.
- **FR-003** Under the square, one entry per color: name, part and how many studs; tapping a
  color shows only its studs.
- **FR-004** Kit variants offer "Starting from a used kit": the official design's land plates and
  Earth Blue tiles (official-31203's `cells.json` for the same combination) count as already on
  (drawn faded); a stud whose kit piece this map colors differently is circled in red, and the
  counts are what is left to place.
- **FR-005** Kit variants offer "Find a square by its land": 40 cards showing only what a used
  kit's square carries, in board order; tapping one opens it. Squares with no land are named as
  interchangeable.
- **FR-006** "I've built this square" ticks are kept in the browser's localStorage only (key
  `98138-build:<map>/<C>`), shown on the board and the cards; nothing is sent anywhere.
- **FR-007** One first-party script, `/static/build.js`, no inline script or style (CSP
  unchanged); without JavaScript the page points to the build sheets. The map pages' kit golden
  is unchanged apart from the one new link (`kit_golden.strip_build_link`).
- **FR-008** Gift pages (`GIFTS` in `web98138/app.py`): `/beth` shows "Happy birthday, Beth!",
  the ocean-sst map as combination A, how to build it from a used kit, the instructions starting
  from the used kit in "find" mode, and the PDFs. `noindex` (meta and `X-Robots-Tag`).
- **FR-009** On the first visit in a browser (localStorage `98138-bday:<slug>`) the gift page
  plays fireworks and falling round tiles in the kit's ocean colors behind "Happy birthday,
  Beth!"; "Let's build it", a tap or Esc closes it; "Fireworks again" replays it. With reduced
  motion it shows a still picture.
- **FR-010** The QR code for the printed card (`https://98138.world/beth`) is in `docs/gifts/`.

## Notes

ocean-sst's shadow (computed) and the official design's Earth Blue tiles differ in two studs: one
in B1 where ocean-sst adds an Earth Blue the kit lacks, one in B3 where a kit Earth Blue becomes
Bright Orange (the red circle). Every land stud is the same.
