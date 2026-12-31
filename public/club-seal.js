// The seal of the members' club: on the welcome screen, the invitation, the members' room and its card.
// The Latin stays untranslated. id keeps two seals on one page apart.
function clubSeal(id) {
  const scallops = Array.from({ length: 24 }, (_, i) =>
    `<circle cx="${(100 + 88 * Math.cos(i * Math.PI / 12)).toFixed(2)}" cy="${(100 + 88 * Math.sin(i * Math.PI / 12)).toFixed(2)}" r="12"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" class="club-seal" width="200" height="200" viewBox="0 0 200 200" aria-hidden="true">
    <defs><path id="${id}Ring" d="M100 100m-69 0a69 69 0 1 1 138 0a69 69 0 1 1 -138 0"/>
      <radialGradient id="${id}Gold" cx=".35" cy=".3"><stop offset="0" stop-color="#fff0c2"/><stop offset=".5" stop-color="#ffcf6b"/><stop offset="1" stop-color="#b9781f"/></radialGradient></defs>
    <g fill="#b9781f">${scallops}</g>
    <circle cx="100" cy="100" r="90" fill="url(#${id}Gold)"/>
    <circle cx="100" cy="100" r="60" fill="#a3123a" stroke="#7a4a0c" stroke-width="2"/>
    <text fill="#5d0a24" font-size="16.5" font-weight="900" font-family="Georgia,serif"><textPath href="#${id}Ring" textLength="426">HABEO EMAILUM ★ ERGO HAHA ★ </textPath></text>
    <text x="100" y="127" font-size="76" text-anchor="middle">😂</text>
  </svg>`;
}
