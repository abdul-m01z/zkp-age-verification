import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';

async function request(path, options = {}) {
  const response = await fetch(path, { credentials: 'same-origin', ...options, headers: { 'Content-Type': 'application/json', ...options.headers } });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
  return data;
}
const post = (path, body) => request(path, { method: 'POST', body: JSON.stringify(body) });

function IssuerIcon() { return <svg viewBox="0 0 260 160" aria-hidden="true"><rect x="13" y="20" width="234" height="120" rx="11"/><path d="M74 45l8 5 10 1 3 10 7 7-3 10 3 10-7 7-3 10-10 1-8 5-9-5-10-1-3-10-7-7 3-10-3-10 7-7 3-10 10-1z"/><path d="m60 79 9 9 17-19M130 60h96M130 82h96M130 104h62"/></svg>; }
function BrowserIcon() { return <svg viewBox="0 0 260 160" aria-hidden="true"><rect x="12" y="4" width="236" height="152" rx="12"/><path d="M12 36h236"/><circle cx="30" cy="20" r="4" fill="currentColor"/><circle cx="50" cy="20" r="4" fill="currentColor"/><circle cx="70" cy="20" r="4" fill="currentColor"/><path d="M76 75V60h20M184 75V60h-20M76 112v15h20M184 112v15h-20"/><text x="130" y="102" textAnchor="middle" fill="currentColor" stroke="none" fontSize="24" fontWeight="600">OVER 21</text></svg>; }
function VerifierIcon() { return <svg viewBox="0 0 260 160" aria-hidden="true"><rect x="18" y="7" width="224" height="146" rx="11"/><path className="check" d="m47 40 9 9 18-20"/><path d="M98 43h110M48 69h24v22H48zM98 80h110M48 109h24v22H48zM98 120h110"/></svg>; }
const steps = [{ title: 'Issuer', icon: <IssuerIcon />, caption: 'Creates your credential' }, { title: 'Your browser', icon: <BrowserIcon />, caption: 'Creates a private proof' }, { title: 'Verifier', icon: <VerifierIcon />, caption: 'Checks your proof' }];

