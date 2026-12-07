export interface Env {
  COINGECKO_API_KEY?: string;
  COINGECKO_DEMO_API_KEY?: string;
  SOLANA_RPC_URL?: string;
  COINGECKO_API_BASE?: string;
  COINGECKO_ONCHAIN_PUBLIC_BASE?: string;
  COINGECKO_PRO_BASE?: string;
}

export type RiskLevel = "SAFE" | "CAUTION" | "HIGH_RISK";

export interface PoolSnapshot {
  address: string;
  name: string;
  dex: string;
  createdAt: string | null;
  ageDays: number | null;
  reserveUsd: number;
  volume24hUsd: number;
  priceChange1hPct: number | null;
  priceChange24hPct: number | null;
  buys1h: number;
  sells1h: number;
  buys24h: number;
  sells24h: number;
}

export interface CoinGeckoTokenData {
  address: string;
  name: string;
  symbol: string;
  decimals: number | null;
  imageUrl: string | null;
  coingeckoCoinId: string | null;
  priceUsd: number | null;
  fdvUsd: number | null;
  marketCapUsd: number | null;
  totalReserveUsd: number;
  volume24hUsd: number;
  gtScore: number | null;
  gtVerified: boolean;
  isHoneypot: boolean | null;
  categories: string[];
  holdersCount: number | null;
  top10HolderPct: number | null;
  devHoldingPct: number | null;
  cgMintAuthority: string | null;
  cgFreezeAuthority: string | null;
  websites: string[];
  twitterHandle: string | null;
  description: string | null;
  pools: PoolSnapshot[];
  dataSource:
    | "coingecko_pro_onchain"
    | "coingecko_geckoterminal_public"
    | "coingecko_api_v3_plus_dex_fallback"
    | "raydium_v3_plus_solana_rpc"
    | "solana_mainnet_rpc_only";
}

export interface SolanaOnChainMintInfo {
  verified: boolean;
  programId: string | null;
  tokenStandard: "SPL Token" | "Token-2022" | "Unknown";
  mintAuthority: string | null;
  freezeAuthority: string | null;
  supplyRaw: string | null;
  decimals: number | null;
  isInitialized: boolean | null;
  rpcError: string | null;
}

export interface SafetySignal {
  id: string;
  title: string;
  status: "PASS" | "WARN" | "FAIL" | "INFO";
  plainLanguage: string;
  metric: string;
  source: "Solana Mainnet RPC" | "CoinGecko API" | "Solana RPC + CoinGecko API";
}

export interface SafetyReport {
  mint: string;
  checkedAtUtc: string;
  verdict: RiskLevel;
  score: number; // 0..100
  headline: string;
  summary: string;
  token: {
    name: string;
    symbol: string;
    imageUrl: string | null;
    coingeckoCoinId: string | null;
    priceUsd: number | null;
    priceEur: number | null;
    fdvUsd: number | null;
    marketCapUsd: number | null;
    totalLiquidityUsd: number;
    volume24hUsd: number;
    oldestPoolAgeDays: number | null;
    sellPressure1hPct: number | null;
    sellPressure24hPct: number | null;
    holdersCount: number | null;
    top10HolderPct: number | null;
    gtScore: number | null;
    categories: string[];
    tokenStandard: string;
    mintAuthorityActive: boolean | null;
    freezeAuthorityActive: boolean | null;
  };
  signals: SafetySignal[];
  topPools: PoolSnapshot[];
  onChain: SolanaOnChainMintInfo;
  attribution: {
    text: string;
    url: string;
    apiMode: string;
  };
  links: {
    solscan: string;
    coingecko: string;
    jupiterSwap: string;
    blinkUrl: string;
  };
}

export interface WalletTokenHolding {
  mint: string;
  uiAmount: number;
  decimals: number;
  symbol: string;
  name: string;
  imageUrl: string | null;
  priceUsd: number | null;
  valueUsd: number | null;
  valueEur: number | null;
  verdict: RiskLevel;
  score: number;
  topFlag: string;
}

export interface WalletHealthReport {
  wallet: string;
  checkedAtUtc: string;
  solBalance: number;
  solPriceUsd: number | null;
  solValueUsd: number | null;
  totalPortfolioUsd: number;
  totalPortfolioEur: number | null;
  eurPerUsd: number | null;
  scannedTokenCount: number;
  highRiskCount: number;
  cautionCount: number;
  safeCount: number;
  holdings: WalletTokenHolding[];
  attribution: {
    text: string;
    url: string;
  };
}

export interface SearchTokenHit {
  mint: string;
  name: string;
  symbol: string;
  poolAddress: string;
  dex: string;
  priceUsd: number | null;
  reserveUsd: number;
  volume24hUsd: number;
}
