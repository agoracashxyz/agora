# Deployment status and operating limits

[Back to documentation](README.md)

Updated **30 November 2026**.

## Verified live

- Public website and HTTPS.
- GitHub OAuth login returning an authenticated identity to Agora.
- X OAuth login returning an authenticated identity to Agora without a credit purchase.
- GitHub username-to-account-ID resolution.
- Montra fee-configuration reads.
- Public listing endpoints and expired-login recovery.

## Implemented and tested in isolation

- Deterministic, per-launch vault creation.
- Fixed 80/20 accounting.
- Montra launch preparation and confirmation validation.
- Wrong-account claim rejection, destination binding, expiry and replay protection.
- Durable relay journaling: exact signed bytes are recorded before broadcast and reused on retry.
- Shared public-read requests and separation from private claims.

These tests use isolated contracts/provider fixtures where necessary. They do not establish mainnet fee collection or payout success.

## Activation still pending

1. Fund the deployment wallet on the required networks.
2. Deploy the factory and verify every immutable address against the approved configuration.
3. Provision the attestor and transaction service securely with explicit spending budgets.
4. Verify a real launch, fee collection and recipient claim.
5. Enable unrestricted arbitrary X recipient lookup after resolving the provider credit requirement.

No real launch or payout is claimed as verified before these steps pass.

## Availability and capacity

Static content and shared public reads are served through Cloudflare. The backend maintains durable application state; a separate recovery server copies the database and media periodically. The recovery node is **not** automatic active-active failover.

A synthetic origin benchmark with 2,000 in-memory coin records, 1,000 concurrent readers and 10,000 requests completed without HTTP errors, at approximately 960 requests per second. Its 95th-percentile latency was approximately 5.3 seconds. That tail latency is not a production performance target or proof of a smooth thousand-user launch.

The benchmark ran on the server with its own load generator and did not include Cloudflare, wallets, OAuth traffic, mainnet transactions or provider quotas. Public caching and request sharing reduce repeated origin work, but cannot eliminate all outages or external limits.

Before increasing transaction load, measure database write latency, relay queue delay, RPC limits, provider quotas and fee budgets. The bounded relay can reject new submissions when full; it must not silently lose a signed transaction.

## Operational safeguards

- Keep provider and signing credentials out of source control and browser bundles.
- Keep backups consistent and periodically test restoration.
- Preserve transaction journals when restarting or deploying.
- Check receipts before retrying any financial operation.
- Treat provider outages and depleted budgets as explicit failures, never as successful launches or payments.
- Verify deployed contract configuration before allowing launches.

There is no promise of uninterrupted service or unlimited throughput.
