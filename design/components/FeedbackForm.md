# FeedbackForm

## Purpose
A short form that sends a visitor's feedback to Zoeb. It posts to `/api/feedback` (`functions/api/feedback.ts`), which checks it and forwards it, server side, to a Google Form. The browser only talks to this site, so the CSP stays at `connect-src 'self'` and `form-action 'self'`.

## Anatomy
`section.sec.gut#<id>`: `.kick`, `h2.h2.split`, a dek, then `form.fb-form` (a heavy top rule): Name and Email side by side (stacked under 600px), LinkedIn (optional, with a hint), a rating `fieldset` with a `legend` and five native radios drawn as one segmented row (`.fb-scale`), Your thoughts (optional textarea), the reach-out checkbox (ticked by default), the hidden honeypot `website`, the privacy line, and the red Send `.btn`. Below the form, one `role="status"` line (`.fb-status`). Two lines that only show under `:target` (`#<id>-sent`, `#<id>-error`) carry the outcome of a post sent without script.

## Props
| prop | type | notes |
|---|---|---|
| `source` | `'game-end' \| 'builds'` | required; picks the head from `feedbackForm.heads` and is sent with the form |
| `id` | `string?` | the section id and the prefix of every field id; default `feedback` (the function's no-script anchors assume it) |

## Variants
- `game-end`: "Played it? Tell me what you thought." On `/order-in-the-court/`, after the story.
- `builds`: "Tell me what you'd want to see built." On `/builds/`, after the shipping numbers.

## Kit classes
`.sec`, `.gut`, `.in`, `.kick`, `.h2`, `.split`, `.btn`, `.mi`, `.ar`, `.ctas`, `.sr`. The field styles (`.fb-*`) are scoped to the component; values come from tokens, lines from `--line-*`.

## Behaviour
With script: the form is sent as JSON with `fetch`. On success it is hidden and the status line becomes the thank-you line and takes focus. On an error the message goes into the status line, the field the server named gets `aria-invalid` and focus, and everything typed stays. Without script: a plain POST; the function answers 303 back to the page at `#feedback-sent` or `#feedback-error`, and CSS shows the matching line (the sent line also hides the form).

The game's result: the form carries `data-result` ("not played" until told otherwise) and listens on `window` for `oitc:result`, a `CustomEvent` whose `detail` is `'won'` or `'lost'`:
`window.dispatchEvent(new CustomEvent('oitc:result', { detail: 'won' }))`.

## Motion
None beyond the kit's heading fade. Border colour changes on hover and focus are 250ms; reduced motion collapses them.

## Accessibility
Every field has a visible `<label>`; hints are tied with `aria-describedby`. The rating is a real radio group in a `fieldset` with a `legend`, so arrow keys move through it and each number is read with its word ("3, good"). Focus is the kit's 2px ring (on the rating, drawn on the number). Outcomes are announced through the polite status line. The honeypot is off screen, `aria-hidden`, `tabindex="-1"` and `autocomplete="off"`. Inputs are 44px tall and set in 16px text, so phones do not zoom.

## Light and dark
Fields sit on `--color-surface-sunk` with `--line-strong` outlines; a chosen rating fills with `--color-text` under `--color-surface` text; an invalid field outlines in `--color-accent`. All roles, so both themes hold.

## Used on
`/order-in-the-court/` (`source="game-end"`), `/builds/` (`source="builds"`). Screenshots: `design/mocks/2026-12-11/components/FeedbackForm-*`.
