// One line-icon set for the whole UI (replaces emoji, which look different on every phone). 24x24, stroke = currentColor.
const P = {
  // weapons
  autocannon: 'M3 9h8v6H3zM11 10.5h10M11 13.5h10M18 9v6M5 15l-1 4',
  missiles: 'M5 19l3-3M9 15l7-7c2-2 4-3 5-3 0 1-1 3-3 5l-7 7zM9 15l-3-1 3-3M9 15l1 3 3-3M4 6h5M3 10h3',
  railgun: 'M2 8h20M2 16h20M5 8v8M9 12h12M13 10l2 2-2 2',
  pulse: 'M12 3l6 9-6 9-6-9zM12 8l2.5 4L12 16l-2.5-4zM2 12h2M20 12h2',
  scatter: 'M3 12h4M8 12l12-8M8 12l13-3M8 12l13 3M8 12l12 8',
  laser: 'M2 12h5M7 8h4v8H7zM11 12h11M16 7l2 2M16 17l2-2M20 8v0',
  arc: 'M13 2L6 13h5l-1 9 8-12h-5z',
  stormbolt: 'M6 13a4 4 0 010-8 5 5 0 019-1 4 4 0 013 8M13 9l-4 6h4l-2 7',
  needle: 'M4 20L20 4M14 4h6v6M6 14l4 4M9 11l4 4',
  voidlash: 'M12 12a2 2 0 112 2 5 5 0 11-5-6 8 8 0 018 9M12 12c-4 0-8 3-9 8',
  starfire: 'M12 3l2.2 6.2L21 10l-5 4.300L17.500 21 12 17.200 6.500 21 8 14.300 3 10l6.800-.8z',
  cinderlance: 'M4 20L15 9M15 9l1-6 5 5zM7 13l4 4M3 17l4 4',
  sporepod: 'M12 21v-6M5 12a7 7 0 0114 0c0 2-3 3-7 3s-7-1-7-3zM9 9v0M13 8v0M15.500 11v0',
  bonespur: 'M4 20C5 12 10 5 20 4 19 14 12 19 4 20zM8 16l5-5M13 7v4h4',
  acidspitter: 'M12 3c4 5 6 8 6 11a6 6 0 01-12 0c0-3 2-6 6-11zM9.500 14a2.500 2.500 0 002.500 2.500',
  // abilities
  shield: 'M12 3l8 3v5c0 5-3 8-8 10-5-2-8-5-8-10V6z',
  cloak: 'M3 12s3-6 9-6c2 0 4 .7 5.500 1.700M21 12s-3 6-9 6c-2 0-4-.7-5.500-1.700M4 20L20 4M9.500 12A2.500 2.500 0 0112 9.500',
  dash: 'M4 6l6 6-6 6M12 6l6 6-6 6M20 6v12',
  repair: 'M14 6a4 4 0 015-1l-3 3 1 2 2 1 3-3a4 4 0 01-6 5l-8 8-3-3 8-8a4 4 0 011-4z',
  blastWave: 'M12 12v0M8.500 15.500a5 5 0 010-7M15.500 8.500a5 5 0 010 7M5.500 18.500a9 9 0 010-13M18.500 5.500a9 9 0 010 13',
  coolantBurst: 'M12 2v20M3.500 7l17 10M20.500 7l-17 10M12 6l-2-2M12 6l2-2M12 18l-2 2M12 18l2 2',
  orbitalStrike: 'M12 2v12M8 10l4 4 4-4M4 18c2-2 5-3 8-3s6 1 8 3M7 21h10',
  overdrive: 'M12 21c-4 0-7-3-7-7 0-4 4-5 4-11 4 2 5 5 5 7 1-1 1-2 1-3 3 2 4 5 4 7 0 4-3 7-7 7zM12 21c-2 0-3-1-3-3s2-3 3-5c1 2 3 3 3 5s-1 3-3 3z',
  sanctuary: 'M12 21V9M3 21a9 9 0 0118 0M8 13h8M12 3v2M5 6l1.500 1.500M19 6l-1.500 1.500',
  staticVeil: 'M12 3a9 9 0 110 18 9 9 0 010-18zM13 6l-4 7h5l-3 5',
  phaseShift: 'M9 5a7 7 0 100 14A7 7 0 009 5zM15 5a7 7 0 010 14',
  gravityWell: 'M3 6c5 0 6 14 9 14S16 6 21 6M7 4c3 0 3 8 5 8s2-8 5-8',
  stormSurge: 'M3 8c3-3 5-3 8 0s6 3 10 0M3 13c3-3 5-3 8 0M15 11l-3 5h4l-2 5',
  mirage: 'M9 4a3 3 0 110 6 3 3 0 010-6zM3 20c0-5 3-7 6-7s6 2 6 7M15 5a3 3 0 010 5M18 13c2 1 3 4 3 7',
  meteorCall: 'M14 10a5 5 0 11-7 7 5 5 0 017-7zM13 8l6-6M16 11l5-5M10 7l3-3',
  tempest: 'M4 5h16M6 9h13M8 13h9M10 17h5M12 21h1',
  eclipse: 'M12 5a7 7 0 100 14 7 7 0 000-14zM15 6a7 7 0 010 12M12 1v1M12 22v1M1 12h1M22 12h1',
  supernova: 'M12 9a3 3 0 110 6 3 3 0 010-6zM12 2v4M12 18v4M2 12h4M18 12h4M5 5l3 3M16 16l3 3M19 5l-3 3M8 16l-3 3',
  rampage: 'M6 3c-1 6 0 12 3 18M12 3c-1 6 0 12 1 18M18 3c-1 6-1 12-1 18',
  deadeye: 'M12 4a8 8 0 100 16 8 8 0 000-16zM12 1v6M12 17v6M1 12h6M17 12h6',
  // devices
  radarClose: 'M12 12l5-5M12 7a5 5 0 105 5M12 12v0', radarMid: 'M12 12l6-6M12 8a4 4 0 104 4M12 4a8 8 0 108 8', radarFar: 'M12 12l8-8M12 9a3 3 0 103 3M12 5.500a6.500 6.500 0 106.500 6.500M12 2a10 10 0 1010 10',
  reader: 'M2 12h5l2-6 4 13 3-9 1.500 2H22', visualizer: 'M12 3l8 4.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9',
  scrambler: 'M3 12h2l2-5 2 10 2-13 2 16 2-10 2 5 1-3h3', bypass: 'M9 3v5M15 3v5M6 8h12v3a6 6 0 01-12 0zM12 17v5',
  actuators: 'M4 20l6-6M9 11l4 4 7-7-4-4zM3 17l4 4', servos: 'M4 17a8 8 0 1116 0M12 17l5-6M8 21h8', stabilizers: 'M12 3v18M5 7h14M5 7l-3 7h6zM19 7l-3 7h6zM8 21h8',
  targeting: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M12 9v6M9 12h6',
  aether: 'M12 2l3 7 7 3-7 3-3 7-3-7-7-3 7-3z', biograft: 'M7 2c0 6 10 6 10 10S7 16 7 22M17 2c0 6-10 6-10 10s10 4 10 10M8.500 5h7M8.500 19h7', gunrig: 'M12 3l8 4.500v9L12 21l-8-4.500v-9zM12 8.500a3.500 3.500 0 110 7 3.500 3.500 0 010-7z',
  // components
  plating: 'M4 5h7v7H4zM13 5h7v4h-7zM13 11h7v8h-7zM4 14h7v5H4z', cooling: 'M12 2v20M3.500 7l17 10M20.500 7l-17 10', shieldgen: 'M12 3l8 3v5c0 5-3 8-8 10-5-2-8-5-8-10V6zM12 8v7M8.500 11.500h7',
  reactor: 'M12 10a2 2 0 110 4 2 2 0 010-4zM12 3c3 0 5 4 5 9s-2 9-5 9-5-4-5-9 2-9 5-9zM4.200 7.500c1.500-2.600 6-2.300 10.300.2s7 6.200 5.500 8.800-6 2.300-10.300-.2-7-6.200-5.500-8.800z',
  servo: 'M12 8a4 4 0 110 8 4 4 0 010-8zM12 2v4M12 18v4M2 12h4M18 12h4M5 5l2.800 2.800M16.200 16.200L19 19M19 5l-2.800 2.800M7.800 16.200L5 19', weaponmod: 'M3 10h12v5H3zM15 11.500h6M6 15v4h4v-4M7 10V7h5v3', system: 'M6 6h12v12H6zM10 10h4v4h-4zM9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4', weapon: 'M3 9h8v6H3zM11 12h10M18 9.500v5',
  // campaign
  fuel: 'M8 5h8l1 3v11H7V8zM9.500 5V2.500h5V5M7 11h10M12.500 12.500l-2 3h3l-2 3', depot: 'M3 8l9-5 9 5v12H3zM3 12h18M8 12v8M16 12v8M10.500 15h3', boss: 'M7 9C4 8 3 5 3 2c2 3 4 3.500 6 4a8 8 0 016 0c2-.5 4-1 6-4 0 3-1 6-4 7v5l-2.500 3v3h-5v-3L7 14zM9.500 11.500l1.500 1M14.500 11.500l-1.500 1',
  mechport: 'M4 21V3h16v18M9 8h6v5H9zM9 13l-1.500 5M15 13l1.500 5M12 3v5M2 21h20', store: 'M4 9l2-5h12l2 5M4 9c0 3 4 3 4 0 0 3 4 3 4 0 0 3 4 3 4 0 0 3 4 3 4 0M5 12v8h14v-8M10 20v-5h4v5', garage: 'M3 21V9l9-6 9 6v12M7 21V12h10v9M7 15h10M7 18h10',
  mechs: 'M8 4h8l2 5-2 4H8L6 9zM10 8.500h4M9 13l-2 4v4M15 13l2 4v4M4 9H2.500v4M20 9h1.500v4', len: 'M3 18h4v-5h5V8h5V4h4M3 14v8M21 1v6', skull: 'M12 3a8 8 0 00-5 14v3h10v-3a8 8 0 00-5-14zM9 11v1M15 11v1M11 20v-3M13 20v-3',
  ship: 'M12 2l3 6v6l5 4v2l-5-1-1.500 3h-3L9 19l-5 1v-2l5-4V8zM12 8v4', check: 'M5 12.500l5 5L19 7', jump: 'M3 12h7M5 8h5M5 16h5M11 5l8 7-8 7z', eject: 'M12 3l8 10H4zM4 17h16v3H4z', trophy: 'M7 3h10v6a5 5 0 01-10 0zM7 5H3c0 4 2 5 4 5M17 5h4c0 4-2 5-4 5M12 14v4M8 21h8M10 18h4', frame: 'M12 4a2.500 2.500 0 100 .01M5 20l2-11h10l2 11z', drive: 'M4 6l6 6-6 6M12 6l6 6-6 6', up: 'M12 20V5M6 11l6-6 6 6', back: 'M19 12H5M11 6l-6 6 6 6', pad: 'M12 4a8 8 0 100 16 8 8 0 000-16zM12 8v8M9 13l3 3 3-3',
  colossus: 'M4 8h16v7H4zM7 8V4h10v4M10 10h4v3h-4zM6 15l-1 6M18 15l1 6M2 10v6M22 10v6', hivelord: 'M12 7l4 4-4 8-4-8zM8 11C5 6 3 6 1.500 7c1 3 3 5 6.500 6M16 11c3-5 5-5 6.500-4-1 3-3 5-6.500 6M12 7V3M10 21h4', phantom: 'M8 4a4 4 0 018 0c3 3 3 9 3 17l-3.500-3-3.500 3-3.500-3L5 21C5 13 5 7 8 4zM9.500 9.500v1.500M14.500 9.500v1.500',
  // interface
  scrap: 'M12 8.500a3.500 3.500 0 110 7 3.500 3.500 0 010-7zM12 2.500l1.500 3 3.300-.8.4 3.400 3.300 1.200-1.800 2.700 1.800 2.700-3.300 1.200-.4 3.400-3.300-.8-1.500 3-1.500-3-3.300.8-.4-3.400-3.300-1.200L5.300 12 3.500 9.300l3.300-1.200.4-3.400 3.300.8z',
  loot: 'M3 9l3-4h12l3 4v10H3zM3 9h18M10 9v4h4V9', kills: 'M12 3a8 8 0 00-5 14v3h10v-3a8 8 0 00-5-14zM9 11v1M15 11v1M11 20v-3M13 20v-3',
  move: 'M8 3v7l-3 4v3h7v-3l1-4V3zM5 20h7', reload: 'M20 12a8 8 0 11-2.500-5.800M20 3v5h-5', menu: 'M4 7h16M4 12h16M4 17h16', lock: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 017 0v3', none: 'M9 12h6',
  play: 'M7 4l12 8-12 8z', room: 'M4 4h16v16H4z', hull: 'M12 3l8 3v5c0 5-3 8-8 10-5-2-8-5-8-10V6z', speed: 'M4 17a8 8 0 1116 0M12 17l5-6', heat: 'M12 21c-4 0-7-3-7-7 0-4 4-5 4-11 4 2 5 5 5 7 1-1 1-2 1-3 3 2 4 5 4 7 0 4-3 7-7 7z',
};
export const hasIcon = (id) => !!P[id];
export function icon(id, cls = '') { return `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${P[id] || P.none}"/></svg>`; }
const G = {};
export const glyph = (id) => G[id] || (G[id] = new Path2D(P[id] || P.none));   // same icons for canvas drawing
