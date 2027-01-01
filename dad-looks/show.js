// The Dad Show: he finally got on television, in 1974, and you have the remote
const { parts: { glasses, eyes, mouths, neck, face, skin, shade } } = require('../dad-drawings');

const mike = `<g class="arm-left"><path d="M88 262q-40 20-44 72-2 44 34 44 30 0 38-34l-22-14-8 8 10-40z" fill="url(#ID)"/><path d="M88 300l14-72" stroke="#1c1917" stroke-width="13" stroke-linecap="round"/><circle cx="104" cy="216" r="19" fill="#8c9499"/><path d="M90 206l28 20M88 216h32M94 200l20 32" stroke="#5c646a" stroke-width="2.5"/><path d="M74 296q0-10 11-10h20q10 0 9 9 8 1 7 9t-9 8q5 2 4 9t-10 7H92q-18 0-18-18z" fill="${skin}"/><path d="M88 303h22M88 314h20" stroke="${shade}" stroke-width="3" stroke-linecap="round"/></g>`;
const arm = id => `<g class="arm-right"><path d="M236 262q34 20 32 92l-4 60h-40l4-70z" fill="url(#${id})"/><path d="M224 396h42v7h-42z" fill="#fff4dc"/><path d="M224 402h42v12q0 16-21 16t-21-16z" fill="${skin}"/></g>`;

const DAD = `<svg class="who-dad" viewBox="0 0 320 420"><defs><pattern id="flannel" width="40" height="40" patternUnits="userSpaceOnUse"><rect width="40" height="40" fill="#b5652b"/><path d="M0 8h40M8 0v40" stroke="#6e3413" stroke-width="7" stroke-opacity=".7"/><path d="M0 27h40M27 0v40" stroke="#f2c14b" stroke-width="2.5"/></pattern></defs>
${arm('flannel')}
<path d="M62 420V300q0-52 62-64l12-4q24 18 48 0l12 4q62 12 62 64v120z" fill="url(#flannel)"/>
<path d="M130 234h60l-16 186h-28z" fill="#fff4dc"/><path d="M147 268q-6 20 4 30t-3 34 4 40M173 268q6 20-4 30t3 34-4 40" stroke="#e0cfa6" stroke-width="7" fill="none" stroke-linecap="round"/>
<path d="M130 234l-34 20 16 30-18 8 50 128h6zM190 234l34 20-16 30 18 8-50 128h-6z" fill="#8c4a1c" stroke="#5a2b0e" stroke-width="2.5" stroke-linejoin="round"/>
<path d="M160 252l-40-18v44zM160 252l40-18v44z" fill="#0f6b66" stroke="#07403d" stroke-width="2.5" stroke-linejoin="round"/><rect x="149" y="240" width="22" height="25" rx="6" fill="#16877f"/>
<g class="head">${neck}${face}
<path d="M97 104v82l17 12-4-50 5-38zM223 104v82l-17 12 4-50-5-38z" fill="#4b2c18"/>
<path d="M112 196q14 34 48 34t48-34q-4 40-48 40t-48-40z" fill="#4b2c18" fill-opacity=".2"/>
${glasses}${eyes}
<path d="M160 152q-15 22-9 28 9 6 18 0 6-6-9-28z" fill="${shade}"/>
${mouths}
<path class="stache" d="M114 200q4-22 26-22 14 0 20 6 6-6 20-6 22 0 26 22-12 4-24-2-12-5-22-5t-22 5q-12 6-24 2z" fill="#4b2c18"/>
<path class="brow brow-l" d="M110 113q20-12 42-3" stroke="#4b2c18" stroke-width="9" stroke-linecap="round" fill="none"/><path class="brow brow-r" d="M168 110q22-9 42 3" stroke="#4b2c18" stroke-width="9" stroke-linecap="round" fill="none"/>
<path d="M95 122q-8-44 14-62 20-18 56-16 62 2 60 52 1 14-3 26-4-22-16-32-30 6-64-4-26-2-38 12-8 10-9 24z" fill="#5f3a20"/><path d="M104 78q26-22 62-18 30 2 46 16M110 64q28-14 58-10" stroke="#8a5a34" stroke-width="4" fill="none" stroke-linecap="round"/></g>
${mike.replace('ID', 'flannel')}
</svg>`;

