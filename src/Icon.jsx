// Simple line icons drawn for this app on a 24×24 grid.
const PATHS = {
  cart: (
    <>
      <path d="M2.5 4h2.2l2.4 10.3a1.2 1.2 0 0 0 1.2.9h8.8a1.2 1.2 0 0 0 1.2-.9L20.5 7.5H5.6" />
      <circle cx="9" cy="19.2" r="1.4" />
      <circle cx="17" cy="19.2" r="1.4" />
    </>
  ),
  receipt: (
    <>
      <path d="M6 3h12v18l-2-1.4-2 1.4-2-1.4-2 1.4-2-1.4L6 21z" />
      <path d="M9 8h6M9 12h6M9 16h3.5" />
    </>
  ),
  box: (
    <>
      <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" />
      <path d="M4 7.5l8 4.5 8-4.5M12 12v9" />
    </>
  ),
  gear: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2.8v2.6M12 18.6v2.6M21.2 12h-2.6M5.4 12H2.8M18.5 5.5l-1.8 1.8M7.3 16.7l-1.8 1.8M18.5 18.5l-1.8-1.8M7.3 7.3L5.5 5.5" />
      <circle cx="12" cy="12" r="6.6" />
    </>
  ),
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="M15.5 15.5L20 20" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  chevronRight: <path d="M9 5l7 7-7 7" />,
  chevronLeft: <path d="M15 5l-7 7 7 7" />,
  refresh: <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4v4.2h-4.2" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  xmark: <path d="M6 6l12 12M18 6L6 18" />,
  trash: <path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l.9 12.5h9.2L17.5 7M10 11v5M14 11v5" />,
  tray: (
    <>
      <path d="M3.5 13.5l2.6-8h11.8l2.6 8v5h-17z" />
      <path d="M3.5 13.5h5a3.5 3.5 0 0 0 7 0h5" />
    </>
  ),
}

export default function Icon({ name, size = 24, strokeWidth = 1.9, className = '' }) {
  return (
    <svg
      className={`icon ${className}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {PATHS[name]}
    </svg>
  )
}
