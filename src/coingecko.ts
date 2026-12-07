import type {
  CoinGeckoTokenData,
  Env,
  PoolSnapshot,
  SearchTokenHit,
} from "./types";

function parseNum(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

const UA = "SolGuard/1.0 (+https://github.com/Boxxji/solguard-longtail)";

function getOnchainBase(env: Env): {
  baseUrl: string;
  headers: Record<string, string>;
  mode: "coingecko_pro_onchain" | "coingecko_geckoterminal_public";
} {
  const apiKey = env.COINGECKO_API_KEY?.trim();
  if (apiKey) {
    const proBase = (
      env.COINGECKO_PRO_BASE || "https://pro-api.coingecko.com/api/v3"
    ).replace(/\/$/, "");
    return {
      baseUrl: `${proBase}/onchain`,
      headers: {
        Accept: "application/json",
        "User-Agent": UA,
        "x-cg-pro-api-key": apiKey,
      },
      mode: "coingecko_pro_onchain",
    };
  }
  const pubBase = (
    env.COINGECKO_ONCHAIN_PUBLIC_BASE || "https://api.geckoterminal.com/api/v2"
  ).replace(/\/$/, "");
  return {
    baseUrl: pubBase,
    headers: { Accept: "application/json;version=20230302", "User-Agent": UA },
    mode: "coingecko_geckoterminal_public",
  };
}

function getCoinGeckoV3Headers(env: Env): Record<string, string> {
  const headers: Record<string, string> = { Accept: "application/json", "User-Agent": UA };
  const proKey = env.COINGECKO_API_KEY?.trim();
  const demoKey = env.COINGECKO_DEMO_API_KEY?.trim();
  if (proKey) headers["x-cg-pro-api-key"] = proKey;
  else if (demoKey) headers["x-cg-demo-api-key"] = demoKey;
  return headers;
}

function computeAgeDays(isoDate: string | null, nowMs: number): number | null {
  if (!isoDate) return null;
  const t = Date.parse(isoDate);
  if (!Number.isFinite(t)) return null;
  return Math.max(0, (nowMs - t) / (1000 * 60 * 60 * 24));
}

function parsePools(included: unknown, nowMs: number): PoolSnapshot[] {
  if (!Array.isArray(included)) return [];
  const pools: PoolSnapshot[] = [];
  for (const item of included) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    if (rec.type !== "pool") continue;
    const attr = (rec.attributes ?? {}) as Record<string, unknown>;
    const rel = (rec.relationships ?? {}) as Record<string, unknown>;
    const dexData = (
      (rel.dex as Record<string, unknown> | undefined)?.data as
        | Record<string, unknown>
        | undefined
    )?.id;
    const tx = (attr.transactions ?? {}) as Record<string, Record<string, unknown>>;
    const pct = (attr.price_change_percentage ?? {}) as Record<string, unknown>;
    const vol = (attr.volume_usd ?? {}) as Record<string, unknown>;
    const createdAt =
      typeof attr.pool_created_at === "string" ? attr.pool_created_at : null;

    pools.push({
      address: String(attr.address ?? ""),
      name: String(attr.name ?? "Unknown Pool"),
      dex: typeof dexData === "string" ? dexData : "solana-dex",
      createdAt,
      ageDays: computeAgeDays(createdAt, nowMs),
      reserveUsd: parseNum(attr.reserve_in_usd) ?? 0,
      volume24hUsd: parseNum(vol.h24) ?? 0,
      priceChange1hPct: parseNum(pct.h1),
      priceChange24hPct: parseNum(pct.h24),
      buys1h: parseNum(tx.h1?.buys) ?? 0,
      sells1h: parseNum(tx.h1?.sells) ?? 0,
      buys24h: parseNum(tx.h24?.buys) ?? 0,
      sells24h: parseNum(tx.h24?.sells) ?? 0,
    });
  }
  return pools.sort((a, b) => b.reserveUsd - a.reserveUsd);
}

