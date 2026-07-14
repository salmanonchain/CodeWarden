/**
 * CodeWarden A2MCP – Express HTTP Server
 *
 * Routes:
 *  POST /mcp          → MCP tool call endpoint (x402 gated)
 *  POST /tools/call   → Convenience alias for /mcp
 *  GET  /health       → Health check
 *  GET  /status       → Session + payment stats
 *  GET  /tools        → List available tools
 */

import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createMcpServer } from "./mcp-server.js";
// Note: Client + InMemoryTransport are imported dynamically inside /tools/call
import {
  x402PaymentMiddleware,
  getSessionStats,
  FREE_CALLS_LIMIT,
  PRICE_PER_CALL,
} from "./x402-middleware.js";

dotenv.config();

const PORT = Number(process.env.PORT ?? 3000);
const app = express();

// ---------------------------------------------------------------------------
// Global middleware
// ---------------------------------------------------------------------------
app.use(cors());
app.use(express.json());

// Request logger
app.use((req, _res, next) => {
  console.log(`[HTTP] ${req.method} ${req.path}`);
  next();
});

// ---------------------------------------------------------------------------
// Health check (no auth required)
// ---------------------------------------------------------------------------
app.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    service: "CodeWarden A2MCP",
    version: "1.0.0",
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  });
});

// ---------------------------------------------------------------------------
// Status endpoint – session and payment statistics
// ---------------------------------------------------------------------------
app.get("/status", (_req, res) => {
  const stats = getSessionStats();
  res.json({
    service: "CodeWarden A2MCP",
    pricing: {
      freeCallsPerSession: FREE_CALLS_LIMIT,
      pricePerAdditionalCall: PRICE_PER_CALL,
      paymentStandard: "x402",
    },
    stats,
  });
});

// ---------------------------------------------------------------------------
// Tools manifest – machine-readable for agent discovery
// ---------------------------------------------------------------------------
app.get("/tools", (_req, res) => {
  res.json({
    tools: [
      {
        name: "analyze_contract_risk",
        description:
          "Analyze a smart contract and receive a structured JSON risk report including riskScore (0–100), redFlags, verdict, and a plain-English summary.",
        inputSchema: {
          type: "object",
          properties: {
            contractAddress: {
              type: "string",
              description: "EVM contract address (0x + 40 hex chars)",
            },
            chain: {
              type: "string",
              description: "Blockchain network (default: ethereum)",
              default: "ethereum",
            },
          },
          required: ["contractAddress"],
        },
        pricing: {
          freeCalls: FREE_CALLS_LIMIT,
          pricePerCall: PRICE_PER_CALL,
          paymentStandard: "x402",
        },
      },
    ],
  });
});

// ---------------------------------------------------------------------------
// MCP endpoint – x402 gated
// ---------------------------------------------------------------------------
app.post("/mcp", x402PaymentMiddleware, async (req, res) => {
  const server = createMcpServer();
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
  });

  res.on("close", () => {
    transport.close();
    server.close();
  });

  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
});

// Convenience alias used by the test client
// Accepts { name, arguments } and returns the tool result as plain JSON.
app.post("/tools/call", x402PaymentMiddleware, async (req, res) => {
  const { name, arguments: args } = req.body as {
    name: string;
    arguments: Record<string, unknown>;
  };

  if (name !== "analyze_contract_risk") {
    res.status(404).json({ error: `Unknown tool: ${name}` });
    return;
  }

  const { contractAddress, chain } = args as {
    contractAddress: string;
    chain?: string;
  };

  if (!contractAddress || typeof contractAddress !== "string") {
    res.status(400).json({ error: "contractAddress is required" });
    return;
  }

  // Direct invocation via the MCP server's CallTool handler using
  // an in-process Client/Server pair over an in-memory transport.
  try {
    const { Client } = await import(
      "@modelcontextprotocol/sdk/client/index.js"
    );
    const { InMemoryTransport } = await import(
      "@modelcontextprotocol/sdk/inMemory.js"
    );

    const mcpServer = createMcpServer();
    const [serverTransport, clientTransport] =
      InMemoryTransport.createLinkedPair();

    await mcpServer.connect(serverTransport);

    const client = new Client({ name: "codewarden-rest-client", version: "1.0" });
    await client.connect(clientTransport);

    const result = await client.callTool({
      name: "analyze_contract_risk",
      arguments: { contractAddress, chain: chain ?? "ethereum" },
    });

    await client.close();
    await mcpServer.close();

    // Unwrap MCP content envelope → the text field is our JSON string
    const textContent = (result.content as Array<{ type: string; text: string }>)
      .find((c) => c.type === "text")?.text;

    if (textContent) {
      try {
        res.json(JSON.parse(textContent));
      } catch {
        res.send(textContent);
      }
    } else {
      res.json(result);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    res.status(500).json({ error: "Tool invocation failed", detail: message });
  }
});

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------
app.listen(PORT, "0.0.0.0", () => {
  console.log(`
╔══════════════════════════════════════════════════════════╗
║          CodeWarden A2MCP Service – v1.0.0               ║
║          OKX.AI Genesis Hackathon                        ║
╠══════════════════════════════════════════════════════════╣
║  HTTP server listening on http://localhost:${PORT}          ║
║                                                          ║
║  Endpoints:                                              ║
║    POST /mcp          → MCP protocol (agents)            ║
║    POST /tools/call   → REST shortcut                    ║
║    GET  /tools        → Tool manifest                    ║
║    GET  /health       → Health check                     ║
║    GET  /status       → Usage stats                      ║
║                                                          ║
║  Pricing: ${FREE_CALLS_LIMIT} free calls · ${PRICE_PER_CALL}/call after              ║
╚══════════════════════════════════════════════════════════╝
`);
});

export default app;
