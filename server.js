const express = require('express');
const { Pool } = require('pg');
const app = express();
const PORT = process.env.PORT || 3000;

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL?.includes('railway') ? { rejectUnauthorized: false } : false
});

// --- DB INIT ---
async function initDB() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS hits (
      id SERIAL PRIMARY KEY,
      ts TIMESTAMPTZ DEFAULT NOW(),
      domain TEXT,
      tag TEXT,
      action TEXT,
      ip TEXT,
      ua TEXT
    )
  `);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_hits_tag ON hits(tag)`);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_hits_ts ON hits(ts)`);
}

// --- SPARK PAGE (same as your working Cloudflare one) ---
function sparkPage(tag) {
  const destBase = process.env.DEST_URL || 'https://example.com';
  const fanvueUrl = tag
    ? `${destBase}?ref=${encodeURIComponent(tag)}`
    : destBase;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>hey</title>
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{background:#000;display:flex;align-items:center;justify-content:center;min-height:100vh;font-family:system-ui,sans-serif;overflow:hidden}
.wrap{position:relative;width:100%;max-width:430px;text-align:center}
.wrap img{width:100%;border-radius:12px}
.msg{color:#fff;font-size:1.1rem;margin-top:14px;opacity:0;animation:fadeIn .6s .3s forwards}
.btn{display:inline-block;margin-top:18px;padding:12px 32px;background:#0088cc;color:#fff;text-decoration:none;border-radius:28px;font-weight:600;font-size:1rem;opacity:0;animation:fadeIn .6s .6s forwards}
.btn:hover{background:#006fa3}
.cd{color:#888;font-size:.85rem;margin-top:12px;opacity:0;animation:fadeIn .6s .9s forwards}
@keyframes fadeIn{to{opacity:1}}
</style>
</head>
<body>
<div class="wrap">
<img src="/spark.jpg" alt="">
<div class="msg">hey, you made it &#x1F495;</div>
<a class="btn" id="tg" href="#">join my telegram</a>
<div class="cd" id="cd"></div>
</div>
<script>
(function(){
  var tag = new URLSearchParams(location.search).get('k') || '';
  var fanvue = '${fanvueUrl}';

  // log landing
  fetch('/t', {method:'POST', headers:{'Content-Type':'application/json'},
    body: JSON.stringify({a:'land', k:tag, d:location.hostname})}).catch(function(){});

  // telegram click
  document.getElementById('tg').addEventListener('click', function(e){
    e.preventDefault();
    fetch('/t', {method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({a:'telegram', k:tag, d:location.hostname})}).catch(function(){});
    window.location.href = '${process.env.TELEGRAM_URL || '#'}';
  });

  // countdown -> fanvue
  var s = 7;
  var cd = document.getElementById('cd');
  cd.textContent = s + 's';
  var iv = setInterval(function(){
    s--;
    cd.textContent = s + 's';
    if(s <= 0){
      clearInterval(iv);
      fetch('/t', {method:'POST', headers:{'Content-Type':'application/json'},
        body: JSON.stringify({a:'fanvue', k:tag, d:location.hostname})}).catch(function(){});
      window.location.href = fanvue;
    }
  }, 1000);
})();
</script>
</body>
</html>`;
}

