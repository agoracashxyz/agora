# API integration

[Back to documentation](README.md)

Base URL: `https://agoracash.xyz`.

This is the website's application API, not an unrestricted transaction relay. Requests remain subject to authentication, origin checks, validation and rate limits.

## Public reads

| Endpoint | Purpose |
| --- | --- |
| `GET /api/status` | Configured integrations and network information; configuration is not proof of a successful mainnet transaction |
| `GET /api/configs` | Current supported Montra fee schedules |
| `GET /api/coins?page=1&search=...` | Paginated verified launches |
| `GET /api/coins/{token}` | Coin, vault and fee-allocation details |
| `GET /api/coins/{token}/market` | Market snapshot and bounded price-line history |
| `GET /api/stats` | Indexed platform totals |
| `GET /api/payments` | Public indexed payment records |
| `GET /api/recipients?provider=github&username=...` | Resolve a recipient account; provider limits apply |

Monetary amounts are decimal strings in native base units. HYPE uses 18 decimals. Use integer arithmetic for transactions, not floating-point display values.

## Launch sequence

1. `POST /api/session` establishes the browser session.
2. `POST /api/media` uploads an accepted image data URL in `data`.
3. Resolve each recipient through `/api/recipients`.
4. `POST /api/challenge` with `wallet` and purpose `launch` returns a wallet message and nonce.
5. Sign that exact message.
6. `POST /api/launches` with the signed proof, coin information, image, fee configuration and verified recipients prepares the launch. Recipient shares use integer basis points and total 8000.
7. Submit the two reviewed transactions in order.
8. `POST /api/launches/{id}/confirm` with `txHash` verifies the launch.

The client must retain transaction hashes and recover by inspecting receipts. A network timeout is not proof that a transaction failed.

## Claim sequence

1. Authenticate through `/auth/x` or `/auth/github`.
2. `GET /api/claims` lists allocations for the authenticated identity.
3. Request a wallet challenge with purpose `claim` and sign it.
4. `POST /api/claims/authorize` with `nonce`, `signature` and `plan` prepares the claim transaction.
5. Submit the wallet transaction.
6. Confirm its receipt through the application before treating the payout as complete.

Signing in and issuing a claim authorization do not move funds.

## Errors

API failures return a status code and an object such as:

```json
{"error":"recipient_shares_must_total_80_percent"}
```

Common codes include `verify_recipient_again`, `duplicate_recipient`, `wallet_proof_expired`, `social_sign_in_required`, `account_not_found`, `identity_provider_rate_limited` and `identity_lookup_credits_required`.

Failed browser login callbacks return to Agora's claim page with a readable retry message. The callback code and state are not included in the retry URL.

## Caching and limits

Public market reads can be cached and combined across callers. Private sessions, OAuth, wallet operations and claims must never be cached as shared public responses.

The current service has a shared limit of 240 API/authentication requests per IP per minute, with tighter limits for recipient lookup, media upload, launch preparation and claim authorization. People sharing an IP can share that allowance. Provider quotas are additional constraints.

Use backoff for failed reads. Never create a second payment merely because the first request timed out.

## Recipient treasury fields (version 3)

Prepared plans and coin views expose `treasuryVersion: 3` and a `treasury` address on every recipient. `GET /api/claims` returns the signed-in identity’s shared `treasury`, or null before a verified version-3 allocation exists. Claims remain per-coin and use the existing authorize/confirm endpoints. The treasury address is derived from the verified provider ID, never from a user-supplied destination.
