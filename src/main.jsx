import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/atkinson-hyperlegible-next/latin-400.css';
import '@fontsource/atkinson-hyperlegible-next/latin-700.css';
import '@fontsource/barlow-semi-condensed/latin-700.css';
import './style.css';

async function request(path, options = {}) {
  const response = await fetch(path, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
  return data;
}

const post = (path, data) => request(path, { method: 'POST', body: JSON.stringify(data) });
const dateLabel = date => `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}`;
const short = value => `${value.slice(0, 13)}…${value.slice(-6)}`;
const sceneNames = ['Get a credential', 'Create a proof', 'Check the proof'];
const profiles = [['adult', 'Eligible adult'], ['underage', 'Underage'], ['boundary', '21st birthday'], ['custom', 'My own date']];

function IssuerIcon() {
  return <svg viewBox="0 0 200 118" aria-hidden="true">
    <rect x="13" y="15" width="174" height="88" rx="6"/>
    <path d="M55 36l7 5 9 1 3 9 7 6-3 9 3 8-7 6-3 8-9 1-7 5-7-5-9-1-3-8-7-6 3-8-3-9 7-6 3-9 9-1z"/>
    <path d="m43 64 8 8 15-17m32-7h72m-72 17h72m-72 17h47"/>
  </svg>;
}

function BrowserIcon() {
  return <svg viewBox="0 0 200 118" aria-hidden="true">
    <rect x="13" y="9" width="174" height="100" rx="7"/>
    <path d="M13 32h174M29 21h6m12 0h6m12 0h6m4 39V49h14m36 11V49h-14M75 82v12h14m36-12v12h-14"/>
    <path d="m92 71 6 6 12-14"/>
  </svg>;
}

function VerifierIcon() {
  return <svg viewBox="0 0 200 118" aria-hidden="true">
    <path d="M40 105V20a8 8 0 0 1 8-8h104a8 8 0 0 1 8 8v85M25 105h150M73 105V43h54v62"/>
    <path d="m86 67 9 9 19-20"/>
  </svg>;
}

const roles = [
  { name: 'Record keeper', technical: 'ISSUER', note: 'Makes a signed ticket', Icon: IssuerIcon },
  { name: 'Your browser', technical: 'PROVER', note: 'Makes the age proof here', Icon: BrowserIcon },
  { name: 'Door checker', technical: 'VERIFIER', note: 'Checks the proof', Icon: VerifierIcon },
];

function RoleCard({ index, lit = false }) {
  const { name, technical, note, Icon } = roles[index];
  return <div className={`role-card ${lit ? 'lit' : ''}`}>
    <span className="overline">{technical}</span>
    <div className="role-icon"><Icon/></div>
    <strong>{name}</strong>
    <span className="role-note">{note}</span>
  </div>;
}

function Graph() {
  return <div className="graph" aria-label="Record keeper, your browser, and door checker">
    <div className="tracks" aria-hidden="true"><i/><i/></div>
    <div className="graph-roles">
      {roles.map(({ name }, index) => <RoleCard key={name} index={index}/>)}
    </div>
  </div>;
}

function FocusGraph({ frame, expanded, onReveal }) {
  if (frame.from === undefined) return <div className="focus-graph computation" data-role={frame.role}>
    <RoleCard index={frame.role} lit/>
    <div className="compute-view">
      <span className="overline">INSIDE {frame.role === 0 ? 'THE RECORD KEEPER' : frame.role === 1 ? 'YOUR BROWSER' : 'THE DOOR CHECKER'}</span>
      <div className="compute-rail">{frame.computation?.map((label, index) => (
        <React.Fragment key={label}>{index > 0 && <span aria-hidden="true">›</span>}<strong>{label}</strong></React.Fragment>
      )) || <strong>{frame.title}</strong>}</div>
    </div>
  </div>;

  const forward = frame.from < frame.role;
  const [left, right] = [frame.from, frame.role].sort();
  return <div className="focus-graph transfer" data-direction={forward ? 'right' : 'left'}>
    <RoleCard index={left} lit={left === frame.role}/>
    <div className="transfer-rail">
      <button type="button" className="transfer-detail" aria-expanded={expanded} aria-controls="packet-values"
        onMouseEnter={onReveal} onFocus={onReveal} onClick={onReveal}>
        <span className="overline">{frame.packet}</span>
        <span className="transfer-arrow" aria-hidden="true"/>
        <span className="transfer-hint">See what moves</span>
      </button>
    </div>
    <RoleCard index={right} lit={right === frame.role}/>
    <div className="packet-route" aria-hidden="true">
      <div className="packet"><i/><span>{frame.packet}</span>{frame.packetValue && <code>{frame.packetValue}</code>}</div>
    </div>
  </div>;
}

function Values({ label, values }) {
  return <section className="value-section">
    <h3>{label}</h3>
    <dl>{values.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
  </section>;
}

function Inspector({ dialog, issued, challenge, proof, showPrivate, onReveal }) {
  return <dialog className="inspector-dialog" ref={dialog} aria-labelledby="inspector-title">
    <header className="inspector-head">
      <h2 id="inspector-title">Protocol values</h2>
      <form method="dialog"><button className="outline">Close</button></form>
    </header>
    <div className="inspector-scroll">
      <p>Public values can go to the verifier. The birthday and salt stay with the issuer and browser.</p>
      {!issued && <p>Get a credential to start seeing values here.</p>}
      {issued && <Values label="Signed credential" values={[
        ['Poseidon commitment', issued.credential.commitment],
        ['Ed25519 signature', issued.credential.signature],
        ['Issuer key ID', issued.credential.keyId],
        ['Expires (UTC)', new Date(issued.credential.expiresAt).toISOString()],
      ]}/>}
      {challenge && <Values label="Verifier challenge" values={[
        ['Challenge number', challenge.challenge],
        ['Latest eligible birthdate (UTC)', dateLabel(challenge.cutoff)],
        ['Expires (UTC)', new Date(challenge.expiresAt).toISOString()],
      ]}/>}
      {proof && <Values label="Groth16 proof and public signals" values={[
        ...['Challenge binding', 'Commitment', 'Cutoff', 'Challenge'].map((label, index) => [label, proof.publicSignals[index]]),
        ['Proof A', JSON.stringify(proof.proof.pi_a)],
        ['Proof B', JSON.stringify(proof.proof.pi_b)],
        ['Proof C', JSON.stringify(proof.proof.pi_c)],
      ]}/>}
      {issued && <div className="witness">
        <label><input type="checkbox" checked={showPrivate} onChange={event => onReveal(event.target.checked)}/> Show private demo values</label>
        {showPrivate && <Values label="Issuer and browser only" values={[
          ['Birthday', dateLabel(issued.birthdate)],
          ['Random salt', issued.salt],
        ]}/>}
      </div>}
    </div>
  </dialog>;
}

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function zoomTransform(from, to) {
  const scale = Math.min(0.78, from.width / to.width);
  const x = from.left + (from.width - to.width * scale) / 2 - to.left;
  const y = from.top + (from.height - to.height * scale) / 2 - to.top;
  return `translate(${x}px,${y}px) scale(${scale})`;
}

function measureParties(lab, frame) {
  const cards = lab.querySelectorAll('.graph-roles .role-card');
  const source = cards[frame.from].getBoundingClientRect();
  const target = cards[frame.role].getBoundingClientRect();
  return new DOMRect(Math.min(source.left, target.left), Math.min(source.top, target.top),
    Math.max(source.right, target.right) - Math.min(source.left, target.left), Math.max(source.height, target.height));
}

function App() {
  const [profile, setProfile] = useState('adult');
  const [customDate, setCustomDate] = useState('');
  const [stage, setStage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [denied, setDenied] = useState(false);
  const [notice, setNotice] = useState('Pick a birthday to begin.');
  const [issued, setIssued] = useState(null);
  const [challenge, setChallenge] = useState(null);
  const [proof, setProof] = useState(null);
  const [showPrivate, setShowPrivate] = useState(false);
  const [scene, setScene] = useState(null);
  const [frames, setFrames] = useState([]);
  const [frameIndex, setFrameIndex] = useState(0);
  const [arrowOpen, setArrowOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const lab = useRef(null);
  const dialog = useRef(null);
  const surface = useRef(null);
  const inspector = useRef(null);
  const worker = useRef(null);
  const controls = useRef([]);
  const today = new Date().toISOString().slice(0, 10);
  const frame = frames[frameIndex];
  const hasNext = frameIndex + 1 < frames.length;
  const finished = !busy && !hasNext;
  const log = event => setFrames(previous => [...previous, event]);

  useEffect(() => () => worker.current?.terminate(), []);

  useLayoutEffect(() => {
    if (!scene) return;
    dialog.current.showModal();
    if (reducedMotion()) return;
    surface.current.animate(
      [{ transform: zoomTransform(scene.from, surface.current.getBoundingClientRect()), opacity: 0.35 },
        { transform: 'none', opacity: 1 }],
      { duration: 560, easing: 'cubic-bezier(.2,.75,.23,1)' },
    );
  }, [scene]);

  function begin(step, start) {
    setFrameIndex(0);
    setArrowOpen(false);
    setFrames([start]);
    setClosing(false);
    setScene({ step, from: measureParties(lab.current, start) });
    setBusy(true);
  }

  function nextFrame() {
    setArrowOpen(false);
    setFrameIndex(index => index + 1);
  }

  async function proceed() {
    if (!finished || closing) return;
    setClosing(true);
    if (!reducedMotion()) {
      await surface.current.animate(
        [{ transform: 'none', opacity: 1 },
          { transform: zoomTransform(scene.from, surface.current.getBoundingClientRect()), opacity: 0.25 }],
        { duration: 430, easing: 'cubic-bezier(.55,.03,.3,1)', fill: 'forwards' },
      ).finished;
    }
    dialog.current.close();
    setScene(null);
    setClosing(false);
    controls.current[stage]?.focus();
  }

  function fail(text, role) {
    log({ title: 'This step stopped', text, role });
    setNotice(text);
  }

  async function reset() {
    setBusy(true);
    setStage(0);
    setDenied(false);
    setIssued(null);
    setChallenge(null);
    setProof(null);
    setShowPrivate(false);
    setNotice('Pick a birthday to begin.');
    try {
      await request('/api/access', { method: 'DELETE' });
    } catch {
      setNotice('The screen reset. Sign-out could not be confirmed.');
    } finally {
      setBusy(false);
    }
  }

  async function issue(event) {
    event.preventDefault();
    const recordName = profiles.find(([value]) => value === profile)[1];
    begin(0, {
      title: 'Ask for a birthday card',
      text: 'Your browser asks the record keeper for a birthday record.',
      from: 1, role: 0, packet: 'Record request',
      values: [['Demo record', recordName]],
      ...(profile === 'custom' && { packetValue: customDate, privateValues: true, values: [['Birthday sent to issuer', customDate]] }),
    });
    try {
      const data = await post('/api/issue', profile === 'custom' ? { profile, birthdate: customDate } : { profile });
      setIssued(data);
      log({
        title: 'Turn the birthday into a fingerprint',
        text: 'Mix the birthday with a random number. That makes a fingerprint someone else cannot look up from a list of birthdays.',
        role: 0, formula: 'Poseidon(birthday, salt) → fingerprint',
        computation: ['Birthday + salt', 'Poseidon', 'Fingerprint'],
        values: [['Birthday', dateLabel(data.birthdate)], ['Random salt', data.salt], ['Fingerprint', data.credential.commitment]],
        privateValues: true, derived: true,
      });
      log({
        title: 'Send the signed ticket back',
        text: 'The record keeper signs the fingerprint. Your browser gets the ticket and keeps the birthday and salt for the next step.',
        from: 0, role: 1, packet: 'Signed ticket + private inputs', packetValue: short(data.credential.commitment),
        formula: 'Ed25519 signs the fingerprint, issuer key ID and expiry',
        values: [['Birthday', dateLabel(data.birthdate)], ['Random salt', data.salt], ['Ticket fingerprint', data.credential.commitment], ['Issuer signature', data.credential.signature]],
      });
      setStage(1);
      setNotice('Your signed ticket is ready. Now make an age proof.');
    } catch (error) {
      fail(error.message, 0);
    } finally {
      setBusy(false);
    }
  }

  async function createProof() {
    begin(1, {
      title: 'Ask for a fresh puzzle',
      text: 'Your browser asks for a fresh number and the latest birthday that passes the age rule.',
      from: 1, role: 2, packet: 'Challenge request',
      values: [['Request', 'A fresh challenge number and the age cutoff. No birthday is sent.']],
    });
    try {
      const current = await post('/api/challenge', {});
      setChallenge(current);
      log({
        title: 'The door checker sends the rule',
        text: 'The number belongs to this attempt. The cutoff is the most recent birthday that can pass.',
        from: 2, role: 1, packet: 'Challenge + cutoff', packetValue: short(current.challenge),
        values: [['Challenge number', current.challenge], ['Latest eligible birthday (UTC)', dateLabel(current.cutoff)]],
      });
      if (issued.birthdate > current.cutoff) {
        log({
          title: 'This birthday is too recent',
          text: 'You can pass starting the day after your 21st birthday. Your browser stops here and sends no proof.',
          role: 1, formula: 'Birthday must be on or before the cutoff',
          computation: ['Birthday', 'Compare dates', 'Stop'],
          values: [['Birthday', dateLabel(issued.birthdate)], ['Latest eligible birthday', dateLabel(current.cutoff)]],
          privateValues: true,
        });
        setDenied(true);
        setNotice('This birthday does not pass. Reset to try another one.');
        return;
      }
      log({
        title: 'Build the proof in your browser',
        text: 'The browser checks that the birthday fits the rule and makes the same fingerprint. It turns those checks into a proof.',
        role: 1, formula: 'Private inputs → Groth16 checks → proof',
        computation: ['Birthday + salt', 'Groth16 checks', 'Proof'],
        values: [['Birthday', dateLabel(issued.birthdate)], ['Random salt', issued.salt], ['Latest eligible birthday', dateLabel(current.cutoff)]],
        privateValues: true,
      });
      const result = await new Promise((resolve, reject) => {
        const currentWorker = new Worker(new URL('./proof.worker.js', import.meta.url), { type: 'module' });
        worker.current = currentWorker;
        currentWorker.onmessage = ({ data }) => data.error ? reject(new Error(data.error)) : resolve(data.result);
        currentWorker.onerror = () => reject(new Error('The proof could not be created. Please try again.'));
        currentWorker.postMessage({
          birthdate: issued.birthdate,
          salt: issued.salt,
          commitment: issued.credential.commitment,
          cutoff: current.cutoff,
          challenge: current.challenge,
        });
      });
      setProof(result);
      log({
        title: 'A proof is ready to send',
        text: 'The proof shows the birthday passes the rule. The birthday and salt are still here in your browser.',
        role: 1, formula: 'Groth16 proof bound to this challenge',
        computation: ['Age check', 'Groth16', 'Proof ready'],
        values: [['Proof point A, first coordinate', short(result.proof.pi_a[0])], ['Challenge binding', short(result.publicSignals[0])]],
      });
      setStage(2);
      setNotice('Your proof is ready. Send it to the door checker.');
    } catch (error) {
      fail(error.message, 1);
    } finally {
      worker.current?.terminate();
      worker.current = null;
      setBusy(false);
    }
  }

  async function verify() {
    begin(2, {
      title: 'Send the proof to the door checker',
      text: 'The checker gets the proof and signed fingerprint. The birthday and random salt stay in your browser.',
      from: 1, role: 2, packet: 'Proof + signed fingerprint', packetValue: short(proof.proof.pi_a[0]),
      values: [['Ticket fingerprint', issued.credential.commitment], ['Proof point A, first coordinate', proof.proof.pi_a[0]], ['Challenge number', challenge.challenge], ['Latest eligible birthday', dateLabel(challenge.cutoff)]],
    });
    try {
      await post('/api/verify', { credential: issued.credential, proof: proof.proof, publicSignals: proof.publicSignals, token: challenge.token });
      log({
        title: 'The checker tests the proof',
        text: 'The ticket is genuine, the proof passes, and this challenge has never been used before. The checker marks it used.',
        role: 2, formula: 'Ed25519 signature + Groth16 proof + one-time challenge',
        computation: ['Proof + ticket', 'Check validity', 'Pass'],
        values: [['Signed fingerprint', short(issued.credential.commitment)], ['Checked challenge', short(challenge.challenge)]],
      });
      const access = await request('/api/access');
      if (!access.granted) throw new Error('Access could not be confirmed. Please try again.');
      log({
        title: 'The door opens',
        text: 'Your age proof worked. The checker let you in without learning your birthday.',
        from: 2, role: 1, packet: 'Access granted',
        values: [['Protected service response', 'Access granted']],
      });
      setStage(3);
      setNotice('Access granted. The verifier checked the proof without learning your birthday.');
    } catch (error) {
      fail(error.message, 2);
    } finally {
      setBusy(false);
    }
  }

  return <main className="shell" id="top">
    <header className="topbar">
      <a className="brand" href="#top">Age Proof<span>.</span></a>
      <span className="overline course">ZERO KNOWLEDGE PROOF</span>
    </header>
    <div className="layout">
      <aside className="controls">
        <div className="intro">
          <h1>Can you prove your age <em>privately?</em></h1>
          <p>Open a door for people over 21 without showing the checker your birthday.</p>
        </div>
        <form className="record" onSubmit={issue}>
          <fieldset disabled={stage !== 0 || busy}>
            <legend>Pick a birthday</legend>
            <div className="record-options">
              {profiles.map(([value, label]) => (
                <label key={value}><input type="radio" name="profile" checked={profile === value} onChange={() => setProfile(value)}/>{value === 'boundary' && today.endsWith('02-29') ? 'Boundary case' : label}</label>
              ))}
            </div>
            {profile === 'custom' && <label className="custom-date">Demo birthday <input type="date" required min="1000-01-01" max={today} value={customDate} onChange={event => setCustomDate(event.target.value)}/></label>}
          </fieldset>
          <div className="actions">
            <button ref={node => { controls.current[0] = node; }} className={stage === 0 ? 'primary' : ''} disabled={stage !== 0 || busy}><span>01</span> Get credential</button>
            <button type="button" ref={node => { controls.current[1] = node; }} className={stage === 1 && !denied ? 'primary' : ''} disabled={stage !== 1 || busy || denied} onClick={createProof}><span>02</span> Create proof</button>
            <button type="button" ref={node => { controls.current[2] = node; }} className={stage === 2 ? 'primary' : ''} disabled={stage !== 2 || busy} onClick={verify}><span>03</span> Verify proof</button>
          </div>
        </form>
        <div className="status" role="status">
          <p>{stage === 3 && <span className="status-check" aria-hidden="true">✓ </span>}{notice}</p>
          {(stage !== 0 || issued || denied) && <button type="button" className="text-button" onClick={reset} disabled={busy}>Reset</button>}
        </div>
      </aside>
      <section className="lab" ref={lab} aria-labelledby="lab-title">
        <header className="lab-head"><h2 id="lab-title">Follow the proof<span>.</span></h2></header>
        <Graph/>
        <div className="lab-note">
          <div><strong>Keep the birthday safe</strong><p>Only the record keeper and your browser see the birthday and salt.</p></div>
          <div><strong>Pass the check</strong><p>The door checker can learn whether you pass the age rule from the proof.</p></div>
        </div>
        <button className="outline" onClick={() => inspector.current.showModal()}>Inspect protocol values</button>
      </section>
    </div>
    <dialog ref={dialog} className="scene-dialog" aria-labelledby="scene-title" data-closing={closing} onCancel={event => { event.preventDefault(); proceed(); }}>
      {scene && frame && <section ref={surface} className="scene-frame">
        <header className="scene-header">
          <div><span className="overline">SCENE {scene.step + 1} OF 3</span><h2 id="scene-title">{sceneNames[scene.step]}</h2></div>
          <button className="outline" onClick={() => inspector.current.showModal()}>Inspect values</button>
        </header>
        <FocusGraph key={`graph-${frame.title}`} frame={frame} expanded={arrowOpen} onReveal={() => setArrowOpen(true)}/>
        <div key={`beat-${frame.title}`} className={frame.derived ? 'scene-beat derived' : 'scene-beat'}>
          <div className="scene-copy"><h3>{frame.title}</h3><p>{frame.text}</p></div>
          {frame.values && (frame.from === undefined || arrowOpen) && <div className="scene-values" id={arrowOpen ? 'packet-values' : undefined}>
            {arrowOpen && <span className="overline private-label">ON THIS ARROW</span>}
            {frame.privateValues && frame.from === undefined && <span className="overline private-label">{frame.role === 0 ? 'PRIVATE INPUTS AT THE ISSUER' : 'PRIVATE INPUTS IN THIS BROWSER'}</span>}
            <dl>{frame.values.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
          </div>}
          {frame.formula && <p className="formula">{frame.formula}</p>}
        </div>
        <footer className="scene-footer">
          <div className="scene-progress" aria-label={`Current scene beat ${frameIndex + 1}`}>
            {frames.map(({ title }, index) => <i className={index <= frameIndex ? 'filled' : ''} key={title}/>)}
          </div>
          <button className="primary" disabled={closing || (!hasNext && !finished)}
            onClick={hasNext ? nextFrame : proceed}>
            {hasNext ? 'Next' : finished ? 'Proceed' : 'Waiting…'}
          </button>
        </footer>
      </section>}
    </dialog>
    <Inspector dialog={inspector} issued={issued} challenge={challenge} proof={proof} showPrivate={showPrivate} onReveal={setShowPrivate}/>
  </main>;
}

createRoot(document.getElementById('root')).render(<App/>);
