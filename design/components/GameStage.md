# GameStage

The full-width band of `/order-in-the-court/` that shows a poster until a click, then mounts the game in it.

## Purpose
Play the game in place, on the site, with no redirect and no frame from another site. The page stays an ordinary fast page: nothing heavy
loads before the click.

## Props and data
No props. The poster files and the status lines come from `orderInTheCourtPage` in `src/data/copy.ts`. The game's entry and stylesheet are
read at build time from `public/order-in-the-court/app/manifest.json` (a Vite manifest), so no hashed file name is typed anywhere. The buttons
live in the page head, not in the component: any element with `data-oitc-play` starts the game (`="tour"` asks for the guided tour), the row that holds
them is `data-oitc-buttons`, and the status line is `data-oitc-status`.

## Contract with the bundle
`mount(element, options)` returns a promise; `unmount()` stops it. Options: `baseUrl`, `howIMadeThisUrl`, `onEvent` (whole-number events only: started,
won, lost, seconds, hearts; they go to `umami.track` as `game-<name>`), `onClose`, and `tour` (true when the guided-tour button started it; the shell
reads it once it supports it). The bundle in `public/order-in-the-court/app/` is the real game (shell, `court/`, `laptop/`, `audio/`, `data/`), laid out by the game's `join/assemble.mjs`; the stage passes `parts` (where the court and laptop modules are) and `tour`.

## States
| state | what the page shows |
|---|---|
| before the click | the poster, reserved at 16:9 so nothing shifts; the status line says nothing loads yet |
| pointer or focus on Play | the entry and stylesheet are prefetched, nothing else |
| loading | "Loading the game."; after 8 seconds "Still loading. The story is below if you would rather read it." |
| running | the game fills the band; the buttons are hidden after focus has moved into the band |
| closed | the poster and buttons return, focus goes to Play |
| failed | the poster returns and the line says the game did not load, with the story below |
| no script | the band and buttons are left out and a note says the game needs JavaScript |
| under 600px | no band, no buttons; the story is shown prominently with one line that the game is for a laptop |

## Rules
Full width through `100vw` and a negative inline margin (the body clips the overflow); in the flow, never `position: fixed`; `--z-stage` for the band and
`--z-stage-ui` for what the game draws in it. Aspect ratio `--stage-ratio`, minimum `--stage-min-h`, maximum the window under the header.

## Accessibility
The band is a labelled region (`tabindex="-1"`, so focus can be moved into it; its focus ring is not drawn). The status line is `role="status"`. The story,
including the ending behind a native `details`, is plain HTML.

## Light and dark
Roles only; the poster is a picture and does not change with the theme. The game inside draws its own palette.

## Used on
`/order-in-the-court/`.
