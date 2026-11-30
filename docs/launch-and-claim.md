# Launching and receiving fees

[Back to documentation](README.md)

## Before launching

Prepare a coin name, alphanumeric ticker, description and PNG, JPEG or WebP image under 2 MB. Connect an EVM-compatible wallet. Agora uses Elysium, chain ID **99901**, with **HYPE** for network fees.

Select a Montra fee schedule from the live configuration. Review the quoted fees and launch cost before signing. Agora does not describe the fixed 80/20 allocation as an additional trading tax.

## Select the recipients

Choose X or GitHub and enter the recipient's username. Agora resolves that handle to a permanent provider account ID. The launch stores the identity derived from that ID; it does not rely on a username remaining unchanged.

Use one to eight unique identities. A single recipient receives the entire 80% recipient allocation. With multiple recipients, their shares must add up to exactly 80%. Agora receives the remaining 20%.

Only personal GitHub user accounts are supported; GitHub organizations are not supported as recipients in this version. Naming an account does not imply its endorsement of the coin.

## Review the two transactions

1. **Create the vault.** The factory deploys a separate coin vault with fixed shares and creates or reuses each identity’s recipient treasury in that same transaction. Future coins assigned to the same account reuse its treasury.
2. **Launch through Montra.** The launch sends its creator-fee allocation to that vault.

The steps are separate transactions, not an atomic bundle. A vault may exist even if the token launch fails. Keep the transaction hashes and resume from the failed step; do not repeat a confirmed transaction because a page took time to refresh.

A coin appears in Agora's listings only after its Montra launch and vault configuration have been verified on-chain.

## How recipients claim

1. Sign in through the X or GitHub account named in the allocation.
2. Open **Earn** to see the associated coins and available fees.
3. Connect the wallet that should receive payment.
4. Sign the wallet-ownership challenge. This message does not transfer funds.
5. Review and submit the claim transaction. The wallet pays the necessary network fee.
6. Check the transaction receipt. A successful sign-in or issued authorization is not itself a payment.

The receiving wallet can differ from the wallet that launched the coin. Authorization binds the verified identity to the selected receiving wallet for that claim.

## Recovery

- **Expired login:** begin a fresh sign-in from Agora.
- **No allocation:** check both the provider and account; X and GitHub are separate identities.
- **No payable balance:** fees may not have accrued, been collected or finished indexing.
- **Expired claim authorization:** request a new authorization rather than editing the signed data.
- **Pending transaction:** inspect its hash and receipt before resubmitting.
- **Missing gas:** fund the wallet on the correct network.

## Your treasury across coins

The claim dashboard shows your reusable recipient treasury address. Each coin retains its own balance and claim button. Collection routes shares into the treasury automatically within the collection transaction; the indexer does not submit collections on a timer. A claim can collect pending fees and pay your destination wallet in one transaction.
