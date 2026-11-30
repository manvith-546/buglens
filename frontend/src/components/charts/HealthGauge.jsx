import { useCountUp } from '../../hooks/useCountUp';

/*
 * The project health instrument, drawn like an avionics dial:
 *  - green / amber / red bands show the grade zones
 *  - the needle reads the current quality score
 *  - the magenta "bug" marks the target, the same way autopilot targets are marked in a cockpit
 */
const START = 200; // degrees (math orientation) for a score of 0
const SWEEP = 220; // degrees covered from 0 to 100

const angleFor = (v) => START - (SWEEP * Math.max(0, Math.min(100, v))) / 100;

function polar(cx, cy, r, deg) {
  const a = (deg * Math.PI) / 180;
  return [cx + r * Math.cos(a), cy - r * Math.sin(a)];
}

function arcPath(cx, cy, r, from, to) {
  const a0 = angleFor(from);
  const a1 = angleFor(to);
  const [x0, y0] = polar(cx, cy, r, a0);
  const [x1, y1] = polar(cx, cy, r, a1);
  const large = Math.abs(a0 - a1) > 180 ? 1 : 0;
  return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}

const tone = (v) => (v >= 80 ? 'var(--ok)' : v >= 60 ? 'var(--caution)' : 'var(--warn)');

export default function HealthGauge({ score, grade, target = 80, width = 300, label = 'Quality score' }) {
  // Needle, lit arc and readout all sweep up together from zero.
  const shown = useCountUp(score ?? 0, 1200);

  const cx = 150;
  const cy = 150;
  const r = 112;
  const hasScore = score !== null && score !== undefined;
  const rotation = -110 + (SWEEP * (hasScore ? shown : 0)) / 100;

  const ticks = [];
  for (let v = 0; v <= 100; v += 5) {
    const major = v % 20 === 0;
    const [x0, y0] = polar(cx, cy, r - 2, angleFor(v));
    const [x1, y1] = polar(cx, cy, r - (major ? 16 : 9), angleFor(v));
    ticks.push(
      <line key={v} x1={x0} y1={y0} x2={x1} y2={y1} stroke={major ? 'var(--ink-2)' : 'var(--line-strong)'} strokeWidth={major ? 2 : 1.4} strokeLinecap="round" />,
    );
    if (major) {
      const [tx, ty] = polar(cx, cy, r - 31, angleFor(v));
      ticks.push(
        <text key={`t${v}`} x={tx} y={ty + 4} textAnchor="middle" fontSize="12" fill="var(--ink-3)" fontFamily="var(--font-readout)">
          {v}
        </text>,
      );
    }
  }

  // Magenta target bug: a notched marker sitting on the outer edge of the dial.
  const ta = angleFor(target);
  const [bx, by] = polar(cx, cy, r + 10, ta);
  const bugRotation = 90 - ta;

  return (
    <svg
      width={width}
      viewBox="0 0 300 232"
      role="img"
      aria-label={hasScore ? `${label}: ${Math.round(score)} out of 100, grade ${grade}` : `${label}: not analyzed yet`}
      style={{ maxWidth: '100%', height: 'auto', overflow: 'visible' }}
    >
      <path d={arcPath(cx, cy, r + 4, 0, 100)} fill="none" stroke="var(--line)" strokeWidth="1" />
      <path d={arcPath(cx, cy, r + 1, 0, 60)} fill="none" stroke="var(--warn)" strokeWidth="4" opacity={hasScore ? 0.28 : 0.85} />
      <path d={arcPath(cx, cy, r + 1, 60.6, 80)} fill="none" stroke="var(--caution)" strokeWidth="4" opacity={hasScore ? 0.28 : 0.85} />
      <path d={arcPath(cx, cy, r + 1, 80.6, 100)} fill="none" stroke="var(--ok)" strokeWidth="4" opacity={hasScore ? 0.28 : 0.85} />
      {hasScore && shown > 0.5 && (
        <>
          <path d={arcPath(cx, cy, r + 1, 0, Math.min(shown, 60))} fill="none" stroke="var(--warn)" strokeWidth="5" strokeLinecap="round" />
          {shown > 60.6 && <path d={arcPath(cx, cy, r + 1, 60.6, Math.min(shown, 80))} fill="none" stroke="var(--caution)" strokeWidth="5" strokeLinecap="round" />}
          {shown > 80.6 && <path d={arcPath(cx, cy, r + 1, 80.6, shown)} fill="none" stroke="var(--ok)" strokeWidth="5" strokeLinecap="round" />}
        </>
      )}
      {ticks}

      <g transform={`translate(${bx.toFixed(2)} ${by.toFixed(2)}) rotate(${bugRotation.toFixed(2)})`}>
        <path d="M -8 -7 L 8 -7 L 8 3 L 3 3 L 0 7 L -3 3 L -8 3 Z" fill="var(--ap)" />
      </g>

      {hasScore && (
        <g
          style={{
            transform: `rotate(${rotation}deg)`,
            transformOrigin: `${cx}px ${cy}px`,
            transformBox: 'view-box',
          }}
        >
          <path d={`M ${cx - 3.2} ${cy} L ${cx} ${cy - r + 22} L ${cx + 3.2} ${cy} Z`} fill={tone(score)} />
        </g>
      )}
      <circle cx={cx} cy={cy} r="9" fill="var(--raised)" stroke="var(--line-strong)" />
      <circle cx={cx} cy={cy} r="3" fill={hasScore ? tone(score) : 'var(--ink-3)'} />

      <text x={cx} y={cy + 54} textAnchor="middle" fontFamily="var(--font-readout)" fontWeight="600" fontSize="46" fill="var(--ink)">
        {hasScore ? Math.round(shown) : '—'}
      </text>
      <text x={cx} y={cy + 76} textAnchor="middle" fontSize="12.5" fill="var(--ink-2)" fontFamily="var(--font-ui)">
        {hasScore ? 'out of 100' : 'Not analyzed yet'}
      </text>
    </svg>
  );
}
