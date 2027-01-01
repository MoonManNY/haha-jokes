// Shows a covered punchline once somebody asks for it. Goes with cover.css.
(() => {
  const uncover = punch => {
    punch.classList.remove('covered');
    ['role', 'tabindex', 'aria-label'].forEach(a => punch.removeAttribute(a));
  };
  document.addEventListener('click', e => { const punch = e.target.closest('.covered'); if (punch) uncover(punch); });
  document.addEventListener('keydown', e => {
    if (!['Enter', ' '].includes(e.key) || !e.target.matches('.covered')) return;
    e.preventDefault();
    uncover(e.target);
  });
})();
