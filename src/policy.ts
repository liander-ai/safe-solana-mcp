import { PublicKey } from "@solana/web3.js";
import type { PolicyConfig } from "./config.js";

export interface PolicyDecision {
  allowed: boolean;
  reason?: string;
}

export interface TransferRequest {
  recipient: string;
  lamports: number;
}

export function isValidAddress(address: string): boolean {
  try {
    // PublicKey's constructor throws on anything that is not a valid address.
    void new PublicKey(address);
    return true;
  } catch {
    return false;
  }
}

/**
 * The single chokepoint every transfer must pass. Pure and side-effect free, so
 * it is trivial to test and impossible for a tool caller to talk its way around:
 * the same check runs at prepare time and again at execute time.
 */
export function checkTransfer(cfg: PolicyConfig, req: TransferRequest): PolicyDecision {
  if (cfg.cluster === "mainnet-beta" && !cfg.allowMainnet) {
    return { allowed: false, reason: "mainnet transfers are disabled (ALLOW_MAINNET is not set)" };
  }
  if (!Number.isInteger(req.lamports) || req.lamports <= 0) {
    return { allowed: false, reason: "amount must be a positive whole number of lamports" };
  }
  if (req.lamports > cfg.maxLamportsPerTransfer) {
    return {
      allowed: false,
      reason: `amount ${req.lamports} lamports exceeds the per-transfer cap of ${cfg.maxLamportsPerTransfer} lamports`,
    };
  }
  if (!isValidAddress(req.recipient)) {
    return { allowed: false, reason: `recipient "${req.recipient}" is not a valid Solana address` };
  }
  if (cfg.allowlist && !cfg.allowlist.includes(req.recipient)) {
    return { allowed: false, reason: "recipient is not on the allowlist" };
  }
  return { allowed: true };
}
