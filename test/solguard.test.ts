import { describe, expect, it } from "vitest";
import { buildSafetyReport } from "../src/analyzer";
import { handleRequest } from "../src/index";
import { isValidSolanaAddress, SPL_TOKEN_PROGRAM } from "../src/solana";
import type { CoinGeckoTokenData, Env, SolanaOnChainMintInfo } from "../src/types";

const JUP_MINT = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";
const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const SAMPLE_WALLET = "H8ckc19KdGFoCAXh1cGjQL4bGP75DdAvnRQMBpGypRQx";

function makeBaseCg(overrides: Partial<CoinGeckoTokenData> = {}): CoinGeckoTokenData {
  return {
    address: JUP_MINT,
    name: "Jupiter",
    symbol: "JUP",
    decimals: 6,
    imageUrl: "https://example.com/jup.png",
    coingeckoCoinId: "jupiter-exchange-solana",
    priceUsd: 0.75,
    fdvUsd: 5_000_000_000,
    marketCapUsd: 1_200_000_000,
    totalReserveUsd: 12_500_000,
    volume24hUsd: 45_000_000,
    gtScore: 89.6,
    gtVerified: true,
    isHoneypot: false,
    categories: ["Solana Ecosystem", "DEX"],
    holdersCount: 824_000,
    top10HolderPct: 38.5,
    devHoldingPct: 0,
    cgMintAuthority: "no",
    cgFreezeAuthority: "no",
    websites: ["https://jup.ag"],
    twitterHandle: "JupiterExchange",
    description: "Solana swap aggregator",
    pools: [
      {
        address: "Pool111111111111111111111111111111111111111",
        name: "JUP / SOL",
        dex: "raydium",
        createdAt: "2024-02-01T00:00:00Z",
        ageDays: 600,
        reserveUsd: 8_000_000,
        volume24hUsd: 25_000_000,
        priceChange1hPct: 0.5,
        priceChange24hPct: 2.1,
        buys1h: 120,
        sells1h: 105,
        buys24h: 2400,
        sells24h: 2200,
      },
    ],
    dataSource: "coingecko_geckoterminal_public",
    ...overrides,
  };
}

function makeOnChain(
  overrides: Partial<SolanaOnChainMintInfo> = {},
): SolanaOnChainMintInfo {
  return {
    verified: true,
    programId: SPL_TOKEN_PROGRAM,
    tokenStandard: "SPL Token",
    mintAuthority: null,
    freezeAuthority: null,
    supplyRaw: "6861485377971782",
    decimals: 6,
    isInitialized: true,
    rpcError: null,
    ...overrides,
  };
}

describe("SolGuard Solana address validation", () => {
  it("accepts valid Solana Base58 addresses and rejects invalid ones", () => {
    expect(isValidSolanaAddress(JUP_MINT)).toBe(true);
    expect(isValidSolanaAddress(SAMPLE_WALLET)).toBe(true);
    expect(isValidSolanaAddress("0x51E24000948150400166b40d486dB7b3C5b2C5A1")).toBe(false);
    expect(isValidSolanaAddress("too-short")).toBe(false);
    expect(isValidSolanaAddress("0OIlINVALIDCHARS111111111111111111111")).toBe(false);
  });
});

