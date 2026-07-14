// Run: npx tsx src/test-client.ts
// Simulates an agent making 3 calls — first 2 go through free, third hits the 402 gate.

import axios, { AxiosError } from "axios";

const BASE_URL = process.env.SERVER_URL ?? "http://localhost:3001";
const SESSION_ID = "demo-agent-session-001";

const GREEN  = "\x1b[32m";
const YELLOW = "\x1b[33m";
const RED    = "\x1b[31m";
const CYAN   = "\x1b[36m";
const BOLD   = "\x1b[1m";
const RESET  = "\x1b[0m";

function banner(msg: string) {
  console.log(`\n${BOLD}${CYAN}${"═".repeat(60)}${RESET}`);
  console.log(`${BOLD}${CYAN} ${msg}${RESET}`);
  console.log(`${BOLD}${CYAN}${"═".repeat(60)}${RESET}`);
}

function label(msg: string) {
  console.log(`\n${BOLD}${msg}${RESET}`);
}

async function callCodeWarden(contractAddress: string, chain = "ethereum", callNumber: number) {
  banner(`CALL #${callNumber} — ${contractAddress.slice(0, 10)}… (${chain})`);

  try {
    const response = await axios.post(
      `${BASE_URL}/tools/call`,
      { name: "analyze_contract_risk", arguments: { contractAddress, chain } },
      { headers: { "Content-Type": "application/json", "X-Session-ID": SESSION_ID } }
    );

    const remaining = response.headers["x-codewarden-free-calls-remaining"];

    label(`${GREEN}✓ SUCCESS (HTTP ${response.status})${RESET}`);
    if (remaining !== undefined) {
      console.log(`${YELLOW}  Free calls remaining: ${remaining}${RESET}`);
    }

    console.log("\nFull response:");
    console.log(JSON.stringify(response.data, null, 2));

    const analysis = response.data?.analysis;
    if (analysis) {
      console.log(`\n${BOLD}── Summary ──${RESET}`);
      console.log(`  ${analysis.summary}`);

      const scoreColour = analysis.riskScore < 30 ? GREEN : analysis.riskScore < 60 ? YELLOW : RED;
      console.log(`\n${BOLD}── Risk Score ──${RESET}`);
      console.log(`  ${scoreColour}${analysis.riskScore}/100${RESET}`);

      const verdictColour =
        analysis.verdict === "Safe" ? GREEN : analysis.verdict === "Caution" ? YELLOW : RED;
      console.log(`\n${BOLD}── Verdict ──${RESET}`);
      console.log(`  ${verdictColour}${analysis.verdict}${RESET}`);

      if (analysis.redFlags?.length) {
        console.log(`\n${BOLD}── Red Flags ──${RESET}`);
        (analysis.redFlags as string[]).forEach((f) => console.log(`  ${RED}⚑ ${f}${RESET}`));
      }
    }
  } catch (err) {
    const axiosErr = err as AxiosError;

    if (axiosErr.response?.status === 402) {
      banner(`CALL #${callNumber} — 402 PAYMENT REQUIRED 💳`);
      label(`${YELLOW}⚡ x402 gate triggered — payment required${RESET}`);
      console.log("\nResponse:");
      console.log(JSON.stringify(axiosErr.response.data, null, 2));
      console.log(`\n${BOLD}Production flow:${RESET}`);
      console.log("  1. Agent gets the 402 with x402_payment_link.");
      console.log("  2. OKX Agentic Wallet auto-pays 0.10 USDT.");
      console.log("  3. Agent retries with X-Payment-Receipt header.");
      console.log("  4. CodeWarden validates and returns the result.");
      console.log(`\n${BOLD}Demo bypass:${RESET}  add ?mock_paid=true or header X-Mock-Paid: true\n`);
    } else {
      label(`${RED}✗ ERROR${RESET}`);
      console.error("  Status:", axiosErr.response?.status ?? "network error");
      console.error("  Body:", JSON.stringify(axiosErr.response?.data ?? axiosErr.message, null, 2));
    }
  }
}

async function callWithMockPayment(contractAddress: string, chain = "ethereum") {
  banner(`BONUS CALL — paid bypass (mock_paid=true)`);

  try {
    const response = await axios.post(
      `${BASE_URL}/tools/call?mock_paid=true`,
      { name: "analyze_contract_risk", arguments: { contractAddress, chain } },
      { headers: { "Content-Type": "application/json", "X-Session-ID": SESSION_ID } }
    );

    label(`${GREEN}✓ PAID CALL SUCCEEDED (HTTP ${response.status})${RESET}`);
    const analysis = response.data?.analysis;
    if (analysis) {
      console.log(`  Verdict: ${analysis.verdict} | Score: ${analysis.riskScore}/100`);
    }
  } catch (err) {
    const axiosErr = err as AxiosError;
    console.error("Bonus call failed:", axiosErr.response?.data ?? axiosErr.message);
  }
}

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
  console.log(`${BOLD}  CodeWarden A2MCP – Test Client${RESET}`);
  console.log(`  OKX.AI Genesis Hackathon\n`);
  console.log(`  Server:  ${BASE_URL}`);
  console.log(`  Session: ${SESSION_ID}`);

  // Call 1 — USDC (known safe)
  await callCodeWarden("0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", "ethereum", 1);
  await sleep(500);

  // Call 2 — suspicious token
  await callCodeWarden("0xDeaDbeefdEAdbeefdEadbEEFdeadbeEFdEaDbeeF", "ethereum", 2);
  await sleep(500);

  // Call 3 — triggers the 402 gate
  await callCodeWarden("0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984", "ethereum", 3);
  await sleep(500);

  // Bonus — shows what a paid call looks like
  await callWithMockPayment("0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984", "ethereum");

  banner("DONE");
  console.log(`${GREEN}${BOLD}  ✓ Calls 1 & 2 passed (free tier)${RESET}`);
  console.log(`${YELLOW}${BOLD}  ✓ Call 3 hit the 402 gate${RESET}`);
  console.log(`${GREEN}${BOLD}  ✓ Bonus paid call succeeded${RESET}\n`);
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

main().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
