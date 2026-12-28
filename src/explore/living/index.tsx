import { useState } from 'react';
import { Climb } from './Climb';
import { Inside } from './Inside';
import { setSound, soundOn } from './sound';
import './living.css';

type Way = 'a' | 'b';

export default function Living() {
  const [way, setWay] = useState<Way>(() => (new URLSearchParams(window.location.search).get('way') === 'b' ? 'b' : 'a'));
  const [run, setRun] = useState(0);
  const [sound, setOn] = useState(soundOn);
  const pick = (w: Way) => {
    setWay(w);
    setRun(run + 1);
  };
  return (
    <main className="living">
      <header className="living-top">
        <div className="living-seg" role="group" aria-label="Way in">
          <button type="button" aria-pressed={way === 'a'} onClick={() => pick('a')}>
            A: Inside
          </button>
          <button type="button" aria-pressed={way === 'b'} onClick={() => pick('b')}>
            B: Climb it
          </button>
        </div>
        <div className="living-tools">
          <button
            type="button"
            aria-pressed={sound}
            aria-label={sound ? 'Sound is on' : 'Sound is off'}
            onClick={() => {
              setSound(!sound);
              setOn(!sound);
            }}
          >
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor" />
              {sound ? <path d="M15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" /> : <path d="M16 9.5l5 5M21 9.5l-5 5" />}
            </svg>
          </button>
          <button type="button" onClick={() => setRun(run + 1)}>
            Restart
          </button>
        </div>
      </header>
      {way === 'a' ? <Inside key={run} /> : <Climb key={run} />}
    </main>
  );
}
