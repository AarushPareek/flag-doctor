// ui.js: Marlow look and feel. Layout, styles and the flag inspector.
// No flag names live here: pages pass in what they read.

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const SOURCE = {
  flagsmith: { label: 'Live from Flagsmith', cls: 'live' },
  snapshot: { label: 'Offline snapshot', cls: 'snap' },
  fallbacks: { label: 'Code fallbacks', cls: 'fb' },
};

const CSS = `
:root{
  --ink:#1C2127;--muted:#6B717A;--line:#E6E7EA;--bg:#FFFFFF;--soft:#F6F6F4;
  --green:#1F5C46;--green-soft:#E8F0EC;--red:#B4322E;--red-soft:#F8EAE9;--blue:#2B5DA8;--amber:#9A6A12;--amber-soft:#F7F0E1;
  --font:'Instrument Sans',ui-sans-serif,system-ui,-apple-system,'Segoe UI',sans-serif;
  --ease:cubic-bezier(.2,.7,.2,1);
}
body.dark{--ink:#ECEDEF;--muted:#9CA1A9;--line:#2A2F36;--bg:#14171B;--soft:#1B1F24;--green-soft:#1A2C25;--red-soft:#33201F;--amber-soft:#2E2718}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--ink);font:400 16px/1.6 var(--font);padding-bottom:120px;-webkit-font-smoothing:antialiased}
a{color:inherit;text-decoration:none}
:focus-visible{outline:2px solid var(--green);outline-offset:3px;border-radius:4px}
.wrap{max-width:1040px;margin:0 auto;padding-left:28px;padding-right:28px}
h1,h2,h3{margin:0;font-weight:600;letter-spacing:-.025em;line-height:1.1}
h1{font-size:clamp(34px,4.6vw,52px)}
h2{font-size:26px}
h3{font-size:17px;letter-spacing:-.01em}
p{margin:0}
.muted{color:var(--muted)}

/* header */
header{border-bottom:1px solid var(--line)}
header .wrap{display:flex;align-items:center;gap:32px;height:64px}
.brand{font-weight:700;font-size:19px;letter-spacing:-.03em;display:flex;align-items:center;gap:8px}
.brand i{width:9px;height:9px;border-radius:50%;background:var(--green);display:inline-block}
nav{display:flex;gap:24px;font-size:15px}
nav a{color:var(--muted);padding:6px 0;border-bottom:1.5px solid transparent;transition:color .2s}
nav a:hover{color:var(--ink)}
nav a[aria-current]{color:var(--ink);border-color:var(--ink)}
.who{margin-left:auto;display:flex;align-items:center;gap:2px;font-size:14px;background:var(--soft);border-radius:999px;padding:3px}
.who a{padding:5px 12px;border-radius:999px;color:var(--muted);transition:background .2s,color .2s}
.who a[aria-current]{background:var(--bg);color:var(--ink);box-shadow:0 1px 2px rgba(28,33,39,.08)}
@media (max-width:760px){header .wrap{height:auto;flex-wrap:wrap;padding-top:14px;padding-bottom:14px;gap:14px}.who{margin-left:0}}

main.wrap{padding-top:72px;padding-bottom:40px}

/* hero */
.hero{display:grid;grid-template-columns:1.3fr 1fr;gap:48px;align-items:end;padding-bottom:64px;border-bottom:1px solid var(--line)}
@media (max-width:760px){.hero{grid-template-columns:1fr}}
.hero{grid-template-columns:1.6fr 1fr}
.hero h1{font-size:clamp(38px,5.2vw,64px);font-weight:600;letter-spacing:-.045em;line-height:1.02}
.hero h1 span{display:block;white-space:nowrap}
@media (max-width:760px){.hero h1 span{white-space:normal}}
.hero h1 span:last-child{color:var(--green)}
.hero p{font-size:18px;color:var(--muted);max-width:30em}

/* products */
.shelf{display:grid;grid-template-columns:repeat(3,1fr);gap:28px;padding:56px 0}
@media (max-width:760px){.shelf{grid-template-columns:1fr}}
.bag{aspect-ratio:4/5;background:var(--soft);border-radius:4px;display:grid;place-items:center;margin-bottom:16px;overflow:hidden}
.bag div{width:46%;height:68%;border-radius:3px 3px 6px 6px;position:relative;transition:transform .5s var(--ease)}
.product:hover .bag div{transform:translateY(-6px)}
.bag div::before{content:"";position:absolute;left:0;right:0;top:0;height:12%;background:rgba(0,0,0,.06);border-radius:3px 3px 0 0}
.bag span{position:absolute;left:12%;right:12%;bottom:16%;font-size:11px;line-height:1.3;color:rgba(28,33,39,.75);font-weight:600}
.product .row{display:flex;justify-content:space-between;gap:12px;margin-top:2px}

/* club */
.club{display:flex;justify-content:space-between;align-items:center;gap:32px;flex-wrap:wrap;padding:40px 0;border-top:1px solid var(--line)}
.club ul{list-style:none;padding:0;margin:12px 0 0;color:var(--muted)}
.club li::before{content:"";display:inline-block;width:5px;height:5px;border-radius:50%;background:var(--green);margin:0 10px 2px 0}
.amount{text-align:right}
.amount b{display:block;font-size:56px;font-weight:600;letter-spacing:-.04em;line-height:1}
.amount s{color:var(--muted);font-size:20px;margin-right:6px}
.tag{display:inline-block;font-size:13px;font-weight:600;color:var(--amber);background:var(--amber-soft);border-radius:999px;padding:3px 10px;margin-bottom:10px}
.club.deal .amount b{color:var(--amber)}
.notice{font-size:15px;padding:12px 16px;border-radius:6px;background:var(--amber-soft);color:var(--amber);margin-bottom:40px}

/* generic */
.page-head{display:flex;justify-content:space-between;align-items:flex-end;gap:16px;flex-wrap:wrap;margin-bottom:32px}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;border:0;border-radius:999px;padding:11px 20px;font:600 15px/1 var(--font);cursor:pointer;background:var(--ink);color:var(--bg);transition:opacity .2s}
.btn:hover{opacity:.85}
.btn.quiet{background:transparent;color:var(--ink);box-shadow:inset 0 0 0 1px var(--line)}
.btn.warn{background:transparent;color:var(--red);box-shadow:inset 0 0 0 1px currentColor}
.btn[disabled]{opacity:.35;cursor:not-allowed}
.note{display:flex;gap:10px;align-items:center;font-size:15px;padding:12px 16px;border-radius:6px;margin-bottom:24px}
.note::before{content:"";width:7px;height:7px;border-radius:50%;background:currentColor;flex:none}
.note.ok{background:var(--green-soft);color:var(--green)}
.note.warn{background:var(--amber-soft);color:var(--amber)}
.cols{display:grid;grid-template-columns:1.5fr 1fr;gap:48px;align-items:start}
@media (max-width:760px){.cols{grid-template-columns:1fr}}
.line{display:flex;justify-content:space-between;padding:14px 0;border-bottom:1px solid var(--line)}
.line.total{border:0;font-weight:600;font-size:18px}
.crash{border:1px solid var(--line);border-left:3px solid var(--red);border-radius:6px;padding:20px 22px;font:13px/1.75 ui-monospace,'SF Mono',Consolas,monospace;color:var(--muted);white-space:pre-wrap;overflow:auto}
.crash b{display:block;font:600 16px var(--font);color:var(--red);margin-bottom:8px}
.gate{max-width:440px;margin:40px auto;text-align:center}
.gate .mark{width:44px;height:44px;border-radius:50%;margin:0 auto 20px;display:grid;place-items:center;background:var(--soft);color:var(--muted)}
.gate p{margin:10px 0 24px;color:var(--muted)}
.chip{display:inline-flex;align-items:center;gap:8px;font-size:14px;color:var(--muted)}
.chip::before{content:"";width:7px;height:7px;border-radius:50%;background:var(--green)}
.chip.bad{color:var(--red)}.chip.bad::before{background:var(--red)}
.stats{display:grid;grid-template-columns:repeat(3,1fr);border-top:1px solid var(--line);border-bottom:1px solid var(--line);margin-bottom:28px}
.stats div{padding:24px 0}
.stats div+div{padding-left:24px;border-left:1px solid var(--line)}
.stats b{display:block;font-size:32px;font-weight:600;letter-spacing:-.03em}
.actions{display:flex;gap:10px;flex-wrap:wrap}
table{width:100%;border-collapse:collapse;font-size:15px}
th,td{text-align:left;padding:14px 0;border-bottom:1px solid var(--line)}
th{font-weight:500;color:var(--muted);font-size:14px}
.search{display:flex;gap:10px;margin-bottom:12px}
.search input{flex:1;font:400 17px var(--font);padding:12px 18px;border-radius:999px;border:1px solid var(--line);background:var(--bg);color:var(--ink)}
.result{padding:18px 0;border-bottom:1px solid var(--line)}

/* status */
.status-head{display:flex;align-items:center;gap:14px;margin-bottom:8px}
.status-head .dot{width:14px;height:14px}
.matrix th,.matrix td{text-align:center}
.matrix th:first-child,.matrix td:first-child{text-align:left}
.v{display:inline-block;min-width:44px;font-size:14px;font-weight:600;color:var(--muted)}
.v.on{color:var(--ink)}
.v.on::before{content:"";display:inline-block;width:6px;height:6px;border-radius:50%;background:var(--ink);margin-right:7px;vertical-align:2px}

/* flag inspector */
.dot{width:8px;height:8px;border-radius:50%;flex:none;position:relative}
.dot.live{background:#2E9E6B}.dot.snap{background:var(--blue)}.dot.fb{background:var(--red)}
.outage .dot.fb::after{content:"";position:absolute;inset:0;border-radius:50%;background:inherit;animation:ping 1.6s var(--ease) infinite}
@keyframes ping{to{transform:scale(3.2);opacity:0}}
.inspector{position:fixed;left:50%;bottom:20px;transform:translateX(-50%);z-index:10;display:flex;align-items:center;gap:14px;
  max-width:calc(100vw - 32px);padding:10px 12px 10px 16px;border-radius:999px;background:var(--bg);border:1px solid var(--line);
  box-shadow:0 8px 30px rgba(28,33,39,.08);font-size:13px;white-space:nowrap}
.inspector .src{display:flex;align-items:center;gap:8px;font-weight:600}
.inspector .reads{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;min-width:0}
.inspector .read{padding:4px 10px;border-radius:999px;background:var(--soft);color:var(--muted)}
.inspector .read b{font-weight:600;margin-left:6px;color:var(--ink)}
.inspector .read b.off{color:var(--muted);font-weight:500}
.inspector .state{color:var(--muted);padding-left:12px;border-left:1px solid var(--line)}
.outage .inspector .state{color:var(--red)}

/* the one load sequence */
@media (prefers-reduced-motion:no-preference){
  .hero h1 span,.rise{animation:rise .9s var(--ease) both}
  .hero h1 span:nth-child(2){animation-delay:.08s}
  .hero p{animation:rise .9s var(--ease) .18s both}
  .inspector{animation:dock .7s var(--ease) .45s both}
}
@keyframes rise{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
@keyframes dock{from{opacity:0;transform:translate(-50%,24px)}to{opacity:1;transform:translate(-50%,0)}}
`;

