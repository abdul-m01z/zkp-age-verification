pragma circom 2.1.9;

include "circomlib/circuits/poseidon.circom";
include "circomlib/circuits/bitify.circom";
include "circomlib/circuits/comparators.circom";

template AgeProof() {
    signal input birthdate;
    signal input salt;
    signal input commitment;
    signal input cutoff;
    signal input challenge;
    signal output challengeBinding;

    component dateBits = Num2Bits(32);
    dateBits.in <== birthdate;
    component cutoffBits = Num2Bits(32);
    cutoffBits.in <== cutoff;
    component eligible = LessEqThan(32);
    eligible.in[0] <== birthdate;
    eligible.in[1] <== cutoff;
    eligible.out === 1;
    component committed = Poseidon(2);
    committed.inputs[0] <== birthdate;
    committed.inputs[1] <== salt;
    committed.out === commitment;
    component binding = Poseidon(2);
    binding.inputs[0] <== salt;
    binding.inputs[1] <== challenge;
    challengeBinding <== binding.out;
}

component main {public [commitment, cutoff, challenge]} = AgeProof();
