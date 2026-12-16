import { loadDotEnv } from "./env.js";
import { fetchAndReplayTx, type StellarNetwork } from "./profiler.js";

loadDotEnv();

async function main() {
  const txHash = process.argv[2];
  const network = (process.argv[3] === "mainnet" ? "mainnet" : "testnet") as StellarNetwork;
  if (!txHash) {
    console.error("Usage: tsx src/cli.ts <64-CHAR-TX-HASH> [testnet|mainnet]");
    process.exit(1);
  }
  const report = await fetchAndReplayTx(network, txHash);
  console.log(JSON.stringify(report, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
