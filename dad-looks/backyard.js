// Saturday in the backyard: Dad at the grill, and the jokes come up as smoke
const { parts: { glasses, eyes, mouths, neck, face, skin, shade } } = require('../dad-drawings');

const brow = (side, color, width) => `<path class="brow brow-${side}" d="${side === 'l' ? 'M110 113q20-12 42-3' : 'M168 110q22-9 42 3'}" stroke="${color}" stroke-width="${width}" stroke-linecap="round" fill="none"/>`;
const flower = (x, y, c) => `<g transform="translate(${x} ${y})" fill="${c}"><circle cy="-5" r="4.4"/><circle cx="4.8" cy="-1.5" r="4.4"/><circle cx="3" cy="4" r="4.4"/><circle cx="-3" cy="4" r="4.4"/><circle cx="-4.8" cy="-1.5" r="4.4"/><circle r="2.4" fill="#ffc629"/></g>`;
const shirt = (id, base, blossom, leaf) => `<pattern id="${id}" width="44" height="44" patternUnits="userSpaceOnUse"><rect width="44" height="44" fill="${base}"/><path d="M26 8q9 1 12 9-9 0-12-9zM6 36q3-8 12-9-3 9-12 9z" fill="${leaf}"/>${flower(12, 12, blossom)}${flower(34, 33, blossom)}</pattern>`;

const body = (id, apron, string, words) => `
<path d="M62 420V300q0-52 62-64l12-4q24 18 48 0l12 4q62 12 62 64v120z" fill="url(#${id})"/>
<path d="M132 231l-16 8 20 36 24-22zM188 231l16 8-20 36-24-22z" fill="url(#${id})" stroke="#17324d" stroke-opacity=".35" stroke-width="2.5" stroke-linejoin="round"/>
<path d="M132 234q28 22 56 0l-28 24z" fill="${shade}"/>
<path d="M121 246l-6 60M199 246l6 60" stroke="${string}" stroke-width="7"/>
<path d="M108 300h104q4 30 26 40v80H82v-80q22-10 26-40z" fill="${apron}"/>
<path d="M112 384h96v36h-96z" fill="none" stroke="${string}" stroke-width="3" stroke-dasharray="6 5"/>
<g text-anchor="middle" font-family="Lilita One,Alfa Slab One,sans-serif" fill="${string}">${words}</g>`;
// The hand that turns the burgers
const spatula = id => `<g class="arm-right"><g stroke="#8f9da6" stroke-width="7" stroke-linecap="round"><path d="M284 262V206"/></g><path d="M262 148h44l-5 58h-34z" fill="#c9d3d8"/><path d="M274 158v36M284 158v36M294 158v36" stroke="#6f7f89" stroke-width="5" stroke-linecap="round"/><rect x="277" y="250" width="14" height="52" rx="6" fill="#3b2415"/>
<path d="M232 260q28 8 34 46l6 18 2-22h32l-4 48q-4 30-34 28-30-4-38-46z" fill="url(#${id})"/><path d="M268 306q-4-34 16-34t20 34z" fill="${skin}"/><path d="M270 284h28M270 294h30" stroke="${shade}" stroke-width="3" stroke-linecap="round"/></g>`;
// The grill stands in front of him. Its smoke turns into the joke.
const grill = `<g class="grill"><path d="M-56 386l-14 60M58 386l14 60" stroke="#3a454c" stroke-width="9"/><path d="M-82 330H84q-4 64-83 66-79-2-83-66z" fill="#c8242b"/><path d="M-70 352q10 32 50 38" stroke="#fff" stroke-opacity=".45" stroke-width="7" stroke-linecap="round" fill="none"/><rect x="-90" y="320" width="182" height="13" rx="6" fill="#3a454c"/>
<path d="M-62 320q0-17 27-17t27 17z" fill="#7a3b1c"/><path d="M-60 313h50" stroke="#ffc629" stroke-width="5"/><rect x="8" y="305" width="66" height="15" rx="7.5" fill="#b9402a"/><path d="M18 309l6 7M34 309l6 7M50 309l6 7" stroke="#6b1d12" stroke-width="3" stroke-linecap="round"/>
<g class="steam" fill="#fff"><circle cx="-34" cy="282" r="13"/><circle cx="-52" cy="254" r="18"/><circle cx="36" cy="284" r="9"/></g></g>`;

