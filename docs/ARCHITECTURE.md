# Architecture

## Text chat (browser)
`packages/harness/src/orchestrator.ts` runs one turn: the Decisions API router, local BM25 search and graph expansion start together. A refused request (injection, out of scope, smalltalk) stops there and opens nothing. Otherwise the opened evidence goes to a Gemini text model, the answer must pass the citation verifier, and any action waits in the confirm gate. Two failed attempts produce a handoff summary.

## Voice, browser path
`packages/harness/src/live-client.ts` speaks the Gemini Live WebSocket protocol. `apps/web/src/live-audio.ts` captures the mic with an AudioWorklet (16 kHz PCM, 100 ms chunks, echo cancellation on) and plays 24 kHz output chunks gaplessly. Gemini does voice activity detection and turn taking. On an `interrupted` message the player drops its queue. The model can only reach evidence through tools (`search_evidence`, `open_evidence`, `submit_answer`, `propose_action`) handled by `live-tools.ts`. The router verdict for each user turn gates those tools in code. Leaving the app view ends the session and releases the mic.

## Voice, LiveKit path
`agent/livekit_worker.py` is a LiveKit Agents worker with the Gemini Live realtime model, hosted on LiveKit Cloud. Tools: `check_request`, `search_evidence` (runs the router itself), `open_evidence`, `submit_answer`, `propose_fault_action`, `confirm_fault_action`. `gates.py` holds the pure logic (citation check, confirm check, audit sink) and is unit tested. `agent.py` has the ADK agent and the Decisions API call. The web app gets a short lived room token from `/api/lk-token`, so no key reaches the browser.

## Graph
`scripts/seed-neo4j.mjs` loads tickets, logs, docs and concept nodes. `/api/graph` accepts an entity id (1 hop or BFS depth 2) or a question (Text2Cypher). Generated Cypher is checked: read clauses only, LIMIT at most 25.

## Netlify functions
`apps/web/netlify/functions`: `gemini` (proxy with rate limits), `live-token` (short lived Live API token), `lk-token`, `graph`, `jev` (optional). Keys live in Netlify environment variables.
