# StellarForkLab 🔬⚡

**Soroban Transaction Replay, "What-If" Argument Mutator, CPU/Ledger-I/O Budget Radar & Auth-Tree Debugger for Stellar.**

- **Live Hosted App:** https://stellarforklab.onrender.com

Built from scratch during **Dec 16–29, 2026** for **Stellar Hacks: Full Orbit** on DoraHacks.

---

## What It Does

Soroban developers often hit opaque `CpuLimitExceeded`, `AuthFailed`, or unexpected resource-fee spikes on Mainnet/Testnet. **StellarForkLab** lets any developer:

1. **Replay Any Live Stellar/Soroban TX:** Fetches the on-chain transaction envelope from Stellar Mainnet or Testnet, decodes its `invokeHostFunction` contract call & typed `ScVal` arguments, and re-simulates it via live Soroban RPC (`simulateTransaction`).
2. **Profile Against Hard Soroban Limits:** Displays CPU instructions (`%` of 100M limit), Ledger I/O bytes (read + write), minimum resource fee (stroops), storage footprint (`RO` / `RW` entries), authorization tree (`SorobanAuthorizationEntry`), and emitted contract events.
3. **"What-If" Argument Mutator & Side-by-Side Diff:** Edit any contract argument directly in the browser and re-simulate against live Soroban RPC to compare **Original TX vs Mutated Replay** side-by-side (`CPU Delta`, `I/O Bytes Delta`, `Fee Delta`, `Return Value`).

---

## Verified Stellar Testnet Deployment

- **Diagnostic Soroban Contract (`contracts/fork_lab_target/src/lib.rs`):**
  - **Contract ID:** `CDIPW2N4EKCKAKAX67RDPQ5IYWMWXIXLOTNJZKOKTXSI4GX6OTAJLE5V` ([View on Stellar Expert](https://stellar.expert/explorer/testnet/contract/CDIPW2N4EKCKAKAX67RDPQ5IYWMWXIXLOTNJZKOKTXSI4GX6OTAJLE5V))
  - **WASM Upload TX:** `d7563643f9b0a21b53abb2074b3e818a99001f7ffadd63052890a765a90cbbf6`
  - **Contract Deploy TX:** `6481532d6b64e3f075d7492e1e9377eb79cb73e6263fa0ea93bdd0eaaf656e86`
- **Pre-Seeded Live Testnet Invocations (1-Click Presets in UI):**
  - `Optimal Batch (iterations=5)`: `559905a5f768ec4e09f1926a02f804c871375be74aa538d85c3fafcbf7d12810`
  - `Moderate Batch (iterations=80)`: `c380f7d71719942d7167462e44643fc8cc62f9032aee4b8059df4b6707f5d0f9`
  - `Heavy Compute Batch (iterations=950)`: `e5a5af4579066603c74be29e131579eae213342bedea62b2ebc8c3b008482448`

---

## How to Run

### 1. Clone & Install

```bash
git clone https://github.com/sparkysolutions10-pixel/stellarforklab.git
cd stellarforklab
npm install
cp .env.example .env
```

### 2. Single Command to Start the Demo

```bash
npm run dev
# Open http://localhost:3095
```

### 3. Run Tests (Rust Contract + TypeScript Profiler)

```bash
# Rust Soroban contract tests
cd contracts/fork_lab_target && cargo test && cd ../..

# TypeScript unit tests & build
npm run typecheck
npm test
npm run build
```

### 4. CLI Replay Mode

```bash
npx tsx src/cli.ts 559905a5f768ec4e09f1926a02f804c871375be74aa538d85c3fafcbf7d12810 testnet
```

---

## Screenshots

### Live Testnet TX Replay, Budget Radar & What-If Diff
![StellarForkLab Replay and Diff](docs/screenshots/stellarforklab-replay-diff.png)

---

## One-Click Cloud Deploy (Render)

- [Deploy StellarForkLab to Render](https://render.com/deploy?repo=https://github.com/sparkysolutions10-pixel/stellarforklab) using [`render.yaml`](render.yaml).

---

## License

MIT
