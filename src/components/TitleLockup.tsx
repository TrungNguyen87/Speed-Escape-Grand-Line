const INK = '#2b1d16';
const FONT = "'Lilita One', 'Trebuchet MS', system-ui, sans-serif";

/** Outlined lettering with a hard drop, as on a painted ship's board. */
function Word({ y, size, fill, children, spacing = 1 }: { y: number; size: number; fill: string; children: string; spacing?: number }) {
  const shared = { x: 280, textAnchor: 'middle' as const, fontFamily: FONT, fontSize: size, letterSpacing: spacing };
  return (
    <>
      <text {...shared} y={y + 7} fill={INK} stroke={INK} strokeWidth={13} strokeLinejoin="round">
        {children}
      </text>
      <text {...shared} y={y} fill={fill} stroke={INK} strokeWidth={12} strokeLinejoin="round" paintOrder="stroke">
        {children}
      </text>
    </>
  );
}

export function TitleLockup() {
  return (
    <svg viewBox="0 0 560 238" className="w-full max-w-[460px] h-auto select-none" role="img" aria-label="+1 Speed Escape: Grand Line">
      <defs>
        <linearGradient id="glSun" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fff3a8" />
          <stop offset="48%" stopColor="#ffc233" />
          <stop offset="52%" stopColor="#ffae1f" />
          <stop offset="100%" stopColor="#f07b12" />
        </linearGradient>
      </defs>

      {/* straw hat crest */}
      <g transform="translate(280, 40) rotate(-7)" stroke={INK} strokeWidth="4" strokeLinejoin="round">
        <ellipse cx="0" cy="8" rx="66" ry="15" fill="#f4c542" />
        <path d="M -37 6 C -36 -36 36 -36 37 6 Q 0 17 -37 6 Z" fill="#ffd95c" />
        <path d="M -36.5 -6 Q 0 5 36.5 -6 L 37 6 Q 0 17 -37 6 Z" fill="#d62828" />
        <path d="M -20 -24 Q 0 -30 20 -24 M -50 12 Q -20 18 -6 19" fill="none" stroke="#c99a1e" strokeWidth="2.5" />
      </g>

      <Word y={98} size={40} fill="#fff6da" spacing={3}>
        +1 SPEED ESCAPE
      </Word>
      <Word y={178} size={84} fill="url(#glSun)">
        GRAND LINE
      </Word>

      {/* ribbon */}
      <g stroke={INK} strokeWidth="4" strokeLinejoin="round">
        <path d="M 96 196 L 130 196 L 130 228 L 96 228 L 110 212 Z" fill="#9f1f24" />
        <path d="M 464 196 L 430 196 L 430 228 L 464 228 L 450 212 Z" fill="#9f1f24" />
        <rect x="122" y="192" width="316" height="36" rx="8" fill="#d62f33" />
      </g>
      <text x="280" y="217" textAnchor="middle" fill="#fff6da" fontFamily={FONT} fontSize="20" letterSpacing="4">
        1,000 LEVELS OF CHASE
      </text>
    </svg>
  );
}
