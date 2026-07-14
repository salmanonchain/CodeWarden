/**
 * CodeWarden MCP Server
 * Exposes the `analyze_contract_risk` tool via the Model Context Protocol.
 * Any agent can call this tool to receive a structured risk analysis of a smart contract.
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import axios from "axios";
import Groq from "groq-sdk";
import dotenv from "dotenv";

dotenv.config();

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
export interface RiskAnalysis {
  summary: string;
  riskScore: number; // 0 = no risk, 100 = maximum risk
  redFlags: string[];
  verdict: "Safe" | "Caution" | "High Risk";
}

export interface ContractData {
  address: string;
  chain: string;
  name?: string;
  sourceAvailable: boolean;
  isVerified?: boolean;
  rawData: Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// Contract data fetcher  (Etherscan → mock fallback)
// ---------------------------------------------------------------------------

/**
 * Builds a realistic mock payload for well-known contracts so the demo
 * works with zero API credentials.
 */
function buildMockContractData(address: string, chain: string): ContractData {
  const knownContracts: Record<string, Partial<ContractData>> = {
    // USDC on Ethereum – very low risk
    "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48": {
      name: "USD Coin (USDC)",
      isVerified: true,
      sourceAvailable: true,
      rawData: {
        contractName: "FiatTokenV2_1",
        compiler: "v0.6.12",
        licenseType: "MIT",
        abi: "ERC-20 compliant with pausable, blacklistable, upgradeable proxy",
        deployedAt: "2018-09-26",
        transactions: 98_000_000,
        auditedBy: ["Trail of Bits", "Certik"],
        hasOwnerPrivileges: true,
        ownerIsMultisig: true,
        hasUpgradeProxy: true,
        note: "Industry-standard stablecoin. Centralized issuer but well audited.",
      },
    },
    // Generic suspicious token – high risk example
    "0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef": {
      name: "SuspiciousToken",
      isVerified: false,
      sourceAvailable: false,
      rawData: {
        contractName: "Unknown",
        compiler: "Unknown",
        licenseType: "None",
        deployedAt: "2024-11-01",
        transactions: 43,
        auditedBy: [],
        hasOwnerPrivileges: true,
        ownerIsMultisig: false,
        hasUpgradeProxy: false,
        note: "Source code not verified. Very new contract with minimal activity.",
        honeypotIndicators: ["sellDisabled", "maxWalletLimit", "hiddenFees"],
      },
    },
  };

  const lower = address.toLowerCase();
  const known = knownContracts[lower];

  return {
    address,
    chain,
    name: known?.name ?? "Unknown Contract",
    isVerified: known?.isVerified ?? false,
    sourceAvailable: known?.sourceAvailable ?? false,
    rawData: known?.rawData ?? {
      contractName: "Unknown",
      deployedAt: "Recent",
      transactions: Math.floor(Math.random() * 500),
      auditedBy: [],
      hasOwnerPrivileges: true,
      ownerIsMultisig: false,
      note: "Mock data – no Etherscan API key provided.",
    },
  };
}

async function fetchContractData(
  address: string,
  chain: string
): Promise<ContractData> {
  const apiKey = process.env.ETHERSCAN_API_KEY;

  // If no API key, return rich mock data immediately
  if (!apiKey || apiKey === "your_etherscan_api_key_here") {
    console.log(
      "[CodeWarden] No Etherscan API key found – using mock contract data."
    );
    return buildMockContractData(address, chain);
  }

  try {
    // Fetch ABI + source (module=contract&action=getsourcecode)
    const sourceRes = await axios.get("https://api.etherscan.io/api", {
      params: {
        module: "contract",
        action: "getsourcecode",
        address,
        apikey: apiKey,
      },
      timeout: 8000,
    });

    const result = sourceRes.data?.result?.[0];
    if (!result || result.ABI === "Contract source code not verified") {
      return {
        address,
        chain,
        name: result?.ContractName || "Unverified",
        sourceAvailable: false,
        isVerified: false,
        rawData: {
          contractName: result?.ContractName ?? "Unknown",
          compiler: result?.CompilerVersion ?? "Unknown",
          licenseType: result?.LicenseType ?? "None",
        },
      };
    }

    return {
      address,
      chain,
      name: result.ContractName,
      sourceAvailable: true,
      isVerified: true,
      rawData: {
        contractName: result.ContractName,
        compiler: result.CompilerVersion,
        licenseType: result.LicenseType,
        abi: result.ABI.slice(0, 500) + "…", // truncate for token limit
        sourceCodeSnippet: result.SourceCode.slice(0, 800) + "…",
      },
    };
  } catch (err) {
    console.warn(
      "[CodeWarden] Etherscan fetch failed, falling back to mock:",
      (err as Error).message
    );
    return buildMockContractData(address, chain);
  }
}

