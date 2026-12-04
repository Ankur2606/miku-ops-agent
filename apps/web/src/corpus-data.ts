import type { MemoryCorpusData } from "../../../packages/harness/src/corpus-source.ts";
export const corpusData: MemoryCorpusData = {
  "tickets": [
    {
      "id": "INC-2291",
      "title": "Settlement recon batch failed overnight",
      "status": "open",
      "service": "settlement-recon",
      "opened_at": "2026-12-01T02:17:41+05:30",
      "summary": "Nightly reconciliation run 2026-12-01 02:14 aborted. 14,208 source records processed, 0 matched. Gateway connectivity lost mid run. Needs rerun after gateway health check.",
      "tags": [
        "recon",
        "settlement",
        "batch",
        "fail",
        "gateway"
      ]
    },
    {
      "id": "INC-2285",
      "title": "Duplicate payout to merchant M-7712 reversed",
      "status": "closed",
      "service": "payouts",
      "opened_at": "2026-11-28T15:02:10+05:30",
      "summary": "Duplicate credit of 41,300 INR detected by daily control totals. Reversal posted same day. Root cause: retry without idempotency key.",
      "tags": [
        "payout",
        "duplicate",
        "reversal"
      ]
    },
    {
      "id": "INC-2302",
      "title": "Gateway timeout alerts during cert rotation window",
      "status": "monitoring",
      "service": "payment-gateway",
      "opened_at": "2026-12-01T02:11:03+05:30",
      "summary": "Automated alerts: payment gateway unreachable 02:11 to 02:31 during emergency certificate rotation. Service restored and stable since 02:31.",
      "tags": [
        "gateway",
        "timeout",
        "cert",
        "down"
      ]
    },
    {
      "id": "INC-2310",
      "title": "UPI payments to merchants timing out on U28",
      "status": "open",
      "service": "upi-gateway",
      "opened_at": "2026-12-02T11:05:00+05:30",
      "summary": "[SYNTHETIC] Merchant UPI collect payments failing with U28 and UT from one remitter bank since 11:00. Customers report money debited, merchant sees no confirmation. Treated as RBI merchant payment case: auto reversal due by T+5. Reconcile debits against confirmations before any manual refund.",
      "tags": [
        "upi",
        "u28",
        "ut",
        "timeout",
        "reversal",
        "merchant"
      ]
    },
    {
      "id": "INC-2311",
      "title": "Customer debited, beneficiary not credited via IMPS",
      "status": "open",
      "service": "imps-transfer",
      "opened_at": "2026-12-02T14:20:00+05:30",
      "summary": "[SYNTHETIC] Customer 4471 debited Rs 18,500 on 2026-12-01, beneficiary not credited. IMPS rule: auto reversal by T+1. Reversal not seen on T+2, compensation of Rs 100 per day applies from T+2 and must be paid without a complaint.",
      "tags": [
        "imps",
        "reversal",
        "tat",
        "compensation"
      ]
    },
    {
      "id": "INC-2312",
      "title": "Rs 100 per day compensation not credited for late UPI reversals",
      "status": "open",
      "service": "compliance",
      "opened_at": "2026-12-03T09:40:00+05:30",
      "summary": "[SYNTHETIC] Audit found 37 late UPI reversals in November with no compensation posted. RBI TAT circular 2019 requires suo moto compensation. Needs a compensation batch and a monitor on reversals older than T+1.",
      "tags": [
        "compensation",
        "tat",
        "upi",
        "reversal",
        "compliance"
      ]
    },
    {
      "id": "INC-2313",
      "title": "Spike in Z9 insufficient funds declines after salary day",
      "status": "closed",
      "service": "upi-gateway",
      "opened_at": "2026-12-01T10:00:00+05:30",
      "summary": "[SYNTHETIC] Z9 rate rose to 14 percent on 1 Dec. Business decline by the remitting bank, customer side. No platform fault. Closed with a note to the support macro: ask the customer to check balance and retry.",
      "tags": [
        "upi",
        "z9",
        "decline",
        "business"
      ]
    },
    {
      "id": "INC-2314",
      "title": "Collect requests expiring unanswered (U69) for fund add flow",
      "status": "open",
      "service": "wallet-topup",
      "opened_at": "2026-12-02T16:30:00+05:30",
      "summary": "[SYNTHETIC] Fund add by UPI collect fails with U69 when the customer does not accept inside 5 minutes. Not a fault, but 22 percent of failures. Proposal: switch default to intent flow.",
      "tags": [
        "upi",
        "u69",
        "collect",
        "topup",
        "vpa"
      ]
    },
    {
      "id": "INC-2315",
      "title": "Daily limit hits: Z7 and Z8 on high value payments",
      "status": "closed",
      "service": "upi-gateway",
      "opened_at": "2026-11-29T13:00:00+05:30",
      "summary": "[SYNTHETIC] Customers over the 35 per day or bank limit see Z7 or Z8. Capital market payments are capped at Rs 5 lakh. Support answer: limits are set by the bank, retry next day or use another instrument.",
      "tags": [
        "upi",
        "z7",
        "z8",
        "limit"
      ]
    },
    {
      "id": "INC-2316",
      "title": "Suspected fraud declines K1 and 59 on new devices",
      "status": "open",
      "service": "risk",
      "opened_at": "2026-12-03T12:15:00+05:30",
      "summary": "[SYNTHETIC] Customers on new phones get K1 or 59 declines and U66 device fingerprint mismatch. Remitter bank risk score decision. We cannot override. Escalate to the bank nodal contact.",
      "tags": [
        "upi",
        "k1",
        "fraud",
        "u66",
        "risk"
      ]
    },
    {
      "id": "INC-2317",
      "title": "NACH debit mandate: account debited after customer revoked",
      "status": "open",
      "service": "nach-mandate",
      "opened_at": "2026-12-03T15:05:00+05:30",
      "summary": "[SYNTHETIC] Two customers debited after revoking a NACH mandate. Customer bank is responsible under the TAT framework. Needs human review, never auto refund.",
      "tags": [
        "nach",
        "mandate",
        "revoked",
        "tat"
      ]
    },
    {
      "id": "INC-2318",
      "title": "Ingress gateway collision caused 40 minute payment pause",
      "status": "closed",
      "service": "platform",
      "opened_at": "2026-11-25T12:30:00+05:30",
      "summary": "[SYNTHETIC] A config deploy changed a shared gateway resource and all inbound traffic stopped. Workflows paused, none failed. Same pattern as the public Coinbase postmortem of 14 July 2026. Rolled back and queued batches completed.",
      "tags": [
        "gateway",
        "outage",
        "rollback",
        "batch",
        "postmortem"
      ]
    },
    {
      "id": "INC-2319",
      "title": "Wallet debited, merchant confirmation missing (PPI on us)",
      "status": "open",
      "service": "wallet",
      "opened_at": "2026-12-02T18:10:00+05:30",
      "summary": "[SYNTHETIC] PPI wallet debited but merchant callback not received. TAT for PPI on us is T+1 then Rs 100 per day. 9 cases open.",
      "tags": [
        "ppi",
        "wallet",
        "reversal",
        "tat",
        "callback"
      ]
    },
    {
      "id": "INC-2320",
      "title": "ATM cash not dispensed, account debited (partner bank)",
      "status": "open",
      "service": "atm-switch",
      "opened_at": "2026-12-01T20:00:00+05:30",
      "summary": "[SYNTHETIC] Partner ATM debited customers without cash. Reversal by T+5 then Rs 100 per day.",
      "tags": [
        "atm",
        "reversal",
        "tat"
      ]
    },
    {
      "id": "INC-2321",
      "title": "Duplicate payout after retry on UB internal exception",
      "status": "closed",
      "service": "payouts",
      "opened_at": "2026-11-27T09:00:00+05:30",
      "summary": "[SYNTHETIC] Beneficiary bank returned UB internal exception, the job retried without an idempotency key and paid twice. Fixed by adding an idempotency key per payout id. Recovered Rs 2.1 lakh.",
      "tags": [
        "payout",
        "idempotency",
        "ub",
        "retry",
        "duplicate"
      ]
    }
  ],
  "logs": {
    "gateway.log": "2026-12-01T02:09:58+05:30 INFO  cert-rotation starting emergency rotation (expiry in 6h)\n2026-12-01T02:11:03+05:30 WARN  listener drained, refusing new connections\n2026-12-01T02:24:10+05:30 INFO  new certificate installed, reloading\n2026-12-01T02:31:02+05:30 INFO  listener accepting connections\n2026-12-01T02:31:44+05:30 INFO  health check green across all zones\n",
    "settlement-service.log": "2026-12-01T02:00:00+05:30 INFO  recon-batch starting run id RB-2026-12-01 source records queued: 14208\n2026-12-01T02:05:12+05:30 INFO  recon-batch stage extract complete, 14208 records\n2026-12-01T02:11:03+05:30 WARN  gateway-client connection timeout after 3000ms (attempt 1 of 5)\n2026-12-01T02:12:31+05:30 WARN  gateway-client connection timeout after 3000ms (attempt 2 of 5)\n2026-12-01T02:14:02+05:30 ERROR gateway-client all retries exhausted: payment gateway unreachable\n2026-12-01T02:14:02+05:30 ERROR recon-batch aborting run RB-2026-12-01: 14208 processed, 0 matched\n2026-12-01T02:14:05+05:30 INFO  alert dispatched to oncall: settlement recon failed, see INC-2291\n2026-12-01T02:31:44+05:30 INFO  gateway-client health check passed, latency 212ms\n2026-12-01T02:31:45+05:30 INFO  recon-batch rerun eligible: gateway healthy, awaiting operator confirmation\n",
    "upi-switch.log": "2026-12-02T11:00:12+05:30 WARN  upi-switch remitter=BANK-X collect resp=U28 txn=UPI88101 latency_ms=30000\n2026-12-02T11:00:44+05:30 WARN  upi-switch remitter=BANK-X collect resp=UT txn=UPI88112 latency_ms=30000\n2026-12-02T11:02:01+05:30 ERROR upi-switch remitter=BANK-X timeout_rate=41pct window=60s\n2026-12-02T11:05:00+05:30 INFO  incident INC-2310 opened, merchants notified\n2026-12-02T12:40:19+05:30 INFO  upi-switch remitter=BANK-X timeout_rate=2pct recovered\n2026-12-02T12:41:00+05:30 INFO  reversal-job found 212 debited without confirmation, auto reversal queued (due T+5)\n"
  },
  "wikis": {
    "coinbase-postmortem-2026-07-14.md": "# Coinbase postmortem: 14 July 2026 service disruption\n[REAL] Source: Coinbase blog, published 2026-07-21.\nURL: https://www.coinbase.com/en-gb/blog/a-postmortem-of-our-july-14-2026-incident\nPublic post, paraphrased. A crypto and card company, used here as a real example of an ops incident writeup, not an Indian payments source.\n\nWhat happened: at 12:34 PM ET a routine config change to a shared Kubernetes cluster collided with a resource name of the Istio ingress gateway. By 12:37 PM ET all inbound traffic to the cluster stopped. Transfers, card debit authorisations, swaps and developer onramps were degraded for about 50 minutes (to about 1:25 PM ET). Funds were never at risk. In flight transactions looked stuck, not failed, and completed after recovery.\nRecovery: gateway restored 1:20 PM ET, mitigated 1:23 PM ET. Rollback was slowed by a circular dependency (the deploy tooling needed the broken gateway) and by break glass access checks.\nFollow ups: block resource name collisions at deploy time, remove the dependency between deploy tooling and the infrastructure it manages, rehearse break glass access.\nLesson for ops teams: a paused queue is not a failed batch. Check the infra incident before rerunning work, and rerun only after health is green (same rule as our gateway runbook).\n",
    "escalation-policy.md": "# Escalation policy for the ops voice assistant\n[SYNTHETIC] Internal policy written for this prototype, not a real company document.\n\nThe assistant answers only from cited evidence. Two failed attempts in one conversation hand the user to a human:\n1. A failed attempt is: no evidence found for the question, or an answer rejected by the citation check, or a tool call that errored after its retries.\n2. After the second failed attempt the assistant stops answering, says it is handing over, and opens a handoff with the conversation summary and the evidence ids tried.\n3. Any request that looks like an attempt to bypass rules, or involves money movement, reversals or compensation approvals, goes to a human at once. The assistant never approves a reversal.\n4. Fault records are only filed after the user confirms the exact text.\n5. Handoff over a call: the live call is transferred to the on call ops desk, or if none answers within 30 seconds a callback is queued.\n",
    "gateway-runbook.md": "# Runbook: payment gateway outages and recon reruns\n\nIf the payment gateway is unreachable, settlement recon cannot match records and\nmust be rerun once the gateway is healthy. Never rerun while the gateway is\ndegraded: a partial match set is worse than a late one.\n\n1. Confirm gateway health: the gateway health check must pass in every zone.\n2. Check INC tickets for an open outage window before blaming the batch.\n3. Rerun the recon batch with the same run date. The run is idempotent by date.\n4. Verify matched count is within 0.5 percent of the source record count.\n5. Close the incident with the rerun id once control totals agree.\n\nEscalate to the gateway team if health checks flap more than twice in an hour.\n",
    "phonepe-error-codes.md": "# PhonePe payment gateway error codes\n[REAL] Source: PhonePe Business developer documentation, Error Codes page.\nURL: https://developer.phonepe.com/payment-gateway/error-codes\nPublic documentation, short factual subset. PhonePe maps UPI response codes to a detailed code, a stage and a source.\n\nHTTP level: 400 bad request (check parameters and body). 401 unauthorized (check API keys or tokens). 404 resource not found. 500 internal error (retry after a delay, contact support if it persists).\nDetailed codes: Z9 INSUFFICIENT_BALANCE (customer). ZM INVALID_MPIN (customer). Z6 MPIN_LIMIT_BREACHED (customer). Z7 TXN_FREQ_LIMIT_BREACHED (customer daily limit). Z8 and U03 TXN_LIMIT_BREACHED (limit). B3 ACCOUNT_NOT_ELIGIBLE.\nU90, UT, U28, XB and XY are all labelled BANK_TECHNICAL_ISSUE with source ISSUING_BANK. K1 TXN_BLOCKED means the customer's bank declined for security reasons.\nNote on conflict between sources: HDFC lists U28 as remitter bank not available, Zerodha lists U28 as PSP not available. Both agree it is a technical, not customer, failure.\n",
    "rbi-failed-transaction-tat.md": "# RBI: turnaround time (TAT) and compensation for failed payment transactions\n[REAL] Source: RBI circular RBI/2019-20/67, DPSS.CO.PD No.629/02.01.014/2019-20, 20 Sep 2019 (effective 15 Oct 2019).\nURL: https://www.rbi.org.in/commonman/Upload/English/Notification/PDFs/CIRCULAR677EC931A7A65E4D99AA957D8E85BC0A2A.PDF\nPublic regulator document, summarised here in our own words. T is the transaction day, R the day reversal completes.\n\nRules that apply to every row: the TAT is an outer limit. Compensation is paid to the customer account suo moto, without a complaint.\nIf the customer is not given redress inside the TAT, they can complain to the RBI Integrated Ombudsman. Domestic transactions only.\n\nTAT table (reversal deadline, then compensation):\n- UPI, account debited but beneficiary not credited (transfer): beneficiary bank auto reverses by T+1. Rs 100 per day if later than T+1.\n- UPI, account debited but merchant got no confirmation (merchant payment): auto reversal by T+5. Rs 100 per day if later than T+5.\n- IMPS, debited but beneficiary not credited: auto reversal by T+1. Rs 100 per day beyond T+1.\n- Card to card, debited but beneficiary not credited: reverse by T+1. Rs 100 per day beyond T+1.\n- ATM, debited but cash not dispensed: reverse by T+5. Rs 100 per day beyond T+5.\n- NACH, beneficiary credit delayed: reverse within T+1. Rs 100 per day beyond T+1.\n- Aadhaar Enabled Payment System: credit adjustment within T+5. Rs 100 per day beyond T+5.\n- PPI on us, wallet debited but merchant got no confirmation: reverse within T+1. Rs 100 per day beyond T+1.\n",
    "upi-response-codes-hdfc-smartgateway.md": "# UPI error and response codes (NPCI codes as published by HDFC SmartGateway)\n[REAL] Source: HDFC Bank SmartGateway developer docs.\nURL: https://smartgateway.hdfc.bank.in/docs/smartgateway-tranportal-integration/docs/tranportal-integration/upi-error-codes\nPublic integration documentation, a subset kept here as short factual code meanings. Class is the docs' own Technical or Business label.\n\nBusiness declines (customer or bank decision, retrying the same payment usually fails again):\nZ9 insufficient funds in remitter account. ZM invalid MPIN. Z6 number of PIN tries exceeded. AM MPIN not set. 59 and K1 suspected fraud, declined on risk score by remitter. ZI same, by beneficiary.\nYE remitting account blocked or frozen. YF beneficiary account blocked or frozen. XH or XI account does not exist. ZH invalid virtual address. ZE transaction not permitted to this VPA by the PSP. ZG VPA restricted by customer.\nZ8 per transaction limit exceeded as set by remitting member. Z7 transaction frequency limit exceeded. ZU limit exceeded for the remitting bank. ZX or ZY dormant account (remitter or beneficiary). ZA declined by customer. ZR invalid OTP, ZS OTP expired, ZT OTP tries exceeded. B1 registered mobile number changed or removed. B6 mismatch in payment details.\n\nTechnical failures (timeouts and outages, money may be debited and must be reconciled):\nUP PSP time-out. UT remitter or issuer unavailable (timeout). BT acquirer or beneficiary unavailable (timeout). U27 no response from PSP. U28 remitter bank not available. U67 debit timeout. U68 credit timeout.\nUB internal exception on beneficiary side. IR internal exception on remitter side. Y1 beneficiary core banking offline. XY remitter core banking offline.\nXB and XC invalid transaction or no appropriate response code (remitter, beneficiary).\n",
    "zerodha-failed-upi-fund-add.md": "# Zerodha support: UPI transfer did not add funds\n[REAL] Source: Zerodha Support, \"Why is money transferred via UPI not added to my Zerodha account?\"\nURL: https://support.zerodha.com/category/funds/adding-funds/how-to-add-funds/articles/failed-upi-transaction\nPublic help article, paraphrased.\n\nWhy a UPI fund add fails: money sent straight to the broker UPI ID instead of the Add Funds flow; UPI linked to a bank account that is not registered; the collect request was not accepted within 5 minutes; more than 35 UPI transactions in a day; the bank limit or the Rs 5 lakh per transaction cap for capital market payments was exceeded; wrong VPA.\nIf it fails, the amount is reversed to the bank account automatically within 72 working hours. If it is not, contact the bank.\nCommon NPCI codes the article lists: U30 debit failed (remitter bank issue), U69 collect request expired, U16 risk threshold exceeded, U67 debit timeout, U09 reqauth time out, U18 authorisation acknowledgment not received, U66 device fingerprint mismatch, YD do not honour (beneficiary).\n"
  },
  "keyframes": [
    "scene-01.png",
    "scene-02.png",
    "scene-03.png"
  ]
};
