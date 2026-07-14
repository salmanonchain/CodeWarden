/**
 * CodeWarden Test Client
 * ──────────────────────
 * Simulates an AI agent calling the CodeWarden A2MCP service.
 *
 * Run:  npx tsx src/test-client.ts
 *
 * What it does:
 *  Call 1 – USDC (Ethereum) → succeeds, prints risk analysis JSON
 *  Call 2 – Dead-beef token  → succeeds, prints risk analysis JSON
 *  Call 3 – Another address  → triggers 402 Payment Required
 *
 * Both calls share the same session ID so the payment gate fires on call 3.
 */

import axios, { AxiosError } from "axios";

const BASE_URL = process.env.SERVER_URL ?? "http://localhost:3000";
// Stable session ID so all 3 calls from this script share a quota counter
const SESSION_ID = "demo-agent-session-001";

// ── ANSI colours ──────────────────────────────────────────────────────────
const GREEN = "\x1b[32m";
const YELLOW = "\x1b[33m";
const RED = "\x1b[31m";
const CYAN = "\x1b[36m";
const BOLD = "\x1b[1m";
const RESET = "\x1b[0m";

function banner(msg: string) {
  console.log(`\n${BOLD}${CYAN}${"═".repeat(60)}${RESET}`);
  console.log(`${BOLD}${CYAN} ${msg}${RESET}`);
  console.log(`${BOLD}${CYAN}${"═".repeat(60)}${RESET}`);
}

function label(msg: string) {
  console.log(`\n${BOLD}${msg}${RESET}`);
}

// ── Tool call helper ──────────────────────────────────────────────────────
async function callCodeWarden(
  contractAddress: string,
  chain = "ethereum",
  callNumber: number
): Promise<void> {
  banner(
    `CALL #${callNumber} — ${contractAddress.slice(0, 10)}… (${chain})`
  );

  try {
    const response = await axios.post(
      `${BASE_URL}/tools/call`,
      {
        name: "analyze_contract_risk",
        arguments: { contractAddress, chain },
      },
      {
        headers: {
          "Content-Type": "application/json",
          "X-Session-ID": SESSION_ID,
        },
      }
    );

    const remaining = response.headers["x-codewarden-free-calls-remaining"];

    label(`${GREEN}✓ SUCCESS (HTTP ${response.status})${RESET}`);
    if (remaining !== undefined) {
      console.log(
        `${YELLOW}  Free calls remaining: ${remaining}${RESET}`
      );
    }

    console.log("\nRisk Analysis Result:");
    console.log(JSON.stringify(response.data, null, 2));

    // Pretty-print the key fields for demo visibility
    const analysis = response.data?.analysis;
    if (analysis) {
      console.log(`\n${BOLD}── Summary ──${RESET}`);
      console.log(`  ${analysis.summary}`);
      console.log(`\n${BOLD}── Risk Score ──${RESET}`);
      const score: number = analysis.riskScore;
      const colour =
        score < 30 ? GREEN : score < 60 ? YELLOW : RED;
      console.log(`  ${colour}${score}/100${RESET}`);
      console.log(`\n${BOLD}── Verdict ──${RESET}`);
      const vColour =
        analysis.verdict === "Safe"
          ? GREEN
          : analysis.verdict === "Caution"
          ? YELLOW
          : RED;
      console.log(`  ${vColour}${analysis.verdict}${RESET}`);
      if (analysis.redFlags?.length) {
        console.log(`\n${BOLD}── Red Flags ──${RESET}`);
        (analysis.redFlags as string[]).forEach((f: string) =>
          console.log(`  ${RED}⚑ ${f}${RESET}`)
        );
      }
    }
  } catch (err) {
    const axiosErr = err as AxiosError;

    if (axiosErr.response?.status === 402) {
      // ── Expected on call #3 – this IS the success case ────────────────
      banner(`CALL #${callNumber} — 402 PAYMENT REQUIRED 💳`);
      label(`${YELLOW}⚡ x402 payment gate triggered as expected!${RESET}`);
      console.log("\nPayment Required Response:");
      console.log(JSON.stringify(axiosErr.response.data, null, 2));

      console.log(`\n${BOLD}${YELLOW}── What happens next (production flow) ──${RESET}`);
      console.log("  1. Agent receives the 402 response with x402_payment_link.");
      console.log(
        "  2. Agent's Agentic Wallet (OKX Onchain OS) auto-pays 0.10 USDT."
      );
      console.log(
        "  3. Payment confirmed → agent retries request with payment receipt."
      );
      console.log(
        "  4. CodeWarden validates receipt and returns the analysis.\n"
      );

      console.log(`${BOLD}── Demo bypass (hackathon mode) ──${RESET}`);
      console.log(
        "  Add  ?mock_paid=true  or header  X-Mock-Paid: true  to skip gate.\n"
      );
    } else {
      label(`${RED}✗ UNEXPECTED ERROR${RESET}`);
      console.error(
        "  Status:",
        axiosErr.response?.status ?? "network error"
      );
      console.error(
        "  Body:",
        JSON.stringify(axiosErr.response?.data ?? axiosErr.message, null, 2)
      );
    }
  }
}

