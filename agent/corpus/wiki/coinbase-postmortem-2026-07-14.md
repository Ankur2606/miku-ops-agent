# Coinbase postmortem: 14 July 2026 service disruption
[REAL] Source: Coinbase blog, published 2026-07-21.
URL: https://www.coinbase.com/en-gb/blog/a-postmortem-of-our-july-14-2026-incident
Public post, paraphrased. A crypto and card company, used here as a real example of an ops incident writeup, not an Indian payments source.

What happened: at 12:34 PM ET a routine config change to a shared Kubernetes cluster collided with a resource name of the Istio ingress gateway. By 12:37 PM ET all inbound traffic to the cluster stopped. Transfers, card debit authorisations, swaps and developer onramps were degraded for about 50 minutes (to about 1:25 PM ET). Funds were never at risk. In flight transactions looked stuck, not failed, and completed after recovery.
Recovery: gateway restored 1:20 PM ET, mitigated 1:23 PM ET. Rollback was slowed by a circular dependency (the deploy tooling needed the broken gateway) and by break glass access checks.
Follow ups: block resource name collisions at deploy time, remove the dependency between deploy tooling and the infrastructure it manages, rehearse break glass access.
Lesson for ops teams: a paused queue is not a failed batch. Check the infra incident before rerunning work, and rerun only after health is green (same rule as our gateway runbook).
