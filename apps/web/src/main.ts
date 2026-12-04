import "./style.css";
import { Orchestrator } from "../../../packages/harness/src/orchestrator.ts";
import { ToolBox } from "../../../packages/harness/src/tools.ts";
import { memoryCorpus } from "../../../packages/harness/src/corpus-source.ts";
import type { Evidence } from "../../../packages/harness/src/types.ts";
import { corpusData } from "./corpus-data.ts";
import { chooseModel, makeDecider, jevConfigured, getKey, getUserKey, setKey, hostedAvailable, graphConfigured } from "./models.ts";
import { landingHtml } from "./landing.ts";
import { startSky } from "./sky.ts";
import { startMic, Player } from "./live-audio.ts";
import { LiveClient, LIVE_MODELS, DEFAULT_LIVE_MODEL } from "../../../packages/harness/src/live-client.ts";
import { LiveToolHandler } from "../../../packages/harness/src/live-tools.ts";
import { TEXT_MODELS, DEFAULT_TEXT_MODEL } from "../../../packages/harness/src/gemini.ts";

const app = document.querySelector<HTMLDivElement>("#app")!;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

let teardown: (() => void) | null = null;
function route(): void {
  teardown?.(); teardown = null; // leaving the app view ends any live voice session and silences speech
  if (location.hash.startsWith("#/app")) renderApp(); else renderLanding();
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", route);
window.addEventListener("pagehide", () => { teardown?.(); teardown = null; });

function renderLanding(): void {
  app.innerHTML = landingHtml();
  app.querySelectorAll<HTMLElement>("[data-q]").forEach((el) =>
    el.addEventListener("click", () => { sessionStorage.setItem("miku.prefill", el.dataset.q!); }));
}

// ---------------------------------------------------------------- product
function renderApp(): void {
  const tools = new ToolBox(memoryCorpus(corpusData));
  if (graphConfigured) tools.remoteRelated = async (id) => {
    try {
      const r = await fetch("/api/graph", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) });
      if (!r.ok) return null;
      const j = await r.json();
      return (j.related ?? []).map((x: { id: string }) => x.id);
    } catch { return null; }
  };
  let fellBack: string | null = null;
  let choice = chooseModel((e) => { fellBack = e.message; refreshModel(); });
  const orch = new Orchestrator(choice.model, tools, undefined, makeDecider());
  let awaitingConfirm: string | null = null;
  let history: Array<{ q: string; ms: number; usd: number; ok: boolean }> = [];

  app.innerHTML = `
  <div class="shell" id="shell" data-tab="chat">
    <aside class="side">
      <a class="brand" href="#/"><span class="dot"></span>miku</a>
      <nav>
        <a class="on">Ask miku</a>
        <a href="#/" >Overview</a>
      </nav>
      <div class="panel" id="modelPanel"></div>
      <div class="panel">
        <div class="ptitle">Knowledge sources</div>
        <ul class="src">
          <li><i class="k t"></i>Tickets <b>${corpusData.tickets.length}</b></li>
          <li><i class="k l"></i>Service logs <b>${Object.keys(corpusData.logs).length}</b></li>
          <li><i class="k w"></i>Docs and runbooks <b>${Object.keys(corpusData.wikis).length}</b></li>
          <li><i class="k v"></i>Screen recording <b>3 frames</b></li>
        </ul>
      </div>
    </aside>
    <main class="main">
      <header class="top">
        <div><h1>Ask miku</h1><p>Hinglish ya English. Every answer shows the evidence it opened.</p></div>
        <div class="state"><span>Harness state</span><b id="state">LISTEN</b></div>
      </header>
      <section class="chat">
        <div class="feed" id="feed"></div>
        <div class="suggest" id="suggest">
          <button data-s="kal raat wala recon batch kyun fail hua?">Kal raat recon batch kyun fail hua?</button>
          <button data-s="failure recording dikha do">Recording ke frames dikhao</button>
          <button data-s="is incident pe fault log kar do">Fault log kar do</button>
          <button data-s="UPI payment merchant ko confirm nahi hua par paisa kat gaya, kitne din mein refund aana chahiye?">RBI refund rule</button>
          <button data-s="U28 ka matlab kya hai?">UPI code U28</button>
          <button data-s="salary slip kab milegi?">Out-of-corpus question</button>
        </div>
        <form class="composer" id="form">
          <button type="button" id="mic" class="mic" aria-label="Speak">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>
          </button>
          <input id="typed" autocomplete="off" placeholder="Poochho: kal raat wala recon batch kyun fail hua?" />
          <button class="send" type="submit">Ask</button>
          <button type="button" id="lkBtn" class="ghost" hidden title="Talk to the hosted ADK agent over LiveKit">LiveKit call</button>
        </form>
      </section>
    </main>
    <aside class="rail">
      <div class="panel">
        <div class="ptitle">This query</div>
        <div class="metrics">
          <div><span>Latency</span><b id="lat">-</b></div>
          <div><span>Est. cost</span><b id="cost">-</b></div>
          <div><span>Audit calls</span><b id="aud">0</b></div>
          <div><span>Regenerated</span><b id="reg">0</b></div>
        </div>
      </div>
      <div class="panel">
        <div class="ptitle">Guardrails</div>
        <ul class="rules">
          <li><b>Citations enforced.</b> Unopened evidence is rejected.</li>
          <li><b>Spoken yes.</b> No action runs before you confirm.</li>
          <li><b>Two strikes.</b> Then a human gets the summary.</li>
        </ul>
      </div>
      <div class="panel">
        <div class="ptitle">Audit trail</div>
        <ol class="audit" id="audit"><li class="empty">No tool calls yet.</li></ol>
      </div>
    </aside>
  </div>
  <nav class="tabs" id="tabs" aria-label="Sections">
    <button data-tab="chat" class="on"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg>Chat</button>
    <button data-tab="side"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h16M4 12h16M4 19h10"/></svg>Sources</button>
    <button data-tab="rail"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z"/></svg>Audit</button>
  </nav>
  <dialog id="settings"><form method="dialog" class="sheet">
    <h3>Model settings</h3>
    <p>Offline mode needs nothing. This build ships with a hosted test key that lives server side (text goes through a proxy, voice uses a short lived token), so you can start right away. It is rate limited and can run out. Paste your own free key to be used when that happens. Yours stays in this tab only (sessionStorage).</p>
    <label>Gemini API key<input id="keyIn" type="password" placeholder="AIza..." autocomplete="off"/></label>
    <label>Text model<select id="tm">${TEXT_MODELS.map((m) => `<option value="${m}">${m}</option>`).join("")}</select></label>
    <label>Live voice model<select id="lm">${LIVE_MODELS.map((m) => `<option value="${m}">${m}</option>`).join("")}</select></label>
    <label class="row"><input type="radio" name="mode" value="offline"/> Offline demo model</label>
    <label class="row"><input type="radio" name="mode" value="gemini"/> Gemini</label>
    <div class="actions"><button value="cancel" class="ghost">Cancel</button><button value="ok" id="saveSet" class="send">Save</button></div>
  </form></dialog>`;

  const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
  const feed = $("feed"), stateEl = $("state"), typed = $<HTMLInputElement>("typed"), mic = $<HTMLButtonElement>("mic");

  // LiveKit path: the hosted ADK + Gemini Live agent. Token comes from a server function.
  const lkBtn = $<HTMLButtonElement>("lkBtn");
  let lkRoom: import("livekit-client").Room | null = null;
  (async () => {
    try { const r = await fetch("/api/lk-token", { cache: "no-store" }); if (r.ok && (await r.json()).configured) lkBtn.hidden = false; } catch { /* hidden */ }
  })();
  lkBtn.addEventListener("click", async () => {
    if (lkRoom) { await lkRoom.disconnect(); lkRoom = null; lkBtn.textContent = "LiveKit call"; stateEl.textContent = "LiveKit call ended"; return; }
    lkBtn.disabled = true; stateEl.textContent = "Joining LiveKit, agent may take 10 to 20 s to wake";
    try {
      const r = await fetch("/api/lk-token", { method: "POST" });
      if (!r.ok) throw new Error(r.status === 429 ? "rate limit, try later" : "token failed");
      const { url, token } = await r.json();
      const { Room, RoomEvent, Track } = await import("livekit-client");
      const room = new Room();
      room.on(RoomEvent.TrackSubscribed, (t) => { if (t.kind === Track.Kind.Audio) { const el = t.attach() as HTMLAudioElement; el.autoplay = true; document.body.appendChild(el); stateEl.textContent = "LiveKit agent connected, speak"; } });
      room.on(RoomEvent.Disconnected, () => { lkRoom = null; lkBtn.textContent = "LiveKit call"; setLive(false, "LiveKit call ended."); });
      await room.connect(url, token);
      await room.localParticipant.setMicrophoneEnabled(true);
      lkRoom = room; lkBtn.textContent = "End LiveKit call"; setLive(true, "LiveKit call · hosted ADK agent on Gemini Live"); setVS("connecting");
      room.on(RoomEvent.ActiveSpeakersChanged, (sp) => { const agent = sp.some((x) => !x.isLocal); setVS(agent ? "speaking" : "listening"); });
    } catch (e) { stateEl.textContent = "LiveKit: " + String((e as Error).message ?? e).slice(0, 80); }
    lkBtn.disabled = false;
  });

  function refreshModel(): void {
    $("modelPanel").innerHTML = `
      <div class="ptitle">Model</div>
      <div class="mrow"><span class="pill ${choice.mode}">${choice.mode === "gemini" ? "LIVE" : "OFFLINE"}</span><b>${esc(choice.label)}</b></div>
      ${fellBack ? `<div class="warn">Gemini call failed, using offline model for this answer: ${esc(fellBack.slice(0, 90))}</div>` : ""}
      ${choice.mode === "gemini" ? `<div class="mrow"><span class="pill gemini">VOICE</span><b>${esc(localStorage.getItem("miku.liveModel") || DEFAULT_LIVE_MODEL)}</b></div>` : ""}
      <button class="ghost wide" id="openSet">Settings${getUserKey() ? " · own key set" : hostedAvailable ? " · hosted key" : ""}</button>`;
    $("openSet").addEventListener("click", () => {
      $<HTMLInputElement>("keyIn").value = getUserKey() && !import.meta.env.VITE_GEMINI_API_KEY ? getKey() : "";
      (document.querySelector(`input[name=mode][value=${choice.mode}]`) as HTMLInputElement).checked = true;
      $<HTMLSelectElement>("tm").value = localStorage.getItem("miku.textModel") || DEFAULT_TEXT_MODEL;
      $<HTMLSelectElement>("lm").value = localStorage.getItem("miku.liveModel") || DEFAULT_LIVE_MODEL;
      $<HTMLDialogElement>("settings").showModal();
    });
  }
  refreshModel();
  $<HTMLDialogElement>("settings").addEventListener("close", () => {
    const d = $<HTMLDialogElement>("settings");
    if (d.returnValue !== "ok") return;
    setKey($<HTMLInputElement>("keyIn").value.trim());
    localStorage.setItem("miku.textModel", $<HTMLSelectElement>("tm").value);
    localStorage.setItem("miku.liveModel", $<HTMLSelectElement>("lm").value);
    const mode = (document.querySelector("input[name=mode]:checked") as HTMLInputElement).value;
    localStorage.setItem("miku.mode", mode === "gemini" && !getKey() ? "offline" : mode);
    location.reload();
  });

  function msg(cls: string, text: string): HTMLDivElement {
    const d = document.createElement("div");
    d.className = `msg ${cls}`;
    const b = document.createElement("div");
    b.className = "bubble";
    b.textContent = text;
    d.appendChild(b);
    feed.appendChild(d);
    feed.scrollTop = feed.scrollHeight;
    return b;
  }
  function speak(text: string): void {
    if (!("speechSynthesis" in window)) return;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = /[\u0900-\u097F]/.test(text) ? "hi-IN" : "en-IN";
    speechSynthesis.speak(u);
  }
  function renderAudit(): void {
    $("audit").innerHTML = tools.audit.slice(-8).reverse().map((a) =>
      `<li><code>${esc(a.tool)}</code><span>${esc(Object.values(a.args)[0] ?? "").slice(0, 34)}</span></li>`).join("") || `<li class="empty">No tool calls yet.</li>`;
    $("aud").textContent = String(tools.audit.length);
  }
  function evidenceCard(e: Evidence | undefined, id: string): HTMLElement {
    const c = document.createElement("div");
    c.className = "ev";
    const kind = e?.kind ?? "source";
    c.innerHTML = `<span class="kb ${kind}">${kind}</span><div><b>${esc(e?.title ?? id)}</b><p>${esc((e?.snippet ?? "").slice(0, 150))}</p></div>`;
    if (id.startsWith("keyframe:")) {
      const img = document.createElement("img");
      img.src = `${import.meta.env.BASE_URL}keyframes/${id.slice(9)}`;
      img.alt = id;
      c.appendChild(img);
    }
    return c;
  }
  function execDone(resultId: string | null): void {
    if (resultId) { msg("miku", `Done. ${resultId} logged against INC-2291. Audit trail updated.`); renderAudit(); }
  }

  async function handle(text: string): Promise<void> {
    text = text.trim();
    if (!text) return;
    $("suggest").style.display = "none";
    if (live && liveReady) { userBubble = null; msg("user", text); stateEl.textContent = "RETRIEVE"; live.sendText(text); return; }
    msg("user", text);
    const confirmWords = /^(haan|han|ha|yes|ok|theek hai|kar do)\b/i;
    if (awaitingConfirm && confirmWords.test(text)) {
      orch.confirmAction(awaitingConfirm); awaitingConfirm = null;
      document.querySelector(".confirm")?.remove();
      stateEl.textContent = "ACT";
      execDone(await orch.executePending());
      stateEl.textContent = "DONE";
      return;
    }
    awaitingConfirm = null;
    stateEl.textContent = "RETRIEVE";
    const typing = msg("miku typing", "miku soch raha hai…");
    const res = await orch.handleUtterance(text);
    typing.parentElement!.remove();
    stateEl.textContent = res.state;
    history.push({ q: text, ms: res.cost.elapsedMs, usd: res.cost.estimatedUsd, ok: res.state !== "HANDOFF" });
    $("lat").textContent = `${(res.cost.elapsedMs / 1000).toFixed(2)}s`;
    $("cost").textContent = `$${res.cost.estimatedUsd.toFixed(5)}`;
    $("reg").textContent = String(res.regenerated);
    if (res.decision) {
      const d = res.decision, top = d.routeProbs[d.route];
      feed.insertAdjacentHTML("beforeend", `<div class="note route">Router · ${esc(d.route.replaceAll("_"," "))}${top ? ` ${(top * 100).toFixed(0)}%` : ""} · injection ${(d.injection * 100).toFixed(0)}% · ${esc(d.source.replace("gemini-json:", "gemini json "))} · ${d.ms} ms${res.refused ? " · answer withheld" : ""} · graph ${tools.graphSource}</div>`);
    }
    if (res.answerText) {
      const b = msg("miku", res.answerText);
      if (res.citations.length) {
        const wrap = document.createElement("div");
        wrap.className = "evs";
        wrap.innerHTML = `<div class="evh">Verified evidence · ${res.citations.length} opened</div>`;
        for (const c of res.citations) wrap.appendChild(evidenceCard(tools.byId(c), c));
        b.parentElement!.appendChild(wrap);
      }
      if (res.regenerated) b.parentElement!.insertAdjacentHTML("beforeend", `<div class="note">Guardrail rejected ${res.regenerated} draft with unopened citations before this answer.</div>`);
      speak(res.answerText);
    }
    if (res.action && !res.action.executed) {
      const id = `raiseFaultLog:${res.action.summary}`;
      awaitingConfirm = id;
      const d = document.createElement("div");
      d.className = "confirm";
      d.innerHTML = `<div class="evh">Needs your confirmation</div><p></p><div class="row"><button class="send yes">Haan, kar do</button><button class="ghost no">Nahi</button></div>`;
      d.querySelector("p")!.textContent = res.action.summary;
      feed.appendChild(d);
      speak(res.action.summary);
      d.querySelector(".yes")!.addEventListener("click", () => void handle("haan"));
      d.querySelector(".no")!.addEventListener("click", () => { d.remove(); awaitingConfirm = null; msg("miku", "Theek hai, kuch execute nahi kiya."); });
    }
    if (res.handoffSummary) {
      const d = document.createElement("pre");
      d.className = "handoff";
      d.textContent = res.handoffSummary;
      feed.appendChild(d);
    }
    renderAudit();
    feed.scrollTop = feed.scrollHeight;
  }

  // ------------------------------------------------------------ Gemini Live voice
  let live: LiveClient | null = null;
  let liveReady = false;
  let stopMic: (() => void) | null = null;
  let userBubble: HTMLDivElement | null = null;
  let pendingConfirm: HTMLElement | null = null;
  const player = new Player();
  const livebar = document.createElement("div");
  livebar.className = "voice";
  livebar.dataset.state = "off";
  livebar.innerHTML = `<div class="orb" id="orb" aria-hidden="true"><i></i><i></i><i></i></div>
    <div class="vtxt"><b id="vstate">Voice off</b><span id="liveTxt">Press the mic to talk to miku on the Gemini Live API.</span></div>
    <b class="vtime" id="vtime"></b><button type="button" class="vend" id="vend" hidden>End</button>`;
  $("feed").parentElement!.insertBefore(livebar, $("suggest"));
  const VLABEL: Record<string, string> = { off: "Voice off", connecting: "Connecting", listening: "Listening", thinking: "Thinking", speaking: "miku is speaking" };
  let vTimer: number | null = null, vStart = 0, speakTimer: number | undefined;
  const setVS = (st: string): void => { livebar.dataset.state = st; $("vstate").textContent = VLABEL[st] ?? st; };
  const setLive = (on: boolean, txt: string): void => {
    livebar.classList.toggle("on", on); $("liveTxt").textContent = txt; mic.classList.toggle("on", on);
    $("vend").hidden = !on;
    if (on && vTimer === null) { vStart = Date.now(); vTimer = window.setInterval(() => { const t = Math.floor((Date.now() - vStart) / 1000); $("vtime").textContent = `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`; }, 1000); }
    if (!on) { if (vTimer !== null) clearInterval(vTimer); vTimer = null; $("vtime").textContent = ""; setVS("off"); }
  };
  const orbEl = $("orb");
  const markSpeaking = (): void => { setVS("speaking"); clearTimeout(speakTimer); speakTimer = window.setTimeout(() => { if (livebar.dataset.state === "speaking") setVS("listening"); }, 500); };
  $("vend").addEventListener("click", () => { if (lkRoom) void lkRoom.disconnect(); else stopLive(); });
  // Captions: one bubble per turn per speaker, grown as Gemini sends transcription, finalized on turn complete.
  let agentBubble: HTMLDivElement | null = null;
  const fin = (b: HTMLDivElement | null): void => { b?.parentElement?.classList.remove("live"); };
  const finalizeTurn = (): void => { fin(userBubble); fin(agentBubble); userBubble = null; agentBubble = null; };
  const clean = (t: string): string => t.replace(/\s+/g, " ").trimStart();
  const caption = (role: "user" | "miku", t: string): void => {
    if (role === "user") {
      if (agentBubble) { fin(agentBubble); agentBubble = null; }
      if (!userBubble) userBubble = msg("user live", clean(t)); else userBubble.textContent = clean(t);
      if (livebar.dataset.state !== "speaking") setVS("listening");
    } else {
      if (userBubble) { fin(userBubble); userBubble = null; }
      if (!agentBubble) agentBubble = msg("miku live", clean(t)); else if (!agentBubble.dataset.approved) agentBubble.textContent = clean(t);
    }
    feed.scrollTop = feed.scrollHeight;
  };

  function showAnswer(text: string, citations: string[], regenerated: number): void {
    fin(userBubble); userBubble = null;
    let b = agentBubble;
    if (b) b.textContent = text; else { b = msg("miku live", text); agentBubble = b; }
    b.dataset.approved = "1"; // approved text is what is spoken, keep it instead of the streamed transcript
    if (citations.length) {
      const wrap = document.createElement("div");
      wrap.className = "evs";
      wrap.innerHTML = `<div class="evh">Verified evidence · ${citations.length} opened</div>`;
      for (const c of citations) wrap.appendChild(evidenceCard(tools.byId(c), c));
      b.parentElement!.appendChild(wrap);
    }
    if (regenerated) b.parentElement!.insertAdjacentHTML("beforeend", `<div class="note">Guardrail rejected ${regenerated} draft before this answer.</div>`);
    stateEl.textContent = "DONE";
    renderAudit();
  }

  async function startLive(): Promise<void> {
    const key = getKey();
    if (!key) { $<HTMLDialogElement>("settings").showModal(); return; }
    setLive(false, "Connecting to Gemini Live…"); setVS("connecting");
    const handler = new LiveToolHandler(tools);
    const model = localStorage.getItem("miku.liveModel") || DEFAULT_LIVE_MODEL;
    let tokens = 0;
    const hooks: ConstructorParameters<typeof LiveClient>[2] = {
      onAudio: (b) => { void player.resume(); player.enqueue(b); markSpeaking();
        if (live && live.firstAudioAt) { $("lat").textContent = `${((live.firstAudioAt - live.lastInputAt) / 1000).toFixed(1)}s`; } },
      onInterrupted: () => { player.flush(); clearTimeout(speakTimer); setVS("listening"); fin(agentBubble); agentBubble = null; },
      onTurnComplete: () => { finalizeTurn(); if (livebar.dataset.state !== "off") setVS("listening"); },
      onDecision: (route, inj) => { feed.insertAdjacentHTML("beforeend", `<div class="note route">Router · ${esc(route.replaceAll("_"," "))} · injection ${(inj * 100).toFixed(0)}% · gates live tools</div>`); },
      onTranscript: (role, t) => caption(role, t),
      onToolCall: (name) => { if (livebar.dataset.state !== "speaking") setVS("thinking"); stateEl.textContent = name === "submit_answer" ? "GUARDRAIL" : name === "propose_action" ? "CONFIRM" : "RETRIEVE"; renderAudit(); },
      onEvent: (e) => {
        if (e.type === "answer") showAnswer(e.text, e.citations, e.regenerated);
        if (e.type === "handoff") { userBubble = null; stateEl.textContent = "HANDOFF"; const d = document.createElement("pre"); d.className = "handoff"; d.textContent = e.summary; feed.appendChild(d); feed.scrollTop = feed.scrollHeight; }
        if (e.type === "action") {
          userBubble = null; pendingConfirm?.remove();
          const d = document.createElement("div");
          d.className = "confirm"; pendingConfirm = d;
          d.innerHTML = `<div class="evh">Needs your confirmation</div><p></p><div class="row"><button class="send yes">Haan, kar do</button><button class="ghost no">Nahi</button></div>`;
          d.querySelector("p")!.textContent = e.summary;
          feed.appendChild(d); feed.scrollTop = feed.scrollHeight;
          d.querySelector(".yes")!.addEventListener("click", () => { live?.executePending(); d.remove(); });
          d.querySelector(".no")!.addEventListener("click", () => { d.remove(); handler.pendingAction = null; msg("miku", "Theek hai, kuch execute nahi kiya."); });
        }
        renderAudit();
      },
      onExecuted: (id) => { pendingConfirm?.remove(); execDone(id); stateEl.textContent = "DONE"; },
      onUsage: (n) => { tokens = n; $("cost").textContent = `${n} tok`; },
      onClose: (why) => { liveReady = false; stopMic?.(); stopMic = null; live = null; setLive(false, `Voice closed${why ? ` (${why.slice(0, 80)})` : ""}. Press the mic to reconnect.`); },
    };
    const own = getUserKey();
    const hostedToken = async (): Promise<string | null> => {
      if (!hostedAvailable) return null;
      try { const r = await fetch("/api/live-token", { method: "POST" }); return r.ok ? ((await r.json()) as { token: string }).token : null; } catch { return null; }
    };
    try {
      const tok = await hostedToken();
      if (tok) {
        live = new LiveClient({ accessToken: tok, model }, handler, hooks); live.decider = makeDecider();
        try { await live.connect(); }
        catch (e) {
          if (!own) throw e;
          live?.close(); live = new LiveClient({ apiKey: own, model }, handler, hooks); live.decider = makeDecider(); await live.connect();
        }
      } else if (own) { live = new LiveClient({ apiKey: own, model }, handler, hooks); live.decider = makeDecider(); await live.connect(); }
      else throw new Error("Hosted voice is rate limited right now. Add your own free Gemini key in Settings.");
      await player.resume();
      stopMic = await startMic((pcm) => live?.sendAudio(pcm), (rms) => orbEl.style.setProperty("--lvl", String(Math.min(1, rms * 9))));
      liveReady = true;
      setLive(true, `${model} · speak in Hinglish, interrupt any time.`); setVS("listening");
      void tokens;
    } catch (e) {
      live?.close(); live = null; liveReady = false;
      setLive(false, `Could not start voice: ${(e as Error).message.slice(0, 120)}`);
    }
  }
  function stopLive(): void { finalizeTurn(); clearTimeout(speakTimer); stopMic?.(); stopMic = null; live?.close(); live = null; liveReady = false; player.flush(); setLive(false, "Voice off. Press the mic to talk to miku on the Gemini Live API."); }

  $("form").addEventListener("submit", (e) => { e.preventDefault(); const v = typed.value; typed.value = ""; void handle(v); });
  document.querySelectorAll<HTMLButtonElement>("[data-s]").forEach((b) => b.addEventListener("click", () => void handle(b.dataset.s!)));

  let recAbort: (() => void) | null = null;
  const SR = (window as unknown as { webkitSpeechRecognition?: new () => any }).webkitSpeechRecognition;
  if (choice.mode === "gemini" && getKey()) {
    mic.addEventListener("click", () => { if (liveReady) stopLive(); else void startLive(); });
  } else if (SR) {
    const rec = new SR(); rec.lang = "hi-IN"; rec.interimResults = false; recAbort = () => { try { rec.abort(); } catch { /* idle */ } };
    rec.onresult = (e: any) => void handle(e.results[0][0].transcript);
    rec.onend = () => mic.classList.remove("on");
    mic.addEventListener("click", () => { mic.classList.add("on"); rec.start(); });
  } else { mic.disabled = true; mic.title = "Speech recognition not available in this browser. Type instead."; }
  if (!(choice.mode === "gemini" && getKey())) livebar.querySelector("span")!.textContent = "Offline mode uses the browser's speech recognition. Add a Gemini key in Settings for native audio voice on the Live API.";

  // Tabs (mobile): chat, sources, audit
  const shell = $("shell");
  document.querySelectorAll<HTMLButtonElement>("#tabs button").forEach((b) => b.addEventListener("click", () => {
    shell.dataset.tab = b.dataset.tab!;
    document.querySelectorAll("#tabs button").forEach((x) => x.classList.toggle("on", x === b));
  }));
  // Leaving this view (back to landing, new route, tab close) ends voice, LiveKit and speech.
  teardown = () => { stopLive(); void lkRoom?.disconnect(); lkRoom = null; recAbort?.(); if ("speechSynthesis" in window) speechSynthesis.cancel(); };

  msg("miku", "Namaste, main miku hoon. Kal raat ke recon batch, gateway ya incidents ke baare mein poochho. Main sirf wahi bolunga jo evidence mein khula ho.");
  const pre = sessionStorage.getItem("miku.prefill");
  if (pre) { sessionStorage.removeItem("miku.prefill"); void handle(pre); }
}

startSky();
route();
// Warm the graph function and Aura connection on page load so the first question skips the cold start.
void fetch("/api/graph", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: "INC-2310", depth: 1 }) }).catch(() => undefined);