function App() {
  const [profile, setProfile] = useState('adult');
  const [stage, setStage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('Choose a record, then get a credential to begin.');
  const [error, setError] = useState(false);
  const [issued, setIssued] = useState(null);
  const [proofData, setProofData] = useState(null);
  const worker = useRef(null);
  const generation = useRef(0);
  const feb29 = new Date().getUTCMonth() === 1 && new Date().getUTCDate() === 29;
  useEffect(() => () => worker.current?.terminate(), []);
  function notice(text, isError = false) { setMessage(text); setError(isError); }
  async function reset() {
    generation.current += 1;
    worker.current?.terminate(); worker.current = null;
    setBusy(false); setIssued(null); setProofData(null); setStage(0);
    notice('Choose a record, then get a credential to begin.');
    try { await request('/api/access', { method: 'DELETE' }); } catch { /* No active session is needed to start again. */ }
  }
  async function issue() {
    setBusy(true); notice('Getting a signed credential from the issuer…');
    const run = ++generation.current;
    try { const data = await post('/api/issue', { profile }); if (run === generation.current) { setIssued(data); setStage(1); notice('Credential received. Your birthdate and salt stay in this browser.'); } }
    catch (e) { if (run === generation.current) notice(e.message, true); } finally { if (run === generation.current) setBusy(false); }
  }
  async function createProof() {
    setBusy(true); notice('Requesting a fresh verifier challenge…');
    const run = ++generation.current;
    try {
      const challenge = await post('/api/challenge', {});
      if (run !== generation.current) return;
      if (issued.birthdate > challenge.cutoff) {
        notice('This record does not meet the over 21 policy. Eligibility starts the day after the 21st birthday (UTC). Reset to try another record.', true);
        setBusy(false); return;
      }
      notice('Creating your proof in this browser. This may take a moment…');
      const w = new Worker(new URL('./proof.worker.js', import.meta.url), { type: 'module' }); worker.current = w;
      w.onmessage = ({ data }) => {
        w.terminate(); worker.current = null;
        if (run !== generation.current) return;
        setBusy(false);
        if (data.error) return notice(data.error, true);
        setProofData({ ...data.result, token: challenge.token }); setStage(2);
        notice('Proof ready. Send it with your signed commitment to the verifier.');
      };
      w.onerror = () => { w.terminate(); worker.current = null; if (run === generation.current) { setBusy(false); notice('The proof could not be created. Please reset and try again.', true); } };
      w.postMessage({ birthdate: issued.birthdate, salt: issued.salt, commitment: issued.credential.commitment, cutoff: challenge.cutoff, challenge: challenge.challenge });
    } catch (e) { if (run === generation.current) { setBusy(false); notice(e.message, true); } }
  }
  async function verify() {
    setBusy(true); notice('Sending the proof for verification…');
    const run = ++generation.current;
    try {
      await post('/api/verify', { credential: issued.credential, proof: proofData.proof, publicSignals: proofData.publicSignals, token: proofData.token });
      if (run !== generation.current) return;
      const access = await request('/api/access');
      if (run !== generation.current) return;
      if (!access.granted) throw new Error('Access could not be confirmed. Please try again.');
      setStage(3); setIssued(null); setProofData(null); notice('Access granted. The protected service confirmed your proof.');
    } catch (e) { if (run === generation.current) notice(e.message, true); } finally { if (run === generation.current) setBusy(false); }
  }
  return <main className="shell">
    <header className="topbar"><a className="brand" href="#top">Age Proof<span>.</span></a><a className="how-link" href="#how-it-works">How it works <span aria-hidden="true">↗</span></a></header>
    <section className="intro" id="top"><div className="eyebrow"><span className="dot"/> A PRIVATE AGE CHECK <span className="eyebrow-line"/> PROTOCOL 01</div><h1>Prove your age <em>privately.</em></h1><p>Show you are over 21 without revealing your birthdate to the verifier.</p></section>
    <section className="diagram" aria-label="How your proof travels">
      {steps.map((step, i) => <React.Fragment key={step.title}><article className={'node ' + ((stage === i || (stage === 3 && i === 2)) ? 'active' : '')}><div className="node-top"><span>0{i + 1} / {['ISSUE', 'PROVE', 'VERIFY'][i]}</span><span className="node-dot"/></div><h2>{step.title}</h2><div className="icon">{step.icon}</div><p>{step.caption}</p></article>{i < 2 && <div className="connector"><div className="arrow" aria-hidden="true"/><span>{i === 0 ? <>Signed<br/>credential</> : <>Proof + signed<br/>commitment</>}</span></div>}</React.Fragment>)}
    </section>
    <section className="workbench" aria-labelledby="choose-title"><div className="bench-heading"><span className="small-label">TRY THE PROTOCOL</span><h2 id="choose-title">Choose a<br/>fictional record<span>.</span></h2><p>See each step in action.</p></div><fieldset disabled={stage !== 0 || busy}><legend className="sr-only">Fictional record</legend>{[['adult', 'Eligible adult'], ['underage', 'Underage'], ['boundary', feb29 ? 'Boundary case' : '21st birthday']].map(([value, label]) => <label className="radio" key={value}><input type="radio" name="profile" value={value} checked={profile === value} onChange={() => setProfile(value)}/><span className="radio-mark"/><span>{label}</span></label>)}</fieldset><div className="actions"><button className={stage === 0 ? 'primary' : ''} disabled={stage !== 0 || busy} onClick={issue}><span>Get credential</span><span aria-hidden="true">↗</span></button><button className={stage === 1 ? 'primary' : ''} disabled={stage !== 1 || busy} onClick={createProof}><span>Create proof</span><span aria-hidden="true">↗</span></button><button className={stage === 2 ? 'primary' : ''} disabled={stage !== 2 || busy} onClick={verify}><span>Verify proof</span><span aria-hidden="true">↗</span></button></div></section>
    <div className={'status ' + (error ? 'error' : '')} role="status" aria-live="polite"><div><span className="status-indicator"/>{message}</div>{(stage > 0 || error || busy) && <button className="reset" disabled={busy && stage === 2} onClick={reset}>Reset <span aria-hidden="true">↺</span></button>}</div>
    <details id="how-it-works"><summary>How it works <span aria-hidden="true">+</span></summary><div className="details-grid"><div><strong>01 / Issuer</strong><p>The issuer creates a signed commitment to the fictional birthdate and a random salt. It sends the credential, birthdate and salt to your browser.</p></div><div><strong>02 / Your browser</strong><p>Your browser uses those private values and the verifier’s challenge to create a proof. Eligibility starts the day after the 21st birthday (UTC).</p></div><div><strong>03 / Verifier</strong><p>The verifier receives the proof and signed commitment, but never the birthdate or salt. If the proof passes, the protected service grants access.</p></div></div></details>
    <footer><span>Birthdate stays with the issuer and your browser.</span><span>AGE PROOF / PRIVATE BY DESIGN</span></footer>
  </main>;
}

createRoot(document.getElementById('root')).render(<App/>);
