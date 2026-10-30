# SkillPath competency certificates

## Included
- Certificates page in the learner sidebar. Issue a certificate from one of the 30 most recent completed, passing 40-question attempts (score >= 60%).
- Explicit consent before sharing a name and achievement. A random 256-bit verification ID, a QR code, print / Save as PDF, and an evidence JSON download.
- Anonymous verification at `/#verify/<id>` and `GET /api/certificates/verify?id=<id>`. Only the certificate payload is public; user IDs, emails, answers and history IDs stay private.
- Verification checks current assessment evidence, revocation, integrity and pending corrections. Corrected results supersede old credentials. A passing corrected attempt can receive a new certificate. Revocation is permanent for that evidence version.
- Server-authorized admin revocation, plus wallet-based Sepolia anchoring and revocation. No wallet/private key is needed for students.
- A hash-only Solidity registry, compiled ABI and deployment bytecode in `contracts/`.

## Enable blockchain anchoring (one-time owner setup)
Blockchain is NOT active until these steps are completed. Database verification works independently, and the UI labels its blockchain status honestly.
1. Open https://remix.ethereum.org and create `SkillPathCertificates.sol` from the `contracts` folder.
2. Compile with Solidity 0.8.30, optimizer enabled (200 runs), EVM Shanghai.
3. Connect your issuer wallet to **Sepolia testnet** (chain ID 11155111). Use test ETH only. In Remix select the injected wallet environment and deploy. The deployer is the immutable issuer.
4. Set these server environment variables in Vercel (or the hosting service), then redeploy:
   - `CERTIFICATE_CONTRACT_ADDRESS`: deployed contract address.
   - `CERTIFICATE_ISSUER_ADDRESS`: the deploying wallet address.
   - `CERTIFICATE_RPC_URL`: HTTPS Sepolia JSON-RPC endpoint. Keep provider keys server-side.
5. Sign in to SkillPath using a Firebase UID already in `ADMIN_UIDS`. Go to Certificates, enter a certificate ID in administration, open it, and select **Anchor on Sepolia**.
6. Approve the transaction in the configured issuer wallet. Wait for inclusion and two further blocks, then select **Recheck status**. A submission alone is never labelled verified.

No real funds are required. Do not enter wallet seed phrases or private keys into SkillPath. The contract permits only its issuer to anchor or revoke. Existing IDs cannot be overwritten. If the issuer wallet must change, deploy a new registry; this prototype does not automate registry migration. Keep the configured registry unchanged for already issued proofs.

## Revocation and corrections
First revoke in SkillPath, then use **Record revocation on Sepolia** to publish a permanent revocation tombstone. A failed/cancelled wallet transaction does not undo local revocation. Assessment corrections immediately affect the website's verification status but do not automatically submit blockchain transactions. An independent chain-only verifier must also consult the SkillPath status endpoint for current correction status.

The hash is SHA-256 of the UTF-8 JSON payload with its stored key order. The downloadable JSON contains this exact payload and digest. The on-chain key is the 32-byte certificate ID. Personal data never appears in transaction calldata. This verifies record integrity and issuer provenance, not a student's legal identity, accreditation, or the truth of an assessment.

## Deployment / access
The source supports Vercel through the existing API adapter and the Sites Worker build. A private hosting access gate also restricts verification links: publish on your public Vercel domain if recruiters must verify without signing in to the host. Firebase remains required. No direct Firestore read rules need opening.

## Validation
Run `npm test` and `npm run build`. The certificate route tests cover ownership, eligibility, consent, idempotency, correction invalidation, tampering, revocation, chain/issuer checks and confirmation depth. Solidity 0.8.30 compilation and local EVM tests exercised deployment, unauthorized calls, duplicate anchors and revocation tombstones. Live Firebase, wallet extension UI, Sepolia transactions and real browser rendering require a configured deployment. The contract has not had an independent security audit.

Protocol references:
- https://ethereum.org/developers/docs/networks/
- https://eips.ethereum.org/EIPS/eip-1193
- https://ethereum.org/developers/docs/apis/json-rpc/

## Build and test the contract locally

From the project directory:

```sh
cd contracts/tooling
npm ci
node compile.cjs
node contract-test.cjs
```

These commands compile the included source and test a disposable local chain. They do not deploy to Sepolia or require a private key. The local EVM may report a native-module fallback on newer Node releases; its JavaScript fallback is sufficient for these tests.

The current release also retains email OTP signup and the first-login career explorer. See `SIGNUP_ONBOARDING.md` for those settings.

## This release's checks

117 application tests passed, including OTP/certificate integration, public verification, consent and ownership, correction invalidation, chain mismatch/unavailability, and safe transaction construction. The contract compiled successfully and local EVM tests passed issuer-only issuance/revocation, immutable hashes, and revocation tombstones. Live Sepolia deployment, wallet signing and production email delivery were not performed. For the signup setup message, follow `EMAIL_OTP_SETUP.md`.