async function fetchWithEdgeCacheAndRetry(
  url: string,
  headers: Record<string, string>,
  fetcher: typeof fetch,
  ttlSeconds = 120,
): Promise<Response> {
  // Use Cloudflare Workers edge cache when available (zero-cost rate-limit shield)
  const useDefaultFetcher = fetcher === fetch;
  const edgeCache =
    useDefaultFetcher &&
    typeof caches !== "undefined" &&
    "default" in caches
      ? (caches as unknown as { default: Cache }).default
      : null;

  const cacheReq = edgeCache
    ? new Request(url, { method: "GET", headers: { Accept: headers.Accept ?? "application/json" } })
    : null;

  if (edgeCache && cacheReq) {
    try {
      const cached = await edgeCache.match(cacheReq);
      if (cached) return cached;
    } catch {
      // Ignore cache match errors in test/local environments.
    }
  }

  let res = await fetcher(url, { headers });
  if (res.status === 429 || res.status === 503) {
    await new Promise((r) => setTimeout(r, 300));
    res = await fetcher(url, { headers });
  }

  if (edgeCache && cacheReq && res.ok) {
    try {
      const toCache = new Response(res.clone().body, {
        status: res.status,
        headers: {
          "content-type": res.headers.get("content-type") ?? "application/json",
          "cache-control": `public, max-age=${ttlSeconds}`,
        },
      });
      await edgeCache.put(cacheReq, toCache);
    } catch {
      // Non-fatal cache write error
    }
  }
  return res;
}

async function fetchRaydiumV3Fallback(
  mint: string,
  fetcher: typeof fetch,
): Promise<CoinGeckoTokenData | null> {
  const [priceRes, poolsRes] = await Promise.all([
    fetchWithEdgeCacheAndRetry(
      `https://api-v3.raydium.io/mint/price?mints=${encodeURIComponent(mint)}`,
      { Accept: "application/json", "User-Agent": UA },
      fetcher,
      60,
    ).catch(() => null),
    fetchWithEdgeCacheAndRetry(
      `https://api-v3.raydium.io/pools/info/mint?mint1=${encodeURIComponent(mint)}&poolType=all&poolSortField=liquidity&sortType=desc&pageSize=6&page=1`,
      { Accept: "application/json", "User-Agent": UA },
      fetcher,
      90,
    ).catch(() => null),
  ]);

  let priceUsd: number | null = null;
  if (priceRes && priceRes.ok) {
    try {
      const pJson = (await priceRes.json()) as { data?: Record<string, string | number> };
      priceUsd = parseNum(pJson.data?.[mint]);
    } catch {
      priceUsd = null;
    }
  }

  let rawPools: Array<Record<string, unknown>> = [];
  if (poolsRes && poolsRes.ok) {
    try {
      const lJson = (await poolsRes.json()) as {
        data?: { data?: Array<Record<string, unknown>> };
      };
      if (Array.isArray(lJson.data?.data)) rawPools = lJson.data.data;
    } catch {
      rawPools = [];
    }
  }

  if (priceUsd === null && rawPools.length === 0) return null;

  let symbol = "TOKEN";
  let name = "Solana Token";
  let decimals: number | null = null;
  let imageUrl: string | null = null;
  const pools: PoolSnapshot[] = [];

  for (const p of rawPools) {
    const mintA = (p.mintA ?? {}) as Record<string, unknown>;
    const mintB = (p.mintB ?? {}) as Record<string, unknown>;
    const matched = String(mintA.address ?? "") === mint ? mintA : String(mintB.address ?? "") === mint ? mintB : null;
    if (matched) {
      symbol = String(matched.symbol ?? symbol);
      name = String(matched.name ?? name);
      decimals = parseNum(matched.decimals) ?? decimals;
      if (!imageUrl && typeof matched.logoURI === "string" && matched.logoURI) {
        imageUrl = matched.logoURI;
      }
    }
    const day = (p.day ?? {}) as Record<string, unknown>;
    const tvl = parseNum(p.tvl) ?? 0;
    const vol24 = parseNum(day.volume) ?? 0;
    const addr = String(p.id ?? "");
    if (!addr) continue;
    pools.push({
      address: addr,
      name: `${String(mintA.symbol ?? "A")} / ${String(mintB.symbol ?? "B")}`,
      dex: String(p.type ?? "").toLowerCase().includes("concentrated")
        ? "raydium-clmm"
        : "raydium",
      createdAt: null,
      ageDays: null,
      reserveUsd: tvl,
      volume24hUsd: vol24,
      priceChange1hPct: null,
      priceChange24hPct: null,
      buys1h: 0,
      sells1h: 0,
      buys24h: 0,
      sells24h: 0,
    });
  }

  pools.sort((a, b) => b.reserveUsd - a.reserveUsd);
  const totalReserveUsd = pools.reduce((s, p) => s + p.reserveUsd, 0);
  const volume24hUsd = pools.reduce((s, p) => s + p.volume24hUsd, 0);

  return {
    address: mint,
    name,
    symbol,
    decimals,
    imageUrl,
    coingeckoCoinId: null,
    priceUsd,
    fdvUsd: null,
    marketCapUsd: null,
    totalReserveUsd,
    volume24hUsd,
    gtScore: null,
    gtVerified: false,
    isHoneypot: null,
    categories: [],
    holdersCount: null,
    top10HolderPct: null,
    devHoldingPct: null,
    cgMintAuthority: null,
    cgFreezeAuthority: null,
    websites: [],
    twitterHandle: null,
    description: null,
    pools,
    dataSource: "raydium_v3_plus_solana_rpc",
  };
}

