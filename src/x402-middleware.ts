import { Request, Response, NextFunction } from "express";

export const FREE_CALLS_LIMIT = 2;
export const PRICE_PER_CALL = "0.10 USDT";

// In production swap this out for Redis or any persistent store
const sessionCallCount = new Map<string, number>();

function getSessionId(req: Request): string {
  const headerSession = req.headers["x-session-id"];
  if (typeof headerSession === "string" && headerSession.trim()) {
    return headerSession.trim();
  }
  return req.ip ?? req.socket?.remoteAddress ?? "unknown";
}

export function getSessionStats(): { sessions: number; totalCalls: number } {
  let total = 0;
  sessionCallCount.forEach((v) => (total += v));
  return { sessions: sessionCallCount.size, totalCalls: total };
}

export function resetSession(sessionId: string): void {
  sessionCallCount.delete(sessionId);
}

export function x402PaymentMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const sessionId = getSessionId(req);

  // Demo bypass — remove before going to production
  const mockPaid =
    req.query["mock_paid"] === "true" || req.headers["x-mock-paid"] === "true";

  if (mockPaid) {
    console.log(`[x402] Session "${sessionId}" — demo bypass active.`);
    next();
    return;
  }

  const previousCount = sessionCallCount.get(sessionId) ?? 0;
  const currentCount = previousCount + 1;
  sessionCallCount.set(sessionId, currentCount);

  console.log(`[x402] Session "${sessionId}" — call #${currentCount}`);

  if (currentCount <= FREE_CALLS_LIMIT) {
    res.setHeader("X-CodeWarden-Free-Calls-Remaining", String(FREE_CALLS_LIMIT - currentCount));
    res.setHeader("X-CodeWarden-Session", sessionId);
    next();
    return;
  }

  // TODO: replace mock payment link with live OKX Payment SDK call
  // const okxPayment = await okxClient.createPaymentLink({
  //   amount: "0.10",
  //   currency: "USDT",
  //   orderId: `codewarden-${sessionId}-${Date.now()}`,
  //   callbackUrl: `${BASE_URL}/x402/confirm`,
  //   description: "CodeWarden contract analysis",
  // });

  const paymentPayload = {
    error: "Payment Required",
    message: `You've used your ${FREE_CALLS_LIMIT} free queries. A payment of ${PRICE_PER_CALL} is required to continue.`,
    amount: PRICE_PER_CALL,
    currency: "USDT",
    network: "OKX Chain / Ethereum",
    x402_payment_link:
      "https://mock-okx-onchain-os-payment-link.example.com/pay?service=CodeWarden&amount=0.10USDT",
    instructions: [
      "1. Complete the payment at the x402_payment_link.",
      "2. Retry your request with header X-Mock-Paid: true (demo) or X-Payment-Receipt: <id> (production).",
    ],
    sessionId,
    callNumber: currentCount,
    poweredBy: "CodeWarden A2MCP v1.0",
  };

  res.status(402).setHeader("X-CodeWarden-Session", sessionId).json(paymentPayload);
}
