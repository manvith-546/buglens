import { langColor } from '../../lib/languages';
import { SEVERITIES, SEVERITY_COLOR } from '../../lib/format';

/** One stacked bar for a language mix, with an optional legend. */
export function LanguageBar({ languages = [], legend = true, height = 8 }) {
  const total = languages.reduce((s, l) => s + (l.lines ?? l.loc ?? 0), 0) || 1;
  const items = languages.map((l) => ({ name: l.name, value: l.lines ?? l.loc ?? 0 })).filter((l) => l.value > 0);
  return (
    <div>
      <div style={{ display: 'flex', gap: 2, height, borderRadius: height / 2, overflow: 'hidden', background: 'var(--raised)' }}>
        {items.map((l) => (
          <span key={l.name} title={`${l.name} ${((l.value / total) * 100).toFixed(1)}%`} style={{ width: `${(l.value / total) * 100}%`, background: langColor(l.name) }} />
        ))}
      </div>
      {legend && items.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 16px', marginTop: 10, fontSize: 'var(--text-sm)' }}>
          {items.map((l) => (
            <span key={l.name} style={{ display: 'inline-flex', alignItems: 'center', gap: 7, color: 'var(--ink-2)' }}>
              <span className="dot" style={{ background: langColor(l.name) }} />
              <span style={{ color: 'var(--ink)' }}>{l.name}</span>
              <span className="readout">{((l.value / total) * 100).toFixed(1)}%</span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/** Horizontal bars, one per severity, scaled to the largest count. */
export function SeverityBars({ counts = {}, onSelect }) {
  const max = Math.max(1, ...SEVERITIES.map((s) => counts[s] || 0));
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      {SEVERITIES.map((s) => {
        const n = counts[s] || 0;
        const Row = onSelect ? 'button' : 'div';
        return (
          <Row
            key={s}
            onClick={onSelect ? () => onSelect(s) : undefined}
            style={{
              display: 'grid', gridTemplateColumns: '72px minmax(0,1fr) 36px', alignItems: 'center', gap: 12,
              padding: 0, border: 0, background: 'none', color: 'inherit', textAlign: 'left',
            }}
          >
            <span style={{ fontSize: 'var(--text-sm)', color: 'var(--ink-2)', textTransform: 'capitalize' }}>{s}</span>
            <span style={{ height: 8, borderRadius: 4, background: 'var(--raised)', overflow: 'hidden' }}>
              <span style={{ display: 'block', height: '100%', width: `${(n / max) * 100}%`, minWidth: n ? 4 : 0, background: SEVERITY_COLOR[s], borderRadius: 4 }} />
            </span>
            <span className="readout" style={{ textAlign: 'right', fontSize: 17, fontWeight: 600 }}>{n}</span>
          </Row>
        );
      })}
    </div>
  );
}

/** Small multiple of weekly commit counts (oldest to newest). */
export function WeeklyBars({ values = [], height = 32, width = 180, color = 'var(--nav)', fluid = false }) {
  const max = Math.max(1, ...values);
  const n = values.length || 1;
  const gap = 3;
  const bw = (width - gap * (n - 1)) / n;
  const total = values.reduce((a, b) => a + b, 0);
  return (
    <svg
      width={fluid ? '100%' : width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      role="img"
      aria-label={`${total} commits in the last ${n} weeks`}
      style={{ display: 'block' }}
    >
      {values.map((v, i) => {
        const h = v ? Math.max(3, (v / max) * height) : 2;
        return (
          <rect key={i} x={i * (bw + gap)} y={height - h} width={bw} height={h} rx="1.5" fill={v ? color : 'var(--line)'} opacity={v ? 0.55 + 0.45 * (i / n) : 1}>
            <title>{`${v} commit${v === 1 ? '' : 's'}, ${n - i - 1 === 0 ? 'this week' : `${n - i - 1} week${n - i - 1 === 1 ? '' : 's'} ago`}`}</title>
          </rect>
        );
      })}
    </svg>
  );
}

/** Line of quality scores over analysis runs. */
export function ScoreTrend({ points = [], width = 260, height = 64 }) {
  if (points.length < 2) {
    return <p className="faint" style={{ fontSize: 'var(--text-sm)' }}>Run the analysis again after changes to see the trend.</p>;
  }
  const pad = 6;
  const xs = points.map((_, i) => pad + (i * (width - pad * 2)) / (points.length - 1));
  const vals = points.map((p) => p.qualityScore);
  const lo = Math.max(0, Math.min(...vals) - 8);
  const hi = Math.min(100, Math.max(...vals) + 8);
  const ys = vals.map((v) => height - pad - ((v - lo) / (hi - lo || 1)) * (height - pad * 2));
  const d = xs.map((x, i) => `${i ? 'L' : 'M'} ${x.toFixed(1)} ${ys[i].toFixed(1)}`).join(' ');
  const delta = vals.at(-1) - vals[0];
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
      <svg width={width} height={height} role="img" aria-label={`Score moved from ${vals[0]} to ${vals.at(-1)}`} style={{ flex: 'none', maxWidth: '100%' }}>
        <path d={d} fill="none" stroke="var(--nav)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {xs.map((x, i) => (
          <circle key={i} cx={x} cy={ys[i]} r={i === xs.length - 1 ? 4 : 2.5} fill={i === xs.length - 1 ? 'var(--nav)' : 'var(--surface)'} stroke="var(--nav)" strokeWidth="1.5">
            <title>{`${vals[i]} on ${new Date(points[i].createdAt).toLocaleDateString()}`}</title>
          </circle>
        ))}
      </svg>
      <div>
        <div className="readout" style={{ fontSize: 24, fontWeight: 600, color: delta >= 0 ? 'var(--ok)' : 'var(--warn)' }}>
          {delta >= 0 ? '+' : ''}
          {delta.toFixed(1)}
        </div>
        <div className="faint" style={{ fontSize: 'var(--text-xs)' }}>over {points.length} runs</div>
      </div>
    </div>
  );
}

/** Labelled 0–100 meter used for review categories. */
export function Meter({ label, score, note }) {
  const color = score >= 80 ? 'var(--ok)' : score >= 60 ? 'var(--caution)' : 'var(--warn)';
  return (
    <div className="meter">
      <div className="meter__top">
        <span>{label}</span>
        <b>{score}</b>
      </div>
      <div className="meter__track">
        <div className="meter__fill" style={{ width: `${score}%`, background: color }} />
      </div>
      {note && <div className="meter__note">{note}</div>}
    </div>
  );
}