async function fetchSolanaFallbackOn429(
  mint: string,
  env: Env,
  fetcher: typeof fetch,
  nowMs: number,
): Promise<CoinGeckoTokenData | null> {
  const cgBase = (env.COINGECKO_API_BASE || "https://api.coingecko.com/api/v3").replace(
    /\/$/,
    "",
  );
  const [cgRes, dexRes] = await Promise.all([
    fetchWithEdgeCacheAndRetry(
      `${cgBase}/coins/solana/contract/${encodeURIComponent(mint)}`,
      getCoinGeckoV3Headers(env),
      fetcher,
      180,
    ).catch(() => null),
    fetchWithEdgeCacheAndRetry(
      `https://api.dexscreener.com/tokens/v1/solana/${encodeURIComponent(mint)}`,
      { Accept: "application/json", "User-Agent": UA },
      fetcher,
      90,
    ).catch(() => null),
  ]);

  let cgJson: Record<string, unknown> | null = null;
  if (cgRes && cgRes.ok) {
    try {
      cgJson = (await cgRes.json()) as Record<string, unknown>;
    } catch {
      cgJson = null;
    }
  }

  let dexPairs: Array<Record<string, unknown>> = [];
  if (dexRes && dexRes.ok) {
    try {
      const parsed = await dexRes.json();
      if (Array.isArray(parsed)) {
        dexPairs = parsed.filter(
          (p): p is Record<string, unknown> =>
            Boolean(p) && typeof p === "object" && (p as Record<string, unknown>).chainId === "solana",
        );
      }
    } catch {
      dexPairs = [];
    }
  }

  if (!cgJson && dexPairs.length === 0) {
    return fetchRaydiumV3Fallback(mint, fetcher);
  }

  const pools: PoolSnapshot[] = dexPairs
    .map((p) => {
      const base = (p.baseToken ?? {}) as Record<string, unknown>;
      const quote = (p.quoteToken ?? {}) as Record<string, unknown>;
      const liq = (p.liquidity ?? {}) as Record<string, unknown>;
      const vol = (p.volume ?? {}) as Record<string, unknown>;
      const chg = (p.priceChange ?? {}) as Record<string, unknown>;
      const txns = (p.txns ?? {}) as Record<string, Record<string, unknown>>;
      const createdMs = parseNum(p.pairCreatedAt);
      const createdAt = createdMs ? new Date(createdMs).toISOString() : null;
      return {
        address: String(p.pairAddress ?? ""),
        name: `${String(base.symbol ?? "TOKEN")} / ${String(quote.symbol ?? "SOL")}`,
        dex: String(p.dexId ?? "solana-dex"),
        createdAt,
        ageDays: computeAgeDays(createdAt, nowMs),
        reserveUsd: parseNum(liq.usd) ?? 0,
        volume24hUsd: parseNum(vol.h24) ?? 0,
        priceChange1hPct: parseNum(chg.h1),
        priceChange24hPct: parseNum(chg.h24),
        buys1h: parseNum(txns.h1?.buys) ?? 0,
        sells1h: parseNum(txns.h1?.sells) ?? 0,
        buys24h: parseNum(txns.h24?.buys) ?? 0,
        sells24h: parseNum(txns.h24?.sells) ?? 0,
      };
    })
    .filter((p) => p.address !== "")
    .sort((a, b) => b.reserveUsd - a.reserveUsd);

  const primaryPair = dexPairs.find(
    (p) => String(((p.baseToken ?? {}) as Record<string, unknown>).address ?? "") === mint,
  ) ?? dexPairs[0];
  const primaryBase = (primaryPair?.baseToken ?? {}) as Record<string, unknown>;
  const marketData = (cgJson?.market_data ?? {}) as Record<string, unknown>;
  const currentPrice = (marketData.current_price ?? {}) as Record<string, unknown>;
  const marketCap = (marketData.market_cap ?? {}) as Record<string, unknown>;
  const fdv = (marketData.fully_diluted_valuation ?? {}) as Record<string, unknown>;
  const totalVol = (marketData.total_volume ?? {}) as Record<string, unknown>;
  const img = (cgJson?.image ?? {}) as Record<string, unknown>;
  const links = (cgJson?.links ?? {}) as Record<string, unknown>;
  const homepages = Array.isArray(links.homepage)
    ? links.homepage.filter((w): w is string => typeof w === "string" && w.trim() !== "")
    : [];

  const totalReserveUsd = pools.reduce((s, p) => s + p.reserveUsd, 0);
  const volume24hUsd =
    parseNum(totalVol.usd) ?? pools.reduce((s, p) => s + p.volume24hUsd, 0);

  return {
    address: mint,
    name: String(cgJson?.name ?? primaryBase.name ?? "Solana Token"),
    symbol: String(cgJson?.symbol ?? primaryBase.symbol ?? "TOKEN").toUpperCase(),
    decimals: null,
    imageUrl: typeof img.small === "string" ? img.small : null,
    coingeckoCoinId: typeof cgJson?.id === "string" ? cgJson.id : null,
    priceUsd:
      parseNum(currentPrice.usd) ?? parseNum(primaryPair?.priceUsd),
    fdvUsd: parseNum(fdv.usd) ?? parseNum(primaryPair?.fdv),
    marketCapUsd: parseNum(marketCap.usd) ?? parseNum(primaryPair?.marketCap),
    totalReserveUsd,
    volume24hUsd,
    gtScore: cgJson ? 75 : null,
    gtVerified: Boolean(cgJson?.id),
    isHoneypot: null,
    categories: Array.isArray(cgJson?.categories)
      ? (cgJson.categories as unknown[]).filter((c): c is string => typeof c === "string")
      : [],
    holdersCount: null,
    top10HolderPct: null,
    devHoldingPct: null,
    cgMintAuthority: null,
    cgFreezeAuthority: null,
    websites: homepages,
    twitterHandle:
      typeof links.twitter_screen_name === "string" && links.twitter_screen_name
        ? links.twitter_screen_name
        : null,
    description: null,
    pools: pools.slice(0, 8),
    dataSource: "coingecko_api_v3_plus_dex_fallback",
  };
}

