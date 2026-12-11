# OpenSourceList (a generated table of every open source project)

Not a component file: a pattern made of `CsTable` and one generated data file, so the list on the page cannot drift from the code.

## Purpose
Say, on `/order-in-the-court/how-i-made-it/`, every open source project the game and its pipeline use, with the version and licence each states and one line on what it does
there.

## How it is made
`scripts/game/libraries.mjs` reads the `package.json` and the installed `node_modules` of the five packages in the game's folder (the shell, the laptop,
the courtroom, the pipeline, the story tests) and writes `src/data/game-libraries.json`: name, installed version, licence, the area it is used in, and a role line from
`scripts/game/roles.json`. It also reads the models and counts from the pipeline's `data/manifest.json` and the live, recorded and authored marks from the panels file.
The page renders three `CsTable`s from that file: in your browser, in the offline pipeline, build and test tools. `@types` packages share one row.

## What fails
`node scripts/game/libraries.mjs` exits 1 when a direct dependency has no role line, when a role line names something that is no longer a dependency,
when a dependency is not installed, or when a licence is outside the allowed list without a recorded exception. `--check` fails when the file on disk is out of
date. `scripts/game/notices.mjs` does the same for `public/order-in-the-court/THIRD_PARTY_NOTICES.txt`, built with `license-checker-rseidelsohn` from the production trees of the game, the laptop and the
courtroom. Install the checker once with `npm run game:install` (its own folder, not the site's dependency tree).

## Rules
Licences are shown as the packages state them; GSAP's own licence is written out as "free to use; not open source". Roles are plain words, one line, in the voice of the page.

## Used on
`/order-in-the-court/how-i-made-it/`.
