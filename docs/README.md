<p align="center"><img src="https://agoracash.xyz/agora-logo-transparent.png" width="100" alt="Agora"></p>

# Agora

Launch on Elysium. Share creator fees with people on X and GitHub.

[Website](https://agoracash.xyz) · [Launch guide](https://agoracash.xyz/#docs/launch) · [X](https://x.com/agoracashxyz)

Agora connects Montra launches to dedicated creator-fee vaults. A launcher names the people who should earn. Those people sign in with their assigned X or GitHub account, connect a destination wallet and claim the fees allocated to them.

## Documentation

- [Launching and receiving fees](launch-and-claim.md)
- [Fee vaults and contract architecture](contracts.md)
- [Identity, claim security and trust](identity-and-security.md)
- [API integration](api.md)
- [Deployment status and operating limits](status-and-operations.md)

## The fixed split

| Allocation | Share of collected creator fees |
| --- | ---: |
| Assigned recipients, combined | 80% |
| Agora | 20% |

This split applies to **creator fees**, not trade value or all trading fees. Montra's protocol fees, liquidity fees and network costs are separate. A launch supports one to eight recipient identities. Their shares must total exactly 80%.

## Current status

**30 November 2026:** GitHub and X sign-in have both been verified on the live Agora website. GitHub recipient lookup and Montra fee-schedule reads have also been verified. Contract and application tests cover the complete flow using an isolated Montra fixture.

**Production fee-vault deployment and real launch/collection/claim transactions are still pending funding and verification.** Test results are not a security audit, and this repository does not represent an audited or fully activated mainnet protocol.

No private keys, login credentials, personal recipient data or server access details belong in this repository.