describe("SolGuard Pre-Swap Safety Analyzer", () => {
  it("grades a well-established Solana token with revoked authorities as SAFE", () => {
    const report = buildSafetyReport({
      mint: JUP_MINT,
      cg: makeBaseCg(),
      onChain: makeOnChain(),
      eurPerUsd: 0.92,
      originUrl: "https://solguard.example.dev",
    });

    expect(report.verdict).toBe("SAFE");
    expect(report.score).toBeGreaterThanOrEqual(90);
    expect(report.token.mintAuthorityActive).toBe(false);
    expect(report.token.freezeAuthorityActive).toBe(false);
    expect(report.token.priceEur).toBeCloseTo(0.69, 4);
    expect(report.attribution.text).toBe("Data by Coingecko API");
  });

  it("flags active mint/freeze authority, thin liquidity, and honeypot as HIGH_RISK", () => {
    const report = buildSafetyReport({
      mint: JUP_MINT,
      cg: makeBaseCg({
        symbol: "RUGME",
        coingeckoCoinId: null,
        gtVerified: false,
        gtScore: 18,
        isHoneypot: true,
        totalReserveUsd: 1800,
        top10HolderPct: 92.4,
        pools: [
          {
            address: "NewPool111111111111111111111111111111111111",
            name: "RUGME / SOL",
            dex: "pumpswap",
            createdAt: "2026-12-07T09:00:00Z",
            ageDays: 0.1,
            reserveUsd: 1800,
            volume24hUsd: 900,
            priceChange1hPct: -45,
            priceChange24hPct: -60,
            buys1h: 4,
            sells1h: 22,
            buys24h: 12,
            sells24h: 40,
          },
        ],
      }),
      onChain: makeOnChain({
        mintAuthority: "MintAuth11111111111111111111111111111111111",
        freezeAuthority: "FrzAuth111111111111111111111111111111111111",
      }),
      eurPerUsd: 0.92,
      originUrl: "https://solguard.example.dev",
    });

    expect(report.verdict).toBe("HIGH_RISK");
    expect(report.score).toBeLessThan(30);
    const ids = report.signals.filter((s) => s.status === "FAIL").map((s) => s.id);
    expect(ids).toContain("honeypot");
    expect(ids).toContain("mint_authority");
    expect(ids).toContain("freeze_authority");
    expect(ids).toContain("liquidity");
    expect(ids).toContain("pool_age");
    expect(report.signals.find((s) => s.id === "sell_pressure")?.status).toBe("WARN");
  });

  it("treats regulated stablecoins & tokenized stocks with active issuer authorities as INFO rather than false-positive FAIL", () => {
    const report = buildSafetyReport({
      mint: USDC_MINT,
      cg: makeBaseCg({
        address: USDC_MINT,
        name: "USD Coin",
        symbol: "USDC",
        coingeckoCoinId: "usd-coin",
        categories: ["Stablecoins", "USD Stablecoin"],
      }),
      onChain: makeOnChain({
        mintAuthority: "BJE5MMbqXjVwjAF7oxwPYXnTXDyspzZyt4vwenNw5ruG",
        freezeAuthority: "7dGbd2QZcCKcTndnHcTL8q7SMVXAkp688NTQYwrRCrar",
      }),
      eurPerUsd: 0.92,
      originUrl: "https://solguard.example.dev",
    });

    expect(report.verdict).toBe("SAFE");
    expect(report.signals.find((s) => s.id === "mint_authority")?.status).toBe("INFO");
    expect(report.signals.find((s) => s.id === "freeze_authority")?.status).toBe("INFO");
  });
});

