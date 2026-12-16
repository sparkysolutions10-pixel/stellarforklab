import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
  Address,
  nativeToScVal,
  xdr,
  rpc as SorobanRpc,
} from "@stellar/stellar-sdk";

const RPC_URL = "https://soroban-testnet.stellar.org";
const server = new SorobanRpc.Server(RPC_URL);

async function fundTestnet(pubkey: string): Promise<void> {
  const res = await fetch(`https://friendbot.stellar.org?addr=${encodeURIComponent(pubkey)}`);
  if (!res.ok) {
    throw new Error(`Friendbot failed: HTTP ${res.status}`);
  }
}

async function sendAndAwait(tx: any): Promise<{ hash: string; res: any }> {
  const sendRes = await server.sendTransaction(tx);
  if (sendRes.status === "ERROR") {
    throw new Error(`sendTransaction ERROR: ${JSON.stringify(sendRes)}`);
  }
  const hash = sendRes.hash;
  for (let i = 0; i < 30; i += 1) {
    const txRes = await server.getTransaction(hash);
    if (txRes.status !== "NOT_FOUND") {
      if (txRes.status !== "SUCCESS") {
        throw new Error(`TX ${hash} status=${txRes.status}`);
      }
      return { hash, res: txRes };
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error(`Timeout waiting for TX ${hash}`);
}

async function main() {
  const wasmPath = path.resolve(
    "contracts/fork_lab_target/target/wasm32v1-none/release/fork_lab_target.wasm"
  );
  if (!fs.existsSync(wasmPath)) {
    throw new Error(`WASM not found at ${wasmPath}. Run cargo build first.`);
  }
  const wasm = fs.readFileSync(wasmPath);
  const kp = Keypair.random();
  console.log("Funding deployer on Stellar Testnet:", kp.publicKey());
  await fundTestnet(kp.publicKey());

  // 1. Upload WASM
  let account = await server.getAccount(kp.publicKey());
  let tx = new TransactionBuilder(account, {
    fee: "100000",
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(Operation.uploadContractWasm({ wasm }))
    .setTimeout(60)
    .build();
  let prepared = await server.prepareTransaction(tx);
  prepared.sign(kp);
  const upload = await sendAndAwait(prepared);
  const wasmHash = crypto.createHash("sha256").update(wasm).digest();
  console.log("WASM uploaded TX:", upload.hash);

  // 2. Create Contract
  account = await server.getAccount(kp.publicKey());
  const salt = crypto.randomBytes(32);
  tx = new TransactionBuilder(account, {
    fee: "100000",
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(
      Operation.createCustomContract({
        address: new Address(kp.publicKey()),
        wasmHash,
        salt,
      })
    )
    .setTimeout(60)
    .build();
  prepared = await server.prepareTransaction(tx);
  prepared.sign(kp);
  const create = await sendAndAwait(prepared);

  // Extract contractId from returnValue
  const retVal = create.res.returnValue as xdr.ScVal;
  const contractId = Address.fromScVal(retVal).toString();
  console.log("Deployed Contract ID:", contractId);
  console.log("Deploy TX:", create.hash);

  // 3. Seed 3 live Testnet invocations for StellarForkLab presets
  const seedRuns = [
    { label: "Optimal Batch (iterations=5)", iterations: 5, tag: "optimal" },
    { label: "Moderate Batch (iterations=80)", iterations: 80, tag: "moderate" },
    { label: "Heavy Compute Batch (iterations=950)", iterations: 950, tag: "heavy" },
  ];

  const seededTxs: Array<Record<string, unknown>> = [];
  for (const run of seedRuns) {
    account = await server.getAccount(kp.publicKey());
    const invokeTx = new TransactionBuilder(account, {
      fee: "100000",
      networkPassphrase: Networks.TESTNET,
    })
      .addOperation(
        Operation.invokeContractFunction({
          contract: contractId,
          function: "record_batch",
          args: [
            new Address(kp.publicKey()).toScVal(),
            nativeToScVal(run.iterations, { type: "u32" }),
            nativeToScVal(run.tag, { type: "symbol" }),
          ],
        })
      )
      .setTimeout(60)
      .build();
    const prep = await server.prepareTransaction(invokeTx);
    prep.sign(kp);
    const done = await sendAndAwait(prep);
    console.log(`${run.label} TX:`, done.hash);
    seededTxs.push({
      label: run.label,
      network: "testnet",
      txHash: done.hash,
      contractId,
      iterations: run.iterations,
      tag: run.tag,
    });
  }

  const outPath = path.resolve("src/testnet-presets.json");
  fs.writeFileSync(
    outPath,
    JSON.stringify(
      {
        network: "testnet",
        contractId,
        deployerPublicKey: kp.publicKey(),
        uploadTxHash: upload.hash,
        deployTxHash: create.hash,
        presets: seededTxs,
      },
      null,
      2
    ),
    "utf8"
  );
  console.log("Saved presets to", outPath);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
