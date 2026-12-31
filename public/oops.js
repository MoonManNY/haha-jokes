// Tells our own server when something on the page breaks (see error-reports.js), at most 5 times a visit.
// It sends the error, the page and the look, and nothing about who the visitor is.
(() => {
  let left = 5;
  const told = new Set();
  const tell = error => {
    const message = String(error?.message ?? error ?? '');
    if (!message || told.has(message) || left < 1) return;
    told.add(message); left--;
    fetch('/api/oops', {
      method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: error?.name, message: message.slice(0, 1000), stack: String(error?.stack || '').slice(0, 8000),
        page: location.pathname, look: window.LOOK?.look
      })
    }).catch(() => {});
  };
  addEventListener('error', e => tell(e.error || { name: 'Error', message: e.message, stack: `@${e.filename}:${e.lineno}:${e.colno}` }));
  addEventListener('unhandledrejection', e => tell(e.reason));
})();
