export function TitleLockup() {
  return (
    <svg
      viewBox="0 0 560 156"
      className="w-full max-w-[490px] h-auto select-none drop-shadow-[0_6px_14px_rgba(8,20,38,0.65)]"
      aria-label="+1 Speed Escape: Grand Line"
    >
      <defs>
        <linearGradient id="glGold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fef3c7" />
          <stop offset="50%" stopColor="#f59e0b" />
          <stop offset="100%" stopColor="#b45309" />
        </linearGradient>
        <linearGradient id="glCrimson" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#dc2626" />
          <stop offset="50%" stopColor="#ef4444" />
          <stop offset="100%" stopColor="#991b1b" />
        </linearGradient>
      </defs>

      {/* Subtle crossed-sabre & straw-hat crest */}
      <g transform="translate(280, 30)">
        <ellipse cx="0" cy="4" rx="52" ry="10" fill="#eab308" stroke="#451a03" strokeWidth="3" />
        <path d="M -28 2 A 28 22 0 0 1 28 2 Z" fill="#facc15" stroke="#451a03" strokeWidth="3" />
        <path d="M -28 -2 Q 0 6 28 -2 L 28 -9 Q 0 -2 -28 -9 Z" fill="#b91c1c" />
      </g>

      {/* +1 SPEED ESCAPE */}
      <text
        x="280"
        y="96"
        textAnchor="middle"
        fill="url(#glGold)"
        stroke="#271204"
        strokeWidth="7"
        paintOrder="stroke fill"
        fontFamily="Impact, 'Arial Black', system-ui, sans-serif"
        fontSize="54"
        letterSpacing="2"
      >
        +1 SPEED ESCAPE
      </text>

      {/* Ribbon Banner for GRAND LINE */}
      <g transform="translate(115, 110)">
        <polygon points="0,4 330,4 316,38 14,38" fill="url(#glCrimson)" stroke="#fef3c7" strokeWidth="2.5" />
        <text
          x="165"
          y="28"
          textAnchor="middle"
          fill="#fef9c3"
          fontFamily="'Trebuchet MS', system-ui, sans-serif"
          fontWeight="900"
          fontSize="19"
          letterSpacing="6"
        >
          GRAND LINE · 1,000 LEVELS
        </text>
      </g>
    </svg>
  );
}
