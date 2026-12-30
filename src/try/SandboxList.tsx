import { sandboxes } from './sandboxes';

/** Links to every sandbox. Each opens full screen at ?try=name. */
export function SandboxList() {
  return (
    <ul className="try-list">
      {sandboxes.map((s) => (
        <li key={s.name}>
          <a href={`?try=${s.name}`}>{s.title}</a>
          {s.line && <span>{s.line}</span>}
        </li>
      ))}
    </ul>
  );
}
