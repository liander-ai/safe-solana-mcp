import {
  Connection,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
} from "@solana/web3.js";
import type { PolicyConfig } from "./config.js";

export function makeConnection(cfg: PolicyConfig): Connection {
  return new Connection(cfg.rpcUrl, "confirmed");
}

export interface BalanceInfo {
  address: string;
  lamports: number;
  sol: number;
}

export async function getBalance(conn: Connection, address: string): Promise<BalanceInfo> {
  const pubkey = new PublicKey(address);
  const lamports = await conn.getBalance(pubkey);
  return { address, lamports, sol: lamports / LAMPORTS_PER_SOL };
}

export interface AccountSummary {
  address: string;
  exists: boolean;
  lamports: number;
  owner: string | null;
  executable: boolean;
  dataLen: number;
}

export async function getAccountSummary(conn: Connection, address: string): Promise<AccountSummary> {
  const pubkey = new PublicKey(address);
  const info = await conn.getAccountInfo(pubkey);
  if (!info) {
    return { address, exists: false, lamports: 0, owner: null, executable: false, dataLen: 0 };
  }
  return {
    address,
    exists: true,
    lamports: info.lamports,
    owner: info.owner.toBase58(),
    executable: info.executable,
    dataLen: info.data.length,
  };
}

export interface SignatureInfo {
  signature: string;
  slot: number;
  err: unknown;
  blockTime: number | null;
}

export async function getRecentSignatures(
  conn: Connection,
  address: string,
  limit: number,
): Promise<SignatureInfo[]> {
  const pubkey = new PublicKey(address);
  const sigs = await conn.getSignaturesForAddress(pubkey, { limit });
  return sigs.map((s) => ({
    signature: s.signature,
    slot: s.slot,
    err: s.err,
    blockTime: s.blockTime ?? null,
  }));
}

export interface BuiltTransfer {
  /** Base64 of the *unsigned* transaction, ready for the user to sign. */
  unsignedTxBase64: string;
  simulationErr: unknown;
  simulationLogs: string[];
  feePayer: string;
  recentBlockhash: string;
}

/**
 * Build a SOL transfer and simulate it against the cluster. The transaction is
 * returned unsigned: this server never holds a private key and never broadcasts.
 */
export async function buildTransfer(
  conn: Connection,
  from: string,
  to: string,
  lamports: number,
): Promise<BuiltTransfer> {
  const fromPubkey = new PublicKey(from);
  const toPubkey = new PublicKey(to);
  const { blockhash } = await conn.getLatestBlockhash("confirmed");

  const tx = new Transaction();
  tx.feePayer = fromPubkey;
  tx.recentBlockhash = blockhash;
  tx.add(SystemProgram.transfer({ fromPubkey, toPubkey, lamports }));

  const sim = await conn.simulateTransaction(tx);
  const unsignedTxBase64 = tx
    .serialize({ requireAllSignatures: false, verifySignatures: false })
    .toString("base64");

  return {
    unsignedTxBase64,
    simulationErr: sim.value.err,
    simulationLogs: sim.value.logs ?? [],
    feePayer: from,
    recentBlockhash: blockhash,
  };
}
