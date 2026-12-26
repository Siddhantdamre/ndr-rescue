/**
 * Keeps a page up to date the moment something changes. The server only says "something is new"; the page then asks for it
 * as usual. `on` is false while the line is down, and the page then asks on its own clock, so nothing is ever missed.
 */
function live(url, changed, gap = 0) {
  const line = { on: false }; let ended = false, es = null, again = 0, running = false, more = false, last = 0;
  const run = async () => { // one at a time, so an older answer can never land on top of a newer one
    if (running) { more = true; return; } running = true;
    do { more = false; const wait = last + gap - Date.now(); if (wait > 0) await new Promise((r) => setTimeout(r, wait)); last = Date.now(); try { await changed(); } catch { /* the page shows its own errors */ } } while (more);
    running = false;
  };
  const shut = () => { clearTimeout(again); es?.close(); es = null; line.on = false; };
  const open = () => {
    if (ended || es || document.hidden || !window.EventSource) return; clearTimeout(again); es = new EventSource(url);
    es.addEventListener('change', () => { line.on = true; run(); });
    es.onerror = () => { line.on = false; if (es?.readyState === 2) { shut(); again = setTimeout(open, 20_000); } }; // 2: refused, so the browser will not try again by itself
  };
  // A page nobody looks at holds no line.
  document.addEventListener('visibilitychange', () => (document.hidden ? shut() : open()));
  addEventListener('pagehide', shut); addEventListener('pageshow', open); open(); line.close = () => { ended = true; shut(); }; return line;
}
