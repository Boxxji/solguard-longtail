import { buildSafetyReport } from "./analyzer";
import {
  buildActionsManifest,
  buildBlinkCard,
  SOLANA_ACTIONS_HEADERS,
} from "./blinks";
import {
  fetchCoinGeckoSolanaToken,
  fetchSolAndEurRates,
  fetchTrendingSolanaTokens,
  searchSolanaTokens,
} from "./coingecko";
import {
  fetchOnChainMintInfo,
  fetchWalletHoldingsOnChain,
  isValidSolanaAddress,
} from "./solana";
import type { Env, WalletHealthReport, WalletTokenHolding } from "./types";
import { ICON_SVG, renderHtmlApp } from "./ui";

const JSON_HEADERS: Record<string, string> = {
  "Content-Type": "application/json; charset=utf-8",
  "Access-Control-Allow-Origin": "*",
  "Cache-Control": "public, max-age=30",
};

function jsonResponse(
  body: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body, null, 2), {
    status,
    headers: { ...JSON_HEADERS, ...extraHeaders },
  });
}

async function analyzeToken(
  mint: string,
  env: Env,
  originUrl: string,
  fetcher: typeof fetch = fetch,
) {
  const [cgResult, onChain, rates] = await Promise.all([
    fetchCoinGeckoSolanaToken(mint, env, fetcher).catch(() => null),
    fetchOnChainMintInfo(mint, env, fetcher),
    fetchSolAndEurRates(env, fetcher),
  ]);
  let cg = cgResult;
  if (!cg && onChain.verified) {
    cg = {
      address: mint,
      name: `Solana Mint ${mint.slice(0, 6)}...${mint.slice(-4)}`,
      symbol: mint.slice(0, 4).toUpperCase(),
      decimals: onChain.decimals,
      imageUrl: null,
      coingeckoCoinId: null,
      priceUsd: null,
      fdvUsd: null,
      marketCapUsd: null,
      totalReserveUsd: 0,
      volume24hUsd: 0,
      gtScore: null,
      gtVerified: false,
      isHoneypot: null,
      categories: [],
      holdersCount: null,
      top10HolderPct: null,
      devHoldingPct: null,
      cgMintAuthority: onChain.mintAuthority,
      cgFreezeAuthority: onChain.freezeAuthority,
      websites: [],
      twitterHandle: null,
      description: null,
      pools: [],
      dataSource: "solana_mainnet_rpc_only",
    };
  }
  if (!cg) return null;
  return buildSafetyReport({
    mint,
    cg,
    onChain,
    eurPerUsd: rates.eurPerUsd,
    originUrl,
  });
}

async function scanWalletHealth(
  wallet: string,
  env: Env,
  originUrl: string,
  fetcher: typeof fetch = fetch,
): Promise<WalletHealthReport> {
  const [{ solBalance, tokens }, rates] = await Promise.all([
    fetchWalletHoldingsOnChain(wallet, env, fetcher),
    fetchSolAndEurRates(env, fetcher),
  ]);

  // Limit to top 8 token accounts to stay fast & polite on public RPC/API quotas
  const candidateTokens = tokens.slice(0, 8);
  const reports = await Promise.all(
    candidateTokens.map(async (t): Promise<WalletTokenHolding | null> => {
      try {
        const rep = await analyzeToken(t.mint, env, originUrl, fetcher);
        if (!rep) return null;
        const valueUsd =
          rep.token.priceUsd !== null ? t.uiAmount * rep.token.priceUsd : null;
        const valueEur =
          valueUsd !== null && rates.eurPerUsd !== null
            ? valueUsd * rates.eurPerUsd
            : null;
        const firstIssue =
          rep.signals.find((s) => s.status === "FAIL") ||
          rep.signals.find((s) => s.status === "WARN") ||
          rep.signals[0];
        return {
          mint: t.mint,
          uiAmount: t.uiAmount,
          decimals: t.decimals,
          symbol: rep.token.symbol,
          name: rep.token.name,
          imageUrl: rep.token.imageUrl,
          priceUsd: rep.token.priceUsd,
          valueUsd,
          valueEur,
          verdict: rep.verdict,
          score: rep.score,
          topFlag: firstIssue ? firstIssue.title : "Verified",
        };
      } catch {
        return null;
      }
    }),
  );

  const holdings = reports
    .filter((h): h is WalletTokenHolding => h !== null)
    .sort((a, b) => (b.valueUsd ?? 0) - (a.valueUsd ?? 0));

  const solValueUsd = rates.solUsd !== null ? solBalance * rates.solUsd : null;
  const totalPortfolioUsd =
    (solValueUsd ?? 0) +
    holdings.reduce((sum, h) => sum + (h.valueUsd ?? 0), 0);

  return {
    wallet,
    checkedAtUtc: new Date().toISOString(),
    solBalance,
    solPriceUsd: rates.solUsd,
    solValueUsd,
    totalPortfolioUsd,
    totalPortfolioEur:
      rates.eurPerUsd !== null ? totalPortfolioUsd * rates.eurPerUsd : null,
    eurPerUsd: rates.eurPerUsd,
    scannedTokenCount: holdings.length,
    highRiskCount: holdings.filter((h) => h.verdict === "HIGH_RISK").length,
    cautionCount: holdings.filter((h) => h.verdict === "CAUTION").length,
    safeCount: holdings.filter((h) => h.verdict === "SAFE").length,
    holdings,
    attribution: {
      text: "Data by Coingecko API",
      url: "https://www.coingecko.com/en/api",
    },
  };
}

