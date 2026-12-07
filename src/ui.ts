export const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" fill="none">
  <rect width="128" height="128" rx="28" fill="#0B1220"/>
  <path d="M64 18L104 34V62C104 88 86 105 64 114C42 105 24 88 24 62V34L64 18Z" fill="#10B981" fill-opacity="0.18" stroke="#10B981" stroke-width="5"/>
  <path d="M46 65L58 77L84 49" stroke="#34D399" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

export function renderHtmlApp(initialMint: string): string {
  const safeMint = initialMint.replace(/[^1-9A-HJ-NP-Za-km-z]/g, "");
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>SolGuard — Pre-Swap Token Safety Check on Solana</title>
  <meta name="description" content="Plain-language pre-swap safety check & wallet companion for Solana tokens and tokenized assets. Data by Coingecko API." />
  <link rel="icon" href="/icon.svg" type="image/svg+xml" />
  <style>
    :root {
      --bg: #070b14;
      --surface: #0f172a;
      --surface-2: #162033;
      --border: #23304a;
      --text: #f1f5f9;
      --muted: #94a3b8;
      --safe: #10b981;
      --safe-bg: rgba(16, 185, 129, 0.14);
      --warn: #f59e0b;
      --warn-bg: rgba(245, 158, 11, 0.14);
      --fail: #ef4444;
      --fail-bg: rgba(239, 68, 68, 0.14);
      --accent: #38bdf8;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: radial-gradient(circle at top center, #0f1c34 0%, var(--bg) 55%);
      color: var(--text);
      min-height: 100vh;
      line-height: 1.5;
    }
    .container { max-width: 960px; margin: 0 auto; padding: 24px 18px 64px; }
    header {
      display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;
      padding-bottom: 18px; border-bottom: 1px solid var(--border); margin-bottom: 24px;
    }
    .brand { display: flex; align-items: center; gap: 10px; font-weight: 700; font-size: 1.2rem; letter-spacing: -0.02em; }
    .brand img { width: 32px; height: 32px; }
    .cg-badge {
      display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; border-radius: 999px;
      background: var(--surface); border: 1px solid var(--border); color: #86efac;
      text-decoration: none; font-size: 0.82rem; font-weight: 600;
    }
    .cg-badge:hover { border-color: #10b981; }
    .tabs { display: flex; gap: 8px; margin-bottom: 20px; }
    .tab-btn {
      background: var(--surface); color: var(--muted); border: 1px solid var(--border);
      padding: 10px 16px; border-radius: 10px; cursor: pointer; font-weight: 600; font-size: 0.92rem;
    }
    .tab-btn.active { background: #1e293b; color: var(--text); border-color: var(--accent); }
    .hero { margin-bottom: 18px; }
    .hero h1 { margin: 0 0 6px; font-size: clamp(1.5rem, 3.2vw, 2.15rem); letter-spacing: -0.03em; }
    .hero p { margin: 0; color: var(--muted); font-size: 0.98rem; }
    .search-box {
      display: flex; gap: 10px; margin: 18px 0 12px; flex-wrap: wrap;
    }
    input[type="text"] {
      flex: 1; min-width: 240px; padding: 14px 16px; border-radius: 12px;
      border: 1px solid var(--border); background: var(--surface); color: var(--text);
      font-size: 0.98rem; outline: none;
    }
    input[type="text"]:focus { border-color: var(--accent); }
    .primary-btn {
      padding: 14px 22px; border-radius: 12px; border: none; cursor: pointer;
      background: linear-gradient(135deg, #10b981, #06b6d4); color: #041016;
      font-weight: 700; font-size: 0.95rem;
    }
    .primary-btn:hover { opacity: 0.93; }
    .secondary-btn {
      padding: 10px 14px; border-radius: 10px; border: 1px solid var(--border);
      background: var(--surface-2); color: var(--text); cursor: pointer; font-weight: 600; font-size: 0.85rem;
      text-decoration: none; display: inline-flex; align-items: center; gap: 6px;
    }
    .secondary-btn:hover { border-color: var(--accent); }
    .pills { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin-bottom: 18px; }
    .pills span { color: var(--muted); font-size: 0.82rem; }
    .pill {
      padding: 6px 11px; border-radius: 999px; border: 1px solid var(--border);
      background: var(--surface); color: var(--text); cursor: pointer; font-size: 0.82rem; font-weight: 600;
    }
    .pill:hover { border-color: var(--accent); }
    .search-results {
      display: grid; gap: 8px; margin-bottom: 18px;
    }
    .search-hit {
      display: flex; justify-content: space-between; align-items: center; gap: 12px;
      padding: 12px 14px; border-radius: 10px; background: var(--surface); border: 1px solid var(--border);
      cursor: pointer;
    }
    .search-hit:hover { border-color: var(--accent); }
    .card {
      background: var(--surface); border: 1px solid var(--border); border-radius: 16px; padding: 20px;
      margin-bottom: 16px;
    }
    .verdict-banner {
      display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap;
      padding: 18px 20px; border-radius: 14px; margin-bottom: 18px;
    }
    .verdict-SAFE { background: var(--safe-bg); border: 1px solid var(--safe); }
    .verdict-CAUTION { background: var(--warn-bg); border: 1px solid var(--warn); }
    .verdict-HIGH_RISK { background: var(--fail-bg); border: 1px solid var(--fail); }
    .score-ring {
      min-width: 74px; height: 74px; border-radius: 50%; display: flex; flex-direction: column;
      align-items: center; justify-content: center; font-weight: 800; font-size: 1.35rem;
      background: rgba(7, 11, 20, 0.72); border: 2px solid currentColor;
    }
    .score-ring small { font-size: 0.65rem; font-weight: 600; opacity: 0.8; }
    .kpi-grid {
      display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; margin-bottom: 18px;
    }
    .kpi {
      background: var(--surface-2); border: 1px solid var(--border); border-radius: 12px; padding: 12px 14px;
    }
    .kpi label { display: block; color: var(--muted); font-size: 0.76rem; margin-bottom: 4px; text-transform: uppercase; letter-spacing: 0.04em; }
    .kpi strong { font-size: 1.05rem; }
    .signals { display: grid; gap: 10px; }
    .signal {
      display: grid; grid-template-columns: 72px 1fr; gap: 12px; align-items: start;
      padding: 12px 14px; border-radius: 12px; background: var(--surface-2); border: 1px solid var(--border);
    }
    .tag {
      display: inline-block; text-align: center; padding: 4px 8px; border-radius: 6px;
      font-size: 0.72rem; font-weight: 800; letter-spacing: 0.05em;
    }
    .tag-PASS { background: var(--safe-bg); color: var(--safe); }
    .tag-WARN { background: var(--warn-bg); color: var(--warn); }
    .tag-FAIL { background: var(--fail-bg); color: var(--fail); }
    .tag-INFO { background: rgba(56, 189, 248, 0.14); color: var(--accent); }
    .signal h4 { margin: 0 0 3px; font-size: 0.95rem; }
    .signal p { margin: 0 0 4px; color: #cbd5e1; font-size: 0.88rem; }
    .signal small { color: var(--muted); font-size: 0.76rem; }
    table { width: 100%; border-collapse: collapse; font-size: 0.86rem; }
    th, td { text-align: left; padding: 10px 8px; border-bottom: 1px solid var(--border); }
    th { color: var(--muted); font-weight: 600; font-size: 0.78rem; text-transform: uppercase; }
    .actions-row { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 14px; }
    .muted { color: var(--muted); }
    .hidden { display: none; }
    footer {
      margin-top: 36px; padding-top: 18px; border-top: 1px solid var(--border);
      display: flex; justify-content: space-between; flex-wrap: wrap; gap: 10px;
      font-size: 0.82rem; color: var(--muted);
    }
    footer a { color: #86efac; text-decoration: none; }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <div class="brand">
        <img src="/icon.svg" alt="SolGuard" />
        <span>SolGuard</span>
      </div>
      <a class="cg-badge" href="https://www.coingecko.com/en/api" target="_blank" rel="noopener">
        Data by Coingecko API
      </a>
    </header>

    <div class="tabs">
      <button class="tab-btn active" id="tab-check" onclick="switchTab('check')">Pre-Swap Token Check</button>
      <button class="tab-btn" id="tab-wallet" onclick="switchTab('wallet')">Wallet Health Companion</button>
      <button class="tab-btn" id="tab-blink" onclick="switchTab('blink')">Solana Blink</button>
    </div>

    <section id="panel-check">
      <div class="hero">
        <h1>Check any Solana token in plain English before you swap.</h1>
        <p>Live Solana mainnet authority verification + CoinGecko liquidity, pool age, holder concentration &amp; sell pressure.</p>
      </div>

      <div class="search-box">
        <input id="mint-input" type="text" placeholder="Paste Solana mint address or search ticker (e.g. JUP, BONK, PYTH, NVDAx)..." value="${safeMint}" />
        <button class="primary-btn" onclick="runInput()">Check Safety</button>
      </div>

      <div class="pills">
        <span>Quick checks:</span>
        <button class="pill" onclick="checkMint('JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN')">JUP</button>
        <button class="pill" onclick="checkMint('DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263')">BONK</button>
        <button class="pill" onclick="checkMint('HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3')">PYTH</button>
        <button class="pill" onclick="checkMint('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v')">USDC</button>
        <button class="pill" onclick="checkMint('So11111111111111111111111111111111111111112')">SOL</button>
        <button class="pill" onclick="loadTrending()">Trending on Solana</button>
      </div>

      <div id="search-results" class="search-results hidden"></div>
      <div id="check-status" class="muted"></div>
      <div id="report-root"></div>
    </section>

    <section id="panel-wallet" class="hidden">
      <div class="hero">
        <h1>Scan every token in your Solana wallet.</h1>
        <p>Connect Phantom/Solflare or paste any Solana public address to inspect holdings, live USD/EUR value, and hidden authority or liquidity risks.</p>
      </div>
      <div class="search-box">
        <input id="wallet-input" type="text" placeholder="Paste any Solana wallet address (read-only)..." />
        <button class="primary-btn" onclick="scanWallet()">Scan Wallet</button>
        <button class="secondary-btn" onclick="connectSolanaWallet()">Connect Phantom / Solflare</button>
      </div>
      <div id="wallet-status" class="muted"></div>
      <div id="wallet-root"></div>
    </section>

    <section id="panel-blink" class="hidden">
      <div class="card">
        <h2 style="margin-top:0">Shareable Solana Blink (Solana Actions v2.1)</h2>
        <p class="muted">SolGuard exposes an official Solana Actions endpoint at <code>/actions.json</code> and <code>/api/actions/check?mint=&lt;MINT&gt;</code> so any Blink-compatible wallet or feed renders an interactive pre-swap safety card.</p>
        <div class="search-box">
          <input id="blink-mint" type="text" value="JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN" />
          <button class="primary-btn" onclick="previewBlink()">Load Blink JSON</button>
        </div>
        <pre id="blink-json" style="background:#070b14;padding:14px;border-radius:10px;overflow:auto;font-size:0.8rem;border:1px solid var(--border);"></pre>
      </div>
    </section>

    <footer>
      <div>SolGuard — Built for Solana × CoinGecko Long Tail Hackathon (Dec 2026). Non-custodial, read-only verification.</div>
      <div><a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener">Data by Coingecko API</a> · Verified live via Solana Mainnet RPC</div>
    </footer>
  </div>

  <script>
    const BASE58_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

    function fmtUsd(v) {
      if (v === null || v === undefined) return "N/A";
      if (v >= 1e9) return "$" + (v / 1e9).toFixed(2) + "B";
      if (v >= 1e6) return "$" + (v / 1e6).toFixed(2) + "M";
      if (v >= 1e3) return "$" + (v / 1e3).toFixed(1) + "K";
      if (v >= 1) return "$" + v.toFixed(2);
      if (v >= 0.0001) return "$" + v.toFixed(5);
      return "$" + v.toExponential(2);
    }

    function esc(s) {
      return String(s ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
    }

    function switchTab(name) {
      for (const t of ["check", "wallet", "blink"]) {
        document.getElementById("panel-" + t).classList.toggle("hidden", t !== name);
        document.getElementById("tab-" + t).classList.toggle("active", t === name);
      }
      if (name === "blink") previewBlink();
    }

    async function runInput() {
      const q = document.getElementById("mint-input").value.trim();
      if (!q) return;
      if (BASE58_RE.test(q)) {
        document.getElementById("search-results").classList.add("hidden");
        return checkMint(q);
      }
      const status = document.getElementById("check-status");
      status.textContent = "Searching Solana pools on CoinGecko API for '" + q + "'...";
      const res = await fetch("/api/search?q=" + encodeURIComponent(q));
      const data = await res.json();
      status.textContent = "";
      renderSearchHits(data.hits || []);
    }

    async function loadTrending() {
      const status = document.getElementById("check-status");
      status.textContent = "Loading trending Solana pools from CoinGecko API...";
      const res = await fetch("/api/trending");
      const data = await res.json();
      status.textContent = "";
      renderSearchHits(data.hits || []);
    }

    function renderSearchHits(hits) {
      const box = document.getElementById("search-results");
      if (!hits.length) {
        box.classList.add("hidden");
        document.getElementById("check-status").textContent = "No matching Solana tokens found. Try pasting a Base58 mint address.";
        return;
      }
      box.classList.remove("hidden");
      box.innerHTML = hits.map(h => \`
        <div class="search-hit" onclick="checkMint('\${esc(h.mint)}')">
          <div>
            <strong>\${esc(h.symbol)}</strong> <span class="muted">\${esc(h.name)}</span>
            <div class="muted" style="font-size:0.76rem">\${esc(h.mint)} · \${esc(h.dex)}</div>
          </div>
          <div style="text-align:right">
            <div><strong>\${fmtUsd(h.priceUsd)}</strong></div>
            <div class="muted" style="font-size:0.76rem">Liq \${fmtUsd(h.reserveUsd)}</div>
          </div>
        </div>
      \`).join("");
    }

    async function checkMint(mint) {
      document.getElementById("mint-input").value = mint;
      document.getElementById("search-results").classList.add("hidden");
      const status = document.getElementById("check-status");
      const root = document.getElementById("report-root");
      status.textContent = "Verifying live Solana mainnet authorities & CoinGecko market data...";
      root.innerHTML = "";
      try {
        const res = await fetch("/api/check?mint=" + encodeURIComponent(mint));
        const r = await res.json();
        if (!res.ok) {
          status.textContent = r.error || "Unable to analyze token.";
          return;
        }
        status.textContent = "";
        renderReport(r);
      } catch (e) {
        status.textContent = "Request failed: " + e.message;
      }
    }

    function renderReport(r) {
      const color = r.verdict === "SAFE" ? "var(--safe)" : r.verdict === "CAUTION" ? "var(--warn)" : "var(--fail)";
      const eurText = r.token.priceEur !== null ? " (€" + (r.token.priceEur >= 1 ? r.token.priceEur.toFixed(2) : r.token.priceEur.toFixed(5)) + ")" : "";
      const poolsHtml = (r.topPools || []).map(p => \`
        <tr>
          <td><strong>\${esc(p.name)}</strong><div class="muted" style="font-size:0.75rem">\${esc(p.dex)}</div></td>
          <td>\${fmtUsd(p.reserveUsd)}</td>
          <td>\${fmtUsd(p.volume24hUsd)}</td>
          <td>\${p.ageDays !== null ? Math.round(p.ageDays) + "d" : "N/A"}</td>
          <td>\${p.buys1h}B / \${p.sells1h}S</td>
        </tr>
      \`).join("");

      document.getElementById("report-root").innerHTML = \`
        <div class="verdict-banner verdict-\${esc(r.verdict)}">
          <div style="display:flex;align-items:center;gap:14px;flex:1;min-width:240px">
            \${r.token.imageUrl ? '<img src="' + esc(r.token.imageUrl) + '" style="width:46px;height:46px;border-radius:50%" />' : ''}
            <div>
              <div style="font-size:0.78rem;font-weight:800;letter-spacing:0.06em;color:\${color}">\${esc(r.verdict.replace("_", " "))} · \${esc(r.token.tokenStandard)}</div>
              <h2 style="margin:2px 0 4px;font-size:1.25rem">\${esc(r.headline)}</h2>
              <div class="muted" style="font-size:0.88rem">\${esc(r.summary)}</div>
            </div>
          </div>
          <div class="score-ring" style="color:\${color}">
            <span>\${r.score}</span>
            <small>/ 100</small>
          </div>
        </div>

        <div class="kpi-grid">
          <div class="kpi"><label>Live Price</label><strong>\${fmtUsd(r.token.priceUsd)}\${eurText}</strong></div>
          <div class="kpi"><label>DEX Liquidity</label><strong>\${fmtUsd(r.token.totalLiquidityUsd)}</strong></div>
          <div class="kpi"><label>24h Volume</label><strong>\${fmtUsd(r.token.volume24hUsd)}</strong></div>
          <div class="kpi"><label>Oldest Pool Age</label><strong>\${r.token.oldestPoolAgeDays !== null ? Math.round(r.token.oldestPoolAgeDays) + " days" : "N/A"}</strong></div>
          <div class="kpi"><label>Holders (Top 10)</label><strong>\${r.token.holdersCount ? r.token.holdersCount.toLocaleString() : "N/A"} \${r.token.top10HolderPct !== null ? "(" + r.token.top10HolderPct.toFixed(1) + "%)" : ""}</strong></div>
          <div class="kpi"><label>1h Sell Pressure</label><strong>\${r.token.sellPressure1hPct !== null ? r.token.sellPressure1hPct.toFixed(0) + "% sells" : "Low activity"}</strong></div>
        </div>

        <div class="card">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
            <h3 style="margin:0">Plain-Language Safety Breakdown</h3>
            <span class="muted" style="font-size:0.78rem">\${esc(r.attribution.text)}</span>
          </div>
          <div class="signals">
            \${(r.signals || []).map(s => \`
              <div class="signal">
                <span class="tag tag-\${esc(s.status)}">\${esc(s.status)}</span>
                <div>
                  <h4>\${esc(s.title)}</h4>
                  <p>\${esc(s.plainLanguage)}</p>
                  <small>\${esc(s.metric)} · Source: \${esc(s.source)}</small>
                </div>
              </div>
            \`).join("")}
          </div>
          <div class="actions-row">
            <a class="secondary-btn" href="\${esc(r.links.jupiterSwap)}" target="_blank" rel="noopener">Swap on Jupiter</a>
            <a class="secondary-btn" href="\${esc(r.links.coingecko)}" target="_blank" rel="noopener">View on CoinGecko</a>
            <a class="secondary-btn" href="\${esc(r.links.solscan)}" target="_blank" rel="noopener">Inspect on Solscan</a>
            <button class="secondary-btn" onclick="copyBlink('\${esc(r.links.blinkUrl)}')">Copy Solana Blink URL</button>
          </div>
        </div>

        <div class="card">
          <h3 style="margin-top:0">Top Solana Liquidity Pools (Data by Coingecko API)</h3>
          <div style="overflow:auto">
            <table>
              <thead><tr><th>Pool / DEX</th><th>Liquidity</th><th>24h Volume</th><th>Age</th><th>1h Buys / Sells</th></tr></thead>
              <tbody>\${poolsHtml || '<tr><td colspan="5" class="muted">No active DEX pools found.</td></tr>'}</tbody>
            </table>
          </div>
        </div>
      \`;
    }

    function copyBlink(url) {
      navigator.clipboard.writeText(url).then(() => alert("Copied Solana Blink URL: " + url));
    }

    async function connectSolanaWallet() {
      const provider = window.phantom?.solana || window.solana;
      if (!provider) {
        alert("No Solana browser wallet detected (Phantom/Solflare). Paste any Solana wallet address in the box to scan read-only.");
        return;
      }
      const resp = await provider.connect();
      const pubkey = resp.publicKey.toString();
      document.getElementById("wallet-input").value = pubkey;
      scanWallet();
    }

    async function scanWallet() {
      const addr = document.getElementById("wallet-input").value.trim();
      const status = document.getElementById("wallet-status");
      const root = document.getElementById("wallet-root");
      if (!BASE58_RE.test(addr)) {
        status.textContent = "Please enter a valid Base58 Solana wallet address.";
        return;
      }
      status.textContent = "Scanning on-chain SPL & Token-2022 balances + grading each token via CoinGecko API...";
      root.innerHTML = "";
      try {
        const res = await fetch("/api/wallet?address=" + encodeURIComponent(addr));
        const w = await res.json();
        if (!res.ok) {
          status.textContent = w.error || "Wallet scan failed.";
          return;
        }
        status.textContent = "";
        const rows = (w.holdings || []).map(h => \`
          <tr style="cursor:pointer" onclick="switchTab('check');checkMint('\${esc(h.mint)}')">
            <td><strong>\${esc(h.symbol)}</strong><div class="muted" style="font-size:0.75rem">\${esc(h.name)}</div></td>
            <td>\${h.uiAmount.toLocaleString(undefined,{maximumFractionDigits:4})}</td>
            <td>\${fmtUsd(h.valueUsd)}</td>
            <td><span class="tag tag-\${h.verdict === 'SAFE' ? 'PASS' : h.verdict === 'CAUTION' ? 'WARN' : 'FAIL'}">\${esc(h.verdict.replace('_',' '))} (\${h.score})</span></td>
            <td class="muted">\${esc(h.topFlag)}</td>
          </tr>
        \`).join("");
        root.innerHTML = \`
          <div class="kpi-grid">
            <div class="kpi"><label>SOL Balance</label><strong>\${w.solBalance.toFixed(4)} SOL</strong></div>
            <div class="kpi"><label>Tracked Portfolio</label><strong>\${fmtUsd(w.totalPortfolioUsd)}\${w.totalPortfolioEur !== null ? " (€" + w.totalPortfolioEur.toFixed(2) + ")" : ""}</strong></div>
            <div class="kpi"><label>Safe Tokens</label><strong style="color:var(--safe)">\${w.safeCount}</strong></div>
            <div class="kpi"><label>Caution / High Risk</label><strong style="color:var(--warn)">\${w.cautionCount} / <span style="color:var(--fail)">\${w.highRiskCount}</span></strong></div>
          </div>
          <div class="card">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
              <h3 style="margin:0">Wallet Token Safety Audit (Click any token to inspect)</h3>
              <span class="muted" style="font-size:0.78rem">\${esc(w.attribution.text)}</span>
            </div>
            <div style="overflow:auto">
              <table>
                <thead><tr><th>Token</th><th>Balance</th><th>Value</th><th>Safety</th><th>Key Finding</th></tr></thead>
                <tbody>\${rows || '<tr><td colspan="5" class="muted">No non-zero SPL token accounts found for this wallet.</td></tr>'}</tbody>
              </table>
            </div>
          </div>
        \`;
      } catch (e) {
        status.textContent = "Wallet scan failed: " + e.message;
      }
    }

    async function previewBlink() {
      const mint = document.getElementById("blink-mint").value.trim();
      const box = document.getElementById("blink-json");
      box.textContent = "Loading Solana Action JSON...";
      const res = await fetch("/api/actions/check?mint=" + encodeURIComponent(mint));
      const data = await res.json();
      box.textContent = JSON.stringify(data, null, 2);
    }

    document.getElementById("mint-input").addEventListener("keydown", e => {
      if (e.key === "Enter") runInput();
    });
    const initial = "${safeMint}";
    if (initial && BASE58_RE.test(initial)) {
      checkMint(initial);
    } else {
      checkMint("JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN");
    }
  </script>
</body>
</html>`;
}
