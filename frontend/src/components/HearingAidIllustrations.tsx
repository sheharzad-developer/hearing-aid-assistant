/**
 * Original, simplified illustrations of hearing aids (not to scale, not a specific product).
 * Colours use the app's theme tokens so they match the rest of the UI.
 */

const EAR_STROKE = 'var(--color-navy-400)'
const EAR_FILL = 'var(--color-canvas)'
const DEVICE_FILL = '#dbe7fb'
const DEVICE_STROKE = 'var(--color-accent)'

export type HearingAidStyle = 'bte' | 'ric' | 'ite' | 'itc'

/** Side view of an outer ear; the back of the head is to the right. */
function Ear() {
  return (
    <g fill="none" stroke={EAR_STROKE} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
      {/* Pinna outline: helix over the top, down the back, lobe, then tragus at the front. */}
      <path
        fill={EAR_FILL}
        d="M72 54 C78 22 128 12 146 42 C160 64 156 96 142 116 C132 130 126 140 124 156 C122 178 106 194 88 190 C74 187 70 174 76 164 C82 154 80 146 72 140 C64 133 64 120 70 112 C74 106 72 98 68 90 C64 78 66 64 72 54 Z"
      />
      {/* Antihelix fold */}
      <path d="M90 52 C116 38 140 60 134 88 C130 106 118 114 114 130" />
      {/* Concha rim */}
      <path d="M114 130 C110 146 96 150 88 140" />
      {/* Ear-canal opening */}
      <ellipse cx={82} cy={122} rx={6} ry={8} fill="var(--color-navy-700)" stroke="none" />
    </g>
  )
}

function Bte() {
  return (
    <g strokeLinecap="round" strokeLinejoin="round">
      {/* Tube over the top of the ear into the ear mould */}
      <path
        d="M150 34 C136 6 98 8 98 40 C98 66 94 92 90 112"
        fill="none"
        stroke={DEVICE_STROKE}
        strokeOpacity={0.55}
        strokeWidth={4}
      />
      {/* Body behind the ear */}
      <path
        d="M146 30 C160 26 172 40 170 70 C168 98 162 116 154 120 C148 122 146 116 148 104 C152 80 152 54 146 30 Z"
        fill={DEVICE_FILL}
        stroke={DEVICE_STROKE}
        strokeWidth={2}
      />
      {/* Ear mould in the concha */}
      <path
        d="M78 112 C84 104 102 108 106 120 C108 132 96 140 86 136 C78 132 74 120 78 112 Z"
        fill={DEVICE_FILL}
        stroke={DEVICE_STROKE}
        strokeWidth={2}
      />
    </g>
  )
}

function Ric() {
  return (
    <g strokeLinecap="round" strokeLinejoin="round">
      {/* Thin wire from the small body to the receiver in the canal */}
      <path
        d="M150 40 C138 14 102 14 100 46 C98 74 90 98 85 114"
        fill="none"
        stroke={DEVICE_STROKE}
        strokeWidth={1.8}
      />
      {/* Small body behind the ear */}
      <path
        d="M148 36 C158 32 166 42 165 62 C164 80 160 92 154 94 C149 95 148 90 149 82 C151 66 151 50 148 36 Z"
        fill={DEVICE_FILL}
        stroke={DEVICE_STROKE}
        strokeWidth={2}
      />
      {/* Receiver + dome at the canal */}
      <circle cx={83} cy={120} r={6.5} fill={DEVICE_FILL} stroke={DEVICE_STROKE} strokeWidth={2} />
    </g>
  )
}

function Ite() {
  return (
    <g strokeLinejoin="round">
      {/* Custom shell filling the bowl (concha) of the ear */}
      <path
        d="M76 110 C80 96 104 94 114 108 C122 120 116 140 100 144 C86 147 74 136 74 124 C74 118 74 114 76 110 Z"
        fill={DEVICE_FILL}
        stroke={DEVICE_STROKE}
        strokeWidth={2}
      />
      {/* Faceplate details: battery door + microphone port */}
      <circle cx={98} cy={122} r={6} fill="none" stroke={DEVICE_STROKE} strokeWidth={1.6} />
      <circle cx={108} cy={112} r={1.8} fill={DEVICE_STROKE} />
    </g>
  )
}

function Itc() {
  return (
    <g strokeLinejoin="round">
      {/* Small shell sitting at the canal opening */}
      <path
        d="M76 114 C80 106 94 106 97 116 C99 126 92 134 84 132 C77 130 73 122 76 114 Z"
        fill={DEVICE_FILL}
        stroke={DEVICE_STROKE}
        strokeWidth={2}
      />
      <circle cx={87} cy={119} r={1.8} fill={DEVICE_STROKE} />
    </g>
  )
}

const DEVICES: Record<HearingAidStyle, () => React.JSX.Element> = { bte: Bte, ric: Ric, ite: Ite, itc: Itc }

