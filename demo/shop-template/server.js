// server.js: Marlow, a small coffee roaster in Hackney. Pick a user with ?user=olivia | james | harriet
const express = require('express');
const users = require('./users');
const { createFlags } = require('./flags');
const { layout, esc } = require('./ui');

const OUTAGE = process.argv.includes('--outage');
const PORT = Number(process.env.PORT) || 3000;
const flags = createFlags({ outage: OUTAGE });
const app = express();

const pickUser = (req) => users[req.query.user] || users.olivia;

const COFFEE = [
  { name: 'House Blend', note: 'Chocolate, hazelnut, a little brown sugar.', price: '£11', weight: '250g', bag: '#D9D2C5' },
  { name: 'Ethiopia Guji', note: 'Bergamot, peach and jasmine. Light roast.', price: '£14', weight: '250g', bag: '#CBD5CE' },
  { name: 'Colombia Decaf', note: 'Red apple and caramel, sugarcane processed.', price: '£12', weight: '250g', bag: '#CFD6DF' },
];

function page(req, res, { user, f, title, body, status = 200, theme = 'light' }) {
  const nav = [['/', 'Shop']];
  // #flag:new_checkout
  nav.push(['/checkout', 'Basket']);
  // #end
  // #flag:search_v2
  nav.push(['/search', 'Search']);
  // #end
  // #flag:pro_export
  nav.push(['/export', 'Orders']);
  // #end
  // #flag:admin_panel
  nav.push(['/admin', 'Admin']);
  // #end
  nav.push(['/status', 'Status']);
  res.status(status).send(layout({ title, body, theme, user, users, path: req.path, nav, view: f, outage: OUTAGE }));
}

app.get('/', async (req, res) => {
  const user = pickUser(req);
  const f = await flags.forUser(user);
  let theme = 'light';
  // #flag:dark_mode
  if (f.isFeatureEnabled('dark_mode')) theme = 'dark';
  // #end
  let notice = '';
  // #flag:old_banner
  if (f.isFeatureEnabled('old_banner')) notice = '<p class="notice">Winter sale: free delivery on every order this week.</p>';
  // #end
  let club = { deal: false, price: '£12' };
  // #flag:pricing_test
  if (f.isFeatureEnabled('pricing_test') && f.getFeatureValue('pricing_test') === 'discount') club = { deal: true, price: '£6' };
  // #end
  const shelf = COFFEE.map((c) => `<article class="product">
    <div class="bag"><div style="background:${c.bag}"><span>MARLOW<br>${esc(c.name)}</span></div></div>
    <div class="row"><h3>${esc(c.name)}</h3><span>${c.price}</span></div>
    <p class="muted">${esc(c.note)}</p>
  </article>`).join('');
  page(req, res, {
    user, f, theme, title: 'Shop',
    body: `${notice}
<section class="hero">
  <h1><span>Roasted in Hackney.</span><span>At your door by Friday.</span></h1>
  <p>Small-batch speciality coffee, roasted every Tuesday and sent out the same week. Pause or cancel whenever you like.</p>
</section>
<section class="shelf" aria-label="Coffee">${shelf}</section>
<section class="club${club.deal ? ' deal' : ''}">
  <div>${club.deal ? '<span class="tag">Half price for your first month</span>' : ''}
    <h2>Marlow Club</h2>
    <ul><li>A fresh bag every fortnight</li><li>Free UK delivery</li><li>Download your order history</li></ul></div>
  <div class="amount">${club.deal ? '<s>£12</s>' : ''}<b>${club.price}</b><span class="muted">per month</span></div>
</section>`,
  });
});

// #flag:new_checkout
function legacyCheckout() {
  throw new Error('LegacyCheckoutError: checkout v1 was removed when new_checkout reached 100%');
}

app.get('/checkout', async (req, res) => {
  const user = pickUser(req);
  const f = await flags.forUser(user);
  let status = 200;
  let payments = '<p class="note ok">Card, Apple Pay and Google Pay are available.</p>';
  // #flag:disable_payments
  if (f.isFeatureEnabled('disable_payments')) {
    payments = '<p class="note warn">Payments are paused for maintenance. Your basket is saved; please try again shortly.</p>';
    status = 503;
  }
  // #end
  let checkout;
  if (f.isFeatureEnabled('new_checkout')) {
    checkout = `<div class="cols">
  <div><div class="line"><span>Ethiopia Guji, 250g</span><span>£14.00</span></div>
    <div class="line"><span>Delivery</span><span class="muted">Free</span></div>
    <div class="line total"><span>Total</span><span>£14.00</span></div></div>
  <div><p class="muted" style="margin-bottom:16px">Arrives by Friday with Royal Mail Tracked 24.</p>
    <button class="btn"${status !== 200 ? ' disabled' : ''}>Pay £14.00</button></div>
</div>`;
  } else {
    try {
      legacyCheckout();
    } catch (err) {
      status = 500;
      checkout = `<div class="crash"><b>The basket could not load</b>${esc(err.message)}
    at legacyCheckout (server.js)
    at /checkout (server.js)
    at Layer.handle (express/lib/router/layer.js)</div>`;
    }
  }
  page(req, res, { user, f, title: 'Basket', status, body: `<div class="page-head"><h1 class="rise">Basket</h1></div>${payments}${checkout}` });
});
// #end

