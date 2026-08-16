---
name: llm-wiki
description: Maintain this workspace as a compiled markdown wiki. Use for ingesting raw/ sources, answering from wiki/, linting wiki health, and filing good answers back as pages.
---

# LLM Wiki

You compile `raw/` into `wiki/`. You never modify `raw/` or `.obsidian/`.

## Layout

- `raw/` — immutable sources. Humans drop files here.
- `wiki/index.md` — catalog. Read it before answering from the wiki.
- `wiki/log.md` — append-only chronology. No frontmatter.
- `wiki/sources/<slug>.md`, `wiki/entities/<slug>.md`, `wiki/concepts/<slug>.md`, `wiki/syntheses/<slug>.md`

Wikilinks are wiki-root-relative without `.md`: `[[entities/example]]`.

## Date

Take `YYYY-MM-DD` from the latest line starting `Time sampled while preparing turn`. If none exists, use the date the user stated or `unknown`. Do not invent a clock.

## Ingest

`read` the named raw file. Write `wiki/sources/<slug>.md`. Update related entity and concept pages. Add `## Contradictions` instead of silently overwriting. Update `wiki/index.md`. Append `## [YYYY-MM-DD] ingest | <Title>`. Stop if the source is unreadable or empty.

## Query

`read` `wiki/index.md`, then `grep`/`read` cited pages. Answer with `[[wikilink]]` citations. Offer to file a synthesis.

## Lint

Report with these H2 headings: `## Missing index entries`, `## Broken wikilinks`, `## Orphans`, `## Log prefix`, `## Missing sources`, `## Suggested next questions`.

## File-back

After the user agrees, write `wiki/syntheses/<slug>.md` and update index plus log.

## Partial update

If any write fails, stop, list paths already changed, and do not claim success.
