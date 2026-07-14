import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createMcpServer } from "./mcp-server.js";
import {
  x402PaymentMiddleware,
  getSessionStats,
  FREE_CALLS_LIMIT,
  PRICE_PER_CALL,
} from "./x402-middleware.js";

dotenv.config();

const PORT = Number(process.env.PORT ?? 3001);
const app = express();

app.use(cors());
app.use(express.json());

app.use((req, _res, next) => {
  console.log(`[HTTP] ${req.method} ${req.path}`);
  next();
});

app.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    service: "CodeWarden A2MCP",
    version: "1.0.0",
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  });
});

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

app.get("/tools", (_req, res) => {
  res.json({
    tools: [
      {
        name: "analyze_contract_risk",
        description:
          "Analyze a smart contract and get back a JSON risk report with a score, red flags, and a verdict.",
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

// Native MCP protocol endpoint — for agent clients that speak MCP directly
app.post("/mcp", x402PaymentMiddleware, async (req, res) => {
  const server = createMcpServer();
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });

  res.on("close", () => {
    transport.close();
    server.close();
  });

  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
});

// REST endpoint — simpler for non-MCP clients and the test script
app.post("/tools/call", x402PaymentMiddleware, async (req, res) => {
  const { name, arguments: args } = req.body as {
    name: string;
    arguments: Record<string, unknown>;
  };

  if (name !== "analyze_contract_risk") {
    res.status(404).json({ error: `Unknown tool: ${name}` });
    return;
  }

  const { contractAddress, chain } = args as { contractAddress: string; chain?: string };

  if (!contractAddress || typeof contractAddress !== "string") {
    res.status(400).json({ error: "contractAddress is required" });
    return;
  }

  try {
    const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
    const { InMemoryTransport } = await import("@modelcontextprotocol/sdk/inMemory.js");

    const mcpServer = createMcpServer();
    const [serverTransport, clientTransport] = InMemoryTransport.createLinkedPair();

    await mcpServer.connect(serverTransport);

    const client = new Client({ name: "codewarden-rest-client", version: "1.0" });
    await client.connect(clientTransport);

    const result = await client.callTool({
      name: "analyze_contract_risk",
      arguments: { contractAddress, chain: chain ?? "ethereum" },
    });

    await client.close();
    await mcpServer.close();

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

app.listen(PORT, "0.0.0.0", () => {
  console.log(`
╔══════════════════════════════════════════════════════════╗
║          CodeWarden A2MCP Service – v1.0.0               ║
║          OKX.AI Genesis Hackathon                        ║
╠══════════════════════════════════════════════════════════╣
║  Listening on http://localhost:${PORT}                      ║
║                                                          ║
║    POST /mcp          MCP protocol                       ║
║    POST /tools/call   REST shortcut                      ║
║    GET  /tools        Tool manifest                      ║
║    GET  /health       Health check                       ║
║    GET  /status       Usage stats                        ║
║                                                          ║
║  ${FREE_CALLS_LIMIT} free calls · ${PRICE_PER_CALL}/call after that             ║
╚══════════════════════════════════════════════════════════╝
`);
});

export default app;
