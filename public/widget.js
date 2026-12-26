/**
 * The delivery chat on any website, with one line:
 *   <script src="https://YOUR-HOST/widget.js" data-chat="SECRET-CHAT-LINK" async></script>
 * It adds one button in the corner. The chat itself stays on our server in a frame, so the shop's page can neither read nor change it.
 */
(() => {
  const me = document.currentScript, home = new URL(me.src).origin, given = me.dataset.chat ?? '';
  const token = /(?:^|\/c\/)([\w-]{10,64})\/?$/.exec(given.trim())?.[1]; if (!token) { console.warn('Delivery chat: data-chat needs the chat link'); return; }
  document.getElementById('delivery-chat')?.remove();
  const host = document.createElement('div'); host.id = 'delivery-chat'; const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>
    :host{all:initial}button{font:600 16px/1.2 system-ui,sans-serif;cursor:pointer;border:0}
    #open{position:fixed;right:18px;bottom:18px;z-index:2147483000;background:#0b7a4b;color:#fff;border-radius:28px;padding:15px 20px;box-shadow:0 6px 22px #0004;display:flex;gap:9px;align-items:center}
    #open i{display:none;width:11px;height:11px;border-radius:50%;background:#ffcf4d}#open.new i{display:block}button:focus-visible{outline:3px solid #7cc3a0;outline-offset:2px}
    #box{position:fixed;right:18px;bottom:82px;z-index:2147483000;width:min(400px,calc(100vw - 24px));height:min(680px,calc(100dvh - 100px));background:#fff;border-radius:18px;overflow:hidden;box-shadow:0 14px 50px #0005}
    #box[hidden]{display:none}iframe{width:100%;height:100%;border:0;display:block}@media(max-width:480px){#box{right:12px}}
  </style><div id="box" role="dialog" hidden></div><button id="open" type="button" aria-expanded="false"><i></i><span></span></button>`;
  const box = root.getElementById('box'), button = root.getElementById('open'), label = button.querySelector('span'), frame = document.createElement('iframe'), text = me.dataset.label || 'Delivery help';
  frame.src = `${home}/c/${token}`; frame.allow = 'microphone; geolocation'; frame.title = text; box.setAttribute('aria-label', text); label.textContent = text;
  const show = (on) => { if (on && !frame.isConnected) box.append(frame); box.hidden = !on; button.setAttribute('aria-expanded', String(on)); label.textContent = on ? 'Close' : text; if (on) button.classList.remove('new'); };
  button.onclick = () => show(box.hidden);
  // The chat says only that something new arrived, never what.
  addEventListener('message', (e) => { if (e.origin === home && e.source === frame.contentWindow && e.data?.deliveryChat === 'new' && box.hidden) button.classList.add('new'); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !box.hidden) { show(false); button.focus(); } });
  const add = () => { document.body.append(host); if (me.dataset.open !== undefined) show(true); }; document.body ? add() : addEventListener('DOMContentLoaded', add);
})();
