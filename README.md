# CodeWarden

Smart contract risk analysis as a pay-per-call MCP service. Pass any EVM contract address, get back a structured JSON audit with a risk score, red flags, and a plain-English verdict.

Built for the OKX.AI Genesis Hackathon.

---

## What it does

Any AI agent can call the `analyze_contract_risk` tool over MCP or REST. CodeWarden fetches the contract source from Etherscan, runs it through an LLM security audit, and returns:

```json
{
  "contractAddress": "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
  "contractName": "USD Coin (USDC)",
  "sourceVerified": true,
  "analysis": {
    "summary": "USDC is a regulated, audited stablecoin with full source transparency.",
    "riskScore": 20,
    "redFlags": ["centralized issuer", "owner privileges"],
    "verdict": "Caution"
  }
}
```

After 2 free calls, the x402 middleware kicks in and returns a 402 with a payment link. The agent pays 0.10 USDT via OKX Agentic Wallet and retries.

---

## Setup

```bash
cp .env.example .env
# add your GROQ_API_KEY and ETHERSCAN_API_KEY
```

No keys? It falls back to mock data — still fully functional for demo purposes.

---

## Running

Start the server:
```bash
npx tsx src/server.ts
```

Run the demo (in a separate terminal):
```bash
npx tsx src/test-client.ts
```

Build for production:
```bash
npm run build
npm start
```

---

## Endpoints

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/mcp` | MCP protocol endpoint for agent clients |
| `POST` | `/tools/call` | REST shortcut, same tool same result |
| `GET` | `/tools` | Tool manifest for agent discovery |
| `GET` | `/health` | Health check |
| `GET` | `/status` | Live usage and session stats |

---

## Payment flow

```
Call 1, 2  →  200 OK
Call 3+    →  402 Payment Required

Agent pays via OKX Agentic Wallet → retries → 200 OK
```

For demo/testing, bypass the gate with `?mock_paid=true` or the `X-Mock-Paid: true` header.

---

## Environment variables

| Variable | Required | Notes |
|----------|----------|-------|
| `GROQ_API_KEY` | No | Powers the LLM audit. Get one free at console.groq.com |
| `ETHERSCAN_API_KEY` | No | Live contract data. Free at etherscan.io |
| `PORT` | No | Defaults to 3001 |

---

## OKX Onchain OS

See `REGISTRATION_PROMPTS.md` for the prompts to register and list this service on the OKX.AI marketplace.
