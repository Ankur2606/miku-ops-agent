# Runbook: payment gateway outages and recon reruns

If the payment gateway is unreachable, settlement recon cannot match records and
must be rerun once the gateway is healthy. Never rerun while the gateway is
degraded: a partial match set is worse than a late one.

1. Confirm gateway health: the gateway health check must pass in every zone.
2. Check INC tickets for an open outage window before blaming the batch.
3. Rerun the recon batch with the same run date. The run is idempotent by date.
4. Verify matched count is within 0.5 percent of the source record count.
5. Close the incident with the rerun id once control totals agree.

Escalate to the gateway team if health checks flap more than twice in an hour.
