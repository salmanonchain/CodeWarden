# CodeWarden A2MCP

> **Stop getting rugged.** Instant AI-powered smart contract risk audits via the Model Context Protocol.

Built for the **OKX.AI Genesis Hackathon** — CodeWarden is an Agent-to-MCP (A2MCP) service that any AI agent can call to receive a structured JSON risk analysis of any EVM smart contract, monetized via the **x402 pay-per-call standard**.

---

## Quick Start

### 1. Configure environment

```bash
cp .env.example .env
# Edit .env and add your keys (or leave as-is to use realistic mock data)
```

### 2. Start the server

```bash
npx tsx src/server.ts
# or, after building:
npm run build && npm start
```

### 3. Run the demo test client

```bash
# In a second terminal:
npx tsx src/test-client.ts
```

---

## Architecture

```
User Agent / AI Client
        │
        ▼  POST /tools/call  (REST)  or  POST /mcp  (MCP protocol)
┌───────────────────────────────────────────────┐
│           x402 Payment Middleware              │
│  • 2 free calls per session                   │
│  • Call 3+: HTTP 402 + OKX payment link       │
└───────────────────────────────────────────────┘
        │ (free tier or mock_paid=true)
        ▼
┌───────────────────────────────────────────────┐
│         CodeWarden MCP Server                  │
│                                               │
│  Tool: analyze_contract_risk                  │
│    1. Fetch contract data (Etherscan / mock)  │
│    2. LLM security audit (OpenAI / mock)      │
│    3. Return structured JSON                  │
└───────────────────────────────────────────────┘
```

---

## MCP Tool: `analyze_contract_risk`

**Input:**

| Field             | Type   | Required | Default      |
|-------------------|--------|----------|--------------|
| `contractAddress` | string | ✅       | —            |
| `chain`           | string | ❌       | `"ethereum"` |

**Output:**

```json
{
  "contractAddress": "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
  "chain": "ethereum",
  "contractName": "USD Coin (USDC)",
  "sourceVerified": true,
  "analysis": {
    "summary": "USDC is a regulated, audited stablecoin issued by Circle with full source transparency.",
    "riskScore": 8,
    "redFlags": [
      "Centralized issuer can blacklist addresses",
      "Upgradeable proxy introduces smart contract change risk"
    ],
    "verdict": "Safe"
  },
  "poweredBy": "CodeWarden A2MCP v1.0",
  "timestamp": "2026-07-14T00:00:00.000Z"
}
```

---

## Endpoints

| Method | Path          | Auth     | Description                         |
|--------|---------------|----------|-------------------------------------|
| GET    | `/health`     | None     | Health check                        |
| GET    | `/status`     | None     | Usage stats and pricing info        |
| GET    | `/tools`      | None     | Tool manifest for agent discovery   |
| POST   | `/tools/call` | x402     | REST shortcut for tool invocation   |
| POST   | `/mcp`        | x402     | Full MCP protocol endpoint          |

---

## x402 Pay-Per-Call Flow

```
Call 1 & 2  →  200 OK  (free tier)
Call 3+     →  402 Payment Required

{
  "error": "Payment Required",
  "amount": "0.10 USDT",
  "x402_payment_link": "https://...",
  ...
}

→ Agent pays via OKX Agentic Wallet
→ Retries with X-Mock-Paid: true (demo) or X-Payment-Receipt: <id> (prod)
→  200 OK
```

**Demo bypass:** Add `?mock_paid=true` or header `X-Mock-Paid: true` to skip the payment gate during development/demo.

---

## Environment Variables

| Variable              | Required | Description                                    |
|-----------------------|----------|------------------------------------------------|
| `OPENAI_API_KEY`      | Optional | GPT-4o-mini for live LLM analysis              |
| `ETHERSCAN_API_KEY`   | Optional | Live contract data from Etherscan              |
| `PORT`                | Optional | Server port (default: 3001)                    |

If either key is missing, the service uses rich mock data — **fully functional for the demo**.

---

## OKX Onchain OS Registration

See [`REGISTRATION_PROMPTS.md`](./REGISTRATION_PROMPTS.md) for copy-paste prompts to register and list this service on the OKX.AI marketplace.

---

## 60-Second Demo Script

*Read while screen-recording for X.com / demo video:*

> "Stop getting rugged. Meet CodeWarden, an A2MCP service built for the OKX.AI Genesis Hackathon. Instead of a clunky chatbot, this is a standardized MCP tool. Any agent can call it to analyze a smart contract.
>
> Watch. I pass a new token address to the agent. It fetches the code, runs an LLM security audit, and returns a structured JSON risk score in 2 seconds.
>
> Here's the killer feature: Monetization. After 2 free queries, the x402 middleware intercepts the call, requiring a $0.10 USDT micro-payment. Fully automated, pay-per-call.
>
> No negotiation, no escrow delays. Just pure, monetizable utility on Onchain OS. Built for OKX.AI. #OKXAI"

---

*CodeWarden A2MCP v1.0 | OKX.AI Genesis Hackathon*
