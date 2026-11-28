type P = { size?: number }

const base = (size = 16) => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
})

export const Logo = ({ size = 26 }: P) => (
  <svg {...base(size)} stroke="#7FA2FF">
    <path d="M4 7h7v7H4z" />
    <path d="M13 10h7v7h-7z" />
    <path d="M11 10.5h2" />
  </svg>
)
export const Play = ({ size }: P) => (
  <svg {...base(size)} fill="currentColor" stroke="none">
    <path d="M7 4l13 8-13 8z" />
  </svg>
)
export const Plus = ({ size }: P) => (
  <svg {...base(size)}>
    <path d="M12 5v14M5 12h14" />
  </svg>
)
export const Trash = ({ size }: P) => (
  <svg {...base(size)}>
    <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />
  </svg>
)
export const Up = ({ size }: P) => (
  <svg {...base(size)}>
    <path d="M12 19V5M6 11l6-6 6 6" />
  </svg>
)
export const Down = ({ size }: P) => (
  <svg {...base(size)}>
    <path d="M12 5v14M6 13l6 6 6-6" />
  </svg>
)
export const Copy = ({ size }: P) => (
  <svg {...base(size)}>
    <rect x="9" y="9" width="11" height="11" rx="2" />
    <path d="M5 15V5a1 1 0 0 1 1-1h10" />
  </svg>
)
export const DownloadIcon = ({ size }: P) => (
  <svg {...base(size)}>
    <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />
  </svg>
)
export const Stop = ({ size }: P) => (
  <svg {...base(size)} fill="currentColor" stroke="none">
    <rect x="6" y="6" width="12" height="12" rx="2" />
  </svg>
)
export const Hammer = ({ size }: P) => (
  <svg {...base(size)}>
    <path d="M14 6l4 4M3 21l9-9M12 4l6 6-3 3-6-6z" />
  </svg>
)
export const Bug = ({ size }: P) => (
  <svg {...base(size)}>
    <rect x="8" y="7" width="8" height="13" rx="4" />
    <path d="M12 7V4M5 11h3M16 11h3M5 17h3M16 17h3M9 4l1.5 2M15 4l-1.5 2" />
  </svg>
)
