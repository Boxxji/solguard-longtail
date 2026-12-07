# SolGuard — Plain-Language Pre-Swap Token Safety & Wallet Companion on Solana

> **Built for the Solana × CoinGecko API "Long Tail" Hackathon (Dec 1–15, 2026) — Consumer Apps Track.**  
> **Data by [Coingecko API](https://www.coingecko.com/en/api)** · Verified live via Solana Mainnet RPC.

SolGuard gives everyday Solana users a **2-second, zero-jargon safety answer** (`SAFE` / `CAUTION` / `HIGH RISK`) before they swap any Solana long-tail token, memecoin, stablecoin, or tokenized stock/RWA — combining **live CoinGecko on-chain market & security intelligence** with **independent Solana Mainnet RPC authority checks**, a **1-click Solana Wallet Health Companion**, and an official **Solana Blink (`Solana Actions v2.1`)**.

- **Live Demo:** `https://solguard-longtail.boxxon.workers.dev`
- **Solana Blink Manifest:** `https://solguard-longtail.boxxon.workers.dev/actions.json`

## Screenshots

![SolGuard Pre-Swap Safety Shield — Live JUP Check](docs/screenshots/solguard-shield-jup.png)

![SolGuard Plain-Language Signals, Liquidity & Wallet Health Companion](docs/screenshots/solguard-signals.png)

---

## Why SolGuard?

Most Solana users swap long-tail tokens without checking whether:
- The creator still holds **Mint Authority** (can print unlimited tokens) or **Freeze Authority** (can freeze buyer wallets)
- Actual **DEX liquidity** across Raydium/Orca/Meteora is deep enough to exit
- The pool was launched **2 hours ago** or has established multi-month history
- **Top 10 holders** own 85%+ of supply
- **Last-hour swaps** are heavily skewed toward selling (`75%+` sell pressure)
- Regulated stablecoins & tokenized stocks (`USDC`, `NVDAx`, etc.) legitimately use issuer authorities vs. unverified tokens that shouldn't

SolGuard turns all of those raw signals into a clear traffic-light verdict and plain-English bullets where **every single number is grounded in live CoinGecko API and Solana RPC responses**.

---

## How CoinGecko API Is Used

SolGuard supports both **CoinGecko Pro / Analyst API** (`x-cg-pro-api-key` -> `https://pro-api.coingecko.com/api/v3/onchain/...`, zero keys committed) and seamless fallback to CoinGecko's public on-chain/GeckoTerminal Solana endpoints so anyone can run it locally in seconds:

1. **Token Market & Top Pools (`GET /networks/solana/tokens/{mint}?include=top_pools`)**: Live USD price, FDV, Market Cap, 24h volume, total DEX reserve liquidity, oldest pool creation timestamp (pool age), and 1h/24h buy-vs-sell transaction counts across Raydium, Orca, Meteora, and PumpSwap.
2. **Token Security & Holder Distribution (`GET /networks/solana/tokens/{mint}/info`)**: CoinGecko/GT quality score (`gt_score`), verification status, honeypot flag (`is_honeypot`), categories (to distinguish regulated RWAs/stablecoins from memecoins), total holder count, and Top-10 holder concentration percentage.
3. **Live Ticker Search & Trending Discovery (`GET /search/pools?network=solana`, `GET /networks/solana/trending_pools`)**: Lets everyday users search by ticker (e.g., `JUP`, `BONK`, `PYTH`, `NVDAx`) without hunting for raw Base58 mint addresses.
4. **Live FX Pricing (`GET /simple/price?ids=solana&vs_currencies=usd,eur`)**: Displays token prices and wallet portfolio totals in both **USD and EUR** for global everyday users.

Every screen, API response, and Solana Blink card prominently attributes **Data by Coingecko API**.

---

## How Solana Is Used

1. **Independent On-Chain Mint & Freeze Authority Verification (`getAccountInfo` `jsonParsed`)**: Queries Solana Mainnet RPC directly to verify whether the mint runs on **SPL Token** or **Token-2022** and whether `mintAuthority` or `freezeAuthority` is currently active on-chain.
2. **Solana Wallet Health Companion (`getBalance` + `getTokenAccountsByOwner` for SPL & Token-2022)**: Users connect **Phantom / Solflare** (or paste any Solana wallet address read-only) to inspect every token in their wallet, its live USD/EUR value, and any hidden authority or liquidity risks.
3. **Official Solana Blink (`GET /actions.json`, `GET /api/actions/check?mint=<MINT>`)**: Implements the Solana Actions v2.1.3 specification (`X-Action-Version`, `X-Blockchain-Ids`, CORS headers) so any Blink-compatible client renders a live pre-swap safety card with direct Jupiter swap handoff.

---

## Quick Start (Runs Locally in 15 Seconds, No API Key Required)

```bash
git clone https://github.com/Boxxji/solguard-longtail.git
cd solguard-longtail
cp .env.example .env   # Optional: add COINGECKO_API_KEY for Analyst/Pro tier
npm install
npm run typecheck
npm test
npm run dev
```

Open `http://localhost:8787` to test:
- **Pre-Swap Token Check**: `/` or `/?mint=JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN`
- **REST API**: `/api/check?mint=<MINT>`, `/api/search?q=BONK`, `/api/trending`, `/api/wallet?address=<SOLANA_WALLET>`, `/health`
- **Solana Blink**: `/actions.json`, `/api/actions/check?mint=<MINT>`

### Deploy to Cloudflare Workers

```bash
# Optional: attach your CoinGecko Analyst / Pro API key securely as a Worker secret
npx wrangler secret put COINGECKO_API_KEY
npm run deploy
```

---

## Security & Privacy

- **Zero API keys in Git**: `.env` and `.dev.vars` are gitignored; `COINGECKO_API_KEY` is injected only via environment secret and never returned in responses.
- **Strictly non-custodial & read-only**: SolGuard never requests private keys or blind transaction signatures.
- **Grounded metrics only**: Zero fabricated scores or placeholder data; every signal cites its live CoinGecko API or Solana Mainnet RPC source.
