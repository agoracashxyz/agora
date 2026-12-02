# Security

This code has not undergone an independent security audit and is not represented as ready to custody public funds.

Never publish private keys, OAuth client secrets, access tokens, cookies, database snapshots or exploitable user information in an issue. Use GitHub's private vulnerability reporting option when enabled; otherwise contact the maintainers through the project's official account to arrange a private report before sending details.

Include affected components, prerequisites, a minimal local reproduction and expected impact. Do not test exploits against live users, public balances or third-party infrastructure.

## Trust boundaries

- Social ownership is verified through X/GitHub OAuth and their stable account IDs.
- The server's attestation key authorizes a destination wallet after wallet ownership proof.
- A compromised attestor can misdirect an identity's claim; percentages remain fixed.
- The current immutable contract has no attestor rotation or admin rescue.
- Montra contracts, RPC availability and social providers are external dependencies.
- OAuth access tokens are not persisted by Geras.

## Deployment review

Require independent contract review, confirmed deployment bytecode and configuration, funded end-to-end validation, secret handling, backup recovery and measured provider limits before accepting public funds. Keep deployment and signing credentials outside source control and browser code.

## Dependency review (30 November 2026)

The publication snapshot pins ethers 6.17.0 and solc 0.8.39 and passes all 21 tests with those versions. `npm audit --omit=dev` reports no known production dependency advisories at this review date. The full development tree still reports advisories in the legacy Ganache test tooling and related development dependencies. Ganache is used only as an in-process, disposable test fixture; do not expose it publicly or use real keys. This is an outstanding tooling-maintenance item, not a claim that all dependencies are vulnerability-free. These publication dependency updates have not yet been deployed to the hosted service.
