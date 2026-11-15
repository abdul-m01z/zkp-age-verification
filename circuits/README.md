# Age proof circuit

The public signals are ordered `challengeBinding`, `commitment`, `cutoff`, `challenge`. The private inputs are `birthdate` and `salt`. Dates are unsigned 32-bit integers encoded as YYYYMMDD. The circuit checks the integer comparison and commitment; it does not establish that a date is a real calendar date or that an identity provider authenticated it. The application must compute the cutoff and validate enrollment data. Salt must be sampled uniformly from the BN254 scalar field using cryptographic randomness; challenges must be fresh and checked by the server.

The deployed artifacts were built with Circom 2.1.9, circomlib 2.0.5 and snarkjs 0.7.5. The public phase-one file is [Hermez Powers of Tau, power 12](https://circom.info/powersOfTau28_hez_final_12.ptau), whose BLAKE2b-512 digest is published in the [snarkjs README](https://github.com/iden3/snarkjs#7-prepare-phase-2):

`ded2694169b7b08e898f736d5de95af87c3f1a64594013351b1a796dbee393bd825f88f9468c84505ddd11eb0b1465ac9b43b9064aa8ec97f2b73e04758b8a4a`

A fresh random project-specific phase-two contribution was made. This is an educational single-contributor setup, not a production multi-party ceremony. Keep the wasm, zkey and verification key together; a new contribution changes the latter two. Do not commit temporary ceremony inputs or entropy.

To verify the checked-in key against the circuit, download and hash-check the phase-one file above, install the pinned tools outside the project, then run from the repository root (replace paths to the Circom binary, npm prefix and ptau as appropriate):

```sh
circom circuits/age.circom -l "$TOOLS/node_modules" --r1cs --wasm -o "$BUILD"
"$TOOLS/node_modules/.bin/snarkjs" zkey verify "$BUILD/age.r1cs" "$PTAU" public/zk/age.zkey
"$TOOLS/node_modules/.bin/snarkjs" zkey export verificationkey public/zk/age.zkey "$BUILD/verification-key.json"
cmp "$BUILD/verification-key.json" server/age-verification-key.json
cmp "$BUILD/age_js/age.wasm" public/zk/age.wasm
```

For a new setup, run `snarkjs groth16 setup` on the compiled R1CS and verified phase-one file, then `snarkjs zkey contribute` with freshly generated secret randomness. Verify the resulting zkey, export its verification key, and deploy both keys and the wasm as a matched set.
