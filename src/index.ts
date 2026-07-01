#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { LAMPORTS_PER_SOL } from "@solana/web3.js";
import { z } from "zod";
import { loadConfig } from "./config.js";
import { checkTransfer } from "./policy.js";
import { ActionStore } from "./actions.js";
import {
  buildTransfer,
  getAccountSummary,
  getBalance,
  getRecentSignatures,
  makeConnection,
} from "./solana.js";
import { getIcpTokenBalance } from "./icp.js";

const cfg = loadConfig();
const conn = makeConnection(cfg);
const actions = new ActionStore();

const server = new McpServer({ name: "safe-solana-mcp", version: "0.1.0" });

function ok(data: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }] };
}
function fail(message: string) {
  return { content: [{ type: "text" as const, text: message }], isError: true };
}

server.registerTool(
  "get_policy",
  {
    title: "Show the active safety policy",
    description:
      "Returns the cluster and guardrails this server enforces: the per-transfer cap, the recipient allowlist, and whether mainnet is permitted.",
    inputSchema: {},
  },
  async () =>
    ok({
      cluster: cfg.cluster,
      rpcUrl: cfg.rpcUrl,
      maxLamportsPerTransfer: cfg.maxLamportsPerTransfer,
      maxSolPerTransfer: cfg.maxLamportsPerTransfer / LAMPORTS_PER_SOL,
      allowlist: cfg.allowlist ?? "any recipient (no allowlist set)",
      allowMainnet: cfg.allowMainnet,
    }),
);

server.registerTool(
  "get_balance",
  {
    title: "Get SOL balance",
    description: "Read the SOL balance of an address.",
    inputSchema: { address: z.string().describe("Base58 Solana address") },
  },
  async ({ address }) => {
    try {
      return ok(await getBalance(conn, address));
    } catch (e) {
      return fail(`get_balance failed: ${(e as Error).message}`);
    }
  },
);

server.registerTool(
  "get_account",
  {
    title: "Get account info",
    description: "Read an account's owner, lamports, executable flag, and data size.",
    inputSchema: { address: z.string().describe("Base58 Solana address") },
  },
  async ({ address }) => {
    try {
      return ok(await getAccountSummary(conn, address));
    } catch (e) {
      return fail(`get_account failed: ${(e as Error).message}`);
    }
  },
);

server.registerTool(
  "recent_transactions",
  {
    title: "List recent transactions for an address",
    description: "Return the most recent transaction signatures that touched an address.",
    inputSchema: {
      address: z.string().describe("Base58 Solana address"),
      limit: z.number().int().min(1).max(50).optional().describe("How many to return (default 10)"),
    },
  },
  async ({ address, limit }) => {
    try {
      return ok(await getRecentSignatures(conn, address, limit ?? 10));
    } catch (e) {
      return fail(`recent_transactions failed: ${(e as Error).message}`);
    }
  },
);

server.registerTool(
  "prepare_transfer",
  {
    title: "Prepare a guarded SOL transfer",
    description:
      "Check a transfer against the safety policy, simulate it against the cluster, and (only if both pass) stage an unsigned transaction. Returns an actionId for execute_action. Nothing is signed or sent.",
    inputSchema: {
      from: z.string().describe("Sender address and fee payer (you sign this yourself later)"),
      to: z.string().describe("Recipient address"),
      sol: z.number().positive().describe("Amount to send, in SOL"),
    },
  },
  async ({ from, to, sol }) => {
    const lamports = Math.round(sol * LAMPORTS_PER_SOL);
    const decision = checkTransfer(cfg, { recipient: to, lamports });
    if (!decision.allowed) {
      return fail(`blocked by policy: ${decision.reason}`);
    }
    try {
      const built = await buildTransfer(conn, from, to, lamports);
      if (built.simulationErr) {
        return fail(`simulation failed, not staging: ${JSON.stringify(built.simulationErr)}`);
      }
      const action = actions.add({ kind: "transfer", from, to, lamports, built });
      return ok({
        actionId: action.id,
        summary: `transfer ${sol} SOL from ${from} to ${to}`,
        cluster: cfg.cluster,
        simulation: "passed",
        nextStep: "call execute_action with this actionId to get the unsigned transaction to sign",
      });
    } catch (e) {
      return fail(`prepare_transfer failed: ${(e as Error).message}`);
    }
  },
);

server.registerTool(
  "execute_action",
  {
    title: "Emit the unsigned transaction for a prepared action",
    description:
      "Re-check policy for a previously prepared action, then return the unsigned transaction (base64) for you to sign and submit with your own wallet. This server never holds keys and never broadcasts.",
    inputSchema: { actionId: z.string().describe("The id returned by prepare_transfer") },
  },
  async ({ actionId }) => {
    const action = actions.get(actionId);
    if (!action) {
      return fail(`no prepared action with id ${actionId}`);
    }
    const decision = checkTransfer(cfg, { recipient: action.to, lamports: action.lamports });
    if (!decision.allowed) {
      actions.delete(actionId);
      return fail(`action is no longer allowed by policy: ${decision.reason}`);
    }
    actions.delete(actionId);
    return ok({
      unsignedTransactionBase64: action.built.unsignedTxBase64,
      feePayer: action.built.feePayer,
      recentBlockhash: action.built.recentBlockhash,
      howToSubmit:
        "Deserialize this transaction, sign it with the sender's keypair, and send it with your own client. This server intentionally does not sign or broadcast.",
    });
  },
);

server.registerTool(
  "icp_token_balance",
  {
    title: "Read an ICRC-1 token balance on the Internet Computer",
    description:
      "Chain Fusion read: fetch an ICRC-1 token's symbol, decimals, and a principal's balance from an ICP ledger canister (for example ckBTC, ckETH, or ICP). Read-only.",
    inputSchema: {
      ledger: z.string().describe("ICRC-1 ledger canister id, e.g. mxzaz-hqaaa-aaaar-qaada-cai for ckBTC"),
      owner: z.string().describe("Owner principal id"),
    },
  },
  async ({ ledger, owner }) => {
    try {
      return ok(await getIcpTokenBalance(ledger, owner));
    } catch (e) {
      return fail(`icp_token_balance failed: ${(e as Error).message}`);
    }
  },
);

const transport = new StdioServerTransport();
await server.connect(transport);
// stdout is reserved for the MCP protocol; all logging goes to stderr.
console.error(`safe-solana-mcp running on ${cfg.cluster} (${cfg.rpcUrl})`);