export function HearingAidStyleIllustration({ style, label }: { style: HearingAidStyle; label: string }) {
  const Device = DEVICES[style]
  return (
    <svg viewBox="40 0 150 205" role="img" aria-label={label} className="h-full w-full">
      <Ear />
      <Device />
    </svg>
  )
}

/** Schematic of the three main parts: microphone → processor/amplifier → speaker (receiver). */
export function HearingAidDiagram() {
  const label =
    'Diagram of a hearing aid: a microphone picks up sound, a processor and amplifier adjust it, and a speaker sends it into the ear.'
  return (
    <svg viewBox="0 0 640 170" role="img" aria-label={label} className="h-auto w-full">
      <defs>
        <marker id="ha-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto">
          <path d="M0 0 L10 5 L0 10 Z" fill="var(--color-navy-400)" />
        </marker>
      </defs>

      {/* Incoming sound waves */}
      <g fill="none" stroke="var(--color-teal)" strokeWidth={2.4} strokeLinecap="round">
        <path d="M30 66 C40 76 40 94 30 104" />
        <path d="M46 56 C62 72 62 98 46 114" />
        <path d="M62 46 C84 68 84 102 62 124" />
      </g>
      <text x="46" y="150" textAnchor="middle" fontSize="12" fill="var(--color-navy-500)">
        Sound
      </text>

      <line
        x1="92"
        y1="85"
        x2="132"
        y2="85"
        stroke="var(--color-navy-400)"
        strokeWidth={2}
        markerEnd="url(#ha-arrow)"
      />

      {/* Device body */}
      <rect x="140" y="40" width="300" height="90" rx="45" fill={DEVICE_FILL} stroke={DEVICE_STROKE} strokeWidth={2} />

      {/* 1 Microphone */}
      <g>
        <circle cx="200" cy="85" r="18" fill="white" stroke={DEVICE_STROKE} strokeWidth={2} />
        <rect x="194" y="74" width="12" height="16" rx="6" fill={DEVICE_STROKE} />
        <path d="M190 86 C190 96 210 96 210 86" fill="none" stroke={DEVICE_STROKE} strokeWidth={1.8} />
        <text x="200" y="28" textAnchor="middle" fontSize="13" fontWeight="600" fill="var(--color-navy-900)">
          1 · Microphone
        </text>
        <line x1="200" y1="34" x2="200" y2="64" stroke="var(--color-line-strong)" strokeWidth={1.4} />
      </g>

      <line x1="222" y1="85" x2="252" y2="85" stroke={DEVICE_STROKE} strokeWidth={2} markerEnd="url(#ha-arrow)" />

      {/* 2 Processor / amplifier */}
      <g>
        <rect x="260" y="62" width="70" height="46" rx="6" fill="white" stroke={DEVICE_STROKE} strokeWidth={2} />
        <path
          d="M270 92 L282 92 L288 76 L296 100 L304 70 L310 92 L320 92"
          fill="none"
          stroke={DEVICE_STROKE}
          strokeWidth={2}
          strokeLinejoin="round"
        />
        <text x="295" y="152" textAnchor="middle" fontSize="13" fontWeight="600" fill="var(--color-navy-900)">
          2 · Processor / amplifier
        </text>
        <line x1="295" y1="112" x2="295" y2="138" stroke="var(--color-line-strong)" strokeWidth={1.4} />
      </g>

      <line x1="338" y1="85" x2="368" y2="85" stroke={DEVICE_STROKE} strokeWidth={2} markerEnd="url(#ha-arrow)" />

      {/* 3 Speaker (receiver) */}
      <g>
        <path
          d="M378 72 L392 72 L408 60 L408 110 L392 98 L378 98 Z"
          fill="white"
          stroke={DEVICE_STROKE}
          strokeWidth={2}
        />
        <text x="398" y="28" textAnchor="middle" fontSize="13" fontWeight="600" fill="var(--color-navy-900)">
          3 · Speaker (receiver)
        </text>
        <line x1="398" y1="34" x2="398" y2="56" stroke="var(--color-line-strong)" strokeWidth={1.4} />
      </g>

      <line
        x1="448"
        y1="85"
        x2="488"
        y2="85"
        stroke="var(--color-navy-400)"
        strokeWidth={2}
        markerEnd="url(#ha-arrow)"
      />

      {/* Ear canal */}
      <g>
        <path
          d="M500 50 C540 46 560 66 600 74 L600 96 C560 104 540 124 500 120 C510 104 510 66 500 50 Z"
          fill={EAR_FILL}
          stroke={EAR_STROKE}
          strokeWidth={2}
        />
        <path
          d="M520 85 H590"
          stroke="var(--color-teal)"
          strokeWidth={2.4}
          strokeDasharray="2 6"
          strokeLinecap="round"
        />
        <text x="552" y="150" textAnchor="middle" fontSize="12" fill="var(--color-navy-500)">
          Ear canal
        </text>
      </g>
    </svg>
  )
}