// --- DASHBOARD ---
function dashboardPage(data) {
  const { summary, byTag, byDomain, recent } = data;

  const tagRows = byTag.map(r =>
    `<tr><td>${esc(r.tag || '(no tag)')}</td><td>${r.lands}</td><td>${r.telegrams}</td><td>${r.fanvues}</td></tr>`
  ).join('');

  const domainRows = byDomain.map(r =>
    `<tr><td>${esc(r.domain || '(direct)')}</td><td>${r.lands}</td><td>${r.telegrams}</td><td>${r.fanvues}</td></tr>`
  ).join('');

  const recentRows = recent.map(r =>
    `<tr><td>${new Date(r.ts).toLocaleString('en-GB',{timeZone:'Europe/London'})}</td><td>${esc(r.tag||'-')}</td><td>${esc(r.domain||'-')}</td><td>${r.action}</td></tr>`
  ).join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Dashboard</title>
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{background:#0a0a0a;color:#e0e0e0;font-family:system-ui,sans-serif;padding:24px;max-width:900px;margin:0 auto}
h1{font-size:1.5rem;margin-bottom:8px;color:#fff}
h2{font-size:1.1rem;margin:28px 0 10px;color:#aaa;text-transform:uppercase;letter-spacing:1px;font-weight:400}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px;margin-bottom:24px}
.card{background:#151515;border:1px solid #222;border-radius:10px;padding:16px;text-align:center}
.card .n{font-size:2rem;font-weight:700;color:#fff}
.card .l{font-size:.8rem;color:#777;margin-top:4px}
table{width:100%;border-collapse:collapse;margin-bottom:12px}
th,td{text-align:left;padding:8px 10px;border-bottom:1px solid #1a1a1a;font-size:.9rem}
th{color:#666;font-weight:500;text-transform:uppercase;font-size:.75rem;letter-spacing:.5px}
td{color:#ccc}
tr:hover td{background:#111}
.fresh{color:#4a9;font-size:.75rem;margin-bottom:20px}
</style>
</head>
<body>
<h1>pikadika tracker</h1>
<div class="fresh">last refreshed: ${new Date().toLocaleString('en-GB',{timeZone:'Europe/London'})}</div>

<div class="cards">
  <div class="card"><div class="n">${summary.total_lands}</div><div class="l">total visits</div></div>
  <div class="card"><div class="n">${summary.total_telegrams}</div><div class="l">telegram taps</div></div>
  <div class="card"><div class="n">${summary.total_fanvues}</div><div class="l">fanvue redirects</div></div>
  <div class="card"><div class="n">${summary.today_lands}</div><div class="l">today</div></div>
</div>

<h2>by account tag (?k=)</h2>
<table>
<tr><th>tag</th><th>visits</th><th>telegram</th><th>fanvue</th></tr>
${tagRows || '<tr><td colspan="4" style="color:#555">no data yet</td></tr>'}
</table>

<h2>by domain</h2>
<table>
<tr><th>domain</th><th>visits</th><th>telegram</th><th>fanvue</th></tr>
${domainRows || '<tr><td colspan="4" style="color:#555">no data yet</td></tr>'}
</table>

<h2>recent hits (last 50)</h2>
<table>
<tr><th>time</th><th>tag</th><th>domain</th><th>action</th></tr>
${recentRows || '<tr><td colspan="4" style="color:#555">no data yet</td></tr>'}
</table>

<script>setTimeout(function(){location.reload()},30000);</script>
</body>
</html>`;
}

function esc(s) {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// --- ROUTES ---
app.use(express.json());

// serve spark image (graceful if missing)
app.get('/spark.jpg', (req, res) => {
  const fs = require('fs');
  const path = __dirname + '/spark.jpg';
  if (fs.existsSync(path)) return res.sendFile(path);
  // return a tiny transparent 1x1 PNG so the page doesn't break
  const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVQI12NgAAIABQABNjN9GQAAAAlwSFlzAAAWJQAAFiUBSVIk8AAAAA0lEQVQI12P4z8BQDwAEgAF/QualzQAAAABJRU5ErkJggg==','base64');
  res.set('Content-Type','image/png').send(pixel);
});

// tracking pixel endpoint
app.post('/t', async (req, res) => {
  try {
    const { a, k, d } = req.body || {};
    const action = ['land','telegram','fanvue'].includes(a) ? a : 'land';
    const tag = String(k || '').slice(0, 50);
    const domain = String(d || '').slice(0, 100);
    const ip = req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for'] || req.ip;
    const ua = String(req.headers['user-agent'] || '').slice(0, 300);
    await pool.query(
      'INSERT INTO hits (tag, domain, action, ip, ua) VALUES ($1,$2,$3,$4,$5)',
      [tag, domain, action, ip, ua]
    );
  } catch(e) {
    console.error('track error:', e.message);
  }
  res.status(204).end();
});

// dashboard (password protected)
const DASH_PASS = process.env.DASH_PASS || 'spud6767';
app.get('/dashboard', async (req, res) => {
  const auth = req.headers.authorization;
  if (!auth || auth !== 'Basic ' + Buffer.from('admin:' + DASH_PASS).toString('base64')) {
    res.set('WWW-Authenticate', 'Basic realm="dashboard"');
    return res.status(401).send('login required');
  }

  try {
    const [summaryRes, byTagRes, byDomainRes, recentRes] = await Promise.all([
      pool.query(`
        SELECT
          COUNT(*) FILTER (WHERE action='land') AS total_lands,
          COUNT(*) FILTER (WHERE action='telegram') AS total_telegrams,
          COUNT(*) FILTER (WHERE action='fanvue') AS total_fanvues,
          COUNT(*) FILTER (WHERE action='land' AND ts::date = CURRENT_DATE) AS today_lands
        FROM hits
      `),
      pool.query(`
        SELECT tag,
          COUNT(*) FILTER (WHERE action='land') AS lands,
          COUNT(*) FILTER (WHERE action='telegram') AS telegrams,
          COUNT(*) FILTER (WHERE action='fanvue') AS fanvues
        FROM hits GROUP BY tag ORDER BY lands DESC LIMIT 50
      `),
      pool.query(`
        SELECT domain,
          COUNT(*) FILTER (WHERE action='land') AS lands,
          COUNT(*) FILTER (WHERE action='telegram') AS telegrams,
          COUNT(*) FILTER (WHERE action='fanvue') AS fanvues
        FROM hits GROUP BY domain ORDER BY lands DESC LIMIT 20
      `),
      pool.query(`SELECT ts, tag, domain, action FROM hits ORDER BY ts DESC LIMIT 50`)
    ]);

    res.send(dashboardPage({
      summary: summaryRes.rows[0],
      byTag: byTagRes.rows,
      byDomain: byDomainRes.rows,
      recent: recentRes.rows
    }));
  } catch(e) {
    console.error('dashboard error:', e);
    res.status(500).send('dashboard error: ' + e.message);
  }
});

// short tag routes: /i1 = isp1, /m1 = mobile1, /b1 = mob1
app.get('/:short', (req, res, next) => {
  const s = req.params.short.toLowerCase();
  const map = {
    a:'isp1',b:'isp2',c:'isp3',d:'isp4',e:'isp5',
    f:'mobile1',g:'mobile2',h:'mobile3',i:'mobile4',j:'mobile5',
    k:'mob1',l:'mob2',n:'mob3'
  };
  if (map[s]) return res.send(sparkPage(map[s]));
  next();
});

// main page — spark redirect (or dashboard if no ?k= tag)
app.get('/', (req, res) => {
  if (!req.query.k) return res.redirect('/dashboard');
  res.send(sparkPage(req.query.k));
});

// health check
app.get('/health', (req, res) => res.send('ok'));

// --- START ---
initDB()
  .then(() => {
    app.listen(PORT, () => console.log(`pikadika-tracker running on port ${PORT}`));
  })
  .catch(err => {
    console.error('DB init failed:', err);
    process.exit(1);
  });
