// A sample shop page that uses the widget exactly as a real one would.
const $ = (id) => document.getElementById(id), line = (chat) => `<script src="${location.origin}/widget.js"\n        data-chat="${chat}" async></script>`;
$('code').textContent = line(location.origin + '/c/…');
$('fix').onclick = async () => {
  $('fix').disabled = true; $('fix').textContent = 'Opening…'; $('err').textContent = '';
  try {
    const r = await fetch('/api/demo', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ reason: 'CUSTOMER_NOT_REACHABLE', language: $('lang').value }) }), d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error ?? 'The server is waking up. Please try again in a minute.');
    const s = document.createElement('script'); s.src = '/widget.js'; s.dataset.chat = location.origin + d.url; s.dataset.open = ''; s.onerror = () => { $('err').textContent = 'The chat could not load. Please try again.'; }; document.body.append(s); $('code').textContent = line(location.origin + d.url);
  } catch (e) { $('err').textContent = e instanceof TypeError ? 'No connection. Please try again.' : e.message; }
  $('fix').disabled = false; $('fix').textContent = 'Fix my delivery';
};
