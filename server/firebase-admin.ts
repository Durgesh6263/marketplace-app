import { initializeApp, getApps, getApp, cert, type App } from 'firebase-admin/app';
import { getFirestore, FieldValue, type Firestore } from 'firebase-admin/firestore';
import { getAuth, type Auth } from 'firebase-admin/auth';

export class FirebaseAdminInitError extends Error {
  public readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'FirebaseAdminInitError';
    this.code = code;
  }
}

export function isFirebaseAdminInitError(error: unknown): error is FirebaseAdminInitError {
  return error instanceof FirebaseAdminInitError;
}

function stripWrappingQuotes(value: string): string {
  let result = value.trim();
  while (
    (result.startsWith('"') && result.endsWith('"') && result.length >= 2) ||
    (result.startsWith("'") && result.endsWith("'") && result.length >= 2)
  ) {
    result = result.slice(1, -1).trim();
  }
  return result;
}

function normalizePrivateKey(raw?: string): string {
  if (!raw) return '';
  let normalized = stripWrappingQuotes(raw);
  // Handle escaped newlines (single or double escaped from env UIs / JSON strings)
  normalized = normalized.replace(/\\\\n/g, '\n').replace(/\\n/g, '\n');
  // Normalize CRLF / CR line endings to LF
  normalized = normalized.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  return normalized;
}

const PEM_HEADER = ['-----BEGIN', 'PRIVATE KEY-----'].join(' ');
const PEM_FOOTER = ['-----END', 'PRIVATE KEY-----'].join(' ');

function getValidatedServiceAccount() {
  const projectId = stripWrappingQuotes(
    process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || ''
  );
  const clientEmail = stripWrappingQuotes(process.env.FIREBASE_CLIENT_EMAIL || '');
  const privateKey = normalizePrivateKey(process.env.FIREBASE_PRIVATE_KEY);

  const missing: string[] = [];
  if (!projectId) missing.push('FIREBASE_PROJECT_ID');
  if (!clientEmail) missing.push('FIREBASE_CLIENT_EMAIL');
  if (!privateKey) missing.push('FIREBASE_PRIVATE_KEY');

  if (missing.length > 0) {
    throw new FirebaseAdminInitError(
      'ADMIN_MISSING_ENV',
      `Firebase Admin configuration incomplete (missing: ${missing.join(', ')})`
    );
  }

  if (!privateKey.includes(PEM_HEADER) || !privateKey.includes(PEM_FOOTER)) {
    throw new FirebaseAdminInitError(
      'ADMIN_INVALID_PRIVATE_KEY',
      'Firebase Admin private key format is invalid'
    );
  }

  return { projectId, clientEmail, privateKey };
}

let cachedApp: App | null = null;
let cachedDb: Firestore | null = null;
let cachedAuth: Auth | null = null;

export function getAdminApp(): App {
  if (cachedApp) {
    return cachedApp;
  }

  if (getApps().length > 0) {
    cachedApp = getApp();
    return cachedApp;
  }

  const { projectId, clientEmail, privateKey } = getValidatedServiceAccount();

  try {
    cachedApp = initializeApp({
      credential: cert({
        projectId,
        clientEmail,
        privateKey,
      }),
    });
    return cachedApp;
  } catch (error: any) {
    const safeCode = typeof error?.code === 'string' ? error.code : 'ADMIN_INIT_FAILED';
    console.error('Firebase Admin initialization failed:', safeCode);
    throw new FirebaseAdminInitError(
      safeCode,
      'Firebase Admin SDK failed to initialize'
    );
  }
}

export function getAdminDb(): Firestore {
  if (cachedDb) {
    return cachedDb;
  }
  const app = getAdminApp();
  cachedDb = getFirestore(app);
  return cachedDb;
}

export function getAdminAuth(): Auth {
  if (cachedAuth) {
    return cachedAuth;
  }
  const app = getAdminApp();
  cachedAuth = getAuth(app);
  return cachedAuth;
}

export { FieldValue };