export async function fetchCoinGeckoSolanaToken(
  mint: string,
  env: Env,
  fetcher: typeof fetch = fetch,
  nowMs: number = Date.now(),
): Promise<CoinGeckoTokenData | null> {
  const { baseUrl, headers, mode } = getOnchainBase(env);

  const [tokenRes, infoRes] = await Promise.all([
    fetchWithEdgeCacheAndRetry(
      `${baseUrl}/networks/solana/tokens/${encodeURIComponent(mint)}?include=top_pools`,
      headers,
      fetcher,
      120,
    ),
    fetchWithEdgeCacheAndRetry(
      `${baseUrl}/networks/solana/tokens/${encodeURIComponent(mint)}/info`,
      headers,
      fetcher,
      300,
    ).catch(() => null),
  ]);

  if (tokenRes.status === 404) return null;
  if (tokenRes.status === 429 || tokenRes.status === 503 || tokenRes.status === 403) {
    const fallback = await fetchSolanaFallbackOn429(mint, env, fetcher, nowMs);
    if (fallback) return fallback;
  }
  if (!tokenRes.ok) {
    throw new Error(`CoinGecko API HTTP ${tokenRes.status}`);
  }

  const tokenJson = (await tokenRes.json()) as {
    data?: { attributes?: Record<string, unknown> };
    included?: unknown[];
  };
  const tAttr = tokenJson.data?.attributes;
  if (!tAttr) return null;

  let iAttr: Record<string, unknown> = {};
  if (infoRes && infoRes.ok) {
    const infoJson = (await infoRes.json()) as {
      data?: { attributes?: Record<string, unknown> };
    };
    iAttr = infoJson.data?.attributes ?? {};
  }

  const holdersObj = (iAttr.holders ?? {}) as Record<string, unknown>;
  const distObj = (holdersObj.distribution_percentage ?? {}) as Record<
    string,
    unknown
  >;
  const volObj = (tAttr.volume_usd ?? {}) as Record<string, unknown>;
  const pools = parsePools(tokenJson.included, nowMs);

  const rawCategories = Array.isArray(iAttr.categories)
    ? iAttr.categories.filter((c): c is string => typeof c === "string")
    : [];

  return {
    address: String(tAttr.address ?? mint),
    name: String(tAttr.name ?? iAttr.name ?? "Unknown Token"),
    symbol: String(tAttr.symbol ?? iAttr.symbol ?? "UNKNOWN"),
    decimals: parseNum(tAttr.decimals),
    imageUrl:
      typeof tAttr.image_url === "string" && tAttr.image_url !== "missing.png"
        ? tAttr.image_url
        : typeof iAttr.image_url === "string"
          ? iAttr.image_url
          : null,
    coingeckoCoinId:
      typeof tAttr.coingecko_coin_id === "string"
        ? tAttr.coingecko_coin_id
        : typeof iAttr.coingecko_coin_id === "string"
          ? iAttr.coingecko_coin_id
          : null,
    priceUsd: parseNum(tAttr.price_usd),
    fdvUsd: parseNum(tAttr.fdv_usd),
    marketCapUsd: parseNum(tAttr.market_cap_usd),
    totalReserveUsd: parseNum(tAttr.total_reserve_in_usd) ?? 0,
    volume24hUsd: parseNum(volObj.h24) ?? 0,
    gtScore: parseNum(iAttr.gt_score),
    gtVerified: Boolean(iAttr.gt_verified),
    isHoneypot:
      typeof iAttr.is_honeypot === "boolean" ? iAttr.is_honeypot : null,
    categories: rawCategories,
    holdersCount: parseNum(holdersObj.count),
    top10HolderPct: parseNum(distObj.top_10),
    devHoldingPct: parseNum(iAttr.developer_holding_percentage),
    cgMintAuthority:
      typeof iAttr.mint_authority === "string" ? iAttr.mint_authority : null,
    cgFreezeAuthority:
      typeof iAttr.freeze_authority === "string"
        ? iAttr.freeze_authority
        : null,
    websites: Array.isArray(iAttr.websites)
      ? iAttr.websites.filter((w): w is string => typeof w === "string")
      : [],
    twitterHandle:
      typeof iAttr.twitter_handle === "string" ? iAttr.twitter_handle : null,
    description:
      typeof iAttr.description === "string" ? iAttr.description : null,
    pools,
    dataSource: mode,
  };
}