export async function handleRequest(
  request: Request,
  env: Env,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: SOLANA_ACTIONS_HEADERS });
  }

  if (path === "/health") {
    return jsonResponse({
      status: "ok",
      service: "solguard-longtail",
      apiMode: env.COINGECKO_API_KEY
        ? "coingecko_pro_onchain"
        : "coingecko_geckoterminal_public",
      attribution: "Data by Coingecko API",
    });
  }

  if (path === "/icon.svg") {
    return new Response(ICON_SVG, {
      status: 200,
      headers: {
        "Content-Type": "image/svg+xml",
        "Cache-Control": "public, max-age=86400",
        "Access-Control-Allow-Origin": "*",
      },
    });
  }

  if (path === "/actions.json") {
    return jsonResponse(buildActionsManifest(), 200, SOLANA_ACTIONS_HEADERS);
  }

  if (path === "/api/actions/check") {
    const mint = (url.searchParams.get("mint") || "").trim();
    if (!mint) {
      return jsonResponse(
        buildBlinkCard(null, url.origin),
        200,
        SOLANA_ACTIONS_HEADERS,
      );
    }
    if (!isValidSolanaAddress(mint)) {
      return jsonResponse(
        { error: "Invalid Solana Base58 mint address." },
        400,
        SOLANA_ACTIONS_HEADERS,
      );
    }
    try {
      const report = await analyzeToken(mint, env, url.origin, fetcher);
      if (!report) {
        return jsonResponse(
          { error: "Token not found in CoinGecko Solana DEX pools." },
          404,
          SOLANA_ACTIONS_HEADERS,
        );
      }
      return jsonResponse(
        buildBlinkCard(report, url.origin),
        200,
        SOLANA_ACTIONS_HEADERS,
      );
    } catch (err) {
      return jsonResponse(
        { error: err instanceof Error ? err.message : "Analysis failed" },
        502,
        SOLANA_ACTIONS_HEADERS,
      );
    }
  }

  if (path === "/api/check") {
    const mint = (url.searchParams.get("mint") || "").trim();
    if (!isValidSolanaAddress(mint)) {
      return jsonResponse(
        { error: "Invalid Solana Base58 mint address." },
        400,
      );
    }
    try {
      const report = await analyzeToken(mint, env, url.origin, fetcher);
      if (!report) {
        return jsonResponse(
          {
            error:
              "Token not found on CoinGecko Solana onchain pools yet. Verify the mint address.",
          },
          404,
        );
      }
      return jsonResponse(report, 200);
    } catch (err) {
      return jsonResponse(
        { error: err instanceof Error ? err.message : "Upstream API error" },
        502,
      );
    }
  }

  if (path === "/api/search") {
    const q = (url.searchParams.get("q") || "").trim();
    if (q.length < 2 || q.length > 64) {
      return jsonResponse({ error: "Query must be 2-64 characters." }, 400);
    }
    const hits = await searchSolanaTokens(q, env, fetcher);
    return jsonResponse({
      query: q,
      hits,
      attribution: "Data by Coingecko API",
    });
  }

  if (path === "/api/trending") {
    const hits = await fetchTrendingSolanaTokens(env, fetcher);
    return jsonResponse({
      hits,
      attribution: "Data by Coingecko API",
    });
  }

  if (path === "/api/wallet") {
    const address = (url.searchParams.get("address") || "").trim();
    if (!isValidSolanaAddress(address)) {
      return jsonResponse(
        { error: "Invalid Solana Base58 wallet address." },
        400,
      );
    }
    try {
      const report = await scanWalletHealth(address, env, url.origin, fetcher);
      return jsonResponse(report, 200);
    } catch (err) {
      return jsonResponse(
        { error: err instanceof Error ? err.message : "Wallet scan failed" },
        502,
      );
    }
  }

  if (path === "/" || path.startsWith("/check/")) {
    const mintFromPath = path.startsWith("/check/")
      ? path.slice("/check/".length)
      : url.searchParams.get("mint") || "";
    return new Response(renderHtmlApp(mintFromPath), {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "public, max-age=60",
      },
    });
  }

  return jsonResponse({ error: "Not found" }, 404);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    return handleRequest(request, env);
  },
};