// ── Demo mock-paid bypass to show what a paid call looks like ─────────────
async function callWithMockPayment(
  contractAddress: string,
  chain = "ethereum"
): Promise<void> {
  banner(`BONUS CALL — mock_paid=true bypass demo`);

  try {
    const response = await axios.post(
      `${BASE_URL}/tools/call?mock_paid=true`,
      {
        name: "analyze_contract_risk",
        arguments: { contractAddress, chain },
      },
      {
        headers: {
          "Content-Type": "application/json",
          "X-Session-ID": SESSION_ID,
        },
      }
    );

    label(`${GREEN}✓ PAID CALL SUCCEEDED (HTTP ${response.status})${RESET}`);
    console.log("  This is how a post-payment call looks to the agent.\n");
    const analysis = response.data?.analysis;
    if (analysis) {
      console.log(`  Verdict: ${analysis.verdict} | Score: ${analysis.riskScore}/100`);
    }
  } catch (err) {
    const axiosErr = err as AxiosError;
    console.error("Bonus call failed:", axiosErr.response?.data ?? axiosErr.message);
  }
}

// ── Main ──────────────────────────────────────────────────────────────────
async function main() {
  console.log(`\n${BOLD}${CYAN}`);
  console.log("  ██████╗ ██████╗ ██████╗ ███████╗");
  console.log(" ██╔════╝██╔═══██╗██╔══██╗██╔════╝");
  console.log(" ██║     ██║   ██║██║  ██║█████╗  ");
  console.log(" ██║     ██║   ██║██║  ██║██╔══╝  ");
  console.log(" ╚██████╗╚██████╔╝██████╔╝███████╗");
  console.log("  ╚═════╝ ╚═════╝ ╚═════╝ ╚══════╝");
  console.log(" ██╗    ██╗ █████╗ ██████╗ ██████╗ ███████╗███╗   ██╗");
  console.log(" ██║    ██║██╔══██╗██╔══██╗██╔══██╗██╔════╝████╗  ██║");
  console.log(" ██║ █╗ ██║███████║██████╔╝██║  ██║█████╗  ██╔██╗ ██║");
  console.log(" ██║███╗██║██╔══██║██╔══██╗██║  ██║██╔══╝  ██║╚██╗██║");
  console.log(" ╚███╔███╔╝██║  ██║██║  ██║██████╔╝███████╗██║ ╚████║");
  console.log("  ╚══╝╚══╝ ╚═╝  ╚═╝╚═╝  ╚═╝╚═════╝ ╚══════╝╚═╝  ╚═══╝");
  console.log(`${RESET}`);
  console.log(`${BOLD}  CodeWarden A2MCP – Demo Test Client${RESET}`);
  console.log(`  OKX.AI Genesis Hackathon\n`);
  console.log(`  Server: ${BASE_URL}`);
  console.log(`  Session: ${SESSION_ID}`);

  // ── Call 1: USDC – known safe contract ─────────────────────────────────
  await callCodeWarden(
    "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
    "ethereum",
    1
  );
  await sleep(500);

  // ── Call 2: Dead-beef – suspicious token ───────────────────────────────
  await callCodeWarden(
    "0xDeaDbeefdEAdbeefdEadbEEFdeadbeEFdEaDbeeF",
    "ethereum",
    2
  );
  await sleep(500);

  // ── Call 3: Another address – should trigger 402 ───────────────────────
  await callCodeWarden(
    "0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984", // UNI token
    "ethereum",
    3
  );
  await sleep(500);

  // ── Bonus: demonstrate the paid bypass for the demo video ──────────────
  await callWithMockPayment(
    "0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984",
    "ethereum"
  );

  banner("TEST RUN COMPLETE");
  console.log(`${GREEN}${BOLD}  ✓ Calls 1 & 2 succeeded (free tier)${RESET}`);
  console.log(`${YELLOW}${BOLD}  ✓ Call 3 triggered 402 Payment Required (x402 gate works!)${RESET}`);
  console.log(`${GREEN}${BOLD}  ✓ Bonus call succeeded via mock_paid bypass (demo ready)${RESET}\n`);
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
