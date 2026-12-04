# Setup

Needs Node 20+, Python 3.10+, and your own accounts: Gemini API key, Neo4j Aura (free), LiveKit Cloud (free Build plan), Netlify.

1. Copy `.env.example` to `.env` and fill it in. Never commit it.
2. Tests: `cd packages/harness && npm install && npm test`, then `cd agent && pip install -r requirements.txt && python -m unittest discover -s tests`.
3. Web app: `cd apps/web && npm install && npm run dev`. Offline mode works without any key. Put `VITE_GEMINI_API_KEY` in `apps/web/.env.local` for local Gemini use only.
4. Graph: set `NEO4J_QUERY_URL`, `NEO4J_USER`, `NEO4J_PASSWORD`, then `node scripts/seed-neo4j.mjs`.
5. Deploy the site: `cd apps/web && npm run build && netlify deploy --prod --dir dist --functions netlify/functions --no-build`. Set `GEMINI_API_KEY`, `NEO4J_*` and `LIVEKIT_*` as Netlify environment variables.
6. LiveKit agent: `cd agent`, run `lk agent create` once, set secrets (`GOOGLE_API_KEY`, `NEO4J_*`) with `lk agent update-secrets`, then `lk agent deploy`. The same container runs on Cloud Run.
