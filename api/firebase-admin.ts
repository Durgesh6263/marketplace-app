import admin from 'firebase-admin';

// Initialize Firebase Admin if it hasn't been already
if (!admin || !admin.apps || !admin.apps.length) {
  try {
    const projectId = process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID;
    const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
    const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');

    if (projectId && clientEmail && privateKey) {
      admin.initializeApp({
        credential: admin.credential.cert({
          projectId,
          clientEmail,
          privateKey,
        }),
      });
    } else {
      console.warn('Firebase Admin credentials incomplete in environment.');
    }
  } catch (error: any) {
    console.error('Firebase admin initialization error:', error?.stack || error);
  }
}

export const db = admin.firestore();
