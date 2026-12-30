import type { ReactNode } from 'react';

/** The frame every approach plays in: facts on top, the picture, then controls below it or beside it. */
export function Shell({ top, stage, dock, float, children }: { top: ReactNode; stage: ReactNode; dock: ReactNode; float?: ReactNode; children?: ReactNode }) {
  return (
    <div className="corpses-shell">
      <div className="corpses-top">{top}</div>
      <div className="corpses-stage">{stage}{float}</div>
      <div className="corpses-dock">{dock}</div>
      {children}
    </div>
  );
}

export function Card({ title, children, action, onClose, more }: { title: string; children: ReactNode; action: string; onClose(): void; more?: ReactNode }) {
  return (
    <div className="corpses-veil">
      <div className="corpses-card" role="dialog" aria-label={title}>
        <h2>{title}</h2>
        <div className="corpses-body">{children}</div>
        <div className="corpses-row corpses-actions">
          {more}
          <button type="button" onClick={onClose}>{action}</button>
        </div>
      </div>
    </div>
  );
}

export function Bar({ name, value, max, text, color, ghost }: { name: string; value: number; max: number; text: string; color: string; ghost?: number }) {
  const pct = (n: number) => `${Math.max(0, Math.min(100, (n / max) * 100))}%`;
  return (
    <div className="corpses-bar">
      <span>{name}</span>
      <i>
        {ghost !== undefined && <u style={{ width: pct(ghost), background: color, opacity: 0.35 }} />}
        <u style={{ width: pct(value), background: color }} />
      </i>
      <b>{text}</b>
    </div>
  );
}
