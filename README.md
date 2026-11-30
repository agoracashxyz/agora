<p align="center"><img src="public/agora-logo-transparent.png" width="100" alt="Agora logo"></p>

# Agora

Launch on Montra. Route creator fees to people on X and GitHub.

[Website](https://agoracash.xyz) · [Documentation](https://agoracash.xyz/#docs) · [X](https://x.com/agoracashxyz)

Agora connects Montra token launches on Elysium to identity-linked fee claims. A launcher chooses recipients, recipients verify their social account, and an on-chain vault pays their authorized wallet. The creator allocation is split **80% to recipients and 20% to Agora**, after Montra's protocol and applicable liquidity fees.

## Status

This is the implemented source, including Solidity contracts, backend, website and tests. **It is not an audited or mainnet-verified release.** X and GitHub login have been exercised on the hosted website. Contract deployment and a real Montra launch → collection → claim remain pending funding. Arbitrary X username resolution is subject to X API access and credits. Local integration tests use a Montra fixture, not the live protocol.

## Architecture

```mermaid
flowchart LR
  L[Launcher wallet] --> M[Montra launch]
  M --> V[Coin fee vault]
  X[X / GitHub sign-in] --> A[Identity verifier]
  W[Recipient wallet proof] --> A
  A --> S[Short-lived signed claim]
  S --> V
  V --> R[Recipient wallet: allocated share]
  V --> P[Platform wallet: 20%]
```

The published version uses one immutable vault per coin. The same provider account ID links allocations across coins in one paginated dashboard. No private-key wallet is generated for each recipient. A reusable recipient-treasury design is planned separately and is not represented as implemented here.

## Repository map

| Directory | Contents |
| --- | --- |
| `contracts/` | Fee vault and deterministic vault factory |
| `src/` | HTTP API, OAuth, wallet proofs, Montra integration, indexer, browser UI |
| `edge/` | Cloudflare proxy and public-response caching |
| `tests/` | Contract, HTTP, identity, queue, cache and recipient-isolation tests |
| `scripts/` | Reproducible contract/browser build and isolated read benchmark |
| `public/` | Website HTML, stylesheet and Agora assets |
| `vendor/` | Montra LaunchFactory interface used by the integration |
| `docs/` | Protocol, identity, API, operations and contribution documentation |

## Run locally

Requires Node.js 24+ and npm. Tests do not require funded wallets or social credentials.

```sh
npm ci
npm run build
npm test
cp .env.example .env
node --env-file=.env src/server.mjs
```

Open `http://localhost:4318`. With empty credentials and deployment addresses, the UI runs but live login, launch and claims remain unavailable. Populate your own development configuration privately. Never use a production signing key for tests.

`npm run build` compiles Solidity with the pinned compiler and generates `artifacts/` and `public/app.js`. Those generated files are excluded from source control.

## Verification

21 local regression tests cover the full mocked launch-and-claim path, eight independent recipient payouts, fixed 80/20 accounting, replay and destination protection, cross-vault rejection, OAuth binding, renamed/recycled handles, more than 100 allocations, private cache isolation and durable submission retries. CI rebuilds and runs these checks on changes.

Passing tests are not a security audit or proof of live chain compatibility. A bounded public read benchmark is not proof of transaction capacity for thousands of concurrent users.

## Security and trust

The identity attestor is trusted: a compromised signing key can authorize the wrong destination for an identity. It cannot change the vault's fixed percentage allocation. The current immutable vault has no key rotation or rescue mechanism. See [security](SECURITY.md) and [identity model](docs/identity-and-security.md).

No live secrets, private keys, databases, user sessions, server IP addresses, SSH configuration or private deployment records are included. Example environment variables requiring credentials are blank. Public contract addresses and protocol interfaces are not secrets.

## Documentation

- [Launch and claim](docs/launch-and-claim.md)
- [Contracts and accounting](docs/contracts.md)
- [Identity and security](docs/identity-and-security.md)
- [HTTP API](docs/api.md)
- [Deployment status and operations](docs/status-and-operations.md)
- [Contributing](CONTRIBUTING.md)

Montra remains a separate protocol with its own fees, upgrade controls and availability. Agora is not affiliated with Bags, GitHub or X.
