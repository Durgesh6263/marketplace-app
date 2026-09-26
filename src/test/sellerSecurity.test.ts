import { describe, it, expect, beforeEach } from 'vitest';
import { validateEmailForSeller, isValidEmailFormat, isDisposableEmail } from '@/lib/emailValidator';
import { 
  canResendVerification, 
  recordResendVerification, 
  canAttemptSignup, 
  recordSignupAttempt,
  canAttemptLogin,
  recordFailedLogin,
  clearFailedLogin
} from '@/lib/rateLimiter';

describe('Seller Email Validation & Disposable Protection', () => {
  it('should accept valid standard email formats', () => {
    const validEmails = [
      'seller@gmail.com',
      'john.doe@outlook.com',
      'developer@company.org',
      'student@stanford.edu',
      'contact@sub.domain.co.in'
    ];

    validEmails.forEach((email) => {
      const res = validateEmailForSeller(email);
      expect(res.valid).toBe(true);
      expect(res.normalizedEmail).toBe(email.toLowerCase());
    });
  });

  it('should reject empty or malformed emails', () => {
    const invalidEmails = [
      '',
      '   ',
      'invalid-email',
      'user@',
      '@domain.com',
      'user@domain',
      'user@.com',
      'user@domain..com'
    ];

    invalidEmails.forEach((email) => {
      const res = validateEmailForSeller(email);
      expect(res.valid).toBe(false);
      expect(res.error).toBeDefined();
    });
  });

  it('should identify and reject disposable temporary emails', () => {
    const disposableEmails = [
      'fakeuser@mailinator.com',
      'temp@tempmail.com',
      'burner@10minutemail.com',
      'spam@guerrillamail.com',
      'test@throwawaymail.com',
      'seller@yopmail.com',
      'trash@sharklasers.com',
      'disposable@dispostable.com'
    ];

    disposableEmails.forEach((email) => {
      expect(isDisposableEmail(email)).toBe(true);
      const res = validateEmailForSeller(email);
      expect(res.valid).toBe(false);
      expect(res.error).toContain('Temporary or disposable email addresses are not supported');
    });
  });

  it('should not mark legitimate domains as disposable', () => {
    expect(isDisposableEmail('user@gmail.com')).toBe(false);
    expect(isDisposableEmail('user@yahoo.com')).toBe(false);
    expect(isDisposableEmail('user@outlook.com')).toBe(false);
    expect(isDisposableEmail('user@proton.me')).toBe(false);
  });
});

describe('Seller Rate Limiting & Abuse Protection', () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  it('should allow initial verification email resend and enforce cooldown', () => {
    const testEmail = 'seller@example.com';
    const firstCheck = canResendVerification(testEmail);
    expect(firstCheck.allowed).toBe(true);

    recordResendVerification(testEmail);

    const secondCheck = canResendVerification(testEmail);
    expect(secondCheck.allowed).toBe(false);
    expect(secondCheck.waitSeconds).toBeGreaterThan(0);
    expect(secondCheck.message).toContain('Please wait');
  });

  it('should rate limit repeated signup attempts', () => {
    for (let i = 0; i < 5; i++) {
      expect(canAttemptSignup().allowed).toBe(true);
      recordSignupAttempt();
    }

    const lockedCheck = canAttemptSignup();
    expect(lockedCheck.allowed).toBe(false);
    expect(lockedCheck.message).toContain('Too many signup attempts');
  });

  it('should lock login after consecutive failed attempts and allow clearing', () => {
    const email = 'seller@test.com';

    for (let i = 0; i < 5; i++) {
      expect(canAttemptLogin(email).allowed).toBe(true);
      recordFailedLogin(email);
    }

    const lockoutCheck = canAttemptLogin(email);
    expect(lockoutCheck.allowed).toBe(false);
    expect(lockoutCheck.message).toContain('Too many failed login attempts');

    clearFailedLogin(email);
    expect(canAttemptLogin(email).allowed).toBe(true);
  });
});
