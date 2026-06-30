import { test } from "node:test";
import assert from "node:assert/strict";
import { checkTransfer } from "./policy.js";
import type { PolicyConfig } from "./config.js";

const base: PolicyConfig = {
  cluster: "devnet",
  rpcUrl: "https://api.devnet.solana.com",
  maxLamportsPerTransfer: 1_000_000_000, // 1 SOL
  allowlist: null,
  allowMainnet: false,
};

// Two real, valid base58 addresses.
const ADDR_A = "11111111111111111111111111111111";
const ADDR_B = "So11111111111111111111111111111111111111112";

test("allows a normal devnet transfer", () => {
  assert.equal(checkTransfer(base, { recipient: ADDR_A, lamports: 5000 }).allowed, true);
});

test("rejects zero or negative amounts", () => {
  assert.equal(checkTransfer(base, { recipient: ADDR_A, lamports: 0 }).allowed, false);
  assert.equal(checkTransfer(base, { recipient: ADDR_A, lamports: -1 }).allowed, false);
});

test("rejects non-integer amounts", () => {
  assert.equal(checkTransfer(base, { recipient: ADDR_A, lamports: 1.5 }).allowed, false);
});

test("rejects amounts over the per-transfer cap", () => {
  const d = checkTransfer(base, { recipient: ADDR_A, lamports: base.maxLamportsPerTransfer + 1 });
  assert.equal(d.allowed, false);
  assert.match(d.reason ?? "", /cap/);
});

test("rejects invalid recipient addresses", () => {
  assert.equal(checkTransfer(base, { recipient: "not-a-real-address", lamports: 5000 }).allowed, false);
});

test("enforces the allowlist when one is set", () => {
  const cfg: PolicyConfig = { ...base, allowlist: [ADDR_B] };
  assert.equal(checkTransfer(cfg, { recipient: ADDR_A, lamports: 5000 }).allowed, false);
  assert.equal(checkTransfer(cfg, { recipient: ADDR_B, lamports: 5000 }).allowed, true);
});

test("blocks mainnet unless explicitly allowed", () => {
  const off: PolicyConfig = { ...base, cluster: "mainnet-beta" };
  assert.equal(checkTransfer(off, { recipient: ADDR_A, lamports: 5000 }).allowed, false);
  const on: PolicyConfig = { ...off, allowMainnet: true };
  assert.equal(checkTransfer(on, { recipient: ADDR_A, lamports: 5000 }).allowed, true);
});
