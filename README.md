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
