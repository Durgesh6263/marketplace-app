/**
 * Email validation utilities for seller registration and security.
 * Enforces strict email format validation and protects against
 * known disposable/temporary email services.
 */

// Comprehensive set of known temporary / throwaway / disposable email domains
const DISPOSABLE_EMAIL_DOMAINS = new Set([
  'mailinator.com',
  'tempmail.com',
  'temp-mail.org',
  '10minutemail.com',
  '10minutemail.net',
  'guerrillamail.com',
  'guerrillamail.net',
  'guerrillamail.org',
  'guerrillamailblock.com',
  'throwawaymail.com',
  'yopmail.com',
  'yopmail.fr',
  'yopmail.net',
  'sharklasers.com',
  'trashmail.com',
  'trashmail.net',
  'trashmail.me',
  'getairmail.com',
  'dispostable.com',
  'dropmail.me',
  'fakeinbox.com',
  'getnada.com',
  'nada.ltd',
  'mohmal.com',
  'mytrashmail.com',
  'burnermail.io',
  'crazymailing.com',
  'fakemailgenerator.com',
  'generator.email',
  'inboxkitten.com',
  'maildrop.cc',
  'mailnesia.com',
  'mintemail.com',
  'mytemp.email',
  'spambog.com',
  'spamgourmet.com',
  'tempr.email',
  'trashmail.org',
  'zillamail.com',
]);

/**
 * Standard RFC-5322 compliant regex for email format
 */
const EMAIL_REGEX = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;

/**
 * Checks if email has a valid format and structure.
 */
export function isValidEmailFormat(email: string): boolean {
  if (!email || typeof email !== 'string') return false;
  const trimmed = email.trim();
  if (trimmed.length < 5 || trimmed.length > 254) return false;
  if (!EMAIL_REGEX.test(trimmed)) return false;

  const parts = trimmed.split('@');
  if (parts.length !== 2) return false;

  const [, domain] = parts;
  const domainParts = domain.split('.');
  if (domainParts.length < 2) return false;

  // TLD must be at least 2 characters and only letters
  const tld = domainParts[domainParts.length - 1];
  if (!/^[a-zA-Z]{2,}$/.test(tld)) return false;

  // No empty domain parts (e.g. "a..b.com")
  if (domainParts.some((part) => part.length === 0)) return false;

  return true;
}

/**
 * Checks if the email domain belongs to a known disposable email provider.
 * Does NOT block Gmail, Outlook, Yahoo, Hotmail, iCloud, or legitimate custom domains.
 */
export function isDisposableEmail(email: string): boolean {
  if (!email || !email.includes('@')) return false;
  const domain = email.trim().toLowerCase().split('@')[1];
  if (!domain) return false;
  return DISPOSABLE_EMAIL_DOMAINS.has(domain);
}

export interface EmailValidationResult {
  valid: boolean;
  error?: string;
  normalizedEmail?: string;
}

/**
 * Full email validation for seller registration.
 */
export function validateEmailForSeller(email: string): EmailValidationResult {
  const trimmed = (email || '').trim().toLowerCase();

  if (!trimmed) {
    return { valid: false, error: 'Email address is required.' };
  }

  if (!isValidEmailFormat(trimmed)) {
    return { valid: false, error: 'Please enter a valid email address (e.g., yourname@domain.com).' };
  }

  if (isDisposableEmail(trimmed)) {
    return {
      valid: false,
      error: 'Temporary or disposable email addresses are not supported for seller accounts. Please use a permanent email address.',
    };
  }

  return { valid: true, normalizedEmail: trimmed };
}
