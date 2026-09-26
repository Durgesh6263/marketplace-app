/**
 * Client & session-based rate limiting utility to prevent automated
 * abuse of signup, verification resends, and login requests.
 */

interface RateLimitConfig {
  maxAttempts: number;
  windowMs: number; // in milliseconds
  cooldownMs?: number; // minimum wait between consecutive calls
}

const RESEND_CONFIG: RateLimitConfig = {
  maxAttempts: 5,
  windowMs: 60 * 60 * 1000, // 1 hour
  cooldownMs: 60 * 1000, // 60 seconds cooldown between resends
};

const SIGNUP_CONFIG: RateLimitConfig = {
  maxAttempts: 5,
  windowMs: 15 * 60 * 1000, // 15 minutes
};

const LOGIN_CONFIG: RateLimitConfig = {
  maxAttempts: 5,
  windowMs: 2 * 60 * 1000, // 2 minutes lockout
};

interface StoredAttempts {
  timestamps: number[];
  lastAction?: number;
}

function getStoredAttempts(key: string): StoredAttempts {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return { timestamps: [] };
    const parsed = JSON.parse(raw);
    return {
      timestamps: Array.isArray(parsed.timestamps) ? parsed.timestamps : [],
      lastAction: typeof parsed.lastAction === 'number' ? parsed.lastAction : undefined,
    };
  } catch {
    return { timestamps: [] };
  }
}

function saveStoredAttempts(key: string, data: StoredAttempts) {
  try {
    sessionStorage.setItem(key, JSON.stringify(data));
  } catch {
    // Ignore storage errors
  }
}

/**
 * Checks if a verification email can be resent for the given email address.
 */
export function canResendVerification(email: string): { allowed: boolean; waitSeconds?: number; message?: string } {
  const normalizedEmail = (email || '').trim().toLowerCase();
  const key = `rate_resend_${normalizedEmail}`;
  const now = Date.now();
  const data = getStoredAttempts(key);

  // 1. Check cooldown (60 seconds between resends)
  if (data.lastAction && RESEND_CONFIG.cooldownMs) {
    const elapsed = now - data.lastAction;
    if (elapsed < RESEND_CONFIG.cooldownMs) {
      const waitSeconds = Math.ceil((RESEND_CONFIG.cooldownMs - elapsed) / 1000);
      return {
        allowed: false,
        waitSeconds,
        message: `Please wait ${waitSeconds}s before requesting another verification email.`,
      };
    }
  }

  // 2. Check window count (max 5 per hour)
  const windowStart = now - RESEND_CONFIG.windowMs;
  const recentAttempts = data.timestamps.filter((ts) => ts > windowStart);

  if (recentAttempts.length >= RESEND_CONFIG.maxAttempts) {
    const oldest = recentAttempts[0];
    const waitSeconds = Math.ceil((oldest + RESEND_CONFIG.windowMs - now) / 1000);
    return {
      allowed: false,
      waitSeconds,
      message: `Too many verification requests. Please try again in ${Math.ceil(waitSeconds / 60)} minutes.`,
    };
  }

  return { allowed: true };
}

/**
 * Records that a verification email was requested.
 */
export function recordResendVerification(email: string) {
  const normalizedEmail = (email || '').trim().toLowerCase();
  const key = `rate_resend_${normalizedEmail}`;
  const now = Date.now();
  const data = getStoredAttempts(key);
  const windowStart = now - RESEND_CONFIG.windowMs;

  const validTimestamps = data.timestamps.filter((ts) => ts > windowStart);
  validTimestamps.push(now);

  saveStoredAttempts(key, {
    timestamps: validTimestamps,
    lastAction: now,
  });
}

/**
 * Checks if a new seller signup attempt is allowed.
 */
export function canAttemptSignup(): { allowed: boolean; waitSeconds?: number; message?: string } {
  const key = 'rate_signup';
  const now = Date.now();
  const data = getStoredAttempts(key);
  const windowStart = now - SIGNUP_CONFIG.windowMs;

  const recentAttempts = data.timestamps.filter((ts) => ts > windowStart);

  if (recentAttempts.length >= SIGNUP_CONFIG.maxAttempts) {
    const oldest = recentAttempts[0];
    const waitSeconds = Math.ceil((oldest + SIGNUP_CONFIG.windowMs - now) / 1000);
    return {
      allowed: false,
      waitSeconds,
      message: `Too many signup attempts. Please wait ${Math.ceil(waitSeconds / 60)} minutes before trying again.`,
    };
  }

  return { allowed: true };
}

/**
 * Records a seller signup attempt.
 */
export function recordSignupAttempt() {
  const key = 'rate_signup';
  const now = Date.now();
  const data = getStoredAttempts(key);
  const windowStart = now - SIGNUP_CONFIG.windowMs;

  const validTimestamps = data.timestamps.filter((ts) => ts > windowStart);
  validTimestamps.push(now);

  saveStoredAttempts(key, { timestamps: validTimestamps, lastAction: now });
}

/**
 * Checks if a login attempt is allowed for the email.
 */
export function canAttemptLogin(email: string): { allowed: boolean; waitSeconds?: number; message?: string } {
  const normalizedEmail = (email || '').trim().toLowerCase();
  const key = `rate_login_${normalizedEmail}`;
  const now = Date.now();
  const data = getStoredAttempts(key);
  const windowStart = now - LOGIN_CONFIG.windowMs;

  const recentAttempts = data.timestamps.filter((ts) => ts > windowStart);

  if (recentAttempts.length >= LOGIN_CONFIG.maxAttempts) {
    const oldest = recentAttempts[0];
    const waitSeconds = Math.ceil((oldest + LOGIN_CONFIG.windowMs - now) / 1000);
    return {
      allowed: false,
      waitSeconds,
      message: `Too many failed login attempts. Please wait ${waitSeconds}s before trying again.`,
    };
  }

  return { allowed: true };
}

export function recordFailedLogin(email: string) {
  const normalizedEmail = (email || '').trim().toLowerCase();
  const key = `rate_login_${normalizedEmail}`;
  const now = Date.now();
  const data = getStoredAttempts(key);
  const windowStart = now - LOGIN_CONFIG.windowMs;

  const validTimestamps = data.timestamps.filter((ts) => ts > windowStart);
  validTimestamps.push(now);

  saveStoredAttempts(key, { timestamps: validTimestamps, lastAction: now });
}

export function clearFailedLogin(email: string) {
  const normalizedEmail = (email || '').trim().toLowerCase();
  const key = `rate_login_${normalizedEmail}`;
  try {
    sessionStorage.removeItem(key);
  } catch {
    // Ignore error
  }
}