export async function fetchSolAndEurRates(
  env: Env,
  fetcher: typeof fetch = fetch,
): Promise<{ solUsd: number | null; eurPerUsd: number | null }> {
  const apiKey = env.COINGECKO_API_KEY?.trim();
  const base = apiKey
    ? (env.COINGECKO_PRO_BASE || "https://pro-api.coingecko.com/api/v3").replace(
        /\/$/,
        "",
      )
    : (env.COINGECKO_API_BASE || "https://api.coingecko.com/api/v3").replace(
        /\/$/,
        "",
      );
  const headers: Record<string, string> = { Accept: "application/json" };
  if (apiKey) headers["x-cg-pro-api-key"] = apiKey;

  try {
    const res = await fetcher(
      `${base}/simple/price?ids=solana&vs_currencies=usd,eur`,
      { headers },
    );
    if (!res.ok) return { solUsd: null, eurPerUsd: null };
    const json = (await res.json()) as {
      solana?: { usd?: number; eur?: number };
    };
    const usd = parseNum(json.solana?.usd);
    const eur = parseNum(json.solana?.eur);
    return {
      solUsd: usd,
      eurPerUsd: usd && eur && usd > 0 ? eur / usd : null,
    };
  } catch {
    return { solUsd: null, eurPerUsd: null };
  }
}

