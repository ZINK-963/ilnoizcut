import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOOKING_OTP_MAX_ATTEMPTS,
  BOOKING_OTP_TTL_MS,
  createBookingOtpChallenge,
  generateBookingOtp,
  isBookingOtpValid
} from '../server/booking-otp.js';

const context = {
  sessionId: 'session-1',
  phone: '09123456789',
  code: '004271',
  secret: 'test-secret',
  now: 1_700_000_000_000
};

test('booking OTP is six digits and preserves leading zeroes', () => {
  assert.match(generateBookingOtp(), /^\d{6}$/);
});

test('booking OTP is bound to its session and phone and expires', () => {
  const challenge = createBookingOtpChallenge(context);
  assert.equal(isBookingOtpValid(challenge, context), true);
  assert.equal(isBookingOtpValid(challenge, { ...context, sessionId: 'another-session' }), false);
  assert.equal(isBookingOtpValid(challenge, { ...context, phone: '09111111111' }), false);
  assert.equal(isBookingOtpValid(challenge, { ...context, now: context.now + BOOKING_OTP_TTL_MS }), false);
});

test('booking OTP rejects malformed codes and challenges past the attempt limit', () => {
  const challenge = createBookingOtpChallenge(context);
  assert.equal(isBookingOtpValid(challenge, { ...context, code: '4271' }), false);
  assert.equal(isBookingOtpValid({ ...challenge, attempts: BOOKING_OTP_MAX_ATTEMPTS }, context), false);
});
