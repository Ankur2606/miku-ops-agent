"""Pure gate logic for the LiveKit worker: citation check, confirm check, persistent audit sink.
No LiveKit imports, so it is unit tested offline."""
import base64, json, os, re, threading, time, urllib.request

CONFIRM = re.compile(r"\b(haan|han|haa|yes|yep|kar do|karo|theek hai|ok|okay|confirm)\b", re.I)
ID_RE = re.compile(r"\b(INC-\d+|[a-z0-9\-]+\.(?:md|log))\b", re.I)

def check_citations(text: str, citations: list[str], opened: set[str]) -> tuple[bool, str]:
    """Same rule as the browser harness: cite at least one opened item, cite nothing unopened."""
    cited = {c.strip() for c in citations} | {m.group(1) for m in ID_RE.finditer(text)}
    if not opened:
        return False, "nothing opened this turn; call search_evidence and open_evidence first"
    bad = sorted(c for c in cited if c not in opened)
    if bad:
        return False, f"cited but not opened: {', '.join(bad)}"
    if not citations:
        return False, "answer cites no evidence although evidence was opened"
    return True, ""

class Audit:
    """In memory list plus best effort write to Neo4j Aura (env NEO4J_QUERY_URL/USER/PASSWORD)."""
    def __init__(self, room: str = "unknown"):
        self.room, self.events = room, []
        self.url = os.environ.get("NEO4J_QUERY_URL"); self.user = os.environ.get("NEO4J_USER"); self.pw = os.environ.get("NEO4J_PASSWORD")
        self.persisted = 0; self.persist_errors = 0

    def add(self, event: str, **data) -> None:
        rec = {"ts": time.time(), "room": self.room, "event": event, **data}
        self.events.append(rec)
        if self.url and self.user and self.pw:
            threading.Thread(target=self._write, args=(rec,), daemon=True).start()

    def _write(self, rec: dict) -> None:
        body = {"statement": "CREATE (:Audit {ts: $ts, room: $room, event: $event, data: $data})",
                "parameters": {"ts": rec["ts"], "room": rec["room"], "event": rec["event"],
                               "data": json.dumps({k: v for k, v in rec.items() if k not in ("ts", "room", "event")})[:2000]}}
        auth = base64.b64encode(f"{self.user}:{self.pw}".encode()).decode()
        req = urllib.request.Request(self.url, data=json.dumps(body).encode(),
                                     headers={"content-type": "application/json", "authorization": f"Basic {auth}"})
        try:
            urllib.request.urlopen(req, timeout=5).read(); self.persisted += 1
        except Exception:
            self.persist_errors += 1
