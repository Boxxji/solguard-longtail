import type { SafetyReport } from "./types";

export const SOLANA_ACTIONS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,PUT,OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Accept-Action-Version, X-Accept-Blockchain-Ids",
  "X-Action-Version": "2.1.3",
  "X-Blockchain-Ids": "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp",
  "Content-Type": "application/json; charset=utf-8",
};

export function buildActionsManifest() {
  return {
    rules: [
      { pathPattern: "/", apiPath: "/api/actions/check" },
      { pathPattern: "/check/*", apiPath: "/api/actions/check?mint=*" },
      { pathPattern: "/api/actions/*", apiPath: "/api/actions/*" },
    ],
  };
}

export function buildBlinkCard(report: SafetyReport | null, originUrl: string) {
  const cleanOrigin = originUrl.replace(/\/$/, "");
  if (!report) {
    return {
      type: "action",
      icon: `${cleanOrigin}/icon.svg`,
      title: "SolGuard — Pre-Swap Token Safety Check",
      description:
        "Paste any Solana token mint address to check liquidity, mint/freeze authority, holder concentration, and sell pressure in plain English. Data by Coingecko API.",
      label: "Check Token",
      links: {
        actions: [
          {
            type: "external-link",
            label: "Run Pre-Swap Safety Check",
            href: `${cleanOrigin}/api/actions/check?mint={mint}`,
            parameters: [
              {
                name: "mint",
                label: "Paste Solana Token Mint Address",
                required: true,
              },
            ],
          },
        ],
      },
    };
  }

  const badge =
    report.verdict === "SAFE"
      ? "SAFE"
      : report.verdict === "CAUTION"
        ? "CAUTION"
        : "HIGH RISK";

  const priceStr =
    report.token.priceUsd !== null
      ? `$${report.token.priceUsd < 0.01 ? report.token.priceUsd.toFixed(6) : report.token.priceUsd.toFixed(4)}`
      : "N/A";
  const liqStr = `$${Math.round(report.token.totalLiquidityUsd).toLocaleString()}`;
  const mintStr =
    report.token.mintAuthorityActive === false
      ? "Mint Revoked"
      : report.token.mintAuthorityActive === true
        ? "Mint ACTIVE"
        : "Mint Unknown";
  const freezeStr =
    report.token.freezeAuthorityActive === false
      ? "Freeze Revoked"
      : report.token.freezeAuthorityActive === true
        ? "Freeze ACTIVE"
        : "Freeze Unknown";

  return {
    type: "action",
    icon: report.token.imageUrl || `${cleanOrigin}/icon.svg`,
    title: `[${badge} · ${report.score}/100] ${report.token.symbol} (${report.token.name})`,
    description: `${report.headline}. Price: ${priceStr} | DEX Liquidity: ${liqStr} | ${mintStr} | ${freezeStr}. Data by Coingecko API.`,
    label: `Open Full Report (${report.score}/100)`,
    links: {
      actions: [
        {
          type: "external-link",
          label: `View Full SolGuard Report`,
          href: `${cleanOrigin}/?mint=${report.mint}`,
        },
        {
          type: "external-link",
          label: `Swap ${report.token.symbol} on Jupiter`,
          href: report.links.jupiterSwap,
        },
      ],
    },
  };
}
