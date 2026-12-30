// Decorative line icons: the button around them carries the name.
const paths = {
  bell: <><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2.5h-15zM10 21h4"/></>,
  bellOff: <><path d="M4 4l16 16M8 6.7A6 6 0 0 1 18 11v3M6 11v5l-1.5 2.5h12M10 21h4"/></>,
  code: <><path d="m8.5 7-5 5 5 5M15.5 7l5 5-5 5"/></>,
  bullet: <><path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/></>,
  number: <><path d="M10 6h10M10 12h10M10 18h10M4 4.5 5.5 4v5M3.5 15.5c.5-1.3 2.8-1.2 2.8.3 0 1-2.8 3.2-2.8 3.2h3"/></>,
  quote: <><path d="M5 5v14M10 8h10M10 12h10M10 16h6"/></>,
  chat: <><path d="M21 11.5a8.5 8.5 0 0 1-12.4 7.6L3 21l1.9-5.6A8.5 8.5 0 1 1 21 11.5z"/></>,
  hash: <><path d="M5 9h15M4 15h15M10 4 8 20M16 4l-2 16"/></>,
  voice: <><path d="M11 5 6.5 9H3v6h3.5L11 19zM15 9a4.5 4.5 0 0 1 0 6M18 6a9 9 0 0 1 0 12"/></>,
  voiceOff: <><path d="M11 5 6.5 9H3v6h3.5L11 19zM16 9.5l5 5M21 9.5l-5 5"/></>,
  camOff: <><path d="M4 4l16 16M9 6.5h3a3 3 0 0 1 3 3v2M15 15a3 3 0 0 1-3 2.5H6a3 3 0 0 1-3-3v-5a3 3 0 0 1 1.5-2.6M15 11l6-3.5v9L18 15"/></>,
  user: <><circle cx="12" cy="8" r="4"/><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0"/></>,
  mic: <><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></>,
  micOff: <><path d="M4 4l16 16M9 9v2a3 3 0 0 0 4.5 2.6M15 10V6a3 3 0 0 0-5.6-1.5M5.5 11a6.5 6.5 0 0 0 10.5 5.1M18.5 11a6 6 0 0 1-.5 2.5M12 17.5V21"/></>,
  cam: <><rect x="3" y="6.5" width="12" height="11" rx="3"/><path d="m15 11 6-3.5v9L15 13"/></>,
  screen: <><rect x="3" y="4" width="18" height="12.5" rx="3"/><path d="M8 20.5h8M12 13.5v-6M9.3 9.8 12 7.2l2.7 2.6"/></>,
  plus: <><path d="M12 5v14M5 12h14"/></>,
  users: <><circle cx="9" cy="8.5" r="3.5"/><path d="M3 20a6 6 0 0 1 12 0M16 5.3a3.5 3.5 0 0 1 0 6.4M21 20a6 6 0 0 0-3.5-5.4"/></>,
  send: <><path d="M12 19V5M6 11l6-6 6 6"/></>,
  full: <><path d="M4 9V6a2 2 0 0 1 2-2h3M15 4h3a2 2 0 0 1 2 2v3M20 15v3a2 2 0 0 1-2 2h-3M9 20H6a2 2 0 0 1-2-2v-3"/></>,
  close: <><path d="m6 6 12 12M18 6 6 18"/></>,
  menu: <><path d="M4 7h16M4 12h16M4 17h16"/></>,
  leave: <><path d="M13 4.5H7.5a2.5 2.5 0 0 0-2.5 2.5v10a2.5 2.5 0 0 0 2.5 2.5H13M10.5 12H20.5M16.5 8l4 4-4 4"/></>,
  file: <><path d="M13.5 3.5H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9zM13.5 3.5V9H19"/></>,
  right: <><path d="M5 12h14M13 6l6 6-6 6"/></>,
  down: <><path d="m6 9 6 6 6-6"/></>,
  transcript: <><rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 8h8M8 12h8M8 16h5"/></>,
  search: <><circle cx="10.5" cy="10.5" r="6.5"/><path d="m20 20-4.5-4.5"/></>,
  reply: <><path d="M9 7 4 12l5 5M4 12h10a6 6 0 0 1 6 6"/></>,
  forward: <><path d="m15 7 5 5-5 5M20 12H10a6 6 0 0 0-6 6"/></>,
  smile: <><circle cx="12" cy="12" r="9"/><path d="M8 14a4.5 4.5 0 0 0 8 0M9 9.5h.01M15 9.5h.01"/></>,
  spark: <><path d="M11 4c.9 5 2.6 6.9 7.5 8-4.9 1.1-6.6 3-7.5 8-.9-5-2.6-6.9-7.5-8C8.4 10.9 10.1 9 11 4zM19 3v4M17 5h4"/></>,
  phone: <><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A15 15 0 0 1 3 6a2 2 0 0 1 2-2z"/></>,
  hang: <><path transform="rotate(135 12 12)" d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A15 15 0 0 1 3 6a2 2 0 0 1 2-2z"/></>,
  addVoice: <><path d="M11 5 6.5 9H3v6h3.5L11 19zM18 9v6M15 12h6"/></>,
  board: <><rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/><path d="M15 10V4l5-1v5.5"/><circle cx="14" cy="10" r="1"/><circle cx="19" cy="8.5" r="1"/></>,
  draw: <><path d="M3 5h18M5 5v11h7M12 5V3M8 21l2-5M19 5v4M13.5 20l.6-2.6 5-5a1.4 1.4 0 0 1 2 2l-5 5z"/></>,
  bars: <><path d="M5 19v-4M12 19V11M19 19V5"/></>,
  folder: <><path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM12 10.5v5M9.5 13h5"/></>,
  settings: <><path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/></>,
  lock: <><rect x="5" y="10.5" width="14" height="10" rx="3"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/></>,
  headphones: <><path d="M4 18v-6a8 8 0 0 1 16 0v6"/><rect x="4" y="14" width="4" height="6" rx="2"/><rect x="16" y="14" width="4" height="6" rx="2"/></>,
  deaf: <><path d="M4 18v-6a8 8 0 0 1 16 0v6"/><rect x="4" y="14" width="4" height="6" rx="2"/><rect x="16" y="14" width="4" height="6" rx="2"/><path d="M3 3l18 18"/></>,
  eye: <><path d="M2.5 12S6 5.5 12 5.5s9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></>,
  eyeOff: <><path d="M4 4l16 16M9.9 5.7a9 9 0 0 1 2.1-.2c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-2.8 3.5M6.2 7.4A16 16 0 0 0 2.5 12S6 18.5 12 18.5a9 9 0 0 0 3.9-.9M9.9 9.9a3 3 0 0 0 4.2 4.2"/></>,
  shuffle: <><path d="M3 7h3.5c5 0 6 10 11 10H21M3 17h3.5c1.6 0 2.8-1 3.8-2.4M13.7 9.4C14.7 8 15.9 7 17.5 7H21M18 4l3 3-3 3M18 14l3 3-3 3"/></>,
  upload: <><path d="M12 16V5M7 10l5-5 5 5M5 19h14"/></>,
  check: <><path d="m5 12.5 4.5 4.5L19 7.5"/></>,
  pin: <><path d="M9 3.5h6M10 3.5v6L6.5 13v2h11v-2L14 9.5v-6M12 15v6"/></>,
  edit: <><path d="M4 20l1-4L16 5a2.1 2.1 0 0 1 3 3L8 19zM14 7l3 3"/></>,
}

export function Icon({ name, size = 20 }: { name: keyof typeof paths; size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>
  )
}

/** The logo's drawing alone, in the color of the text around it. */
export function Mark({ size = 28 }: { size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 48 48" fill="none">
      <path d="M12 12v12a12 12 0 0 0 24 0v-3" stroke="currentColor" strokeWidth="7" strokeLinecap="round" />
      <circle cx="36" cy="11.5" r="4.2" fill="currentColor" />
    </svg>
  )
}

export function Logo({ size = 40 }: { size?: number }) {
  return <span className="logo" style={{ width: size, height: size }}><Mark size={size * .6} /></span>
}
