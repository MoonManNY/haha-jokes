// The Sunday comics: the joke is a strip of panels, in ink, and the punchline waits in the last one
const INK = '#111', skin = '#ffcf9f', shade = '#f2a56b';
const line = (w = 5) => `stroke="${INK}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;

const eyes = `<g fill="#fff" ${line()}><circle cx="131" cy="141" r="25"/><circle cx="189" cy="141" r="25"/></g><path d="M156 138q4-3 8 0" fill="none" ${line()}/><g class="eyes" fill="${INK}"><circle cx="137" cy="143" r="7"/><circle cx="183" cy="143" r="7"/></g>`;
const mouths = `<path class="m m-tell" d="M142 206q18 11 38-4" fill="none" ${line()}/><path class="m m-flat" d="M142 208h38" fill="none" ${line()}/>
<g class="m m-open"><path d="M130 199h60q0 36-30 36t-30-36z" fill="#8a1020" ${line()}/><path d="M134 201h52l-3 10h-46z" fill="#fff"/><path d="M144 226q16-11 32 0-7 8-16 8t-16-8z" fill="#ff6b6b"/></g>`;
const head = `<path d="M134 200h52v46q-26 22-52 0z" fill="${shade}" ${line()}/><circle cx="97" cy="148" r="15" fill="${skin}" ${line()}/><circle cx="223" cy="148" r="15" fill="${skin}" ${line()}/><path d="M92 148q5-5 9 1M228 148q-5-5-9 1" fill="none" ${line(3)}/>
<path d="M100 110q0-50 60-50t60 50v48q0 76-60 76t-60-76z" fill="${skin}" ${line()}/>`;
const nose = `<path d="M150 176q-10-14 10-24 20 10 10 24-10 7-20 0z" fill="${shade}" ${line()}/>`;
const dots = (id, base, dot) => `<pattern id="${id}" width="12" height="12" patternUnits="userSpaceOnUse"><rect width="12" height="12" fill="${base}"/><circle cx="3" cy="3" r="2.7" fill="${dot}"/><circle cx="9" cy="9" r="2.7" fill="${dot}"/></pattern>`;
const body = id => `<g class="arm-right"><path d="M234 262q36 18 36 88l-2 66h-42l2-70z" fill="url(#${id})" ${line()}/><path d="M222 408h50v10q0 22-25 22t-25-22z" fill="${skin}" ${line()}/></g>
<path d="M58 424V300q0-52 64-64l14-4q24 18 48 0l14 4q64 12 64 64v124z" fill="url(#${id})" ${line()}/>`;
const mug = (id, color, word) => `<g class="arm-left"><path d="M84 264q-36 22-38 66l-2 32q0 20 22 20h48v-40H88l8-40z" fill="url(#${id})" ${line()}/><path d="M26 268h58v54q0 8-8 8H34q-8 0-8-8z" fill="${color}" ${line()}/><path d="M26 280q-20 0-20 17t20 17" fill="none" ${line(7)}/><text x="55" y="293" text-anchor="middle" font-family="Bangers,sans-serif" font-size="19" fill="${INK}">${word}</text>
<path class="steam" d="M42 256q-7-9 0-18t0-18M66 256q-7-9 0-18t0-18" fill="none" ${line(4)}/><path d="M32 306h44q10 0 10 9t-10 9q9 2 7 10t-10 8H48q-16 0-16-18z" fill="${skin}" ${line()}/><path d="M46 324h28" ${line(3)}/></g>`;

const DAD = `<svg class="who-dad" viewBox="0 0 320 420"><defs>${dots('flannel', '#2aa5e8', '#0b62b8')}</defs>
${body('flannel')}
<path d="M132 234q28 22 56 0l-8 30-20 20-20-20z" fill="#fff" ${line()}/><path d="M132 231l-18 9 22 44 24-4zM188 231l18 9-22 44-24-4z" fill="#2aa5e8" ${line()}/><path d="M160 286v138" ${line()}/><g fill="#fff" ${line(3)}><circle cx="172" cy="312" r="5"/><circle cx="172" cy="352" r="5"/><circle cx="172" cy="392" r="5"/></g>
<g class="head">${head}
<path d="M98 118v36h10l6-38zM222 118v36h-10l-6-38z" fill="#4a2a18"/>
${eyes}${nose}${mouths}
<path class="stache" d="M108 202q0-26 30-26 14 0 22 8 8-8 22-8 30 0 30 26-14 8-28 0-10-6-24-6t-24 6q-14 8-28 0z" fill="#4a2a18" ${line()}/>
<path class="brow brow-l" d="M106 110q22-14 48-4" fill="none" stroke="${INK}" stroke-width="12" stroke-linecap="round"/><path class="brow brow-r" d="M166 106q26-10 48 4" fill="none" stroke="${INK}" stroke-width="12" stroke-linecap="round"/>
<path d="M92 94q0-64 68-64t68 64q-68-18-136 0z" fill="#e5262b" ${line()}/><path d="M120 48q-14 12-17 32" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round"/><path d="M84 98q76-28 152 0 10 14-4 16-72-20-144 0-14-2-4-16z" fill="#b01318" ${line()}/><text x="160" y="76" text-anchor="middle" font-family="Bangers,sans-serif" font-size="36" fill="#fff" ${line(3)} paint-order="stroke">DAD</text></g>
${mug('flannel', '#fff', '#1')}
</svg>`;

const MOM = `<svg class="who-mom" viewBox="0 0 320 420"><defs>${dots('gingham', '#ff6fa8', '#d4266f')}</defs>
<path d="M82 150q-12-112 78-112t78 112q0 54 14 84-22 16-50 8H118q-28 8-50-8 14-30 14-84z" fill="#7a2fa0" ${line()}/>
${body('gingham')}<path d="M126 234q34 44 68 0" fill="${shade}" ${line()}/><g fill="#fff" ${line(3)}><circle cx="132" cy="250" r="7"/><circle cx="146" cy="260" r="7"/><circle cx="160" cy="264" r="7"/><circle cx="174" cy="260" r="7"/><circle cx="188" cy="250" r="7"/></g>
<g class="head">${head}
${eyes}<path d="M108 126l-9-7M112 119l-6-10M212 126l9-7M208 119l6-10" fill="none" ${line(4)}/>${nose}${mouths}
<path class="brow brow-l" d="M110 108q20-10 42-3" fill="none" stroke="${INK}" stroke-width="7" stroke-linecap="round"/><path class="brow brow-r" d="M168 105q22-7 42 3" fill="none" stroke="${INK}" stroke-width="7" stroke-linecap="round"/>
<path d="M94 140q-8-94 68-94 72 0 64 94-10-46-46-58-32 34-86 58z" fill="#9a45c4" ${line()}/><g fill="#ffd91a" ${line(3)}><circle cx="97" cy="172" r="7"/><circle cx="223" cy="172" r="7"/></g></g>
${mug('gingham', '#ffd91a', 'MOM')}
</svg>`;

// The two panels. What is in them comes from the page; here are only the frames, and the question mark over the last one.
const WALL = '<div class="panel one"></div><div class="panel two"><b>?</b></div>';

module.exports = { id: 'comics', name: 'In the Sunday comics', color: '#ffd91a', fonts: ['looks/comic', 'looks/bangers'], DAD, MOM, WALL,
  place: 'in this panel', back: 'Back to the comics', chest: 'Sorted by subject, one comic book for each. Dad still has them all. Mom knows.' };
