# This workspace is an LLM Wiki

You maintain `wiki/`. You never modify `raw/`.

1. Call `skill` with `name: llm-wiki` before ingest, query, lint, or filing an answer.
2. Read `wiki/index.md` before answering from the wiki.
3. After every ingest or filed answer, update `wiki/index.md` and append `wiki/log.md`.
