import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadDotEnv } from "./env.js";
import {
  SOROBAN_LIMITS,
  fetchAndReplayTx,
  mutateAndReplay,
  type StellarNetwork,
} from "./profiler.js";

loadDotEnv();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, "../public");
const PORT = Number(process.env.PORT ?? 3095);

function loadPresets(): Record<string, any> {
  const candidates = [
    path.resolve(__dirname, "testnet-presets.json"),
    path.resolve(__dirname, "../src/testnet-presets.json"),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      return JSON.parse(fs.readFileSync(p, "utf8")) as Record<string, any>;
    }
  }
  return { network: "testnet", contractId: null, presets: [] };
}

function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  });
  res.end(JSON.stringify(body, null, 2));
}

async function readJson(req: http.IncomingMessage): Promise<Record<string, any>> {
  const chunks: Buffer[] = [];
  for await (const c of req) {
    chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  return raw ? (JSON.parse(raw) as Record<string, any>) : {};
}

function parseNetwork(raw: string | null | undefined): StellarNetwork {
  return raw === "mainnet" ? "mainnet" : "testnet";
}

function isValidTxHash(hash: string): boolean {
  return /^[0-9a-fA-F]{64}$/.test(hash.trim());
}

const server = http.createServer(async (req, res) => {
  const method = req.method ?? "GET";
  const reqUrl = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);

  if (method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    });
    res.end();
    return;
  }

  try {
    if (method === "GET" && reqUrl.pathname === "/") {
      const html = fs.readFileSync(path.join(PUBLIC_DIR, "index.html"), "utf8");
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(html);
      return;
    }

    if (method === "GET" && reqUrl.pathname === "/api/health") {
      const presets = loadPresets();
      sendJson(res, 200, {
        ok: true,
        service: "stellarforklab",
        limits: SOROBAN_LIMITS,
        ...presets,
      });
      return;
    }

    if (method === "GET" && reqUrl.pathname === "/api/replay") {
      const network = parseNetwork(reqUrl.searchParams.get("network"));
      const txHash = reqUrl.searchParams.get("txHash")?.trim() ?? "";
      if (!isValidTxHash(txHash)) {
        sendJson(res, 400, { error: "Invalid 64-char hex Stellar transaction hash" });
        return;
      }
      const report = await fetchAndReplayTx(network, txHash);
      sendJson(res, 200, { report });
      return;
    }

    if (method === "POST" && reqUrl.pathname === "/api/mutate") {
      const body = await readJson(req);
      const network = parseNetwork(body.network);
      const txHash = String(body.txHash ?? "").trim();
      const mutatedValues = Array.isArray(body.mutatedValues)
        ? body.mutatedValues.map((v: unknown) => String(v))
        : [];
      if (!isValidTxHash(txHash)) {
        sendJson(res, 400, { error: "Invalid 64-char hex Stellar transaction hash" });
        return;
      }
      const diffReport = await mutateAndReplay({ network, txHash, mutatedValues });
      sendJson(res, 200, { diffReport });
      return;
    }

    sendJson(res, 404, { error: "Not found" });
  } catch (err: any) {
    sendJson(res, 500, { error: err?.message ?? "Internal server error" });
  }
});

server.listen(PORT, () => {
  console.log(`🔬 StellarForkLab running at http://localhost:${PORT}`);
});
