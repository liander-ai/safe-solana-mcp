import { Actor, HttpAgent } from "@dfinity/agent";
import type { IDL } from "@dfinity/candid";
import { Principal } from "@dfinity/principal";

/** Public mainnet gateway. Query calls are read-only and need no identity. */
const IC_HOST = "https://icp-api.io";

/** The slice of the ICRC-1 standard we need to read a token balance. */
const idlFactory: IDL.InterfaceFactory = ({ IDL }) => {
  const Account = IDL.Record({
    owner: IDL.Principal,
    subaccount: IDL.Opt(IDL.Vec(IDL.Nat8)),
  });
  return IDL.Service({
    icrc1_balance_of: IDL.Func([Account], [IDL.Nat], ["query"]),
    icrc1_symbol: IDL.Func([], [IDL.Text], ["query"]),
    icrc1_decimals: IDL.Func([], [IDL.Nat8], ["query"]),
  });
};

interface Icrc1Ledger {
  icrc1_balance_of(account: { owner: Principal; subaccount: [] }): Promise<bigint>;
  icrc1_symbol(): Promise<string>;
  icrc1_decimals(): Promise<number>;
}

export interface IcpTokenBalance {
  ledger: string;
  owner: string;
  symbol: string;
  decimals: number;
  /** Raw balance in base units, as a string (it can exceed Number range). */
  amount: string;
  /** Human-readable balance (amount scaled by decimals). */
  uiAmount: number;
}

/**
 * Read an ICRC-1 token balance from an Internet Computer ledger canister. This
 * is the Chain Fusion side of the server: the same agent surface can look at
 * Solana and at ICP tokens (ckBTC, ckETH, ICP, ...). Read-only query call.
 */
export async function getIcpTokenBalance(ledger: string, owner: string): Promise<IcpTokenBalance> {
  const agent = await HttpAgent.create({ host: IC_HOST });
  const actor = Actor.createActor<Icrc1Ledger>(idlFactory, { agent, canisterId: ledger });
  const ownerPrincipal = Principal.fromText(owner);

  const [rawBalance, symbol, decimals] = await Promise.all([
    actor.icrc1_balance_of({ owner: ownerPrincipal, subaccount: [] }),
    actor.icrc1_symbol(),
    actor.icrc1_decimals(),
  ]);

  return {
    ledger,
    owner,
    symbol,
    decimals,
    amount: rawBalance.toString(),
    uiAmount: Number(rawBalance) / 10 ** decimals,
  };
}
