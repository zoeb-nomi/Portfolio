#!/usr/bin/env node
// Builds src/data/game-libraries.json, which /order-in-the-court/how-i-made-it/ renders: every open source project
// the game and its pipeline use, with its licence and one line on what it does here, plus the models the pipeline
// called (by id) and a few counts, all read from the real files of the game's own folder. Nothing here is typed by hand
// except the one-line roles in scripts/game/roles.json.
//
//   node scripts/game/libraries.mjs            writes the data file
//   node scripts/game/libraries.mjs --check    fails if the file on disk differs from what the sources say now
//
// Where the sources are: the game's folder holds five packages (game, laptop, court, pipeline, content), each with a
// package.json and an installed node_modules, plus data/manifest.json. The default is two folders up from this
// repository's worktree (10_AIPM/order-in-the-court); set OITC_DIR to point somewhere else.
//
// It fails (exit 1) when
//   - a direct dependency has no line in roles.json, or a line in roles.json names something that is no longer one;
//   - a direct dependency is not installed (its version and licence could not be read);
//   - a direct dependency's licence is outside the allowed list and has no recorded exception
//     (scripts/game/licence-policy.mjs, shared with the notices script).

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkLicence, displayLicence } from './licence-policy.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const OITC = process.env.OITC_DIR ? path.resolve(process.env.OITC_DIR) : path.resolve(ROOT, '..', '..', 'order-in-the-court');
const OUT = path.join(ROOT, 'src', 'data', 'game-libraries.json');
const CHECK = process.argv.includes('--check');

const PACKAGES = [
  { dir: 'game', area: 'The game (shell)', browser: true },
  { dir: 'laptop', area: 'The laptop', browser: true },
  { dir: 'court', area: 'The courtroom', browser: true },
  { dir: 'pipeline', area: 'The pipeline', browser: false },
  { dir: 'content', area: 'The story tests', browser: false },
];

const read = (p) => JSON.parse(readFileSync(p, 'utf8'));
const roles = read(path.join(HERE, 'roles.json'));
const problems = [];

const found = new Map(); // "name@version" -> row
for (const pkg of PACKAGES) {
  const pj = read(path.join(OITC, pkg.dir, 'package.json'));
  for (const kind of ['dependencies', 'devDependencies']) {
    for (const name of Object.keys(pj[kind] ?? {})) {
      const file = path.join(OITC, pkg.dir, 'node_modules', ...name.split('/'), 'package.json');
      if (!existsSync(file)) {
        problems.push(`${pkg.dir}: ${name} is a direct dependency but is not installed`);
        continue;
      }
      const inst = read(file);
      const key = `${name}@${inst.version}`;
      const row = found.get(key) ?? { name, version: inst.version, licenceRaw: licenceOf(inst), runtimeIn: new Set(), toolIn: new Set() };
      (kind === 'dependencies' ? row.runtimeIn : row.toolIn).add(pkg.dir);
      found.set(key, row);
    }
  }
}

function licenceOf(inst) {
  if (typeof inst.license === 'string') return inst.license;
  if (inst.license?.type) return inst.license.type;
  if (Array.isArray(inst.licenses)) return inst.licenses.map((l) => l.type ?? l).join(' OR ');
  return 'UNKNOWN';
}

const areaOf = Object.fromEntries(PACKAGES.map((p) => [p.dir, p.area]));
const browserDirs = new Set(PACKAGES.filter((p) => p.browser).map((p) => p.dir));
const isTypes = (n) => n.startsWith('@types/');

