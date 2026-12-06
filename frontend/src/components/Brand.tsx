/** Original Hearing Assistant mark: audiogram points joined by a line on a navy tile. */
export function LogoMark({ className = 'size-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <rect width="32" height="32" rx="8" fill="var(--color-brand)" />
      <path d="M6 10.5h20M6 16h20M6 21.5h20" stroke="#fff" strokeOpacity={0.12} strokeWidth={1} />
      <polyline
        points="7.5,11 13.5,13 19.5,18.5 25,21"
        fill="none"
        stroke="var(--color-teal)"
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <g fill="var(--color-brand)" stroke="#fff" strokeWidth={1.7}>
        {[
          [7.5, 11],
          [13.5, 13],
          [19.5, 18.5],
          [25, 21],
        ].map(([x, y]) => (
          <circle key={x} cx={x} cy={y} r={2.3} />
        ))}
      </g>
    </svg>
  )
}

/**
 * Decorative audiogram motif for hero areas: octave grid, threshold lines and markers.
 * Purely ornamental (aria-hidden) and drawn from fixed shapes, not from data.
 */
export function AudiogramMotif({ className }: { className?: string }) {
  const xs = [40, 110, 180, 250, 320, 390]
  return (
    <svg viewBox="0 0 430 220" className={className} aria-hidden preserveAspectRatio="xMidYMid meet">
      <g stroke="var(--color-line-strong)" strokeWidth={1}>
        {[30, 70, 110, 150, 190].map((y) => (
          <line key={y} x1={20} x2={410} y1={y} y2={y} strokeDasharray={y === 110 ? undefined : '2 5'} />
        ))}
        {xs.map((x) => (
          <line key={x} x1={x} x2={x} y1={20} y2={200} strokeOpacity={0.6} />
        ))}
      </g>
      <polyline
        points="40,62 110,70 180,84 250,110 320,138 390,150"
        fill="none"
        stroke="var(--color-ear-right)"
        strokeOpacity={0.55}
        strokeWidth={2}
      />
      <polyline
        points="40,72 110,78 180,96 250,124 320,146 390,166"
        fill="none"
        stroke="var(--color-ear-left)"
        strokeOpacity={0.5}
        strokeWidth={2}
      />
      {[
        [40, 62],
        [110, 70],
        [180, 84],
        [250, 110],
        [320, 138],
        [390, 150],
      ].map(([x, y]) => (
        <circle key={`o${x}`} cx={x} cy={y} r={6} fill="#fff" stroke="var(--color-ear-right)" strokeWidth={2} />
      ))}
      {[
        [40, 72],
        [110, 78],
        [180, 96],
        [250, 124],
        [320, 146],
        [390, 166],
      ].map(([x, y]) => (
        <g key={`x${x}`} stroke="var(--color-ear-left)" strokeWidth={2.2} strokeLinecap="round">
          <line x1={x - 5} y1={y - 5} x2={x + 5} y2={y + 5} />
          <line x1={x - 5} y1={y + 5} x2={x + 5} y2={y - 5} />
        </g>
      ))}
    </svg>
  )
}
