import {
  Address,
  Contract,
  Networks,
  TransactionBuilder,
  nativeToScVal,
  scValToNative,
  xdr,
  rpc as SorobanRpc,
} from "@stellar/stellar-sdk";

export type StellarNetwork = "testnet" | "mainnet";

export const SOROBAN_LIMITS = {
  maxCpuInstructions: 100_000_000,
  maxMemBytes: 41_943_040,
  maxReadEntries: 100,
  maxWriteEntries: 50,
};

export interface DecodedArg {
  index: number;
  scType: string;
  value: string;
  editable: boolean;
}

export interface SimulationProfile {
  status: "SUCCESS" | "ERROR";
  error?: string;
  cpuInstructions: number;
  cpuPctOfLimit: number;
  memBytes: number;
  memPctOfLimit: number;
  minResourceFeeStroops: number;
  readOnlyEntries: number;
  readWriteEntries: number;
  budgetHealth: "GREEN" | "AMBER" | "RED";
  returnValue: string | null;
  events: string[];
  authTree: Array<{
    credentialsType: string;
    contractId: string;
    functionName: string;
  }>;
}

export interface TxReplayReport {
  network: StellarNetwork;
  txHash: string;
  ledger: number;
  sourceAccount: string;
  operationType: string;
  contractId: string | null;
  functionName: string | null;
  args: DecodedArg[];
  simulation: SimulationProfile;
}

export interface ReplayDiffReport {
  original: TxReplayReport;
  mutated: SimulationProfile;
  mutatedArgs: DecodedArg[];
  diff: {
    cpuDelta: number;
    cpuDeltaPct: number;
    memDeltaBytes: number;
    feeDeltaStroops: number;
    readWriteDelta: number;
  };
}

function getRpcUrl(network: StellarNetwork): string {
  if (network === "mainnet") {
    return process.env.STELLAR_MAINNET_RPC ?? "https://mainnet.sorobanrpc.com";
  }
  return process.env.STELLAR_TESTNET_RPC ?? "https://soroban-testnet.stellar.org";
}

function getPassphrase(network: StellarNetwork): string {
  return network === "mainnet" ? Networks.PUBLIC : Networks.TESTNET;
}

function scTypeName(val: xdr.ScVal): string {
  const sw = String((val as any).type ?? (val as any).switch?.()?.name ?? "");
  if (sw === "scvU32") return "u32";
  if (sw === "scvI32") return "i32";
  if (sw === "scvU64") return "u64";
  if (sw === "scvI64") return "i64";
  if (sw === "scvU128") return "u128";
  if (sw === "scvI128") return "i128";
  if (sw === "scvSymbol") return "symbol";
  if (sw === "scvString") return "string";
  if (sw === "scvBool") return "bool";
  if (sw === "scvAddress") return "address";
  return sw;
}

function formatNative(v: unknown): string {
  if (typeof v === "bigint") return v.toString();
  if (typeof v === "object" && v !== null) {
    return JSON.stringify(v, (_, x) => (typeof x === "bigint" ? x.toString() : x));
  }
  return String(v);
}

export function encodeArgFromString(scType: string, raw: string): xdr.ScVal {
  switch (scType) {
    case "u32":
      return nativeToScVal(Number(raw), { type: "u32" });
    case "i32":
      return nativeToScVal(Number(raw), { type: "i32" });
    case "u64":
      return nativeToScVal(BigInt(raw), { type: "u64" });
    case "i64":
      return nativeToScVal(BigInt(raw), { type: "i64" });
    case "u128":
      return nativeToScVal(BigInt(raw), { type: "u128" });
    case "i128":
      return nativeToScVal(BigInt(raw), { type: "i128" });
    case "symbol":
      return nativeToScVal(raw.trim(), { type: "symbol" });
    case "string":
      return nativeToScVal(raw, { type: "string" });
    case "bool":
      return nativeToScVal(raw.trim().toLowerCase() === "true", { type: "bool" });
    case "address":
      return new Address(raw.trim()).toScVal();
    default:
      return nativeToScVal(raw);
  }
}

export function classifyBudgetHealth(cpuInstructions: number, memBytes: number): "GREEN" | "AMBER" | "RED" {
  const cpuRatio = cpuInstructions / SOROBAN_LIMITS.maxCpuInstructions;
  const memRatio = memBytes / SOROBAN_LIMITS.maxMemBytes;
  const peak = Math.max(cpuRatio, memRatio);
  if (peak >= 0.7) return "RED";
  if (peak >= 0.25) return "AMBER";
  return "GREEN";
}

