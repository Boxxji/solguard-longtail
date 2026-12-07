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
    headers: { Accept: "application/json;version=20230302" },
    mode: "coingecko_geckoterminal_public",
  };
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

export async function fetchCoinGeckoSolanaToken(
  mint: string,
  env: Env,
  fetcher: typeof fetch = fetch,
  nowMs: number = Date.now(),
): Promise<CoinGeckoTokenData | null> {
  const { baseUrl, headers, mode } = getOnchainBase(env);

  const [tokenRes, infoRes] = await Promise.all([
    fetcher(
      `${baseUrl}/networks/solana/tokens/${encodeURIComponent(mint)}?include=top_pools`,
      { headers },
    ),
    fetcher(
      `${baseUrl}/networks/solana/tokens/${encodeURIComponent(mint)}/info`,
      { headers },
    ).catch(() => null),
  ]);

  if (tokenRes.status === 404) return null;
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
  const res = await fetcher(url, { headers });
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
