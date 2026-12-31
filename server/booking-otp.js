import crypto from 'node:crypto';

export const BOOKING_OTP_TTL_MS = 5 * 60 * 1000;
export const BOOKING_OTP_MAX_ATTEMPTS = 5;
export const BOOKING_OTP_RESEND_DELAY_MS = 60 * 1000;
export const BOOKING_VERIFICATION_TTL_MS = 10 * 60 * 1000;

export function generateBookingOtp() {
  return crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
}

export function createBookingOtpChallenge({ sessionId, phone, code, secret, now = Date.now() }) {
  return {
    phone,
    codeHash: crypto.createHmac('sha256', secret)
      .update(`${sessionId}:${phone}:${code}`)
      .digest('hex'),
    expiresAt: now + BOOKING_OTP_TTL_MS,
    sentAt: now,
    attempts: 0
  };
}

export function isBookingOtpValid(challenge, { sessionId, phone, code, secret, now = Date.now() }) {
  if (!challenge || challenge.phone !== phone || challenge.expiresAt <= now
    || challenge.attempts >= BOOKING_OTP_MAX_ATTEMPTS || !/^\d{6}$/.test(code)) return false;

  const expected = Buffer.from(challenge.codeHash, 'hex');
  const actual = crypto.createHmac('sha256', secret)
    .update(`${sessionId}:${phone}:${code}`)
    .digest();
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}
