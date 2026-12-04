import evalResults from "../../../packages/harness/eval/results.json";

const arrow = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>`;
const r = evalResults as { model: string; accuracy: number; passed: number; total: number; medianMs: number; p95Ms: number; date: string };

export function landingHtml(): string {
  return `
<div class="land">
  <header class="nav"><div class="wrap">
    <a class="brand" href="#/"><span class="dot"></span>miku</a>
    <nav><a href="#how">How it works</a><a href="#trust">Trust</a><a href="#status">Built and next</a><a href="#numbers">Measured</a></nav>
    <a class="btn dark" href="#/app">Open the agent ${arrow}</a>
  </div></header>

  <section class="hero wrap">
    <div class="eyebrow">Build with Google Gemini · PS 01 · Team Leviathan</div>
    <h1>A voice for the workers<br/><em>text never reached.</em></h1>
    <p class="lead">Ask in Hinglish. miku searches tickets, logs, runbooks and a screen recording, answers out loud on the Gemini Live API, and only cites what it actually opened. Nothing runs until you say yes.</p>
    <div class="cta">
      <a class="btn dark lg" href="#/app" data-q="kal raat wala recon batch kyun fail hua?">Ask the demo question ${arrow}</a>
      <a class="btn lg" href="#status">What is built, honestly</a>
    </div>
    <div class="status-line"><i></i>Live voice on gemini-3.8-live · text on ${r.model} · tested ${r.date.slice(0, 10)}</div>
    <div class="orbit" aria-hidden="true">
      <div class="ring"></div><div class="ring r2"></div><div class="ring r3"></div>
      <div class="planet"></div><div class="planet p2"></div><div class="planet p3"></div>
      <div class="core"></div>
      <span class="tag t1">INC-2291</span><span class="tag t2">log:settlement-service.log</span>
      <span class="tag t3">wiki:gateway-runbook.md</span><span class="tag t4">keyframe:scene-02.png</span>
    </div>
    <div class="mock glass">
      <div class="mock-bar"><i></i><i></i><i></i><span>miku · ops voice agent</span></div>
      <div class="mock-body">
        <div class="m u">kal raat wala recon batch kyun fail hua?</div>
        <div class="m a">Kal raat ka settlement recon batch 2:14 AM pe ruka, kyunki payment gateway down tha. Gateway 02:31 pe wapas healthy hai, to rerun ab possible hai.
          <div class="chips"><span>INC-2291</span><span>log:settlement-service.log</span><span>wiki:gateway-runbook.md</span></div></div>
        <div class="m c">Main recon service pe fault log kar raha hoon, INC-2291 ke against. Confirm? <b>Haan</b></div>
      </div>
    </div>
  </section>

  <section id="problem" class="wrap sec two">
    <div><div class="eyebrow">The problem</div><h2>The answer exists. The person who needs it <em>cannot reach it.</em></h2></div>
    <p>Knowledge sits across tickets, logs, wikis and chats. Field and ops staff are on the move, work in Hindi or Hinglish, and cannot type queries into English first tools. In finance operations a confident wrong answer costs more than no answer.</p>
  </section>

  <section id="how" class="wrap sec">
    <div class="eyebrow">How it works</div><h2>The model proposes. <em>The harness disposes.</em></h2>
    <div class="steps">
      ${[
        ["01", "Listen", "Native audio over the Gemini Live API. Speak, interrupt, switch between Hindi and English mid sentence."],
        ["02", "Retrieve", "The model calls search and open tools. A Hinglish term maps to the same concept as the English source."],
        ["03", "Ground", "It may only cite evidence it opened in this turn. Evidence never carries over to the next question."],
        ["04", "Gate", "A citation to anything unopened, or no citation at all, is rejected. Two strikes hand off to a human with a summary."],
        ["05", "Confirm", "Consequential actions wait for your yes. The yes comes from you, never from the model."],
        ["06", "Audit", "Every tool call lands in an audit trail you can read."],
      ].map(([n, t, d]) => `<div class="step glass"><span>${n}</span><h3>${t}</h3><p>${d}</p></div>`).join("")}
    </div>
  </section>

  <section id="trust" class="wrap sec">
    <div class="eyebrow">Trust, enforced</div><h2>Not requested in a prompt. <em>Enforced in code.</em></h2>
    <div class="cards">
      <div class="card glass"><h3>Citation grounding</h3><p>Answers citing evidence the model never opened, or citing nothing, are rejected before you hear them. Tested on the voice path as well as the text path.</p></div>
      <div class="card glass"><h3>Confirm gate</h3><p>The model can only propose an action. It runs after your yes, and unregistered actions are rejected outright.</p></div>
      <div class="card glass"><h3>Human handoff</h3><p>After two rejected answers miku stops and passes a structured summary of everything it tried.</p></div>
      <div class="card glass"><h3>Video evidence</h3><p>Keyframes from a failure screen recording, cut with ffmpeg scene detection, are citable evidence.</p></div>
    </div>
  </section>

  <section id="status" class="wrap sec">
    <div class="eyebrow">Built and next</div><h2>What works today, and <em>what does not yet.</em></h2>
    <div class="ledger glass">
      <div class="row"><span>Status</span><span>Capability</span><span>Detail</span></div>
      ${[
        ["built", "Enforced citation gate", "Text and voice paths, 19 unit tests pass."],
        ["built", "Confirm gate and audit trail", "Mock MCP style tool servers over a fintech ops corpus."],
        ["built", "Gemini Live API voice", "Native audio, tool calling, Hinglish. Verified against the live API with gemini-3.8-live and gemini-4-live."],
        ["built", "Cross language retrieval", "Concept mapping between Hinglish and English over a small corpus. Not embeddings."],
        ["built", "Video keyframe evidence", "ffmpeg scene change frames from a failure recording."],
        ["part", "Latency and cost per query", "Measured latency in text mode. Live mode shows tokens and time to first audio. Dollar figures are estimates from the public rate card."],
        ["part", "Languages", "Hindi, Hinglish and English tested. Other languages depend on the model and are untested here."],
        ["built", "Decisions API router", "gemini-decision-1 gates every turn: route, injection score, refusal before any model call. 23/24 route and 24/24 injection on 24 hand written cases, median 176 ms. Small eval, not a benchmark."],
        ["built", "Public fintech corpus", "RBI failed transaction TAT circular, HDFC SmartGateway UPI codes, PhonePe error codes, Zerodha support, Coinbase postmortem. Each file is marked REAL (with URL) or SYNTHETIC. Synthetic tickets and logs are invented."],
        ["built", "Neo4j graph retrieval", "Aura Free graph of evidence and concepts. One hop expansion in every answer, depth 2 BFS and a validated read only Text2Cypher endpoint (Gemini writes the query). Falls back to the in memory graph."],
        ["built", "ADK agent core (Python)", "google-adk agent with typed search tool, Decisions gate and a refuse when evidence is empty rule. Runs in the hosted LiveKit worker."],
        ["built", "LiveKit hosted agent", "Gemini Live realtime voice over LiveKit Cloud, deployed on LiveKit free agent hosting. The web app joins through a server minted token. Free plan: 1 agent, 5 sessions, 10 to 20 s cold start."],
        ["part", "Human escalation", "Two strikes produce a handoff summary in the web app. A live call transfer to a person is not built."],
        ["next", "Phone calls (SIP), Android app", "No phone number or SIP trunk yet. Cost not checked."],
        ["next", "Google Cloud Run, vector search, LFM class local router", "Runs on Netlify and LiveKit Cloud today. Retrieval is BM25 plus a Hinglish concept map, not embeddings."],
        ["next", "Real MCP servers, CRM, inventory, sentiment, self improving eval loop", "Tools are mocks over the corpus."],
      ].map(([s, c, d]) => `<div class="row"><span><i class="st ${s}">${s === "built" ? "BUILT" : s === "part" ? "PARTIAL" : "NEXT"}</i></span><b>${c}</b><span>${d}</span></div>`).join("")}
    </div>
  </section>

  <section id="numbers" class="wrap sec">
    <div class="eyebrow">Measured, not claimed</div><h2>A small eval, run against the real model. <em>Numbers as they came out.</em></h2>
    <div class="stats">
      <div class="glass"><b>${r.passed}/${r.total}</b><span>labelled Hinglish and English cases passed</span></div>
      <div class="glass"><b>${(r.medianMs / 1000).toFixed(1)}s</b><span>median text answer, ${r.model}</span></div>
      <div class="glass"><b>${(r.p95Ms / 1000).toFixed(1)}s</b><span>slowest answers, p95</span></div>
      <div class="glass"><b>0</b><span>actions executed without a confirmation</span></div>
    </div>
    <p class="lead" style="margin-top:24px;text-align:left;max-width:760px;font-size:14px">${r.total} cases: answers with expected citations, fault logging held for confirmation, and questions the corpus cannot answer. The first run failed one case (a how to question treated as an action) and the harness was fixed before this run. Free tier key, run on ${r.date.slice(0, 10)}. A small test, not a benchmark. Script and results are in the repo under <span class="mono">packages/harness/eval</span>.</p>
  </section>

  <section class="wrap sec final">
    <h2>See it <em>fail safely.</em></h2>
    <p>Ask the demo question, then ask something miku has no evidence for.</p>
    <a class="btn dark lg" href="#/app">Open the agent ${arrow}</a>
  </section>
  <footer class="foot wrap"><span>miku · Team Leviathan · Build with Google Gemini, PS 01</span><span>Apache 2.0</span></footer>
</div>`;
}
