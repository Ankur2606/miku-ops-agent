# Evals

All evals are small and hand written by the builder. They are smoke tests, not benchmarks. Gold labels were written by the same person who wrote the retrieval code, so scores are optimistic.

| Eval | Cases | Result | Files |
| --- | --- | --- | --- |
| End to end, Gemini 3.1 flash lite | 12 (7 answer, 2 action, 3 no evidence) | 12 of 12, median 1.0 s, p95 2.4 s, 0 unopened citations executed, 0 actions without confirm | `packages/harness/eval/run-eval.ts`, `results.json` |
| Router: keyword rules | 24 | 24 route, 23 injection correct. Tuned on the same cases, so overfit. | `router-eval.ts`, `router-results.json` |
| Router: Decisions API | 24 | 23 route, 24 injection correct, median 176 ms. Miss: a salary question was routed as an evidence question. | same |
| Retrieval | 66 (50 answerable, 16 off topic or injection) | recall@1 96%, recall@3 100%, MRR 0.98. 4 of 16 off topic prompts still return lexical hits, the router gate refuses them. | `retrieval-eval.ts`, `retrieval-results.json` |

Voice: barge in was tested with synthetic speech on both the Gemini Live WebSocket and the hosted LiveKit agent (agent audio stopped about 0.3 s and 0.9 s after speech began). Not tested with a human voice on real speakers or a phone line.

Run: `cd packages/harness && npx tsx eval/retrieval-eval.ts`. The live evals need `GEMINI_API_KEY` and are paced to stay under free tier limits.