// ---------------------------------------------------------------------------
// OpenAI analysis
// ---------------------------------------------------------------------------
async function analyzeWithLLM(contractData: ContractData): Promise<RiskAnalysis> {
  const apiKey = process.env.GROQ_API_KEY;

  // If no Groq key, return a deterministic mock analysis
  if (!apiKey || apiKey === "your_groq_api_key_here") {
    console.log(
      "[CodeWarden] No Groq API key found – returning mock LLM analysis."
    );
    return buildMockAnalysis(contractData);
  }

  const groq = new Groq({ apiKey });

  const systemPrompt = `You are CodeWarden, an elite smart contract security auditor. 
Analyze the provided contract data and return ONLY a valid JSON object with exactly these keys:
- "summary": string (1 sentence plain-English risk summary)
- "riskScore": number (0 = completely safe, 100 = maximum danger)
- "redFlags": array of strings (specific concerns found, empty array if none)
- "verdict": one of exactly "Safe", "Caution", or "High Risk"

Return absolutely nothing except the JSON object. No markdown fences, no explanation.`;

  const userPrompt = `Analyze this smart contract:
Address: ${contractData.address}
Chain: ${contractData.chain}
Contract Name: ${contractData.name ?? "Unknown"}
Source Verified: ${contractData.isVerified ? "Yes" : "No"}
Data: ${JSON.stringify(contractData.rawData, null, 2)}`;

  const response = await groq.chat.completions.create({
    model: "llama-3.3-70b-versatile",
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
    temperature: 0.1,
    max_tokens: 512,
  });

  const raw = response.choices[0]?.message?.content?.trim() ?? "";

  // Strip markdown fences if model adds them anyway
  const cleaned = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();

  try {
    const parsed = JSON.parse(cleaned) as RiskAnalysis;
    if (
      typeof parsed.summary !== "string" ||
      typeof parsed.riskScore !== "number" ||
      !Array.isArray(parsed.redFlags) ||
      !["Safe", "Caution", "High Risk"].includes(parsed.verdict)
    ) {
      throw new Error("LLM returned unexpected JSON shape");
    }
    return parsed;
  } catch {
    throw new Error(`Failed to parse LLM response as JSON. Raw: "${raw}"`);
  }
}

/**
 * Deterministic mock analysis used when no OpenAI key is present.
 */
function buildMockAnalysis(contractData: ContractData): RiskAnalysis {
  const lower = contractData.address.toLowerCase();

  // USDC – known safe
  if (lower === "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48") {
    return {
      summary:
        "USDC is a regulated, audited stablecoin issued by Circle with full source transparency.",
      riskScore: 8,
      redFlags: [
        "Centralized issuer can blacklist addresses",
        "Upgradeable proxy introduces smart contract change risk",
      ],
      verdict: "Safe",
    };
  }

  // Dead-beef address – flagged dangerous
  if (lower === "0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef") {
    return {
      summary:
        "Unverified contract with honeypot indicators and no audit trail — extreme caution advised.",
      riskScore: 94,
      redFlags: [
        "Source code not verified on Etherscan",
        "Sell function appears disabled (honeypot pattern)",
        "Max wallet limit restricts trading",
        "Hidden fee mechanisms detected in bytecode",
        "No independent security audit",
        "Owner wallet is an EOA, not a multisig",
      ],
      verdict: "High Risk",
    };
  }

  // Generic unknown contract
  return {
    summary:
      "Contract source is unverified; insufficient data to confirm safety — treat with caution.",
    riskScore: contractData.isVerified ? 35 : 65,
    redFlags: contractData.isVerified
      ? ["Limited audit history"]
      : [
          "Source code not publicly verified",
          "Unable to inspect contract logic",
          "No known audit",
        ],
    verdict: contractData.isVerified ? "Caution" : "High Risk",
  };
}

// ---------------------------------------------------------------------------
// Address validation
// ---------------------------------------------------------------------------
function isValidEvmAddress(address: string): boolean {
  return /^0x[0-9a-fA-F]{40}$/.test(address);
}

// ---------------------------------------------------------------------------
// MCP Server factory
// ---------------------------------------------------------------------------
export function createMcpServer(): McpServer {
  const server = new McpServer({
    name: "CodeWarden",
    version: "1.0.0",
  });

  // ── Tool: analyze_contract_risk ──────────────────────────────────────────
  server.tool(
    "analyze_contract_risk",
    "Analyze a smart contract address and return a structured JSON risk assessment including a risk score (0-100), red flags, and a verdict (Safe / Caution / High Risk).",
    {
      contractAddress: z
        .string()
        .describe(
          "The EVM-compatible smart contract address to analyze (0x…, 40 hex chars)."
        ),
      chain: z
        .string()
        .optional()
        .default("ethereum")
        .describe(
          'The blockchain network. Defaults to "ethereum". Examples: "ethereum", "polygon", "arbitrum".'
        ),
    },
    async ({ contractAddress, chain }) => {
      // 1. Validate address format
      if (!isValidEvmAddress(contractAddress)) {
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify({
                error: "Invalid contract address",
                detail:
                  "Address must be a 0x-prefixed 40-character hex string (EVM format).",
              }),
            },
          ],
          isError: true,
        };
      }

      console.log(
        `[CodeWarden] Analyzing ${contractAddress} on ${chain ?? "ethereum"}…`
      );

      try {
        // 2. Fetch contract data (live or mock)
        const contractData = await fetchContractData(
          contractAddress,
          chain ?? "ethereum"
        );

        // 3. Run LLM security analysis (live or mock)
        const analysis = await analyzeWithLLM(contractData);

        // 4. Build enriched response
        const response = {
          contractAddress,
          chain: chain ?? "ethereum",
          contractName: contractData.name ?? "Unknown",
          sourceVerified: contractData.isVerified ?? false,
          analysis,
          poweredBy: "CodeWarden A2MCP v1.0",
          timestamp: new Date().toISOString(),
        };

        console.log(
          `[CodeWarden] ✓ Analysis complete. Verdict: ${analysis.verdict} | Score: ${analysis.riskScore}/100`
        );

        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(response, null, 2),
            },
          ],
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : "Unknown error";
        console.error(`[CodeWarden] ✗ Analysis failed: ${message}`);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify({
                error: "Analysis failed",
                detail: message,
                contractAddress,
              }),
            },
          ],
          isError: true,
        };
      }
    }
  );

  return server;
}
