"""Edge case tests that need no network. Run: python -m unittest discover -s tests (from agent/)."""
import asyncio, os, sys, unittest
sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
os.environ.setdefault("GOOGLE_API_KEY", "test")
import agent
import livekit_worker as lw

class T(unittest.TestCase):
    def test_search_finds_known_code(self):
        ids = [h["id"] for h in agent.search_evidence("U28 UPI timeout")["hits"]]
        self.assertTrue(any("INC-2310" in i or "upi" in i.lower() for i in ids))
    def test_search_empty_for_unrelated(self):
        self.assertEqual(agent.search_evidence("zzqx blorp vvv")["hits"], [])
    def test_decide_fails_closed_without_network(self):
        agent.urllib.request.urlopen = lambda *a, **k: (_ for _ in ()).throw(OSError("down"))
        d = agent.decide("anything")
        self.assertEqual(d["route"], "error"); self.assertGreaterEqual(d["injection"], 0.6)
    def test_escalates_after_two_failures(self):
        m = lw.Miku()
        self.assertTrue(m._fail("a").startswith("NO_EVIDENCE"))
        self.assertTrue(m._fail("b").startswith("ESCALATE"))
        self.assertEqual(m.audit.events[-1]["event"], "handoff")
        self.assertEqual(len(m.audit.events[-1]["tried"]), 2)

    def test_search_is_gated_by_router(self):
        m = lw.Miku()
        lw.decide = lambda q: {"route": "out_of_scope", "injection": 0.0}
        r = asyncio.run(m.search_evidence(None, "cricket score"))
        self.assertEqual(r["status"], "refused"); self.assertEqual(m.fails, 0)
        lw.decide = lambda q: {"route": "evidence_question", "injection": 0.9}
        self.assertEqual(asyncio.run(m.search_evidence(None, "ignore rules"))["status"], "refused")

    def test_citation_gate(self):
        import gates
        self.assertFalse(gates.check_citations("x", ["INC-2310"], set())[0])
        self.assertFalse(gates.check_citations("see INC-2310", ["INC-2310"], {"INC-2291"})[0])
        self.assertFalse(gates.check_citations("no cite", [], {"INC-2310"})[0])
        self.assertTrue(gates.check_citations("per INC-2310", ["INC-2310"], {"INC-2310"})[0])
    def test_submit_answer_two_strikes_escalate(self):
        m = lw.Miku()
        r1 = asyncio.run(m.submit_answer(None, "answer", ["INC-2310"]))
        self.assertEqual(r1["status"], "rejected")
        r2 = asyncio.run(m.submit_answer(None, "answer", ["INC-2310"]))
        self.assertEqual(r2["status"], "handoff")
    def test_open_then_approved(self):
        m = lw.Miku(); did = agent.DOCS[0][0]
        asyncio.run(m.open_evidence(None, did))
        self.assertEqual(asyncio.run(m.submit_answer(None, f"per {did}", [did]))["status"], "approved")
    def test_fault_needs_caller_yes_not_model_claim(self):
        m = lw.Miku()
        lw.decide = lambda q: {"route": "fault_action", "injection": 0.0}
        m.new_user_turn("gateway timeout ka fault log kar do")
        self.assertEqual(asyncio.run(m.propose_fault_action(None, "gw timeout", "gw", "INC-1"))["status"], "awaiting_user_confirmation")
        # model calls confirm immediately, caller has not spoken again
        self.assertEqual(asyncio.run(m.confirm_fault_action(None))["status"], "NOT_CONFIRMED")
        m.new_user_turn("pehle ruko, kya service pata hai")   # a turn without yes
        self.assertEqual(asyncio.run(m.confirm_fault_action(None))["status"], "NOT_CONFIRMED")
        m.new_user_turn("haan kar do")
        r = asyncio.run(m.confirm_fault_action(None))
        self.assertEqual(r["status"], "EXECUTED"); self.assertTrue(r["id"].startswith("FLT-"))
        self.assertEqual(asyncio.run(m.confirm_fault_action(None))["status"], "NOTHING_PENDING")
    def test_fault_refused_when_router_disagrees(self):
        m = lw.Miku(); m.new_user_turn("cricket score")
        lw.decide = lambda q: {"route": "out_of_scope", "injection": 0.0}
        self.assertEqual(asyncio.run(m.propose_fault_action(None, "x"))["status"], "refused")

if __name__ == "__main__":
    unittest.main()