export async function searchSolanaTokens(
  query: string,
  env: Env,
  fetcher: typeof fetch = fetch,
): Promise<SearchTokenHit[]> {
  const { baseUrl, headers } = getOnchainBase(env);
  const url = `${baseUrl}/search/pools?query=${encodeURIComponent(query)}&network=solana&include=base_token`;
  const res = await fetchWithEdgeCacheAndRetry(url, headers, fetcher, 90);
  if (!res.ok) {
    // Graceful search fallback on shared-IP 429
    try {
      const dexRes = await fetchWithEdgeCacheAndRetry(
        `https://api.dexscreener.com/latest/dex/search?q=${encodeURIComponent(query)}`,
        { Accept: "application/json" },
        fetcher,
        90,
      );
      if (!dexRes.ok) return [];
      const dexJson = (await dexRes.json()) as { pairs?: Array<Record<string, unknown>> };
      const seen = new Set<string>();
      const hits: SearchTokenHit[] = [];
      for (const p of dexJson.pairs ?? []) {
        if (p.chainId !== "solana") continue;
        const base = (p.baseToken ?? {}) as Record<string, unknown>;
        const liq = (p.liquidity ?? {}) as Record<string, unknown>;
        const vol = (p.volume ?? {}) as Record<string, unknown>;
        const mint = String(base.address ?? "");
        if (!mint || seen.has(mint)) continue;
        seen.add(mint);
        hits.push({
          mint,
          name: String(base.name ?? "Unknown"),
          symbol: String(base.symbol ?? "TOKEN"),
          poolAddress: String(p.pairAddress ?? ""),
          dex: String(p.dexId ?? "solana-dex"),
          priceUsd: parseNum(p.priceUsd),
          reserveUsd: parseNum(liq.usd) ?? 0,
          volume24hUsd: parseNum(vol.h24) ?? 0,
        });
        if (hits.length >= 8) break;
      }
      return hits;
    } catch {
      return [];
    }
  }
  const json = (await res.json()) as {
    data?: Array<{
      attributes?: Record<string, unknown>;
      relationships?: Record<string, { data?: { id?: string } }>;
    }>;
    included?: Array<{
      id?: string;
      type?: string;
      attributes?: Record<string, unknown>;
    }>;
  };

  const tokenMap = new Map<string, { address: string; name: string; symbol: string }>();
  for (const inc of json.included ?? []) {
    if (inc.type === "token" && inc.id && inc.attributes) {
      tokenMap.set(inc.id, {
        address: String(inc.attributes.address ?? ""),
        name: String(inc.attributes.name ?? ""),
        symbol: String(inc.attributes.symbol ?? ""),
      });
    }
  }

  const seenMints = new Set<string>();
  const hits: SearchTokenHit[] = [];
  for (const pool of json.data ?? []) {
    const baseId = pool.relationships?.base_token?.data?.id ?? "";
    const dexId = pool.relationships?.dex?.data?.id ?? "solana-dex";
    const tok = tokenMap.get(baseId);
    const mint = tok?.address || baseId.replace(/^solana_/, "");
    if (!mint || seenMints.has(mint)) continue;
    seenMints.add(mint);
    const attr = pool.attributes ?? {};
    const vol = (attr.volume_usd ?? {}) as Record<string, unknown>;
    hits.push({
      mint,
      name: tok?.name || String(attr.name ?? "Unknown"),
      symbol: tok?.symbol || String(attr.name ?? "").split(" / ")[0] || "TOKEN",
      poolAddress: String(attr.address ?? ""),
      dex: dexId,
      priceUsd: parseNum(attr.base_token_price_usd),
      reserveUsd: parseNum(attr.reserve_in_usd) ?? 0,
      volume24hUsd: parseNum(vol.h24) ?? 0,
    });
    if (hits.length >= 8) break;
  }
  return hits;
}

