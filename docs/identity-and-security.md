# Identity, claim security and trust

[Back to documentation](README.md)

## What sign-in proves

GitHub and X sign-in return the provider's permanent account ID. Agora compares that ID with the identity allocated fees at launch. The account owner's real name, posting history and repository contents are not needed to establish the claim identity.

The identity key is:

```text
keccak256(provider + ":" + numericAccountID)
```

A username change does not change the underlying provider ID. A different person taking an old username must not gain the original person's allocation.

## Reusable treasury

Each identity has one deterministic treasury under the deployed Agora factory. Future launches reuse it. Separate coin vaults enforce immutable allocations, and the treasury isolates each vault’s credit. Claim vouchers remain bound to a specific coin vault and destination. A signature for one coin cannot spend another coin’s balance.

The treasury is a contract, not an account with an exportable private key. Claims still depend on the identity attestor. There is no admin withdrawal or recovery function. Send fees through registered vaults; unsolicited direct treasury transfers are not supported or recoverable.

## Permissions

GitHub uses public-identity access without repository scopes. X uses its standard read-only OAuth identity scopes, which the provider describes more broadly on the consent screen. Agora uses the account-identity endpoint, not posting or messaging permissions.

Agora's provider applications are registered as Agora. A signed-in user's own account name may still appear in the provider's account chooser; that is the user authenticating, not the platform brand.

## Authentication controls

OAuth uses state, PKCE and a browser-bound, expiring login attempt. Callbacks are single-use. Session cookies are HttpOnly and Secure in production. Authentication and claim responses are not placed in public caches.

The destination-wallet challenge is separate from social sign-in. It is purpose-bound, session-bound, expiring and single-use. A launch challenge cannot authorize a claim. OAuth access tokens are used to verify identity and are not retained as long-term user tokens by the current implementation.

## Trust boundary

The blockchain cannot independently establish who owns a social account. Vaults trust Agora's attestor to authorize the correct identity and destination. A compromised attestor could authorize an incorrect person to claim a recipient's allocation. Fixed percentages do not remove that risk.

The attestor cannot change the immutable split or platform destination. Nevertheless, the current design has no attestor rotation or administrative rescue. Provider compromise, provider outages, lost signing infrastructure and incorrect deployment configuration can delay or prevent claims.

## Provider limits

Successful X login was verified without buying credits. Resolving an arbitrary X username is a separate API operation; the configured app's public lookup returned a credit-related rejection. Agora must not guess an account ID or accept an unverified handle in its place.

GitHub public lookups use private server-side app authentication and shared in-flight requests. Provider quotas and secondary limits still apply. [GitHub documents these limits here](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api).

## Reporting an issue

Do not post keys, login secrets, session cookies, private recipient information or exploit details in a public issue. Use the official contact links on [agoracash.xyz](https://agoracash.xyz) to arrange private disclosure.

The implementation has tests, but no independent security audit is claimed.
