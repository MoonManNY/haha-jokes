// The drawings on /dad. Moods (data-mood on #dad) pick the mouth and the eyebrows in dad-files/dad.css:
// tell, wait, grin, proud, flat and talk. Mom steps in when a recording has a woman's voice.
const glasses = `<g fill="#eef6f4" fill-opacity=".28" stroke="#2a2320" stroke-width="5"><rect x="106" y="122" width="48" height="38" rx="14"/><rect x="166" y="122" width="48" height="38" rx="14"/></g><path d="M154 138q6-5 12 0" stroke="#2a2320" stroke-width="5" fill="none"/>`;
const eyes = `<g class="eyes" fill="#2a2320"><circle cx="132" cy="142" r="6.5"/><circle cx="188" cy="142" r="6.5"/></g>`;
const mouths = `<path class="m m-tell" d="M143 205q17 9 34-2" stroke="#7a3326" stroke-width="5" stroke-linecap="round" fill="none"/>
<path class="m m-flat" d="M144 207h32" stroke="#7a3326" stroke-width="5" stroke-linecap="round"/>
<g class="m m-open"><path d="M134 199h52q-2 30-26 30t-26-30z" fill="#5d1f1a"/><path d="M137 199h46l-2 8h-42z" fill="#fff"/><path d="M147 223q13-9 26 0-13 11-26 0z" fill="#d9645a"/></g>`;
const skin = '#eab08a', shade = '#d8926c';
const neck = `<path d="M134 200h52v46q-26 22-52 0z" fill="${shade}"/>`;
const face = `<circle cx="98" cy="146" r="15" fill="${shade}"/><circle cx="222" cy="146" r="15" fill="${shade}"/><path d="M100 110q0-50 60-50t60 50v50q0 72-60 72t-60-72z" fill="${skin}"/>`;
const mug = (color, word) => `<g><path d="M28 268h54v52q0 8-8 8H36q-8 0-8-8z" fill="${color}"/><path d="M28 278q-18 0-18 18t18 18" fill="none" stroke="${color}" stroke-width="8"/><text x="55" y="305" text-anchor="middle" font-family="Alfa Slab One,serif" font-size="17" fill="#1f2a2c">${word}</text><path class="steam" d="M44 258q-6-9 0-18t0-18M62 258q-6-9 0-18t0-18" stroke="#fff" stroke-opacity=".5" stroke-width="4" stroke-linecap="round" fill="none"/></g>`;

const body = (id, base, dark, light) => `<defs><pattern id="${id}" width="36" height="36" patternUnits="userSpaceOnUse"><rect width="36" height="36" fill="${base}"/><rect width="14" height="36" fill="${dark}" fill-opacity=".55"/><rect width="36" height="14" fill="${dark}" fill-opacity=".55"/><path d="M25 0v36M0 25h36" stroke="${light}" stroke-width="2.5" stroke-opacity=".8"/></pattern></defs>
<g class="arm-right"><path d="M236 262q34 20 32 92l-4 60h-40l4-70z" fill="url(#${id})"/><path d="M224 400h42v14q0 16-21 16t-21-16z" fill="${skin}"/></g>
<path d="M62 420V300q0-52 62-64l12-4q24 18 48 0l12 4q62 12 62 64v120z" fill="url(#${id})"/>
<path d="M132 234q28 22 56 0l-8 30-20 20-20-20z" fill="#fff"/>
<path d="M132 231l-16 8 22 40 22-5zM188 231l16 8-22 40-22-5z" fill="${base}" stroke="${dark}" stroke-width="2.5" stroke-linejoin="round"/>
<path d="M160 284v136" stroke="${dark}" stroke-width="3"/><g fill="${light}"><circle cx="160" cy="306" r="4"/><circle cx="160" cy="344" r="4"/><circle cx="160" cy="382" r="4"/></g>`;
const mugArm = (id, color, word) => `<g class="arm-left"><path d="M84 262q-34 22-36 66l-2 34q0 18 20 18h46v-38H86l8-40z" fill="url(#${id})"/>${mug(color, word)}<path d="M34 292q0-10 11-10h34q9 0 9 9t-9 9q9 1 8 9t-10 8H48q-14 0-14-14z" fill="${skin}"/></g>`;