const curl = [[92, 96], [84, 128], [82, 162], [90, 196], [228, 96], [236, 128], [238, 162], [230, 196], [104, 66], [132, 46], [164, 40], [196, 48], [218, 68]];
const MOM = `<svg class="who-mom" viewBox="0 0 320 420"><defs><pattern id="gingham" width="18" height="18" patternUnits="userSpaceOnUse"><rect width="18" height="18" fill="#a3245f"/><circle cx="4" cy="4" r="2" fill="#ffd3e6"/><circle cx="13" cy="12" r="1.5" fill="#f2c14b"/></pattern></defs>
<g fill="#7a2f14">${curl.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="29"/>`).join('')}</g>
${arm('gingham')}
<path d="M62 420V300q0-52 62-64l12-4q24 18 48 0l12 4q62 12 62 64v120z" fill="url(#gingham)"/><path d="M130 234q30 70 60 0l-6-4h-48z" fill="${skin}"/><path d="M124 240q36 52 72 0" fill="none" stroke="#f2c14b" stroke-width="6"/><circle cx="160" cy="270" r="9" fill="#f2c14b"/>
<g class="head">${neck}${face}
${glasses}${eyes}
<path d="M160 154q-11 20-6 25 6 4 12 0 5-5-6-25z" fill="${shade}"/>
${mouths}
<path class="brow brow-l" d="M112 112q18-10 38-3" stroke="#5a1f0c" stroke-width="6" stroke-linecap="round" fill="none"/><path class="brow brow-r" d="M170 109q20-7 38 3" stroke="#5a1f0c" stroke-width="6" stroke-linecap="round" fill="none"/>
<g fill="#97411f"><circle cx="112" cy="84" r="20"/><circle cx="136" cy="70" r="21"/><circle cx="164" cy="66" r="21"/><circle cx="190" cy="72" r="20"/><circle cx="209" cy="88" r="18"/></g>
<g fill="none" stroke="#f2c14b" stroke-width="5"><circle cx="98" cy="176" r="12"/><circle cx="222" cy="176" r="12"/></g></g>
${mike.replace('ID', 'gingham')}
</svg>`;

// The television set. The sign lights up when it's time to groan (data-phase, in the stylesheet).
const knob = y => `<circle cx="40" cy="${y}" r="25" fill="#d9c7a0" stroke="#2b1408" stroke-width="5"/><path d="M40 ${y}v-19" stroke="#2b1408" stroke-width="6" stroke-linecap="round"/>`;
const WALL = `<svg class="ears" viewBox="0 0 200 90"><path d="M94 88L30 6M106 88L182 14" stroke="#c9ced1" stroke-width="5" stroke-linecap="round"/><circle cx="30" cy="6" r="6" fill="#c9ced1"/><circle cx="182" cy="14" r="6" fill="#c9ced1"/><path d="M70 90q0-20 30-20t30 20z" fill="#1c1917"/></svg>
<div class="tv"><div class="screen"><i></i></div><div class="side"><b class="cue">Groan now</b><svg class="knobs" viewBox="0 0 80 150">${knob(38)}${knob(106)}</svg><span class="speaker"></span></div></div>`;

module.exports = { id: 'show', name: 'On The Dad Show', color: '#3d1f10', fonts: ['looks/jost', 'looks/shrikhand'], DAD, MOM, WALL,
  place: 'in the studio', back: 'Back to the show', chest: 'Sorted by subject, on tape. Dad recorded every episode and labeled them himself.' };