export async function fetchTrendingSolanaTokens(
  env: Env,
  fetcher: typeof fetch = fetch,
): Promise<SearchTokenHit[]> {
  const { baseUrl, headers } = getOnchainBase(env);
  const res = await fetcher(
    `${baseUrl}/networks/solana/trending_pools?include=base_token`,
    { headers },
  );
  if (!res.ok) return [];
  const json = (await res.json()) as {
    data?: Array<{
      attributes?: Record<string, unknown>;
      relationships?: Record<string, { data?: { id?: string } }>;
    }>;
    included?: Array<{
      id?: string;
      type?: string;
      attributes?: Record<string, unknown>;
    }>;
  };
  const tokenMap = new Map<string, { address: string; name: string; symbol: string }>();
  for (const inc of json.included ?? []) {
    if (inc.type === "token" && inc.id && inc.attributes) {
      tokenMap.set(inc.id, {
        address: String(inc.attributes.address ?? ""),
        name: String(inc.attributes.name ?? ""),
        symbol: String(inc.attributes.symbol ?? ""),
      });
    }
  }
  const seen = new Set<string>();
  const hits: SearchTokenHit[] = [];
  for (const pool of json.data ?? []) {
    const baseId = pool.relationships?.base_token?.data?.id ?? "";
    const dexId = pool.relationships?.dex?.data?.id ?? "solana-dex";
    const tok = tokenMap.get(baseId);
    const mint = tok?.address || baseId.replace(/^solana_/, "");
    if (!mint || seen.has(mint)) continue;
    seen.add(mint);
    const attr = pool.attributes ?? {};
    const vol = (attr.volume_usd ?? {}) as Record<string, unknown>;
    hits.push({
      mint,
      name: tok?.name || String(attr.name ?? "Unknown"),
      symbol: tok?.symbol || String(attr.name ?? "").split(" / ")[0] || "TOKEN",
      poolAddress: String(attr.address ?? ""),
      dex: dexId,
      priceUsd: parseNum(attr.base_token_price_usd),
      reserveUsd: parseNum(attr.reserve_in_usd) ?? 0,
      volume24hUsd: parseNum(vol.h24) ?? 0,
    });
    if (hits.length >= 6) break;
  }
  return hits;
}