describe("SolGuard Worker HTTP Routes, Solana Blinks & Wallet Companion", () => {
  const mockFetcher: typeof fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

    if (url.includes("mainnet-beta.solana.com")) {
      const body = JSON.parse(String(init?.body ?? "{}")) as { method: string };
      if (body.method === "getAccountInfo") {
        return new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            result: {
              value: {
                owner: SPL_TOKEN_PROGRAM,
                data: {
                  parsed: {
                    type: "mint",
                    info: {
                      decimals: 6,
                      mintAuthority: null,
                      freezeAuthority: null,
                      isInitialized: true,
                      supply: "6861485377971782",
                    },
                  },
                },
              },
            },
          }),
          { status: 200 },
        );
      }
      if (body.method === "getBalance") {
        return new Response(
          JSON.stringify({ jsonrpc: "2.0", id: 1, result: { value: 2_500_000_000 } }),
          { status: 200 },
        );
      }
      if (body.method === "getTokenAccountsByOwner") {
        const params = (JSON.parse(String(init?.body ?? "{}")) as { params?: Array<{ programId?: string }> }).params;
        const isSpl = params?.[1]?.programId === SPL_TOKEN_PROGRAM;
        return new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            result: {
              value: isSpl
                ? [
                    {
                      account: {
                        data: {
                          parsed: {
                            info: {
                              mint: JUP_MINT,
                              tokenAmount: { uiAmount: 100, decimals: 6 },
                            },
                          },
                        },
                      },
                    },
                  ]
                : [],
            },
          }),
          { status: 200 },
        );
      }
    }

    if (url.includes(`/tokens/${JUP_MINT}/info`)) {
      return new Response(
        JSON.stringify({
          data: {
            attributes: {
              name: "Jupiter",
              symbol: "JUP",
              gt_score: 89.6,
              gt_verified: true,
              is_honeypot: false,
              categories: ["Solana Ecosystem"],
              holders: { count: 824000, distribution_percentage: { top_10: "38.5" } },
              mint_authority: "no",
              freeze_authority: "no",
            },
          },
        }),
        { status: 200 },
      );
    }

    if (url.includes(`/tokens/${JUP_MINT}?include=top_pools`)) {
      return new Response(
        JSON.stringify({
          data: {
            attributes: {
              address: JUP_MINT,
              name: "Jupiter",
              symbol: "JUP",
              decimals: 6,
              coingecko_coin_id: "jupiter-exchange-solana",
              price_usd: "0.75",
              fdv_usd: "5000000000",
              market_cap_usd: "1200000000",
              total_reserve_in_usd: "12500000",
              volume_usd: { h24: "45000000" },
            },
          },
          included: [
            {
              type: "pool",
              attributes: {
                address: "Pool111111111111111111111111111111111111111",
                name: "JUP / SOL",
                pool_created_at: "2024-02-01T00:00:00Z",
                reserve_in_usd: "8000000",
                volume_usd: { h24: "25000000" },
                price_change_percentage: { h1: "0.4", h24: "1.9" },
                transactions: {
                  h1: { buys: 90, sells: 80 },
                  h24: { buys: 2100, sells: 1900 },
                },
              },
              relationships: { dex: { data: { id: "raydium" } } },
            },
          ],
        }),
        { status: 200 },
      );
    }

    if (url.includes("/simple/price")) {
      return new Response(
        JSON.stringify({ solana: { usd: 62.5, eur: 57.5 } }),
        { status: 200 },
      );
    }

    return new Response(JSON.stringify({ error: "not mocked" }), { status: 404 });
  };

  it("renders HTML app with mandatory Data by Coingecko API attribution", async () => {
    const res = await handleRequest(new Request("https://solguard.example.dev/"), {}, mockFetcher);
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("Data by Coingecko API");
    expect(html).toContain("SolGuard");
  });

  it("serves /api/check and uses CoinGecko Pro header when COINGECKO_API_KEY is configured without leaking the key", async () => {
    let seenProKey: string | null = null;
    const spyingFetcher: typeof fetch = async (input, init) => {
      const headers = new Headers(init?.headers);
      if (headers.get("x-cg-pro-api-key")) {
        seenProKey = headers.get("x-cg-pro-api-key");
      }
      return mockFetcher(input, init);
    };
    const env: Env = { COINGECKO_API_KEY: "CG-TEST-SECRET-DO-NOT-LEAK" };
    const res = await handleRequest(
      new Request(`https://solguard.example.dev/api/check?mint=${JUP_MINT}`),
      env,
      spyingFetcher,
    );
    expect(res.status).toBe(200);
    const raw = await res.text();
    expect(seenProKey).toBe("CG-TEST-SECRET-DO-NOT-LEAK");
    expect(raw).not.toContain("CG-TEST-SECRET-DO-NOT-LEAK");
    const body = JSON.parse(raw);
    expect(body.verdict).toBe("SAFE");
    expect(body.attribution.apiMode).toBe("coingecko_pro_onchain");
  });

  it("serves compliant Solana Actions / Blinks at /actions.json and /api/actions/check", async () => {
    const manifestRes = await handleRequest(
      new Request("https://solguard.example.dev/actions.json"),
      {},
      mockFetcher,
    );
    expect(manifestRes.status).toBe(200);
    expect(manifestRes.headers.get("X-Action-Version")).toBe("2.1.3");
    expect(manifestRes.headers.get("Access-Control-Allow-Origin")).toBe("*");

    const blinkRes = await handleRequest(
      new Request(`https://solguard.example.dev/api/actions/check?mint=${JUP_MINT}`),
      {},
      mockFetcher,
    );
    expect(blinkRes.status).toBe(200);
    const blink = (await blinkRes.json()) as { title: string; description: string };
    expect(blink.title).toContain("SAFE");
    expect(blink.title).toContain("JUP");
    expect(blink.description).toContain("Data by Coingecko API");
  });

  it("scans a Solana wallet via /api/wallet and grades its SPL holdings", async () => {
    const res = await handleRequest(
      new Request(`https://solguard.example.dev/api/wallet?address=${SAMPLE_WALLET}`),
      {},
      mockFetcher,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      solBalance: number;
      safeCount: number;
      holdings: Array<{ symbol: string; valueUsd: number }>;
      attribution: { text: string };
    };
    expect(body.solBalance).toBeCloseTo(2.5, 4);
    expect(body.safeCount).toBe(1);
    expect(body.holdings[0]?.symbol).toBe("JUP");
    expect(body.holdings[0]?.valueUsd).toBeCloseTo(75, 2);
    expect(body.attribution.text).toBe("Data by Coingecko API");
  });

  it("recovers gracefully with HTTP 200 when public GeckoTerminal returns HTTP 429", async () => {
    const rateLimitedFetcher: typeof fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes("api.geckoterminal.com")) {
        return new Response(JSON.stringify({ error: "rate limited" }), { status: 429 });
      }
      if (url.includes("/coins/solana/contract/")) {
        return new Response(
          JSON.stringify({
            id: "jupiter-exchange-solana",
            name: "Jupiter",
            symbol: "jup",
            market_data: {
              current_price: { usd: 0.75 },
              market_cap: { usd: 1_000_000_000 },
              fully_diluted_valuation: { usd: 7_500_000_000 },
              total_volume: { usd: 25_000_000 },
            },
            links: { homepage: ["https://jup.ag"], twitter_screen_name: "JupiterExchange" },
          }),
          { status: 200 },
        );
      }
      if (url.includes("api.dexscreener.com/tokens/v1/solana/")) {
        return new Response(
          JSON.stringify([
            {
              chainId: "solana",
              dexId: "raydium",
              pairAddress: "poolJup429Fallback",
              baseToken: { address: JUP_MINT, name: "Jupiter", symbol: "JUP" },
              quoteToken: { address: USDC_MINT, name: "USD Coin", symbol: "USDC" },
              priceUsd: "0.75",
              liquidity: { usd: 3_500_000 },
              volume: { h24: 18_000_000 },
              priceChange: { h1: 0.5, h24: 2.1 },
              txns: { h1: { buys: 400, sells: 350 }, h24: { buys: 9000, sells: 8400 } },
              pairCreatedAt: Date.now() - 300 * 86400 * 1000,
            },
          ]),
          { status: 200 },
        );
      }
      return mockFetcher(input, init);
    };

    const res = await handleRequest(
      new Request(`https://solguard.example.dev/api/check?mint=${JUP_MINT}`),
      {},
      rateLimitedFetcher,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      verdict: string;
      onChain: { verified: boolean };
      attribution: { text: string; apiMode: string };
    };
    expect(body.verdict).toBe("SAFE");
    expect(body.onChain.verified).toBe(true);
    expect(body.attribution.apiMode).toBe("coingecko_api_v3_plus_dex_fallback");
    expect(body.attribution.text).toBe("Data by Coingecko API");
  });
});

