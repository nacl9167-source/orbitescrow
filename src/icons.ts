const paths = {
  download: 'M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
  copy: 'M9 9h11v12H9zM15 6V3H4v12h2',
  external: 'M14 3h7v7m0-7L10 14m9 0v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h5',
  next: 'm9 5 7 7-7 7',
  prev: 'm15 5-7 7 7 7',
  arrow: 'M3 12h17m-7-7 7 7-7 7',
  down: 'm5 9 7 7 7-7',
  check: 'm4.5 12 5 5 10-11',
  checkCircle: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM8 12l3 3 5-6',
  close: 'm6 6 12 12M6 18 18 6',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 5v2',
  activity: 'M2 12h5l3-9 4 18 3-9h5',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  layers: 'm12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5',
  shield: 'M12 2 3.8 5.5v6.3c0 4.4 3.7 8 8.2 10 4.5-2 8.2-5.6 8.2-10V5.5zM8.4 11.8l2.4 2.5 4.9-5.1',
  hash: 'M10 3 6 21M18 3l-4 18M4 9h17M3 15h17',
  guide: 'M12 6c-2.5-2-6-2.5-10-1v14c4-1.5 7-1 10 1 3-2 6-2.5 10-1V5c-4-1.5-7.5-1-10 1Zm0 0v14',
  flask: 'M8 3h8M9 3v6l-6 9.2q-1.5 2.8 1.8 2.8h14.4q3.3 0 1.8-2.8L15 9V3M7 14h10',
  stellar: 'M3 17l18-9M3 13l18-9M5 12a8 8 0 0 1 12-7m2 4a8 8 0 0 1-12 10',
  replay: 'M3 11a9 9 0 1 1 2 7m-2-7V4m0 7h7',
  replayTime: 'M3 11a9 9 0 1 1 2 7m-2-7V4m0 7h6m3-4v5l3 2',
  time: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l3 2',
  upload: 'M7 18H6a4 4 0 0 1-.4-8 6.5 6.5 0 0 1 12.6-2A5 5 0 0 1 18 18h-1M12 21V10m-4 4 4-4 4 4',
  document: 'M6 3h8l5 5v13H5V3ZM14 3v6h5M9 13h6M9 17h4',
  alert: 'M12 3 2 21h20L12 3Zm0 6v5m0 3v.5',
  play: 'M6 3v18l15-9Z',
  skip: 'M5 4v16l12-8Zm14 0v16',
  link: 'M9 15l6-6m-2 9-2 2a5 5 0 0 1-7-7l3-3m4-4 2-2a5 5 0 1 1 7 7l-3 3',
  info: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 11v5m0-9v.5',
  scan: 'M3 8V4h5m8 0h5v4m0 8v4h-5m-8 0H3v-4m5-4 3 3 5-6',
  refund: 'M9 5 3 11l6 6M3 11h12q6 0 6 7',
  terminal: 'M3 4h18v16H3zM7 9l3 3-3 3m6-1h4',
  fileCheck: 'M5 3h9l5 5v13H5zM14 3v6h5m-10 6 2 2 4-5',
  fingerprint: 'M4 10a8 8 0 0 1 16 1v2M3 15a8 8 0 0 1 0-2m4 6c1-1.8 1-4 1-7a4 4 0 0 1 8 0c0 5 .7 6 1.6 7M11 21c1-3 1-6 1-10m8 5v.5',
  wallet: 'M20 7H5a2 2 0 0 1 0-4h12v4M3 5v13a2 2 0 0 0 2 2h15V7Zm1 5h-5a2 2 0 0 0 0 4h5z',
  reset: 'M4 10a8.2 8.2 0 1 1 1 7m-1-7V4m0 6h6',
  radio: 'M8 8a6 6 0 0 0 0 8m8 0a6 6 0 0 0 0-8m-11-3a10 10 0 0 0 0 14m14 0a10 10 0 0 0 0-14M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  diamond: 'M12 2 2 12l10 10 10-10zM12 8v8m-4-4h8',
}
export type Icon = keyof typeof paths
export const icon = (name: Icon, size = 18) => `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`
export const brand = `<svg aria-hidden="true" width="42" height="42" viewBox="0 0 44 44" fill="none">
  <circle cx="22" cy="22" r="14.8" stroke="#22d3ee" stroke-width="3.6"/>
  <path d="M3 33.8C6 37 17 32.7 26 26S43 9.8 40.3 8.1" stroke="#070b12" stroke-width="5"/>
  <path d="M33 8c4.1-1.5 6.5-1.6 7.5.2 1.6 3.1-5.9 11.7-15.8 18.1S5 37.3 3.4 34.2C2.2 32.1 4.3 29.2 7.8 25" stroke="#f8fafc" stroke-width="2.25" stroke-linecap="round"/>
  <circle cx="37.9" cy="8.2" r="3.4" fill="#e8feff"/></svg>`
export const agentIcon = (worker = false) => worker
  ? `<svg aria-hidden="true" viewBox="0 0 32 32"><path d="M16 1 19 12 30 9 22 17 29 26 18 22 16 31 13 22 3 26 10 17 2 9 13 12Z" fill="currentColor"/><circle cx="16" cy="16.5" r="3.2" fill="#18213b"/></svg>`
  : `<svg aria-hidden="true" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"><path d="M16 2 2.5 25l13.5-7 13.5 7ZM16 11v7M7 28l9-5 9 5"/></svg>`