function layout({ title, body, theme = 'light', user, users, path, nav, view, outage }) {
  const src = SOURCE[view.source];
  const q = (id) => `?user=${encodeURIComponent(id)}`;
  const navHtml = nav.map(([href, label]) => `<a href="${href}${q(user.id)}"${href === path ? ' aria-current="page"' : ''}>${label}</a>`).join('');
  const who = Object.values(users)
    .map((u) => `<a href="${path}${q(u.id)}" title="${esc(u.role)}, ${esc(u.plan)} plan"${u.id === user.id ? ' aria-current="true"' : ''}>${esc(u.name)}</a>`)
    .join('');
  const reads = [...view.reads()].map(([k, v]) =>
    `<span class="read">${esc(k)}<b class="${v.enabled ? 'on' : 'off'}">${v.enabled ? (v.value != null ? esc(v.value) : 'on') : 'off'}</b></span>`).join('');

  return `<!doctype html><html lang="en-GB"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} | Marlow</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>${CSS}</style></head>
<body class="${theme}${outage ? ' outage' : ''}">
<header><div class="wrap">
  <a class="brand" href="/${q(user.id)}"><i></i>Marlow</a>
  <nav aria-label="Main">${navHtml}</nav>
  <div class="who" aria-label="View the shop as">${who}</div>
</div></header>
<main class="wrap">${body}</main>
<aside class="inspector" aria-label="Flag inspector">
  <span class="src"><span class="dot ${src.cls}"></span>${src.label}</span>
  ${reads ? `<span class="reads">${reads}</span>` : ''}
  <span class="state">${outage ? 'Flagsmith unreachable' : 'Flagsmith reachable'}</span>
</aside>
</body></html>`;
}

module.exports = { layout, esc, SOURCE };
