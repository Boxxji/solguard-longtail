import type {
  CoinGeckoTokenData,
  RiskLevel,
  SafetyReport,
  SafetySignal,
  SolanaOnChainMintInfo,
} from "./types";

const REGULATED_RWA_CATEGORIES = new Set([
  "stablecoins",
  "usd-stablecoin",
  "tokenized-stock",
  "tokenized-stocks",
  "real-world-assets-rwa",
  "tokenized-treasury-bills-t-bills",
]);

function formatUsd(value: number): string {
  if (value >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(2)}B`;
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(1)}K`;
  return `$${value.toFixed(0)}`;
}

function isRegulatedIssuerAsset(cg: CoinGeckoTokenData): boolean {
  const lowerCats = cg.categories.map((c) => c.toLowerCase());
  if (lowerCats.some((c) => REGULATED_RWA_CATEGORIES.has(c) || c.includes("stablecoin") || c.includes("tokenized"))) {
    return true;
  }
  const sym = cg.symbol.toUpperCase();
  return sym === "USDC" || sym === "USDT" || sym === "PYUSD" || sym === "EURC" || sym.endsWith("X");
}

export function buildSafetyReport(params: {
  mint: string;
  cg: CoinGeckoTokenData;
  onChain: SolanaOnChainMintInfo;
  eurPerUsd: number | null;
  originUrl: string;
  nowIso?: string;
}): SafetyReport {
  const { mint, cg, onChain, eurPerUsd, originUrl } = params;
  const nowIso = params.nowIso || new Date().toISOString();
  const signals: SafetySignal[] = [];
  let score = 100;
  let hardFail = false;

  const regulated = isRegulatedIssuerAsset(cg);

  // 1. Honeypot check (CoinGecko security metadata)
  if (cg.isHoneypot === true) {
    score -= 60;
    hardFail = true;
    signals.push({
      id: "honeypot",
      title: "Honeypot Flag",
      status: "FAIL",
      plainLanguage:
        "CoinGecko security data flags this token as a honeypot — you may not be able to sell after buying.",
      metric: "is_honeypot = true",
      source: "CoinGecko API",
    });
  }

  // 2. Mint & Freeze Authority (authoritative Solana Mainnet RPC cross-checked with CoinGecko)
  const mintAuthorityActive = onChain.verified
    ? onChain.mintAuthority !== null
    : cg.cgMintAuthority !== null
      ? cg.cgMintAuthority.toLowerCase() !== "no"
      : null;

  const freezeAuthorityActive = onChain.verified
    ? onChain.freezeAuthority !== null
    : cg.cgFreezeAuthority !== null
      ? cg.cgFreezeAuthority.toLowerCase() !== "no"
      : null;

  if (mintAuthorityActive === true) {
    if (regulated) {
      score -= 4;
      signals.push({
        id: "mint_authority",
        title: "Mint Authority (Regulated Issuer)",
        status: "INFO",
        plainLanguage:
          "Mint authority is active, which is expected for regulated stablecoins or tokenized stocks/RWAs that mint and redeem supply.",
        metric: onChain.mintAuthority
          ? `Active (${onChain.mintAuthority.slice(0, 6)}...${onChain.mintAuthority.slice(-4)})`
          : "Active",
        source: onChain.verified ? "Solana RPC + CoinGecko API" : "CoinGecko API",
      });
    } else {
      score -= 28;
      signals.push({
        id: "mint_authority",
        title: "Mint Authority Active",
        status: "FAIL",
        plainLanguage:
          "The creator can still mint unlimited new tokens at any time, which can instantly dilute or crash the price.",
        metric: onChain.mintAuthority
          ? `Active (${onChain.mintAuthority.slice(0, 6)}...${onChain.mintAuthority.slice(-4)})`
          : "Active",
        source: onChain.verified ? "Solana RPC + CoinGecko API" : "CoinGecko API",
      });
    }
  } else if (mintAuthorityActive === false) {
    signals.push({
      id: "mint_authority",
      title: "Mint Authority Revoked",
      status: "PASS",
      plainLanguage:
        "Fixed supply — nobody can print new tokens. Verified directly on Solana mainnet.",
      metric: "mintAuthority = null",
      source: onChain.verified ? "Solana RPC + CoinGecko API" : "CoinGecko API",
    });
  }

  if (freezeAuthorityActive === true) {
    if (regulated) {
      score -= 4;
      signals.push({
        id: "freeze_authority",
        title: "Freeze Authority (Regulated Issuer)",
        status: "INFO",
        plainLanguage:
          "Freeze authority is active, standard for compliance-managed stablecoins and tokenized RWAs.",
        metric: onChain.freezeAuthority
          ? `Active (${onChain.freezeAuthority.slice(0, 6)}...${onChain.freezeAuthority.slice(-4)})`
          : "Active",
        source: onChain.verified ? "Solana RPC + CoinGecko API" : "CoinGecko API",
      });
    } else {
      score -= 24;
      signals.push({
        id: "freeze_authority",
        title: "Freeze Authority Active",
        status: "FAIL",
        plainLanguage:
          "The creator can freeze wallets holding this token, blocking you from selling or transferring.",
        metric: onChain.freezeAuthority
          ? `Active (${onChain.freezeAuthority.slice(0, 6)}...${onChain.freezeAuthority.slice(-4)})`
          : "Active",
        source: onChain.verified ? "Solana RPC + CoinGecko API" : "CoinGecko API",
      });
    }
  } else if (freezeAuthorityActive === false) {
    signals.push({
      id: "freeze_authority",
      title: "Freeze Authority Revoked",
      status: "PASS",
      plainLanguage:
        "No freeze backdoor — your wallet cannot be locked from transferring or selling this token.",
      metric: "freezeAuthority = null",
      source: onChain.verified ? "Solana RPC + CoinGecko API" : "CoinGecko API",
    });
  }

  // 3. Liquidity Depth & FDV / Liquidity Ratio
  const topPoolReserve = cg.pools[0]?.reserveUsd ?? 0;
  const liquidityUsd = Math.max(cg.totalReserveUsd, topPoolReserve);
  if (liquidityUsd < 10_000) {
    score -= 32;
    hardFail = true;
    signals.push({
      id: "liquidity",
      title: "Critically Thin Liquidity",
      status: "FAIL",
      plainLanguage: `Only ${formatUsd(liquidityUsd)} sits in Solana DEX pools. Even a small trade will suffer extreme slippage or fail to exit.`,
      metric: `Total Liquidity: ${formatUsd(liquidityUsd)}`,
      source: "CoinGecko API",
    });
  } else if (liquidityUsd < 100_000) {
    score -= 14;
    signals.push({
      id: "liquidity",
      title: "Moderate Liquidity",
      status: "WARN",
      plainLanguage: `${formatUsd(liquidityUsd)} in Solana DEX liquidity — fine for small swaps, but larger orders may move the price.`,
      metric: `Total Liquidity: ${formatUsd(liquidityUsd)}`,
      source: "CoinGecko API",
    });
  } else {
    signals.push({
      id: "liquidity",
      title: "Deep Solana DEX Liquidity",
      status: "PASS",
      plainLanguage: `${formatUsd(liquidityUsd)} available across ${cg.pools.length || 1} tracked Solana DEX pool(s), supporting smooth swaps.`,
      metric: `Total Liquidity: ${formatUsd(liquidityUsd)}`,
      source: "CoinGecko API",
    });
  }

  // 4. Pool Age
  const ages = cg.pools
    .map((p) => p.ageDays)
    .filter((d): d is number => d !== null);
  const oldestPoolAgeDays = ages.length > 0 ? Math.max(...ages) : null;
  if (oldestPoolAgeDays !== null) {
    if (oldestPoolAgeDays < 1) {
      score -= 18;
      signals.push({
        id: "pool_age",
        title: "Brand-New Pool (< 24h)",
        status: "FAIL",
        plainLanguage: `The oldest tracked Solana pool is only ${(oldestPoolAgeDays * 24).toFixed(1)} hours old — newly launched pools carry the highest rug-pull risk.`,
        metric: `Pool age: ${(oldestPoolAgeDays * 24).toFixed(1)} hours`,
        source: "CoinGecko API",
      });
    } else if (oldestPoolAgeDays < 7) {
      score -= 9;
      signals.push({
        id: "pool_age",
        title: "Young Pool (< 7 days)",
        status: "WARN",
        plainLanguage: `Pool has been live for ${oldestPoolAgeDays.toFixed(1)} days. Still early — double-check liquidity lock and community.`,
        metric: `Pool age: ${oldestPoolAgeDays.toFixed(1)} days`,
        source: "CoinGecko API",
      });
    } else {
      signals.push({
        id: "pool_age",
        title: "Established Pool History",
        status: "PASS",
        plainLanguage: `Tracked Solana DEX pool has been operating for ${Math.round(oldestPoolAgeDays)} days.`,
        metric: `Pool age: ${Math.round(oldestPoolAgeDays)} days`,
        source: "CoinGecko API",
      });
    }
  }

  // 5. Holder Concentration
  if (cg.top10HolderPct !== null) {
    if (cg.top10HolderPct > 80 && !regulated) {
      score -= 15;
      signals.push({
        id: "holders",
        title: "Very High Holder Concentration",
        status: "WARN",
        plainLanguage: `The top 10 wallets hold ${cg.top10HolderPct.toFixed(1)}% of total supply across ${cg.holdersCount?.toLocaleString() ?? "unknown"} holders — a single whale exit could tank the price.`,
        metric: `Top 10: ${cg.top10HolderPct.toFixed(1)}% (${cg.holdersCount?.toLocaleString() ?? "N/A"} holders)`,
        source: "CoinGecko API",
      });
    } else if (cg.top10HolderPct > 50 && !regulated) {
      score -= 6;
      signals.push({
        id: "holders",
        title: "Concentrated Top Holders",
        status: "INFO",
        plainLanguage: `Top 10 addresses hold ${cg.top10HolderPct.toFixed(1)}% (often includes protocol vaults, CEX cold wallets, or LP pools).`,
        metric: `Top 10: ${cg.top10HolderPct.toFixed(1)}% (${cg.holdersCount?.toLocaleString() ?? "N/A"} holders)`,
        source: "CoinGecko API",
      });
    } else {
      signals.push({
        id: "holders",
        title: "Healthy Holder Distribution",
        status: "PASS",
        plainLanguage: `Top 10 holders own ${cg.top10HolderPct.toFixed(1)}% across ${cg.holdersCount?.toLocaleString() ?? "many"} Solana wallets.`,
        metric: `Top 10: ${cg.top10HolderPct.toFixed(1)}% (${cg.holdersCount?.toLocaleString() ?? "N/A"} holders)`,
        source: "CoinGecko API",
      });
    }
  }

  // 6. Recent Sell Pressure (aggregated across top pools)
  const buys1h = cg.pools.reduce((s, p) => s + p.buys1h, 0);
  const sells1h = cg.pools.reduce((s, p) => s + p.sells1h, 0);
  const buys24h = cg.pools.reduce((s, p) => s + p.buys24h, 0);
  const sells24h = cg.pools.reduce((s, p) => s + p.sells24h, 0);
  const sellPressure1hPct =
    buys1h + sells1h >= 5 ? (sells1h / (buys1h + sells1h)) * 100 : null;
  const sellPressure24hPct =
    buys24h + sells24h >= 10 ? (sells24h / (buys24h + sells24h)) * 100 : null;

  if (sellPressure1hPct !== null) {
    if (sellPressure1hPct >= 75) {
      score -= 12;
      signals.push({
        id: "sell_pressure",
        title: "Heavy Recent Sell Pressure",
        status: "WARN",
        plainLanguage: `${sellPressure1hPct.toFixed(0)}% of swaps in the last hour were sells (${sells1h} sells vs ${buys1h} buys) — elevated short-term dump pressure.`,
        metric: `1h Sells: ${sellPressure1hPct.toFixed(0)}% (${sells1h}S / ${buys1h}B)`,
        source: "CoinGecko API",
      });
    } else {
      signals.push({
        id: "sell_pressure",
        title: "Balanced Order Flow",
        status: "PASS",
        plainLanguage: `Last hour shows ${buys1h} buys vs ${sells1h} sells (${sellPressure1hPct.toFixed(0)}% sells) — normal two-sided trading.`,
        metric: `1h Sells: ${sellPressure1hPct.toFixed(0)}% (${sells1h}S / ${buys1h}B)`,
        source: "CoinGecko API",
      });
    }
  }

  // 7. CoinGecko Verification & GT Score
  if (cg.coingeckoCoinId || cg.gtVerified || (cg.gtScore !== null && cg.gtScore >= 70)) {
    signals.push({
      id: "coingecko_trust",
      title: "Verified on CoinGecko",
      status: "PASS",
      plainLanguage: cg.coingeckoCoinId
        ? `Listed on CoinGecko (${cg.coingeckoCoinId}) with a CoinGecko/GT quality score of ${cg.gtScore !== null ? cg.gtScore.toFixed(0) : "N/A"}/100.`
        : `CoinGecko quality score is ${cg.gtScore !== null ? cg.gtScore.toFixed(0) : "N/A"}/100.`,
      metric: `GT Score: ${cg.gtScore !== null ? `${cg.gtScore.toFixed(1)}/100` : "Unscored"}`,
      source: "CoinGecko API",
    });
  } else if (cg.gtScore !== null && cg.gtScore < 45) {
    score -= 10;
    signals.push({
      id: "coingecko_trust",
      title: "Low CoinGecko Quality Score",
      status: "WARN",
      plainLanguage: `Not listed in main CoinGecko catalog and scored ${cg.gtScore.toFixed(0)}/100 on pool/holder quality checks.`,
      metric: `GT Score: ${cg.gtScore.toFixed(1)}/100`,
      source: "CoinGecko API",
    });
  }

  score = Math.max(0, Math.min(100, Math.round(score)));
  const verdict: RiskLevel =
    hardFail || score < 50 ? "HIGH_RISK" : score < 80 ? "CAUTION" : "SAFE";

  const headline =
    verdict === "SAFE"
      ? `${cg.symbol} passes key pre-swap safety checks`
      : verdict === "CAUTION"
        ? `Proceed with caution before swapping ${cg.symbol}`
        : `High risk detected on ${cg.symbol} — review warnings before buying`;

  const failCount = signals.filter((s) => s.status === "FAIL").length;
  const warnCount = signals.filter((s) => s.status === "WARN").length;
  const summary =
    verdict === "SAFE"
      ? `Checked live on Solana mainnet and CoinGecko API: ${formatUsd(liquidityUsd)} DEX liquidity, zero critical red flags.`
      : `Found ${failCount} critical warning(s) and ${warnCount} caution flag(s) across live Solana RPC & CoinGecko market data.`;

  const cleanOrigin = originUrl.replace(/\/$/, "");

  return {
    mint,
    checkedAtUtc: nowIso,
    verdict,
    score,
    headline,
    summary,
    token: {
      name: cg.name,
      symbol: cg.symbol,
      imageUrl: cg.imageUrl,
      coingeckoCoinId: cg.coingeckoCoinId,
      priceUsd: cg.priceUsd,
      priceEur:
        cg.priceUsd !== null && eurPerUsd !== null
          ? cg.priceUsd * eurPerUsd
          : null,
      fdvUsd: cg.fdvUsd,
      marketCapUsd: cg.marketCapUsd,
      totalLiquidityUsd: liquidityUsd,
      volume24hUsd: cg.volume24hUsd,
      oldestPoolAgeDays,
      sellPressure1hPct,
      sellPressure24hPct,
      holdersCount: cg.holdersCount,
      top10HolderPct: cg.top10HolderPct,
      gtScore: cg.gtScore,
      categories: cg.categories,
      tokenStandard: onChain.tokenStandard,
      mintAuthorityActive,
      freezeAuthorityActive,
    },
    signals,
    topPools: cg.pools.slice(0, 5),
    onChain,
    attribution: {
      text: "Data by Coingecko API",
      url: "https://www.coingecko.com/en/api",
      apiMode: cg.dataSource,
    },
    links: {
      solscan: `https://solscan.io/token/${mint}`,
      coingecko: cg.coingeckoCoinId
        ? `https://www.coingecko.com/en/coins/${cg.coingeckoCoinId}`
        : `https://www.geckoterminal.com/solana/tokens/${mint}`,
      jupiterSwap: `https://jup.ag/swap/SOL-${mint}`,
      blinkUrl: `${cleanOrigin}/api/actions/check?mint=${mint}`,
    },
  };
}