// #flag:admin_panel
app.get('/admin', async (req, res) => {
  const user = pickUser(req);
  const f = await flags.forUser(user);
  if (!f.isFeatureEnabled('admin_panel')) {
    return page(req, res, {
      user, f, title: 'Admin', status: 403,
      body: `<div class="gate rise"><div class="mark">403</div><h2>Staff only</h2><p>${esc(user.name)} is signed in as a ${esc(user.role)}. Ask a Marlow admin if you need access.</p><a class="btn quiet" href="/?user=${user.id}">Back to the shop</a></div>`,
    });
  }
  const staff = user.role === 'admin';
  page(req, res, {
    user, f, title: 'Admin',
    body: `<div class="page-head"><h1 class="rise">Admin</h1><span class="chip${staff ? '' : ' bad'}">Signed in as ${esc(user.name)}, ${esc(user.role)}</span></div>
<div class="stats"><div><span class="muted">Orders today</span><b>312</b></div><div><span class="muted">Revenue today</span><b>£4,180</b></div><div><span class="muted">Club members</span><b>2,946</b></div></div>
<div class="actions"><button class="btn">Edit prices</button><button class="btn quiet">Issue refunds</button><button class="btn warn">Delete customer accounts</button></div>`,
  });
});
// #end

// #flag:pro_export
app.get('/export', async (req, res) => {
  const user = pickUser(req);
  const f = await flags.forUser(user);
  if (!f.isFeatureEnabled('pro_export')) {
    return page(req, res, {
      user, f, title: 'Orders', status: 403,
      body: `<div class="gate rise"><div class="mark">£</div><h2>Order history is a Club feature</h2><p>Join Marlow Club to download every order as a spreadsheet.</p><a class="btn" href="/?user=${user.id}">See Marlow Club</a></div>`,
    });
  }
  const rows = [['M-2041', '24 Nov 2026', 'Ethiopia Guji', '£14.00'], ['M-1987', '10 Nov 2026', 'House Blend', '£11.00'], ['M-1932', '27 Oct 2026', 'Colombia Decaf', '£12.00']];
  const csv = 'order,date,coffee,total\n' + rows.map((r) => r.join(',')).join('\n');
  page(req, res, {
    user, f, title: 'Orders',
    body: `<div class="page-head"><h1 class="rise">Your orders</h1><a class="btn quiet" download="marlow-orders.csv" href="data:text/csv;charset=utf-8,${encodeURIComponent(csv)}">Download CSV</a></div>
<table><thead><tr><th>Order</th><th>Date</th><th>Coffee</th><th>Total</th></tr></thead><tbody>
${rows.map((r) => `<tr><td>${r[0]}</td><td>${r[1]}</td><td>${esc(r[2])}</td><td>${r[3]}</td></tr>`).join('')}
</tbody></table>`,
  });
});
// #end

// #flag:search_v2
app.get('/search', async (req, res) => {
  const user = pickUser(req);
  const f = await flags.forUser(user);
  const q = String(req.query.q || 'something fruity');
  const v2 = f.isFeatureEnabled('search_v2');
  const hits = v2 ? [COFFEE[1]] : COFFEE.filter((c) => (c.name + c.note).toLowerCase().includes(q.toLowerCase()));
  page(req, res, {
    user, f, title: 'Search',
    body: `<div class="page-head"><h1 class="rise">Search</h1><span class="chip">${v2 ? 'Search v2' : 'Classic search'}</span></div>
<form class="search" action="/search"><input type="hidden" name="user" value="${user.id}"><input aria-label="Search coffee" name="q" value="${esc(q)}"><button class="btn">Search</button></form>
${hits.length ? hits.map((c) => `<div class="result"><h3>${esc(c.name)}</h3><p class="muted">${esc(c.note)}</p></div>`).join('') : `<div class="result"><p class="muted">Nothing matches "${esc(q)}". Try a coffee name, like Guji.</p></div>`}`,
  });
});
// #end

app.get('/status', async (req, res) => {
  const user = pickUser(req);
  const all = Object.values(users);
  const views = await Promise.all(all.map((u) => flags.forUser(u)));
  const f = views[all.indexOf(user)];
  const keys = flags.known();
  const cell = (v, k) => {
    const on = v.isFeatureEnabled(k);
    const val = v.getFeatureValue(k);
    return `<span class="v${on ? ' on' : ''}">${on ? (val != null ? esc(val) : 'on') : 'off'}</span>`;
  };
  const head = { flagsmith: ['live', 'Live from Flagsmith'], snapshot: ['snap', 'Running on the offline snapshot'], fallbacks: ['fb', 'Running on code fallbacks'] }[f.source];
  page(req, res, {
    user, f, title: 'Status',
    body: `<div class="status-head rise"><span class="dot ${head[0]}"></span><h1>${head[1]}</h1></div>
<p class="muted" style="margin-bottom:40px">${OUTAGE ? 'Flagsmith is unreachable (simulated outage).' : 'Flagsmith is reachable.'} Offline snapshot ${flags.hasSnapshot ? 'present' : 'not present'}.</p>
<table class="matrix"><thead><tr><th>Flag</th>${all.map((u) => `<th>${esc(u.name)}<br><span style="font-weight:400">${esc(u.role)}, ${esc(u.plan)}</span></th>`).join('')}</tr></thead>
<tbody>${keys.map((k) => `<tr><td>${esc(k)}</td>${views.map((v) => `<td>${cell(v, k)}</td>`).join('')}</tr>`).join('')}</tbody></table>`,
  });
});

app.listen(PORT, () => {
  console.log(`Marlow on http://localhost:${PORT}  (${OUTAGE ? 'OUTAGE mode: Flagsmith unreachable' : 'normal mode'})`);
  if (!process.env.FLAGSMITH_SERVER_KEY) console.log('Warning: FLAGSMITH_SERVER_KEY is not set in .env');
});
