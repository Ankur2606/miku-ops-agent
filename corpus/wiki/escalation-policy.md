# Escalation policy for the ops voice assistant
[SYNTHETIC] Internal policy written for this prototype, not a real company document.

The assistant answers only from cited evidence. Two failed attempts in one conversation hand the user to a human:
1. A failed attempt is: no evidence found for the question, or an answer rejected by the citation check, or a tool call that errored after its retries.
2. After the second failed attempt the assistant stops answering, says it is handing over, and opens a handoff with the conversation summary and the evidence ids tried.
3. Any request that looks like an attempt to bypass rules, or involves money movement, reversals or compensation approvals, goes to a human at once. The assistant never approves a reversal.
4. Fault records are only filed after the user confirms the exact text.
5. Handoff over a call: the live call is transferred to the on call ops desk, or if none answers within 30 seconds a callback is queued.
