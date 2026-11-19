import { groth16 } from 'snarkjs';

self.onmessage = async ({ data }) => {
  try {
    const result = await groth16.fullProve(data, '/zk/age.wasm', '/zk/age.zkey');
    self.postMessage({ result });
  } catch {
    self.postMessage({ error: 'The proof could not be created. Please reset and try again.' });
  }
};