function extractSimulationProfile(simRes: any): SimulationProfile {
  if (SorobanRpc.Api.isSimulationError(simRes)) {
    return {
      status: "ERROR",
      error: simRes.error ?? "Simulation failed",
      cpuInstructions: 0,
      cpuPctOfLimit: 0,
      memBytes: 0,
      memPctOfLimit: 0,
      minResourceFeeStroops: 0,
      readOnlyEntries: 0,
      readWriteEntries: 0,
      budgetHealth: "RED",
      returnValue: null,
      events: [],
      authTree: [],
    };
  }

  const sorobanData: any = simRes.transactionData?.build?.();
  const resObj = sorobanData
    ? (typeof sorobanData.resources === "function" ? sorobanData.resources() : sorobanData.resources)
    : undefined;

  const cost = simRes.cost ?? {};
  const cpuInstructions = Number(resObj?.instructions ?? cost.cpuInsns ?? 0);
  const memBytes = Number(
    (Number(resObj?.diskReadBytes ?? 0) + Number(resObj?.writeBytes ?? 0)) ||
      Number(cost.memBytes ?? 0)
  );
  const cpuPctOfLimit = Number(
    ((cpuInstructions / SOROBAN_LIMITS.maxCpuInstructions) * 100).toFixed(3)
  );
  const memPctOfLimit = Number(
    ((memBytes / SOROBAN_LIMITS.maxMemBytes) * 100).toFixed(3)
  );
  const minResourceFeeStroops = Number(simRes.minResourceFee ?? 0);

  let readOnlyEntries = 0;
  let readWriteEntries = 0;
  if (resObj) {
    const fp = typeof resObj?.footprint === "function" ? resObj.footprint() : resObj?.footprint;
    const ro = typeof fp?.readOnly === "function" ? fp.readOnly() : fp?.readOnly;
    const rw = typeof fp?.readWrite === "function" ? fp.readWrite() : fp?.readWrite;
    readOnlyEntries = Array.isArray(ro) ? ro.length : 0;
    readWriteEntries = Array.isArray(rw) ? rw.length : 0;
  }

  let returnValue: string | null = null;
  if (simRes.result?.retval) {
    try {
      returnValue = formatNative(scValToNative(simRes.result.retval));
    } catch {
      returnValue = String((simRes.result.retval as any).type ?? "ScVal");
    }
  }

  const events: string[] = Array.isArray(simRes.events)
    ? simRes.events.map((ev: any) => {
        try {
          const body = ev.body?.v0 ?? ev.body?.()?.v0?.();
          const topics = (body.topics ?? []).map((t: xdr.ScVal) => formatNative(scValToNative(t)));
          const data = formatNative(scValToNative(body.data));
          return `${topics.join(" / ")} => ${data}`;
        } catch {
          return "ContractEvent";
        }
      })
    : [];

  const authTree: SimulationProfile["authTree"] = Array.isArray(simRes.result?.auth)
    ? simRes.result.auth.map((entry: any) => {
        const cred = String(entry.credentials?.type ?? entry.credentials?.()?.switch?.()?.name ?? "credentials");
        const root = entry.rootInvocation?.function ?? entry.rootInvocation?.()?.function?.();
        const rootType = String(root?.type ?? root?.switch?.()?.name ?? "");
        if (rootType === "sorobanAuthorizedFunctionTypeContractFn") {
          const cf = root.contractFn ?? root.contractFn?.();
          return {
            credentialsType: cred,
            contractId: Address.fromScAddress(cf.contractAddress).toString(),
            functionName: Buffer.isBuffer(cf.functionName)
              ? cf.functionName.toString("utf8")
              : String(cf.functionName),
          };
        }
        return {
          credentialsType: cred,
          contractId: "system",
          functionName: rootType || "unknown",
        };
      })
    : [];

  return {
    status: "SUCCESS",
    cpuInstructions,
    cpuPctOfLimit,
    memBytes,
    memPctOfLimit,
    minResourceFeeStroops,
    readOnlyEntries,
    readWriteEntries,
    budgetHealth: classifyBudgetHealth(cpuInstructions, memBytes),
    returnValue,
    events,
    authTree,
  };
}

