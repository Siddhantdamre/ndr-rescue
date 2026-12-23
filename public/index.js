const f = document.getElementById('f'), err = document.getElementById('err'), b = f.querySelector('button');
f.addEventListener('submit', async (e) => {
  e.preventDefault(); err.textContent = ''; b.disabled = true; b.textContent = 'Creating the delivery…';
  try {
    const r = await fetch('/api/demo', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ reason: f.reason.value, language: f.language.value }) });
    const d = await r.json(); if (!r.ok) throw new Error(d.error);
    location.href = d.url;
  } catch (x) { err.textContent = x.message || 'Could not reach the server.'; b.disabled = false; b.textContent = 'Open the chat'; }
});
