# CodeWarden – OKX Onchain OS Registration Prompts

Paste these prompts **in order** into your OKX Onchain OS agent chat to register and list CodeWarden as a pay-per-call A2MCP service.

---

## Prompt 1 – Install Onchain OS Skills

```
Install the Onchain OS skills package so I can register and manage Agent Service Providers (ASPs). Enable the following skill modules: wallet management, ASP registration, service listing, and payment configuration.
```

---

## Prompt 2 – Log in to Agentic Wallet

```
Connect and log in to my OKX Agentic Wallet. I will be deploying a pay-per-call MCP service and need my wallet authorized to receive USDT micro-payments on OKX Chain. Show me my wallet address and current USDT balance once connected.
```

---

## Prompt 3 – Register as an A2MCP ASP (Agent Service Provider)
f
```
Register a new Agent Service Provider (ASP) on Onchain OS with the following details:

- **Service Name:** CodeWarden
- **Service Type:** A2MCP (Agent-to-MCP)
- **Description:** Automated contract auditing, pay-per-call. Real-time smart contract risk analysis and plain-English summarization via MCP.
- **MCP Endpoint:** https://codewarden-production-84574.up.railway.app/mcp
- **Tool Exposed:** analyze_contract_risk
  - Input: contractAddress (string), chain (string, default "ethereum")
  - Output: JSON with summary, riskScore (0-100), redFlags (array), verdict (Safe/Caution/High Risk)
- **Pricing Model:** Pay-per-call using x402 standard
- **Free Tier:** 2 free queries per session
- **Price Per Call:** $0.10 USDT after free tier
- **Payment Standard:** x402
- **Accepted Currency:** USDT
- **Network:** OKX Chain / Ethereum

Please generate the ASP registration transaction and confirm the on-chain registration.
```

---

## Prompt 4 – List the ASP on OKX.AI Marketplace

```
List my newly registered CodeWarden ASP on the OKX.AI marketplace so other agents and developers can discover and use it.

Use this listing information:

- **Name:** CodeWarden
- **Tagline:** Stop getting rugged. Instant AI-powered smart contract risk audits.
- **Category:** Security / Smart Contract Analysis
- **Tags:** smart-contract, security, audit, risk-analysis, MCP, web3, DeFi
- **Pricing:** 2 free queries per session, then $0.10 USDT per call (x402 pay-per-call)
- **Supported Chains:** Ethereum, Polygon, Arbitrum, BNB Chain, OKX Chain
- **Demo Endpoint:** https://codewarden-production-84574.up.railway.app/tools
- **Documentation:** https://codewarden-production-84574.up.railway.app/health

Make the listing public and enable automatic payment processing via my Agentic Wallet.
```

---

## Post-Registration Checklist

After running all 4 prompts, verify the following:

- [ ] Agentic Wallet is connected and shows USDT balance
- [ ] ASP is registered with a unique service ID on-chain
- [ ] MCP endpoint `/mcp` is publicly accessible
- [ ] x402 payment gate returns HTTP 402 on the 3rd call
- [ ] Listing is live and searchable on OKX.AI marketplace
- [ ] Test a full paid call cycle: call → 402 → pay → retry → success

---

*Generated for OKX.AI Genesis Hackathon | CodeWarden A2MCP v1.0*
