# miku

A voice first knowledge and decision agent for ops teams in India, built for the Build with Gemini hackathon. Ask in Hinglish or English, by typing or talking. miku answers only from evidence it opened in that turn, shows the sources, and asks for a spoken yes before it does anything.

Live prototype: https://miku-leviathan-live.netlify.app (open the agent at `#/app`). License: Apache 2.0.

## What it does

- **Evidence grounded answers.** Tickets, service logs, runbooks and public fintech docs are searched with BM25 plus a Hinglish concept map. An answer must cite evidence opened this turn. A citation to anything else is rejected and regenerated. Two rejections hand the case to a human with a summary.
- **A decision model in front of every action.** The Gemini Decisions API (`gemini-decision-1`) classifies each request (evidence question, fault action, smalltalk, out of scope) and scores prompt injection. Out of scope and injection requests never reach tools or the answer model.
- **Live voice.** Two paths: the browser talks to the Gemini Live API directly (continuous mic streaming, interruption, server side voice activity detection, captions for both sides), and a LiveKit call joins a hosted ADK agent that also runs Gemini Live.
- **A graph for related context.** Evidence is loaded into Neo4j Aura. Retrieval can expand one hop, run a depth 2 BFS, or let Gemini write a read only Cypher query (Text2Cypher), which is validated before it runs.
- **Actions need a yes.** Logging a fault is proposed, read back, and runs only after the caller confirms. On the LiveKit path the confirmation is checked against the caller's own speech transcript, never the model's claim.
- **Audit.** Every tool call is logged in the browser. The LiveKit agent writes an audit trail to Neo4j.

## Architecture

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Short version:

```
browser (Vite, TypeScript)
  text chat  -> Orchestrator: router (Decisions API) || retrieval + graph -> Gemini -> citation gate -> confirm gate
  voice      -> Gemini Live WebSocket (short lived token from a Netlify function), tools gated by the same router
  LiveKit    -> token from a Netlify function -> hosted agent (ADK + Gemini Live) on LiveKit Cloud
Netlify functions: gemini proxy, live token, LiveKit token, graph (Neo4j, Text2Cypher), jev (optional)
Neo4j Aura: knowledge graph + audit nodes
```

## Where each piece runs

| Piece | Browser Live path | Hosted LiveKit path |
|---|---|---|
| Gemini Live (audio in, audio out) | Yes, direct WebSocket with a short lived token | Yes, inside the hosted agent |
| Google ADK agent core | Only for `ask_agent` and the "Deep answer" toggle for typed text (ADK JS on a Netlify Function). Voice tool loop is the TypeScript harness | Yes, ADK agent on LiveKit Cloud |
| Decisions API router (injection and scope) | Yes, runs on each final user transcript and gates the tools | Yes, inside search_evidence |
| Citation gate, two strike handoff, fault confirmation gate | Citation gate is advisory with audio models, fault confirmation is enforced in code | Same |
| Neo4j graph (Text2Cypher, BFS) | Yes, through /api/graph | Yes, direct Query API |

How ADK is used (free tier, all on Netlify Functions):
- Typed and dictated questions use the in browser harness by default. The "Deep answer" pill (`localStorage.miku.engine = "adk"`) sends them to `POST /api/adk`: Decisions router, then a Google ADK `LlmAgent` (`@google/adk` 2.5.0) with `search_evidence` (returns the top hits already opened) and `open_evidence`, then the citation gate with two strikes. Stateless per request, 12 s Gemini timeout with one retry and a model fallback on 429, 32 s client timeout, any error or a fault action request falls back to the in browser harness (which owns the confirm step). Measured median 5.5 s, p95 16.9 s on the free Gemini key, against 1.1 s median for the in browser harness (see docs/EVAL.md).
- Browser voice uses the in browser tools (zero added latency). For multi step, comparison or counting questions the Live model can call one `ask_agent` tool, which calls the same `/api/adk` and speaks the verified answer. Router gating applies to `ask_agent` as to the other tools.
- `/api/live-tool` (every voice tool call as an ADK FunctionTool with HMAC signed turn state) is kept as an opt in strict mode: `localStorage.miku.remoteTools = "1"`. It adds about 0.13 s per call warm. Without it, voice tool state lives in the browser, so a modified client could skip the citation gate; the router and fault confirmation still run in code, and the citation gate was already advisory with audio models.
- The Live model orchestration is Gemini Live, not an ADK Runner. Netlify Functions cannot hold a WebSocket, and Netlify Server needs a credit based plan, so full ADK runLive is not used here. The hosted LiveKit worker runs the Python ADK agent.

Neo4j holds 116 MikuNode nodes (15 tickets, 3 logs, 7 docs, 3 keyframes, 88 concepts) and 189 MENTIONS edges. Check it any time with `GET /api/health`, which reports configuration and live Neo4j counts without exposing secrets.

After a human handoff the chat closes with a summary card and a "Start new chat" button. Replies match the language of the user's last message (Hinglish, Hindi, English, Spanish for fixed messages).

## Built and not built

| Area | Status | Notes |
| --- | --- | --- |
| Citation gate, confirm gate, two strike handoff | Built | 26 harness tests |
| Decisions API router | Built | Fails closed in the LiveKit worker. Browser voice runs ungated if the router times out after 4 s. |
| BM25 + Hinglish retrieval | Built | 66 question smoke eval, see docs/EVAL.md |
| Neo4j graph, BFS, Text2Cypher | Built | Read only Cypher validation, LIMIT capped at 25 |
| Browser Gemini Live voice with barge in | Built | Barge in tested over the real Live API with synthetic speech. Not tested with a human mic on speakers. |
| LiveKit hosted ADK agent | Built | Runs on LiveKit Cloud Build plan. Barge in tested with synthetic speech. |
| Human escalation | Partial | Two strikes produce a handoff summary. A live call transfer to a person is not built. |
| Citation gate in voice | Partial | Advisory in realtime voice, because the audio model speaks directly. Enforced in text chat. |
| Phone calls over SIP | Not built | LiveKit offers one free number, minutes are metered. Not touched. |
| Cloud Run deploy | Not built | The agent is a container (`agent/Dockerfile`) and can move there. |
| Embeddings / vector search | Not built | |

## Corpus

`corpus/` mixes real and synthetic data and labels each file. Files marked `[REAL]` are our own short summaries of public pages (RBI circular on failed transactions, HDFC SmartGateway UPI codes, PhonePe error codes, Zerodha support, Coinbase postmortem), each with its source URL. Files marked `[SYNTHETIC]` are invented tickets, logs and policies for the demo. Read the originals for authoritative wording and check their terms before reusing text.

## Quick start

See [docs/SETUP.md](docs/SETUP.md).

```sh
cd packages/harness && npm install && npm test
cd apps/web && npm install && npm run dev
cd agent && pip install -r requirements.txt && python -m unittest discover -s tests
```

## Evals

Small, hand written, and not benchmarks. Details and caveats in [docs/EVAL.md](docs/EVAL.md).

## Secrets

No keys are in this repo. Copy `.env.example` and fill in your own. The hosted site keeps its keys as server side Netlify and LiveKit secrets.