const rows = [];
for (const r of found.values()) {
  const roleKey = isTypes(r.name) ? '@types/*' : r.name;
  if (!roles[roleKey]) problems.push(`${r.name}: no line in scripts/game/roles.json`);
  const verdict = checkLicence(r.licenceRaw, { name: r.name, version: r.version, shipped: [...r.runtimeIn].some((d) => browserDirs.has(d)), tool: r.runtimeIn.size === 0 });
  if (!verdict.ok) problems.push(`${r.name}@${r.version}: licence "${r.licenceRaw}" is outside the allowed list and has no recorded exception`);
  const group = [...r.runtimeIn].some((d) => browserDirs.has(d)) ? 'browser' : r.runtimeIn.size ? 'pipeline' : 'tools';
  rows.push({
    name: r.name,
    version: r.version,
    licence: displayLicence(r.licenceRaw),
    licenceNote: verdict.note ?? null,
    group,
    where: [...new Set([...r.runtimeIn, ...r.toolIn])].map((d) => areaOf[d]),
    role: roles[roleKey] ?? '',
  });
}
const names = new Set([...found.values()].map((r) => (isTypes(r.name) ? '@types/*' : r.name)));
for (const k of Object.keys(roles)) if (!k.startsWith('_') && !names.has(k)) problems.push(`roles.json names ${k}, which is not a direct dependency of any package`);

const order = { browser: 0, pipeline: 1, tools: 2 };
rows.sort((a, b) => order[a.group] - order[b.group] || a.name.localeCompare(b.name) || a.version.localeCompare(b.version));

// ---- models and counts, from the pipeline's own manifest
const manifest = read(path.join(OITC, 'data', 'manifest.json'));
const m = manifest.models;
const idx = manifest.stages['02-index'].summary;
const suite = manifest.stages['04-suite'].summary;
const models = [
  { job: 'The assistant, small', id: m.generation_small.id, where: m.generation_small.via },
  { job: 'The assistant, large (one run only)', id: m.generation_large.id, where: m.generation_large.via },
  { job: 'Judge for four of the five checks', id: m.judge.id, where: m.judge.via },
  { job: 'Vectors for chunks and questions', id: m.embedding.id, where: 'This Mac, through transformers.js', licence: m.embedding.licence },
  { job: 'Rerank', id: m.rerank.id, where: 'This Mac, through transformers.js', licence: m.rerank.licence },
  { job: 'Scan for hidden instructions', id: m.guardrail.id, where: 'This Mac, through transformers.js', licence: m.guardrail.licence },
];
const recordedOn = [...new Set(Object.values(manifest.runs).map((r) => r.recorded_on))].sort();
// The mark of every part of every panel: live (computed in the page now), recorded (a real run, with its date) or authored.
const panelsFile = read(path.join(OITC, 'content', 'panels.json'));
const panels = panelsFile.panels.map((p) => {
  const n = { live: 0, recorded: 0, authored: 0 };
  for (const part of p.parts) for (const mk of part.marks) n[mk] += 1;
  return { title: p.title, ...n };
});
const marks = panels.reduce((t, p) => ({ live: t.live + p.live, recorded: t.recorded + p.recorded, authored: t.authored + p.authored }), { live: 0, recorded: 0, authored: 0 });
const facts = {
  panelCount: panels.length,
  marks,
  documents: manifest.counts.documents,
  matters: manifest.counts.matters,
  chunks: idx.chunks,
  documentsWithoutText: idx.documents_without_text,
  suiteCases: suite.cases,
  suitePassedBefore: suite.passed_v1,
  suitePassedAfter: suite.passed_v2,
  recordedOn,
  pipelineWrittenAt: manifest.written_at,
  node: manifest.node,
};

if (problems.length) {
  console.error(problems.map((p) => `game-libraries: ${p}`).join('\n'));
  process.exit(1);
}

const out = JSON.stringify({ note: 'Generated by scripts/game/libraries.mjs from the game folder. Do not edit by hand.', libraries: rows, models, facts, panels }, null, 2) + '\n';
if (CHECK) {
  const have = existsSync(OUT) ? readFileSync(OUT, 'utf8') : '';
  if (have !== out) {
    console.error('game-libraries: src/data/game-libraries.json is out of date. Run: node scripts/game/libraries.mjs');
    process.exit(1);
  }
  console.log(`game-libraries: up to date (${rows.length} rows)`);
} else {
  writeFileSync(OUT, out);
  console.log(`game-libraries: wrote ${rows.length} rows (${rows.filter((r) => r.group === 'browser').length} in the browser, ${rows.filter((r) => r.group === 'pipeline').length} pipeline, ${rows.filter((r) => r.group === 'tools').length} tools), ${models.length} models`);
}
