import { formatDayShort, inr, num } from './format';

export interface Change {
  dir: 'up' | 'down' | 'flat';
  text: string;
}

export function changeVsPrevious(current: number, previous: number): Change {
  if (previous <= 0) {
    return current > 0 ? { dir: 'up', text: 'New' } : { dir: 'flat', text: '0%' };
  }
  const raw = ((current - previous) / previous) * 100;
  const rounded = Math.abs(raw) >= 10 ? Math.round(raw) : Math.round(raw * 10) / 10;
  const dir: Change['dir'] = rounded > 0 ? 'up' : rounded < 0 ? 'down' : 'flat';
  const sign = rounded > 0 ? '+' : '';
  return { dir, text: `${sign}${rounded}%` };
}

function niceMax(value: number): number {
  if (value <= 4) return 4;
  const power = Math.pow(10, Math.floor(Math.log10(value)));
  const scaled = value / power;
  const nice = scaled <= 1 ? 1 : scaled <= 2 ? 2 : scaled <= 5 ? 5 : 10;
  return nice * power;
}

function shortValue(value: number, money: boolean): string {
  if (!money) return num(value);
  if (value >= 10000000) return `₹${(value / 10000000).toFixed(1)}Cr`;
  if (value >= 100000) return `₹${(value / 100000).toFixed(1)}L`;
  if (value >= 1000) return `₹${(value / 1000).toFixed(value >= 10000 ? 0 : 1)}k`;
  return `₹${num(value)}`;
}

export interface TrendPoint {
  date: string;
  value: number;
}

// Simple responsive SVG line graph with an area fill. It shows the daily rise and fall.
export function TrendChart({
  chartId,
  points,
  color,
  money = false,
}: {
  chartId: string;
  points: TrendPoint[];
  color: string;
  money?: boolean;
}) {
  if (points.length === 0) return <div className="chart-empty">No data yet.</div>;

  const width = 620;
  const height = 210;
  const padL = 54;
  const padR = 14;
  const padT = 16;
  const padB = 30;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;
  const max = niceMax(Math.max(...points.map((point) => point.value), 0));
  const n = points.length;
  const x = (index: number) => padL + (n <= 1 ? innerW / 2 : (index / (n - 1)) * innerW);
  const y = (value: number) => padT + innerH - (Math.max(0, value) / max) * innerH;

  const line = points
    .map((point, index) => `${index === 0 ? 'M' : 'L'}${x(index).toFixed(1)},${y(point.value).toFixed(1)}`)
    .join(' ');
  const area = `${line} L${x(n - 1).toFixed(1)},${padT + innerH} L${x(0).toFixed(1)},${padT + innerH} Z`;
  const ticks = [0, max / 2, max];
  const labelIndexes =
    n <= 1
      ? [0]
      : Array.from(
          new Set([0, Math.round((n - 1) / 4), Math.round((n - 1) / 2), Math.round(((n - 1) * 3) / 4), n - 1]),
        );
  const gradientId = `trend-${chartId}`;

  return (
    <svg className="trend" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${chartId} graph`}>
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.28" />
          <stop offset="100%" stopColor={color} stopOpacity="0.02" />
        </linearGradient>
      </defs>
      {ticks.map((tick) => (
        <g key={tick}>
          <line
            x1={padL}
            x2={width - padR}
            y1={y(tick)}
            y2={y(tick)}
            stroke="#eee4d8"
            strokeWidth="1"
            strokeDasharray={tick === 0 ? undefined : '3 4'}
          />
          <text x={padL - 8} y={y(tick) + 4} textAnchor="end" className="trend-tick">
            {shortValue(tick, money)}
          </text>
        </g>
      ))}
      <path className="trend-area" d={area} fill={`url(#${gradientId})`} />
      <path
        className="trend-line"
        d={line}
        fill="none"
        stroke={color}
        strokeWidth="2.5"
        strokeLinejoin="round"
        strokeLinecap="round"
        pathLength={1}
      />
      {points.map((point, index) => (
        <circle
          key={`${point.date}-${index}`}
          cx={x(index)}
          cy={y(point.value)}
          r={n > 20 ? 2 : 3}
          fill="#fff"
          stroke={color}
          strokeWidth="2"
        >
          <title>{`${formatDayShort(point.date)}: ${money ? inr(point.value) : num(point.value)}`}</title>
        </circle>
      ))}
      {labelIndexes.map((index) => (
        <text
          key={index}
          x={x(index)}
          y={height - 8}
          textAnchor={index === 0 ? 'start' : index === n - 1 ? 'end' : 'middle'}
          className="trend-label"
        >
          {formatDayShort(points[index].date)}
        </text>
      ))}
    </svg>
  );
}
