import { describe, it, expect } from "vitest";
import { Keypair } from "@stellar/stellar-sdk";
import {
  SOROBAN_LIMITS,
  classifyBudgetHealth,
  encodeArgFromString,
} from "../src/profiler.js";

describe("StellarForkLab profiler & mutator", () => {
  it("classifies Soroban CPU/RAM budget health accurately", () => {
    expect(classifyBudgetHealth(1_000_000, 500_000)).toBe("GREEN");
    expect(classifyBudgetHealth(30_000_000, 1_000_000)).toBe("AMBER");
    expect(classifyBudgetHealth(80_000_000, 1_000_000)).toBe("RED");
    expect(classifyBudgetHealth(1_000_000, SOROBAN_LIMITS.maxMemBytes * 0.8)).toBe("RED");
  });

  it("encodes typed Soroban ScVal arguments for What-If mutation", () => {
    const u32Val = encodeArgFromString("u32", "250") as any;
    expect(u32Val.type).toBe("scvU32");
    expect(u32Val.u32).toBe(250);

    const symVal = encodeArgFromString("symbol", "heavy_run") as any;
    expect(symVal.type).toBe("scvSymbol");

    const addr = Keypair.random().publicKey();
    const addrVal = encodeArgFromString("address", addr) as any;
    expect(addrVal.type).toBe("scvAddress");
  });
});
