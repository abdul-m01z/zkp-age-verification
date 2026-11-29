# Age Proof

**Prove you are over 21 without revealing your birthdate to the verifier.**

Age Proof is a CS-3002 Information Security project demonstrating a zero-knowledge age gate with fictional records. It uses a Circom Groth16 proof in the browser and Netlify Functions for issuance, verification, and a protected response.

![Age Proof portal showing the issuer, browser, and verifier flow](docs/screenshots/portal.png)

[Live site](https://zkp-age-verification.netlify.app) · [Technical report](docs/technical-report.pdf) · [Circuit documentation](circuits/README.md)

The screenshots show the public Netlify site. The deployed app accepted an eligible custom birthday, denied the 21st-birthday case, and verified protected access.

Pushes to GitHub `main` trigger the Netlify production build. Netlify runs `npm run build`, publishes `dist`, and deploys the endpoints in `netlify/functions`. Pull-request previews and additional branch deploys are disabled.

Eligibility begins at 00:00 UTC on the day after the 21st birthday. On the birthday itself, access is denied. Dates and the cutoff use UTC; leap-day handling follows the server's date policy and is covered by the tests.

## Run locally

Use Node.js 22 or later. From the project directory:

```sh
npm ci
npm run setup:local
npm test
npm run build
npm run dev:netlify
```

Open http://localhost:8888. The setup command creates a private `.env` file and refuses to overwrite an existing one. Netlify Dev runs the frontend and API functions together; running Vite alone does not provide the API. The server settings are `AGE_ISSUER_PRIVATE_KEY`, `AGE_ISSUER_PUBLIC_KEY`, and `AGE_TOKEN_SECRET`. Keep their values private and out of source control. Production needs its own independent values configured in Netlify.

## Try the demonstration

Each action zooms into the active parties. Hover over the arrow to inspect its values, choose **Next** to advance, and choose **Proceed** to return to the lab. The packet animation repeats every 2.8 seconds without a second request.

![Zoomed proof handoff from the browser to the verifier with public values expanded](docs/screenshots/proof-handoff.png)

| Eligible adult | 21st birthday |
| --- | --- |
| ![Eligible adult record with access granted after verification](docs/screenshots/access-granted.png) | ![21st birthday record rejected by the over 21 policy](docs/screenshots/birthday-denied.png) |
| A valid proof unlocks the protected response. | The birthday itself is outside the policy. |


1. Select **Eligible adult**, or choose **My own date** and enter a demo birthday. Get a credential, create a proof, and verify it to request the protected response.
2. Reset and try **Underage**. Proof creation cannot establish eligibility.
3. Reset and try **21st birthday**. It also cannot establish eligibility under the UTC policy.

All records are fictional. The issuer supplies or validates the demo date and generates the salt, so it knows both. The verifier receives a signed commitment and proof rather than those private inputs. The browser, issuer, and verifier are delivered by the same application and deployment, so the deployment operator and delivered browser code are part of the trust boundary. This demo does not authenticate a real person's age or bind a record to an identity.

## Protocol

1. The issuer generates a random salt, commits to the fictional birthdate with Poseidon, and signs the commitment, key ID and expiration with an Ed25519 key. The browser receives the date, salt, and credential.
2. The verifier issues a fresh challenge and UTC cutoff. The browser proves knowledge of a birthdate and salt matching the commitment, with the date at or before the cutoff. The circuit also binds the salt to the challenge. Its public signals are the challenge binding, commitment, cutoff, and challenge, in that order.
3. The verifier checks the issuer signature, credential and challenge expiration, public signals, and Groth16 proof. It atomically consumes the challenge before issuing a short-lived access cookie. The protected endpoint checks that cookie.

Credentials expire after 15 minutes; challenges and access sessions expire after 5 minutes. A successful challenge can be consumed only once, with Netlify Blobs providing the conditional write. Rotating the issuer key pair immediately invalidates outstanding credentials. Rotating the token secret immediately invalidates outstanding challenges and access sessions. Deploy the proving key, wasm, and verification key as a matched set; changing the circuit or setup requires new matched artifacts and invalidates proofs from the old set.

## Validation and limits

`npm test` exercises the UTC cutoff, proof verification, replay and access behavior, and underage rejection. `npm run build` builds the frontend. See [circuits/README.md](circuits/README.md) for circuit inputs, artifact verification, and setup provenance.

The circuit compares bounded YYYYMMDD integers; it does not validate calendar dates or authenticate them. The issuer supplies the demo dates and is trusted to issue correct commitments. The Groth16 setup uses a verified public phase-one file and a fresh project contribution, but its phase two is a single-contributor educational setup rather than a production ceremony. This project is a teaching demonstration, not an identity or production age-verification service.

