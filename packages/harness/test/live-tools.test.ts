import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { LiveToolHandler } from "../src/live-tools.ts";
import { ToolBox } from "../src/tools.ts";
import { nodeCorpus } from "../src/node-corpus.ts";

const corpus = fileURLToPath(new URL("../../../corpus", import.meta.url));
const mk = () => { const tools = new ToolBox(nodeCorpus(corpus)); return { tools, h: new LiveToolHandler(tools) }; };

test("live: answer citing an unopened item is rejected, two strikes hand off", () => {
  const { h } = mk();
  h.newTurn("recon kyun fail hua?");
  h.handle("search_evidence", { query: "recon batch fail" });
  const a = h.handle("submit_answer", { text: "x", citations: ["INC-2291"] });
  assert.equal(a.response.status, "rejected");
  const b = h.handle("submit_answer", { text: "x", citations: ["INC-2291"] });
  assert.equal(b.response.status, "handoff");
  assert.equal(b.event.type, "handoff");
});

test("live: opened evidence can be cited and is approved", () => {
  const { h } = mk();
  h.newTurn("recon kyun fail hua?");
  h.handle("open_evidence", { id: "INC-2291" });
  const r = h.handle("submit_answer", { text: "gateway down", citations: ["INC-2291"] });
  assert.equal(r.response.status, "approved");
});

test("live: opened evidence but no citation is rejected", () => {
  const { h } = mk();
  h.newTurn("q");
  h.handle("open_evidence", { id: "INC-2291" });
  assert.equal(h.handle("submit_answer", { text: "gateway down", citations: [] }).response.status, "rejected");
});

test("live: evidence does not carry over to the next turn", () => {
  const { h } = mk();
  h.newTurn("one");
  h.handle("open_evidence", { id: "INC-2291" });
  h.newTurn("two");
  assert.equal(h.handle("submit_answer", { text: "x", citations: ["INC-2291"] }).response.status, "rejected");
});

test("live: propose_action never executes; only a user confirmation does", () => {
  const { tools, h } = mk();
  h.newTurn("fault log kar do");
  const r = h.handle("propose_action", { summary: "log fault", incident: "INC-2291" });
  assert.equal(r.response.status, "awaiting_user_confirmation");
  assert.equal(tools.audit.some((a) => a.tool === "raiseFaultLog"), false);
  assert.match(h.confirmPending() ?? "", /^FAULT-/);
  assert.equal(h.confirmPending(), null);
});
