import { useRef, useState } from 'react';
import { Creatures } from './Creatures';
import { SheetsScreen } from './SheetsScreen';
import { TabsScreen } from './TabsScreen';
import './feel.css';

const WAYS = [
  { id: 'creatures', name: 'Creatures' },
  { id: 'a', name: 'A: Sheets' },
  { id: 'b', name: 'B: Tabs' },
] as const;
type Way = (typeof WAYS)[number]['id'];

export default function Feel() {
  const [way, setWay] = useState<Way>('creatures');
  const [run, setRun] = useState(() => Math.floor(Math.random() * 9000));
  const taps = useRef<HTMLElement>(null);
  const count = useRef(0);
  const zero = () => {
    count.current = 0;
  };
  return (
    <div className="feel">
      <header className="feel-top">
        <nav>
          {WAYS.map((w) => (
            <button type="button" key={w.id} aria-pressed={w.id === way} onClick={() => {
              zero();
              setWay(w.id);
            }}>
              {w.name}
            </button>
          ))}
        </nav>
        {way !== 'creatures' && (
          <span className="feel-taps">
            Taps
            <b ref={taps} key={`${way}${run}`}>
              0
            </b>
          </span>
        )}
        <button type="button" onClick={() => {
          zero();
          setRun(run + 1);
        }}>
          Restart
        </button>
      </header>
      {/* Counts taps outside fights, to compare A and B on the same jobs. */}
      <div className="feel-body" key={`${way}${run}`} onPointerUpCapture={(e) => {
        if ((e.target as HTMLElement).closest('.feel-hud, .feel-fight > canvas')) return;
        count.current++;
        if (taps.current) taps.current.textContent = `${count.current}`;
      }}>
        {way === 'creatures' && <Creatures />}
        {way === 'a' && <SheetsScreen seed={run} />}
        {way === 'b' && <TabsScreen seed={run} />}
      </div>
    </div>
  );
}
