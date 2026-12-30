import { useBranding } from '../lib/branding';

const RIDGE = '4,140 30,116 44,120 70,90 82,96 104,58 112,62 126,18 142,46 150,42 166,66 176,62 204,98 214,94 236,140';
const ROCK = [
  '126,18 142,46 150,42 166,66 158,74 166,96 152,110 160,140 124,140 136,116 128,96 140,76 132,58',
  '176,62 204,98 214,94 236,140 200,140 206,122 196,104 186,96',
  '104,58 112,62 106,76 112,94 100,110 104,140 90,140 94,112 90,96 98,78',
  '70,90 82,96 76,108 82,124 72,140 58,140 66,122 62,108',
  '30,116 44,120 38,130 42,140 26,140',
];
const SNOW = '126,18 132,58 122,44 116,60 112,62';
const TRAIL = 'M104 140 L120 127 L98 115 L118 101 L101 89 L120 75 L106 63 L123 49 L112 38 L126 24';
const RING = 'M100 27 C97 12 147 5 152 18 C157 31 110 38 101 29 C95 21 117 8 141 10';
const ARROWS = ['M34 46 C48 28 70 20 90 22 M80 14 L91 22 L81 29', 'M206 58 C202 40 186 30 166 30 M173 22 L164 30 L174 36'];

export function SummitLoader({ status }: { status: string }) {
  const { brandName } = useBranding();
  return (
    <div role="status" className="thieves summit-loader">
      <svg viewBox="0 0 240 148" aria-hidden className="summit-loader__art">
        <polygon points={RIDGE} className="summit-loader__edge" />
        <polygon points={RIDGE} className="summit-loader__paper" />
        <g className="summit-loader__rock">
          {ROCK.map(points => (
            <polygon key={points} points={points} />
          ))}
        </g>
        <polygon points={SNOW} className="summit-loader__snow" />
        <path d={TRAIL} pathLength={1} className="summit-loader__trail" />
        <path d={RING} pathLength={1} className="summit-loader__ring" />
        {ARROWS.map(d => (
          <path key={d} d={d} pathLength={1} className="summit-loader__ring summit-loader__arrow" />
        ))}
        <circle cx={126} cy={22} r={4.5} className="summit-loader__summit" />
      </svg>
      <div className="summit-loader__caption">
        <p className="summit-loader__title thieves-display">
          {brandName}
          <span className="summit-loader__dot">.</span>
        </p>
        <p className="thieves-kicker summit-loader__status">
          {status}
          <span aria-hidden className="summit-loader__ellipsis">
            <span>.</span>
            <span>.</span>
            <span>.</span>
          </span>
        </p>
      </div>
    </div>
  );
}
