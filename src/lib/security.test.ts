import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  hashPassword,
  verifyPassword,
  signSessionToken,
  verifySessionToken,
  computeRazorpaySignature,
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
  checkPlanQuota,
  isSafeHttpOrRelativeUrl,
} from './security';

test('scrypt password hashing verifies matching password and rejects wrong password', () => {
  const hash = hashPassword('BookEase!2026');
  assert.equal(verifyPassword('BookEase!2026', hash), true);
  assert.equal(verifyPassword('wrong-password', hash), false);
});

test('session token signing and verification detects tampering', () => {
  const token = signSessionToken({
    userId: 42,
    uid: 'local:42',
    email: 'owner@urbansalon.in',
    role: 'BUSINESS_ADMIN',
  });
  const payload = verifySessionToken(token);
  assert.ok(payload);
  assert.equal(payload.userId, 42);
  assert.equal(payload.role, 'BUSINESS_ADMIN');

  // Tamper with token
  const tampered = `${token.slice(0, -3)}xxx`;
  assert.equal(verifySessionToken(tampered), null);
});

test('Razorpay HMAC-SHA256 payment and webhook signatures validate accurately', () => {
  const secret = 'rzp_test_secret_12345';
  const orderId = 'order_N9x2kLmP';
  const paymentId = 'pay_N9x3aBcD';
  const validSig = computeRazorpaySignature(orderId, paymentId, secret);

  assert.equal(verifyRazorpayPaymentSignature(orderId, paymentId, validSig, secret), true);
  assert.equal(verifyRazorpayPaymentSignature(orderId, paymentId, 'bad_signature', secret), false);

  const rawBody = JSON.stringify({ event: 'payment.captured', payload: { payment: { id: paymentId } } });
  const webhookSig = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  assert.equal(verifyRazorpayWebhookSignature(rawBody, webhookSig, secret), true);
  assert.equal(verifyRazorpayWebhookSignature(rawBody, 'invalid', secret), false);
});

test('subscription plan quotas enforce Starter, Professional, and Business tiers', () => {
  const starter = { planName: 'Starter', maxBookingsPerMonth: 50, maxServices: 3, maxStaff: 1 };
  assert.equal(checkPlanQuota(starter, 'service', 2).allowed, true);
  assert.equal(checkPlanQuota(starter, 'service', 3).allowed, false);
  assert.equal(checkPlanQuota(starter, 'staff', 1).allowed, false);
  assert.equal(checkPlanQuota(starter, 'booking', 50).allowed, false);

  const business = { planName: 'Business', maxBookingsPerMonth: null, maxServices: null, maxStaff: null };
  assert.equal(checkPlanQuota(business, 'booking', 10000).allowed, true);
  assert.equal(checkPlanQuota(business, 'staff', 50).allowed, true);
});

test('URL validation blocks javascript: and data: XSS schemes', () => {
  assert.equal(isSafeHttpOrRelativeUrl('/src/assets/images/logo.jpg'), true);
  assert.equal(isSafeHttpOrRelativeUrl('https://bookease.app/logo.png'), true);
  assert.equal(isSafeHttpOrRelativeUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpOrRelativeUrl('data:text/html,<script>alert(1)</script>'), false);
});
