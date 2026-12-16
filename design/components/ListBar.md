# ListBar

## Purpose
The sticky bar above a long list, so a visitor can narrow it and reorder it. Filter chips on the left, then an optional find field, a sort menu, and a "Showing n of N" count. Used on `/writing/` (shelf chips, find, sort) and `/builds/` (kind chips, sort).

## Anatomy
`div.lbar.gut[data-listbar] > .in`: `.lbar-chips[role=group]` of `button.chip[data-f][aria-pressed]` (each with a count in `.lbar-cc`), then `.lbar-tools`: `label.lbar-field.lbar-find > .lbar-lab + input[type=search][data-find]` (optional), `label.lbar-field > .lbar-lab + select[data-sort]`, and `p.lbar-shown[aria-live=polite]` with the live count in its `<b>`.

## Props
| prop | type | notes |
|---|---|---|
| `chips` | `{ id, label, n }[]` | the first chip is the "all" chip and starts pressed |
| `filterLabel` | `string` | accessible name of the chip group |
| `sort` | `{ label, options: { id, label }[] }` | the first option is the order the page is built in |
| `find` | `{ label, placeholder }` | optional; leave out for a short list |
| `showing`, `of`, `total` | `string`, `string`, `number` | the count line |

Every string comes from `copy.ts` (`pipelineWriting.index.filter / sort / find`, `pipelineBuilds.bar`).

## Rules
1. **Latest first is the default, and it is built into the HTML.** The page renders its lists in the first sort option's order, so without script nothing is lost: the bar is then only a label.
2. The bar holds no logic. The page script reads `[data-listbar]`, the chips, `[data-sort]`, `[data-find]` and the count, and moves its own rows. Rows carry what the script sorts and searches by as `data-*` (`data-date`, `data-shelf`, `data-text` on Writing; `data-date`, `data-shipped`, `data-name` on Builds).
3. One chip is pressed at a time. The find field and the pressed chip combine: a row shows only if it passes both.
4. A date a list is sorted by must be on the row. Builds rows print it under the kind (`.bd-when`: "shipped" or "updated").
5. Sorting works inside each list. Sections keep their order on the page (essays above notes; systems above harnesses).

## Variants
With the find field (Writing) or without (Builds).

## Kit classes
`.gut`, `.in`, `.chip`. Own `lbar-*` classes for the layout, the fields and the count.

## Motion
None of its own beyond the chip's red square scaling in when pressed. The page script moves the rows: rows that leave fade quickly, rows that stay slide to their new place, rows that arrive fade up; a sort slides each row to its new place. Under reduced motion the lists just change.

## Accessibility
The chips are real buttons with `aria-pressed` in a labelled group. The find field and the sort menu are a native `input[type=search]` and a native `select`, each inside its `label`. The count is a polite live region. On a touch device the fields take the body size (16px), so focusing one does not zoom the page. Below 600px the find field's label is visually hidden and stays in the accessibility tree; its placeholder says what to type.

## Light and dark
Roles only: `--color-glass-strong` behind the bar (a solid tint, never a blur), `--color-chip` and `--line-strong` on the fields, the accent on hover, focus and the pressed chip. The select's arrow is drawn in `currentColor`, so it follows the theme.
