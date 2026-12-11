# Components inside the game bundle (StatusMark, DenseTable, GameHud, Bezel)

These four are drawn by the game, not by the site's Astro components. They are written in the game's own folder and loaded after the click, with their own scoped
stylesheet. They are documented here because they read the site's tokens (section 14 of the README), so the catalogue stays one place.

| component | what it is | tokens it reads |
|---|---|---|
| StatusMark | a square mark plus a word: pass (filled), fail (square with a cross), unknown (hollow). Never colour alone. | `--color-game-pass`, `--color-game-fail-text`, `--color-game-unknown`, tints |
| DenseTable | the inspector's table: sticky head, 40px rows (32px head), tabular numbers, a selected row with a 2px accent rule | `--t-dense`, `--t-dense-sm`, `--lh-dense`, `--game-row`, `--game-row-dense`, `--color-line` |
| GameHud | the strip on the bezel: the clock (whole-number tick, mono), the hearts as small pixel hearts, mute | `--t-num-sm`, `--color-bezel-text`, `--press-shift` |
| Bezel | the laptop's body, fixed dark in both themes | `--bezel-*`, `--color-bezel-*`, `--bezel-top`, `--bezel-side`, `--bezel-chin` |

## Rules
Square, flat, no shadows; one red; focus is a 2px ink ring (`--line-focus-ink`); hit area 44px on a coarse pointer; every control reachable by keyboard.
The clock runs only while the player can act. A heart that breaks does so with a tick and a sound, never a shake.

## Used on
Inside `/order-in-the-court/` after Play. (Placeholder until the built game is dropped in.)
