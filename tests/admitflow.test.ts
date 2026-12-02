import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import { formatINRFromPaise, paiseToRupees, rupeesToPaise } from "../src/lib/format";
import { computeRuleAmountPaise } from "../src/lib/commissions";
import {
  isLiveModePermitted,
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
} from "../src/lib/razorpay";
import { checkRateLimit } from "../src/lib/rate-limit";

describe("AdmitFlow Financial & Security Core", () => {
  it("calculates integer paise accurately for admission amounts and partial payments", () => {
    const total = rupeesToPaise(35000);
    const first = rupeesToPaise(10000);
    const second = rupeesToPaise(10000);
    const pending = total - (first + second);

    expect(total).toBe(3500000);
    expect(pending).toBe(1500000);
    expect(paiseToRupees(pending)).toBe(15000);
    expect(formatINRFromPaise(pending)).toContain("15,000");
  });

  it("computes fixed and percentage commission amounts in integer paise", () => {
    expect(computeRuleAmountPaise("fixed", 500000, 0, 3500000)).toBe(500000);
    // 10% = 1000 basis points of ₹35,000 (3500000 paise) = ₹3,500 (350000 paise)
    expect(computeRuleAmountPaise("percentage", 0, 1000, 3500000)).toBe(350000);
  });

  it("verifies Razorpay payment checkout HMAC-SHA256 signatures strictly", () => {
    const secret = "rzp_test_secret_123";
    const orderId = "order_DemoOrder001";
    const paymentId = "pay_DemoPayment001";
    const validSig = crypto
      .createHmac("sha256", secret)
      .update(`${orderId}|${paymentId}`)
      .digest("hex");

    expect(verifyRazorpayPaymentSignature(orderId, paymentId, validSig, secret)).toBe(true);
    expect(verifyRazorpayPaymentSignature(orderId, paymentId, "0".repeat(validSig.length), secret)).toBe(
      false
    );
  });

  it("verifies Razorpay webhook raw body signatures strictly", () => {
    const webhookSecret = "whsec_test_999";
    const rawBody = JSON.stringify({ event: "payment.captured", payload: { payment: { entity: { id: "pay_1" } } } });
    const sig = crypto.createHmac("sha256", webhookSecret).update(rawBody).digest("hex");

    expect(verifyRazorpayWebhookSignature(rawBody, sig, webhookSecret)).toBe(true);
    expect(verifyRazorpayWebhookSignature(rawBody + " ", sig, webhookSecret)).toBe(false);
  });

  it("blocks Razorpay live mode unless server env and org approvals are all enabled", () => {
    expect(
      isLiveModePermitted({
        mode: "live",
        live_enabled: true,
        webhook_configured: true,
        business_approved: true,
      })
    ).toBe(false);
  });

  it("enforces sliding-window rate limits for sensitive endpoints", () => {
    const key = `test-rl-${Date.now()}`;
    expect(checkRateLimit(key, 2, 60000).allowed).toBe(true);
    expect(checkRateLimit(key, 2, 60000).allowed).toBe(true);
    expect(checkRateLimit(key, 2, 60000).allowed).toBe(false);
  });
});
