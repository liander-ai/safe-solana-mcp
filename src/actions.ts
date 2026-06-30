import { randomUUID } from "node:crypto";
import type { BuiltTransfer } from "./solana.js";

export interface PreparedTransfer {
  id: string;
  kind: "transfer";
  from: string;
  to: string;
  lamports: number;
  built: BuiltTransfer;
  createdAt: number;
}

/**
 * Holds transfers that passed policy and simulation and are waiting for an
 * explicit `execute_action`. In-memory by design: nothing is persisted, and a
 * restart forgets every pending action.
 */
export class ActionStore {
  private readonly actions = new Map<string, PreparedTransfer>();

  add(action: Omit<PreparedTransfer, "id" | "createdAt">): PreparedTransfer {
    const stored: PreparedTransfer = { ...action, id: randomUUID(), createdAt: Date.now() };
    this.actions.set(stored.id, stored);
    return stored;
  }

  get(id: string): PreparedTransfer | undefined {
    return this.actions.get(id);
  }

  delete(id: string): void {
    this.actions.delete(id);
  }
}