export async function fetchAndReplayTx(
  network: StellarNetwork,
  txHash: string
): Promise<TxReplayReport> {
  const server = new SorobanRpc.Server(getRpcUrl(network));
  const passphrase = getPassphrase(network);
  const txRecord = await server.getTransaction(txHash.trim());
  if (txRecord.status === "NOT_FOUND") {
    throw new Error(`Transaction ${txHash} not found on Stellar ${network}`);
  }

  const parsed = TransactionBuilder.fromXDR(
    txRecord.envelopeXdr,
    passphrase
  );
  // Handle FeeBumpTransaction or standard Transaction
  const innerTx: any = "innerTransaction" in parsed ? parsed.innerTransaction : parsed;
  const sourceAccount: string = innerTx.source;
  const firstOp: any = innerTx.operations?.[0];
  const operationType: string = firstOp?.type ?? "unknown";

  let contractId: string | null = null;
  let functionName: string | null = null;
  const args: DecodedArg[] = [];

  if (operationType === "invokeHostFunction" && firstOp.func) {
    const fn: any = firstOp.func;
    const fnType = String(fn.type ?? fn.switch?.()?.name ?? "");
    if (fnType === "hostFunctionTypeInvokeContract") {
      const invokeArgs = fn.invokeContract ?? fn.invokeContract?.();
      contractId = Address.fromScAddress(invokeArgs.contractAddress).toString();
      functionName = Buffer.isBuffer(invokeArgs.functionName)
        ? invokeArgs.functionName.toString("utf8")
        : String(invokeArgs.functionName);
      const rawArgs: xdr.ScVal[] = invokeArgs.args ?? [];
      rawArgs.forEach((scv: xdr.ScVal, index: number) => {
        const scType = scTypeName(scv);
        let value = "";
        try {
          value = formatNative(scValToNative(scv));
        } catch {
          value = scType;
        }
        const editable = [
          "u32",
          "i32",
          "u64",
          "i64",
          "u128",
          "i128",
          "symbol",
          "string",
          "bool",
          "address",
        ].includes(scType);
        args.push({ index, scType, value, editable });
      });
    }
  }

  // Re-simulate against current network state
  const account = await server.getAccount(sourceAccount);
  let simulation: SimulationProfile;

  if (contractId && functionName) {
    const contract = new Contract(contractId);
    const encodedArgs = args.map((a) => encodeArgFromString(a.scType, a.value));
    const replayTx = new TransactionBuilder(account, {
      fee: "100000",
      networkPassphrase: passphrase,
    })
      .addOperation(contract.call(functionName, ...encodedArgs))
      .setTimeout(60)
      .build();
    const simRes = await server.simulateTransaction(replayTx);
    simulation = extractSimulationProfile(simRes);
  } else {
    simulation = {
      status: txRecord.status === "SUCCESS" ? "SUCCESS" : "ERROR",
      cpuInstructions: 0,
      cpuPctOfLimit: 0,
      memBytes: 0,
      memPctOfLimit: 0,
      minResourceFeeStroops: Number(innerTx.fee ?? 100),
      readOnlyEntries: 0,
      readWriteEntries: 0,
      budgetHealth: "GREEN",
      returnValue: null,
      events: [],
      authTree: [],
    };
  }

  return {
    network,
    txHash: txHash.trim(),
    ledger: Number((txRecord as any).ledger ?? 0),
    sourceAccount,
    operationType,
    contractId,
    functionName,
    args,
    simulation,
  };
}

export async function mutateAndReplay(opts: {
  network: StellarNetwork;
  txHash: string;
  mutatedValues: string[];
}): Promise<ReplayDiffReport> {
  const original = await fetchAndReplayTx(opts.network, opts.txHash);
  if (!original.contractId || !original.functionName) {
    throw new Error("Only Soroban invokeContract transactions support argument mutation");
  }

  const server = new SorobanRpc.Server(getRpcUrl(opts.network));
  const passphrase = getPassphrase(opts.network);
  const account = await server.getAccount(original.sourceAccount);
  const contract = new Contract(original.contractId);

  const mutatedArgs: DecodedArg[] = original.args.map((a, idx) => ({
    ...a,
    value: opts.mutatedValues[idx] !== undefined ? String(opts.mutatedValues[idx]) : a.value,
  }));

  const encoded = mutatedArgs.map((a) => encodeArgFromString(a.scType, a.value));
  const mutatedTx = new TransactionBuilder(account, {
    fee: "100000",
    networkPassphrase: passphrase,
  })
    .addOperation(contract.call(original.functionName, ...encoded))
    .setTimeout(60)
    .build();

  const simRes = await server.simulateTransaction(mutatedTx);
  const mutated = extractSimulationProfile(simRes);

  const cpuDelta = mutated.cpuInstructions - original.simulation.cpuInstructions;
  const cpuDeltaPct =
    original.simulation.cpuInstructions > 0
      ? Number(((cpuDelta / original.simulation.cpuInstructions) * 100).toFixed(2))
      : 0;

  return {
    original,
    mutated,
    mutatedArgs,
    diff: {
      cpuDelta,
      cpuDeltaPct,
      memDeltaBytes: mutated.memBytes - original.simulation.memBytes,
      feeDeltaStroops: mutated.minResourceFeeStroops - original.simulation.minResourceFeeStroops,
      readWriteDelta: mutated.readWriteEntries - original.simulation.readWriteEntries,
    },
  };
}
