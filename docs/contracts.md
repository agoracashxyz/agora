# Fee vaults and contract architecture

[Back to documentation](README.md)

## Components

| Component | Responsibility |
| --- | --- |
| Montra launch factory | Creates the token and its trading configuration |
| Montra hook | Accounts for creator fees associated with the token's pool |
| Fee-vault factory | Creates a deterministic, separate vault for each launch |
| Coin fee vault | Collects creator fees, accounts for allocations and executes authorized claims |
| Geras identity attestor | Verifies social ownership and signs time-limited claim authorizations |
| Indexer | Reads chain state and confirmed events for listings, balances and receipts |

## Deterministic vault creation

The factory uses CREATE2 with a salt scoped to the launcher. Geras can predict the vault address before it is deployed. This avoids maintaining a finite stock of treasury wallet keys. Creating the actual vault still requires a successful transaction and gas.

Before accepting a launch, Geras checks the predicted vault address, deployed code, token, Montra hook, platform, attestor and each recipient allocation.

## Immutable allocation

The vault accepts one to eight unique provider identities. The shares must total 8,000 basis points. The remaining 2,000 basis points belong to the platform. Token, hook, Montra factory, platform and attestor addresses are fixed for the vault.

The current design has no owner withdrawal, share-editing function or upgrade mechanism. This also means a mistaken immutable configuration cannot be repaired through an admin edit. An unavailable or compromised attestor is a material risk; see [Identity and security](identity-and-security.md).

Montra is configured to send the launch's creator allocation to the vault. The vault applies the 80/20 distribution; it does not receive every category of trading fee.

## Collection and accounting

`collect()` verifies the token's factory and hook and calls the hook's claim function. Anyone may trigger collection, but the destination remains the vault. Claims can collect pending hook fees as part of the transaction.

Conceptually:

```text
totalReceived = vault balance + totalReleased
recipientEntitlement = floor(totalReceived × recipientBasisPoints / 10000)
claimable = recipientEntitlement − recipientAlreadyReleased
```

Integer rounding applies. Displayed balances may include pending collection separately and can lag chain state. The indexer reads state; it is not an automatic fee-spending service.

## Claim authorization

The recipient claim uses an EIP-712 authorization bound to:

- the provider identity;
- the destination wallet;
- a single-use nonce;
- an expiry;
- Elysium's chain ID;
- the specific vault address.

The vault verifies the signature, deadline and nonce, updates its accounting and transfers funds to the authorized destination. Reentrancy protection prevents nested withdrawal. A failed transfer reverts the transaction.

## Events

- `VaultCreated`: creation and allocation details.
- `Collected`: incoming creator fees.
- `Claimed`: recipient payment and nonce.
- `PlatformClaimed`: platform payment.

## Deployment reference

Elysium chain ID: `99901`.

Montra factory used by the integration: `0x38D3ef3A06D18fA3286Fb5dEAfe611be725fcD15`.

No live Geras factory address is published here until deployment and immutable configuration checks succeed. Do not send funds to a predicted address as a substitute for a verified deployed contract.

Official Montra references: [Contracts](https://montramarkets.xyz/docs/contracts) and [RPC](https://montramarkets.xyz/docs/rpc).