const DAD = `<svg class="who-dad" viewBox="0 0 320 420">
${body('flannel', '#b9352c', '#4a1614', '#f3d27a')}
<g class="head">${neck}${face}
<path d="M98 120v34h10l4-40zM222 120v34h-10l-4-40z" fill="#6b4a32"/>
<path d="M112 196q14 34 48 34t48-34q-4 40-48 40t-48-40z" fill="#6b4a32" fill-opacity=".22"/>
${glasses}${eyes}
<path d="M160 152q-15 22-9 28 9 6 18 0 6-6-9-28z" fill="${shade}"/>
${mouths}
<path class="stache" d="M114 200q4-22 26-22 14 0 20 6 6-6 20-6 22 0 26 22-12 4-24-2-12-5-22-5t-22 5q-12 6-24 2z" fill="#5d3f2a"/>
<path class="brow brow-l" d="M110 113q20-12 42-3" stroke="#5d3f2a" stroke-width="9" stroke-linecap="round" fill="none"/>
<path class="brow brow-r" d="M168 110q22-9 42 3" stroke="#5d3f2a" stroke-width="9" stroke-linecap="round" fill="none"/>
<path d="M94 96q-2-62 66-62t66 62q-66-20-132 0z" fill="#22384f"/><path d="M88 98q72-26 144 0 8 12-4 14-68-22-136 0-12-2-4-14z" fill="#182a3c"/><rect x="134" y="48" width="52" height="28" rx="6" fill="#f6c915"/><text x="160" y="69" text-anchor="middle" font-family="Alfa Slab One,serif" font-size="18" fill="#22384f">DAD</text></g>
${mugArm('flannel', '#f4efe4', '#1')}
</svg>`;

const MOM = `<svg class="who-mom" viewBox="0 0 320 420">
<path d="M84 150q-10-106 76-106t76 106q2 54 12 84-88 30-176 0 10-30 12-84z" fill="#8a3f24"/>
${body('gingham', '#2f6ea5', '#16385a', '#e9f2f7')}
<g class="head">${neck}${face}
${glasses}${eyes}
<path d="M160 154q-11 20-6 25 6 4 12 0 5-5-6-25z" fill="${shade}"/>
${mouths}
<path class="brow brow-l" d="M112 112q18-10 38-3" stroke="#6d2f1a" stroke-width="6" stroke-linecap="round" fill="none"/>
<path class="brow brow-r" d="M170 109q20-7 38 3" stroke="#6d2f1a" stroke-width="6" stroke-linecap="round" fill="none"/>
<path d="M96 138q-4-88 66-88 66 0 62 88-10-44-44-58-34 30-84 58z" fill="#a04e2e"/>
<circle cx="98" cy="166" r="5" fill="#f6c915"/><circle cx="222" cy="166" r="5" fill="#f6c915"/></g>
${mugArm('gingham', '#f6c915', 'MOM')}
</svg>`;

// What hangs on the wall. Dad drew the outline of every tool, so he knows when one is missing.
const TOOLS = `<svg class="tools" viewBox="0 0 300 150"><g fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="3" stroke-dasharray="6 5"><path d="M18 20h66v28H62v88H42V48H18z"/><path d="M116 28h100l44 92-16 8-130-50z"/></g>
<path d="M44 46h16v84q0 4-4 4h-8q-4 0-4-4z" fill="#c98b4e"/><path d="M24 24h50q6 0 6 6v14H32q-10-4-8-20z" fill="#b8c4c6"/>
<path d="M150 62l92 54-10 6-112-46z" fill="#c9d3d4"/><path d="M122 34h40q8 0 8 8v22q0 8-8 8h-36q-10 0-10-10V40q0-6 6-6z" fill="#c4282b"/><rect x="128" y="45" width="28" height="15" rx="7" fill="#1f4c52"/></svg>`;
const SOCKET = `<div class="missing"><svg viewBox="0 0 60 60"><circle cx="30" cy="30" r="21" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="3" stroke-dasharray="6 5"/></svg><span class="label">10mm socket</span></div>`;

// The other looks (dad-looks/) put the same face in other clothes
module.exports = { DAD, MOM, TOOLS, SOCKET, parts: { glasses, eyes, mouths, neck, face, skin, shade } };