describe.runIf(process.env.LIVE_E2E === "1")("Live Mainnet & CoinGecko E2E Smoke", () => {
  it("verifies JUP & USDC live on Solana Mainnet RPC + CoinGecko API", async () => {
    for (const [label, mint] of [
      ["JUP", JUP_MINT],
      ["USDC", USDC_MINT],
    ]) {
      const res = await handleRequest(
        new Request(`https://solguard-longtail.boxxon.workers.dev/api/check?mint=${mint}`),
        {},
      );
      expect(res.status).toBe(200);
      const data = (await res.json()) as {
        verdict: string;
        score: number;
        onChain: { verified: boolean };
        token: { symbol: string; priceUsd: number | null; totalLiquidityUsd: number };
        attribution: { text: string };
      };
      console.log(
        `[LIVE ${label}] verdict=${data.verdict} score=${data.score} priceUsd=${data.token.priceUsd} liqUsd=${Math.round(data.token.totalLiquidityUsd)} onChain=${data.onChain.verified}`,
      );
      expect(data.verdict).toBe("SAFE");
      expect(data.onChain.verified).toBe(true);
      expect(data.token.priceUsd).toBeGreaterThan(0);
      expect(data.token.totalLiquidityUsd).toBeGreaterThan(100_000);
      expect(data.attribution.text).toBe("Data by Coingecko API");
    }
  });
});
