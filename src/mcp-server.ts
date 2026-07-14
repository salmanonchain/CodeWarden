import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import axios from "axios";
import Groq from "groq-sdk";
import dotenv from "dotenv";

dotenv.config();

export interface RiskAnalysis {
  summary: string;
  riskScore: number;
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

function buildMockContractData(address: string, chain: string): ContractData {
  const knownContracts: Record<string, Partial<ContractData>> = {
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
      },
    },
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
    },
  };
}

async function fetchContractData(address: string, chain: string): Promise<ContractData> {
  const apiKey = process.env.ETHERSCAN_API_KEY;

  if (!apiKey || apiKey === "your_etherscan_api_key_here") {
    console.log("[CodeWarden] No Etherscan key – using mock data.");
    return buildMockContractData(address, chain);
  }

  try {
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
        abi: result.ABI.slice(0, 500) + "…",
        sourceCodeSnippet: result.SourceCode.slice(0, 800) + "…",
      },
    };
  } catch (err) {
    console.warn("[CodeWarden] Etherscan fetch failed, using mock:", (err as Error).message);
    return buildMockContractData(address, chain);
  }
}

function buildMockAnalysis(contractData: ContractData): RiskAnalysis {
  const lower = contractData.address.toLowerCase();

  if (lower === "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48") {
    return {
      summary: "USDC is a regulated, audited stablecoin issued by Circle with full source transparency.",
      riskScore: 8,
      redFlags: [
        "Centralized issuer can blacklist addresses",
        "Upgradeable proxy introduces change risk",
      ],
      verdict: "Safe",
    };
  }

  if (lower === "0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef") {
    return {
      summary: "Unverified contract with honeypot indicators and no audit trail.",
      riskScore: 94,
      redFlags: [
        "Source code not verified on Etherscan",
        "Sell function appears disabled",
        "Max wallet limit restricts trading",
        "Hidden fee mechanisms in bytecode",
        "No security audit",
        "Owner is an EOA, not a multisig",
      ],
      verdict: "High Risk",
    };
  }

  return {
    summary: "Contract source is unverified — insufficient data to confirm safety.",
    riskScore: contractData.isVerified ? 35 : 65,
    redFlags: contractData.isVerified
      ? ["Limited audit history"]
      : ["Source not verified", "Unable to inspect contract logic", "No known audit"],
    verdict: contractData.isVerified ? "Caution" : "High Risk",
  };
}

async function analyzeWithLLM(contractData: ContractData): Promise<RiskAnalysis> {
  const apiKey = process.env.GROQ_API_KEY;

  if (!apiKey || apiKey === "your_groq_api_key_here") {
    console.log("[CodeWarden] No Groq key – using mock analysis.");
    return buildMockAnalysis(contractData);
  }

  const groq = new Groq({ apiKey });

  const systemPrompt = `You are CodeWarden, a smart contract security auditor.
Analyze the provided contract data and return ONLY a valid JSON object with these keys:
- "summary": string (one sentence plain-English risk summary)
- "riskScore": number (0 = safe, 100 = maximum risk)
- "redFlags": array of strings (empty array if none)
- "verdict": exactly one of "Safe", "Caution", or "High Risk"

Return nothing except the JSON object. No markdown, no explanation.`;

  const userPrompt = `Analyze this smart contract:
Address: ${contractData.address}
Chain: ${contractData.chain}
Name: ${contractData.name ?? "Unknown"}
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
  const cleaned = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();

  try {
    const parsed = JSON.parse(cleaned) as RiskAnalysis;
    if (
      typeof parsed.summary !== "string" ||
      typeof parsed.riskScore !== "number" ||
      !Array.isArray(parsed.redFlags) ||
      !["Safe", "Caution", "High Risk"].includes(parsed.verdict)
    ) {
      throw new Error("Unexpected response shape from LLM");
    }
    return parsed;
  } catch {
    throw new Error(`Could not parse LLM response as JSON. Raw: "${raw}"`);
  }
}

function isValidEvmAddress(address: string): boolean {
  return /^0x[0-9a-fA-F]{40}$/.test(address);
}

export function createMcpServer(): McpServer {
  const server = new McpServer({
    name: "CodeWarden",
    version: "1.0.0",
  });

  server.tool(
    "analyze_contract_risk",
    "Analyze a smart contract and return a structured JSON risk report with a score (0-100), red flags, and a verdict of Safe, Caution, or High Risk.",
    {
      contractAddress: z
        .string()
        .describe("EVM contract address to analyze (0x + 40 hex chars)."),
      chain: z
        .string()
        .optional()
        .default("ethereum")
        .describe('Blockchain network. Defaults to "ethereum".'),
    },
    async ({ contractAddress, chain }) => {
      if (!isValidEvmAddress(contractAddress)) {
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify({
                error: "Invalid contract address",
                detail: "Address must be a 0x-prefixed 40-character hex string.",
              }),
            },
          ],
          isError: true,
        };
      }

      console.log(`[CodeWarden] Analyzing ${contractAddress} on ${chain ?? "ethereum"}…`);

      try {
        const contractData = await fetchContractData(contractAddress, chain ?? "ethereum");
        const analysis = await analyzeWithLLM(contractData);

        const result = {
          contractAddress,
          chain: chain ?? "ethereum",
          contractName: contractData.name ?? "Unknown",
          sourceVerified: contractData.isVerified ?? false,
          analysis,
          poweredBy: "CodeWarden A2MCP v1.0",
          timestamp: new Date().toISOString(),
        };

        console.log(`[CodeWarden] Done — ${analysis.verdict} | ${analysis.riskScore}/100`);

        return {
          content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : "Unknown error";
        console.error(`[CodeWarden] Failed: ${message}`);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify({ error: "Analysis failed", detail: message, contractAddress }),
            },
          ],
          isError: true,
        };
      }
    }
  );

  return server;
}
