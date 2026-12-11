# SystemDiagram

An SVG drawn as code: the offline pipeline on one side, the game in the browser on the other, the shell between the courtroom and the laptop.

## Purpose
Show the system, not a claim about it (principle 2), without showing any code. It sits in a `CsFig` on `/order-in-the-court/how-i-made-it/`.

## Props and data
No props. Every label is `orderInTheCourtHowPage.system.fig` in `src/data/copy.ts`.

## Variants
Two drawings, swapped by CSS at 900px: a wide one (viewBox 900 by 400, text 12 to 15) and a narrow one (viewBox 340 by 760, text 11 to 14, never wider than
460px), so the text stays readable at every width (`npm run floor` checks the 375px case). Both carry the same `role="img"` and `aria-label`; the hidden one
is `display: none`, so a screen reader meets one.

## Grammar
Boxes on `--color-surface` with `--color-line-strong` outlines, dashed zones for the two halves, mono labels. One red line: the recorded files that cross from
the offline half to the laptop, ending in a red arrowhead. No shadows, no gradients, no icons.

## Motion
None.

## Light and dark
Roles only (`--color-text`, `--color-text-body`, `--color-line-strong`, `--color-accent`), so both themes read.

## Used on
`/order-in-the-court/how-i-made-it/`.
