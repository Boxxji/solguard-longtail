import type { Env, SolanaOnChainMintInfo } from "./types";

const BASE58_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export const SPL_TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

export function isValidSolanaAddress(value: string): boolean {
  return BASE58_RE.test(value.trim());
}

function getRpcUrl(env: Env): string {
  return (env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com").trim();
}

interface JsonRpcResponse<T> {
  result?: T;
  error?: { code: number; message: string };
}

async function rpcCall<T>(
  env: Env,
  method: string,
  params: unknown[],
  fetcher: typeof fetch = fetch,
): Promise<T> {
  const res = await fetcher(getRpcUrl(env), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  if (!res.ok) {
    throw new Error(`Solana RPC HTTP ${res.status}`);
  }
  const json = (await res.json()) as JsonRpcResponse<T>;
  if (json.error) {
    throw new Error(`Solana RPC error ${json.error.code}: ${json.error.message}`);
  }
  if (json.result === undefined) {
    throw new Error("Solana RPC returned empty result");
  }
  return json.result;
}

export async function fetchOnChainMintInfo(
  mint: string,
  env: Env,
  fetcher: typeof fetch = fetch,
): Promise<SolanaOnChainMintInfo> {
  try {
    const result = await rpcCall<{
      value: {
        owner: string;
        data?: {
          parsed?: {
            type?: string;
            info?: {
              decimals?: number;
              freezeAuthority?: string | null;
              mintAuthority?: string | null;
              isInitialized?: boolean;
              supply?: string;
            };
          };
        };
      } | null;
    }>(env, "getAccountInfo", [mint, { encoding: "jsonParsed" }], fetcher);

    const val = result.value;
    if (!val) {
      return {
        verified: false,
        programId: null,
        tokenStandard: "Unknown",
        mintAuthority: null,
        freezeAuthority: null,
        supplyRaw: null,
        decimals: null,
        isInitialized: null,
        rpcError: "Mint account not found on Solana mainnet",
      };
    }

    const owner = val.owner;
    const tokenStandard: SolanaOnChainMintInfo["tokenStandard"] =
      owner === SPL_TOKEN_PROGRAM
        ? "SPL Token"
        : owner === TOKEN_2022_PROGRAM
          ? "Token-2022"
          : "Unknown";
    const info = val.data?.parsed?.info;
    return {
      verified: Boolean(info && val.data?.parsed?.type === "mint"),
      programId: owner,
      tokenStandard,
      mintAuthority: info?.mintAuthority ?? null,
      freezeAuthority: info?.freezeAuthority ?? null,
      supplyRaw: info?.supply ?? null,
      decimals: typeof info?.decimals === "number" ? info.decimals : null,
      isInitialized:
        typeof info?.isInitialized === "boolean" ? info.isInitialized : null,
      rpcError: null,
    };
  } catch (err) {
    return {
      verified: false,
      programId: null,
      tokenStandard: "Unknown",
      mintAuthority: null,
      freezeAuthority: null,
      supplyRaw: null,
      decimals: null,
      isInitialized: null,
      rpcError: err instanceof Error ? err.message : "Solana RPC unavailable",
    };
  }
}

export interface RawWalletTokenAccount {
  mint: string;
  uiAmount: number;
  decimals: number;
}

export async function fetchWalletHoldingsOnChain(
  wallet: string,
  env: Env,
  fetcher: typeof fetch = fetch,
): Promise<{ solBalance: number; tokens: RawWalletTokenAccount[] }> {
  const [balRes, splRes, t22Res] = await Promise.all([
    rpcCall<{ value: number }>(env, "getBalance", [wallet], fetcher),
    rpcCall<{
      value: Array<{
        account: {
          data: {
            parsed?: {
              info?: {
                mint?: string;
                tokenAmount?: { uiAmount?: number | null; decimals?: number };
              };
            };
          };
        };
      }>;
    }>(
      env,
      "getTokenAccountsByOwner",
      [wallet, { programId: SPL_TOKEN_PROGRAM }, { encoding: "jsonParsed" }],
      fetcher,
    ),
    rpcCall<{
      value: Array<{
        account: {
          data: {
            parsed?: {
              info?: {
                mint?: string;
                tokenAmount?: { uiAmount?: number | null; decimals?: number };
              };
            };
          };
        };
      }>;
    }>(
      env,
      "getTokenAccountsByOwner",
      [wallet, { programId: TOKEN_2022_PROGRAM }, { encoding: "jsonParsed" }],
      fetcher,
    ).catch(() => ({ value: [] })),
  ]);

  const merged = new Map<string, RawWalletTokenAccount>();
  for (const entry of [...(splRes.value || []), ...(t22Res.value || [])]) {
    const info = entry.account?.data?.parsed?.info;
    const mint = info?.mint;
    const uiAmount = info?.tokenAmount?.uiAmount ?? 0;
    const decimals = info?.tokenAmount?.decimals ?? 0;
    if (!mint || !uiAmount || uiAmount <= 0) continue;
    const prev = merged.get(mint);
    if (prev) {
      prev.uiAmount += uiAmount;
    } else {
      merged.set(mint, { mint, uiAmount, decimals });
    }
  }

  return {
    solBalance: (balRes.value || 0) / 1e9,
    tokens: Array.from(merged.values()),
  };
}
