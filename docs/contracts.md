# Fee vaults and contract architecture

[Back to documentation](README.md)

## Components

| Component | Responsibility |
| --- | --- |
| Montra launch factory | Creates the token and its trading configuration |
| Montra hook | Accounts for creator fees associated with the token's pool |
| AgoraVaultFactory | Creates each coin’s fixed split and reuses deterministic recipient treasuries |
| AgoraRecipientTreasury | Holds one identity’s fees across coins with isolated balances per coin vault |
| AgoraVault | Collects creator fees, accounts for allocations and executes authorized claims |
| Agora identity attestor | Verifies social ownership and signs time-limited claim authorizations |
| Indexer | Reads chain state and confirmed events for listings, balances and receipts |

## Deterministic vault creation

The factory uses CREATE2 with a salt scoped to the launcher. Agora can predict the vault address before it is deployed. This avoids maintaining a finite stock of treasury wallet keys. Creating the actual vault still requires a successful transaction and gas.

## One treasury per recipient

Within the deployed version-3 factory, `predictTreasury(identity)` always returns the same address for that provider account ID. `ensureTreasury(identity)` deploys it once and returns the existing address thereafter. Every `createVault` transaction creates missing recipient treasuries and attaches existing ones atomically. No key pool, externally owned recipient wallet, or additional user transaction is required. The first launch for an identity costs more gas than reusing an existing treasury.

A renamed X or GitHub account keeps its treasury because identity uses the provider's numeric ID. X and GitHub remain distinct even if their usernames or numeric IDs match. The same name acquired by someone else does not receive the old account's treasury. Addresses are scoped to this factory deployment; an eventual new factory would need an explicit migration design.

Before accepting a launch, Agora checks the predicted vault address, deployed code, token, Montra hook, platform, attestor and each recipient allocation, registry membership, treasury address and treasury identity.

## Immutable allocation

The vault accepts one to eight unique provider identities. The shares must total 8,000 basis points. The remaining 2,000 basis points belong to the platform. Token, hook, Montra factory, platform and attestor addresses are fixed for the vault.

The current design has no owner withdrawal, share-editing function or upgrade mechanism. This also means a mistaken immutable configuration cannot be repaired through an admin edit. An unavailable or compromised attestor is a material risk; see [Identity and security](identity-and-security.md).

Montra is configured to send the launch's creator allocation to the vault. The vault applies the 80/20 distribution; it does not receive every category of trading fee.

## Collection and accounting

`collect()` verifies the token's factory and hook and calls the hook's claim function. Anyone may trigger collection. In the same transaction, `_route()` credits each recipient’s fixed share to their reusable treasury. `route()` also distributes funds already in the vault. Claims can collect and route pending hook fees as part of the transaction. No transaction runs by itself: the indexer reads state, while a caller must submit collection or a claim.

Conceptually:

```text
totalReceived = vault balance + totalReleased
recipientEntitlement = floor(totalReceived × recipientBasisPoints / 10000)
claimable = recipientEntitlement − recipientAlreadyPaid
```

The vault’s `totalReleased` counts treasury credits and platform withdrawals, not treasury-to-user payments a second time. `routed(identity)` tracks treasury credits; `claimed(identity)` tracks completed recipient payouts. Each treasury stores `balances(vault)` and `paid(vault)`, so a coin can only pay from its own credited balance. Integer rounding applies. Displayed balances may include pending collection separately and can lag chain state. The indexer reads state; it is not an automatic fee-spending service.

## Pairing assets and currency isolation

Version 3 supports native HYPE and the standard ERC20 quote assets enabled by Montra. The selected quote address is immutable in each coin vault and included in its deterministic address. The launch service checks Montra’s on-chain configuration and quote registry, token decimals, the confirmed launch event and the deployed vault before enabling claims.

A reusable identity treasury holds separate `balances(vault)` and `paid(vault)` entries. Each registered vault can only credit or pay its own quote asset from its own balance. `totalCredited(asset)` and `totalPaid(asset)` group lifetime treasury totals by asset; amounts in different currencies are never added together. Native credits reject token-denominated vaults. Token credits use SafeERC20 and require the actual amount received to match the credit, rejecting transfer-tax assets. Only the exact transfer allowance is granted during routing.

Fees are paid in the selected quote asset, without an automatic swap. Gas and Montra’s launch cost remain payable in HYPE. A launch without an initial purchase still creates a paired pool; Agora does not offer an unsupported unpaired launch.

## Claim authorization

The recipient claim uses an EIP-712 authorization bound to:

- the provider identity;
- the destination wallet;
- a single-use nonce;
- an expiry;
- Elysium's chain ID;
- the specific vault address.

The vault verifies the signature, deadline and nonce, updates its claim accounting and instructs the registered recipient treasury to pay the authorized destination from that coin’s sub-balance. The user submits a claim to the coin vault, but the quote-asset payment originates from their shared treasury. The treasury accepts credit/payment calls only from registered factory vaults assigned to that identity. No launcher or arbitrary wallet can withdraw directly. Reentrancy protection prevents nested withdrawal. A failed transfer reverts the transaction.

## Events

- `VaultCreated`: creation and allocation details.
- `RecipientTreasuryCreated`: the reusable identity treasury.
- `Collected`: incoming creator fees.
- `Routed` / treasury `Credited`: movement to a recipient treasury, not a completed user payout.
- Treasury `Paid`: outgoing payment with its source vault.
- `Claimed`: recipient payment and nonce.
- `PlatformClaimed`: platform payment.

## Deployment reference

Elysium chain ID: `99901`.

Montra factory used by the integration: `0x38D3ef3A06D18fA3286Fb5dEAfe611be725fcD15`.

Agora version-3 factory: `0x162A22792c8BA0439941Ef3B70e263734398C8c3`. Deployment transaction: `0x509a237caf176e5fd00b1018a407d1a8bb5d14645cd65f6e00e62fbd6dac7878`. Deployment and immutable configuration are verified; a live token launch and fee claim are still pending.

Official Montra references: [Contracts](https://montramarkets.xyz/docs/contracts) and [RPC](https://montramarkets.xyz/docs/rpc).