const DAD = `<svg class="who-dad" viewBox="0 0 320 420"><defs>${shirt('flannel', '#1f8a8a', '#ffe9ef', '#0e5f63')}</defs>
${spatula('flannel')}
${body('flannel', '#fff', '#c8242b', '<text x="160" y="336" font-size="25">GRILL</text><text x="160" y="362" font-size="21">SERGEANT</text>')}
<g class="head">${neck}${face}
<path d="M98 120v34h10l4-40zM222 120v34h-10l-4-40z" fill="#6b4a32"/>
<path d="M112 196q14 34 48 34t48-34q-4 40-48 40t-48-40z" fill="#6b4a32" fill-opacity=".22"/>
${glasses}${eyes}
<path d="M160 152q-15 22-9 28 9 6 18 0 6-6-9-28z" fill="${shade}"/><path d="M150 166q10-6 20 0" stroke="#fff" stroke-width="7" stroke-linecap="round" fill="none"/>
${mouths}
<path class="stache" d="M114 200q4-22 26-22 14 0 20 6 6-6 20-6 22 0 26 22-12 4-24-2-12-5-22-5t-22 5q-12 6-24 2z" fill="#5d3f2a"/>
${brow('l', '#5d3f2a', 9)}${brow('r', '#5d3f2a', 9)}
<path d="M104 92l8-40q4-12 48-12t48 12l8 40z" fill="#f0e2b6"/><path d="M104 92l3-16q52-9 106 0l3 16z" fill="#d8b96a"/><path d="M104 92q-26 6-34 22 88-26 180 0-8-16-34-22-56-9-112 0z" fill="#e3d09a"/><circle cx="196" cy="72" r="9" fill="#c8242b"/></g>
${grill}
</svg>`;

const MOM = `<svg class="who-mom" viewBox="0 0 320 420"><defs>${shirt('gingham', '#ffc629', '#fff', '#d48f00')}</defs>
<path d="M84 150q-10-106 76-106t76 106q2 54 12 84-88 30-176 0 10-30 12-84z" fill="#8a3f24"/>
${spatula('gingham')}
${body('gingham', '#17324d', '#fff', '<text x="160" y="336" font-size="22">I MADE</text><text x="160" y="361" font-size="22">THE SALAD</text>')}
<g class="head">${neck}${face}
${glasses}${eyes}
<path d="M160 154q-11 20-6 25 6 4 12 0 5-5-6-25z" fill="${shade}"/>
${mouths}
${brow('l', '#6d2f1a', 6)}${brow('r', '#6d2f1a', 6)}
<path d="M96 138q-4-88 66-88 66 0 62 88-10-44-44-58-34 30-84 58z" fill="#a04e2e"/>
<path d="M110 88q0-50 50-50t50 50z" fill="#fff"/><path d="M110 88l2-16q48-9 96 0l2 16z" fill="#c8242b"/><path d="M110 86q-42 6-56 26 106-32 212 0-14-20-56-26-50-8-100 0z" fill="#f4f6f7"/>
<circle cx="98" cy="166" r="5" fill="#ffc629"/><circle cx="222" cy="166" r="5" fill="#ffc629"/></g>
${grill}
</svg>`;

// The sun, and the neighbors' side of the fence
const WALL = `<svg class="sun" viewBox="0 0 120 120"><g stroke="#ffc629" stroke-width="7" stroke-linecap="round"><path d="M60 6v12M60 102v12M6 60h12M102 60h12M22 22l8 8M90 90l8 8M98 22l-8 8M30 90l-8 8"/></g><circle cx="60" cy="60" r="33" fill="#ffc629"/><path d="M37 52h46l-3 11q-3 6-10 6t-9-9h-2q-2 9-9 9t-10-6z" fill="#17324d"/><path d="M48 78q12 8 24 0" stroke="#17324d" stroke-width="4" stroke-linecap="round" fill="none"/></svg>`;

module.exports = { id: 'backyard', name: 'In the backyard', color: '#9bdcff', fonts: ['looks/cabin', 'looks/lilita'], DAD, MOM, WALL,
  place: 'behind the grill', back: 'Back to the backyard', chest: 'Sorted by subject, in the coolers. Dad packed one for every kind of guest.' };
