import { clusterApiUrl, LAMPORTS_PER_SOL } from "@solana/web3.js";

export type Cluster = "devnet" | "testnet" | "mainnet-beta";

export interface PolicyConfig {
  cluster: Cluster;
  rpcUrl: string;
  /** Hard cap on a single transfer, in lamports. */
  maxLamportsPerTransfer: number;
  /** Allowed recipient addresses. `null` means any recipient is permitted (only sensible on devnet). */
  allowlist: string[] | null;
  /** Mainnet is refused unless this is explicitly enabled. */
  allowMainnet: boolean;
}

/** Generous for devnet testing, but still a hard ceiling. */
const DEFAULT_MAX_SOL = 1;

function parseCluster(raw: string | undefined): Cluster {
  switch (raw) {
    case "mainnet":
    case "mainnet-beta":
      return "mainnet-beta";
    case "testnet":
      return "testnet";
    case undefined:
    case "":
    case "devnet":
      return "devnet";
    default:
      throw new Error(`Unknown SOLANA_CLUSTER "${raw}" (use devnet, testnet, or mainnet-beta)`);
  }
}

/**
 * Build the policy from the environment. Defaults are deliberately safe:
 * devnet, a 1 SOL per-transfer cap, no allowlist restriction, mainnet off.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): PolicyConfig {
  const cluster = parseCluster(env.SOLANA_CLUSTER);
  const allowMainnet = env.ALLOW_MAINNET === "true";

  if (cluster === "mainnet-beta" && !allowMainnet) {
    throw new Error(
      "Refusing to start on mainnet-beta without ALLOW_MAINNET=true. " +
        "This server is built for devnet; only opt into mainnet if you really mean it.",
    );
  }

  const maxSol = env.MAX_SOL_PER_TRANSFER ? Number(env.MAX_SOL_PER_TRANSFER) : DEFAULT_MAX_SOL;
  if (!Number.isFinite(maxSol) || maxSol <= 0) {
    throw new Error(`MAX_SOL_PER_TRANSFER must be a positive number, got "${env.MAX_SOL_PER_TRANSFER}"`);
  }

  const allowlist = env.ALLOWLIST
    ? env.ALLOWLIST.split(",").map((s) => s.trim()).filter(Boolean)
    : null;

  const rpcUrl = env.SOLANA_RPC_URL ?? clusterApiUrl(cluster);

  return {
    cluster,
    rpcUrl,
    maxLamportsPerTransfer: Math.round(maxSol * LAMPORTS_PER_SOL),
    allowlist,
    allowMainnet,
  };
}
