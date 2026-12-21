import { deleteApp, getApps } from "firebase-admin/app";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { describe, it, expect, afterEach } from "vitest";

const ROOT = process.cwd();

function collectFiles(dir: string): string[] {
  const results: string[] = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFiles(full));
    } else {
      results.push(full);
    }
  }
  return results;
}

describe("Deployment & Server-Only Isolation Regression Tests", () => {
  const origEnv = {
    FIREBASE_PROJECT_ID: process.env.FIREBASE_PROJECT_ID,
    VITE_FIREBASE_PROJECT_ID: process.env.VITE_FIREBASE_PROJECT_ID,
    FIREBASE_CLIENT_EMAIL: process.env.FIREBASE_CLIENT_EMAIL,
    FIREBASE_PRIVATE_KEY: process.env.FIREBASE_PRIVATE_KEY,
    FIRESTORE_EMULATOR_HOST: process.env.FIRESTORE_EMULATOR_HOST,
    FIREBASE_AUTH_EMULATOR_HOST: process.env.FIREBASE_AUTH_EMULATOR_HOST,
  };

  afterEach(() => {
    for (const [k, v] of Object.entries(origEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  it("keeps firebase-admin helper outside public api/ directory", () => {
    expect(fs.existsSync(path.join(ROOT, "api", "firebase-admin.ts"))).toBe(false);
    expect(fs.existsSync(path.join(ROOT, "server", "firebase-admin.ts"))).toBe(true);

    const apiFiles = fs
      .readdirSync(path.join(ROOT, "api"))
      .filter((f) => /\.(ts|js|mjs|cjs)$/.test(f) && !f.startsWith("_"));

    expect(apiFiles.length).toBeGreaterThan(0);
    for (const file of apiFiles) {
      const content = fs.readFileSync(path.join(ROOT, "api", file), "utf8");
      expect(content, `${file} must have a default serverless handler export`).toMatch(/export\s+default\s+/);
      expect(content, `${file} must import shared helper via NodeNext .js specifier`).toContain(
        "../server/firebase-admin.js"
      );
    }
  });

  it("ensures frontend src/ never imports server-only modules or firebase-admin", () => {
    const srcFiles = collectFiles(path.join(ROOT, "src")).filter((f) => /\.(ts|tsx|js|jsx|mjs|cjs)$/.test(f));
    for (const file of srcFiles) {
      const content = fs.readFileSync(file, "utf8");
      const rel = path.relative(ROOT, file);
      expect(content, `${rel} must not reference server/firebase-admin`).not.toContain("server/firebase-admin");
      expect(content, `${rel} must not import firebase-admin`).not.toMatch(/from\s+['"]firebase-admin/);
      expect(content, `${rel} must not read server CHECKOUT_ENABLED`).not.toContain("process.env.CHECKOUT_ENABLED");
    }
  });

  it("ensures vercel.json SPA rewrite excludes /api and /api/* routes", () => {
    const vercelConfig = JSON.parse(fs.readFileSync(path.join(ROOT, "vercel.json"), "utf8"));
    const spaRewrite = vercelConfig.rewrites?.find((r: any) => r.destination === "/index.html");
    expect(spaRewrite).toBeTruthy();

    const pattern = new RegExp(`^${spaRewrite.source}$`);

    // SPA routes MUST match rewrite
    for (const spaPath of ["/", "/projects", "/project/abc", "/admin/login", "/seller/login", "/api-docs"]) {
      expect(pattern.test(spaPath), `Expected SPA path ${spaPath} to match rewrite`).toBe(true);
    }

    // API routes MUST NOT be swallowed by SPA rewrite
    for (const apiPath of ["/api", "/api/", "/api/createOrder", "/api/verifyPayment", "/api/firebase-admin", "/api/missing"]) {
      expect(pattern.test(apiPath), `Expected API path ${apiPath} NOT to match SPA rewrite`).toBe(false);
    }
  });

  it("verifies both server and frontend checkout flags strictly default to disabled", () => {
    const createOrderSrc = fs.readFileSync(path.join(ROOT, "api", "createOrder.ts"), "utf8");
    expect(createOrderSrc).toMatch(/process\.env\.CHECKOUT_ENABLED\?\.trim\(\)\.toLowerCase\(\)\s*===\s*'true'/);

    for (const rel of ["src/pages/ProjectDetail.tsx", "src/components/checkout/CheckoutDialog.tsx"]) {
      const content = fs.readFileSync(path.join(ROOT, rel), "utf8");
      expect(content, `${rel} must strictly require VITE_CHECKOUT_ENABLED === "true"`).toMatch(
        /import\.meta\.env\.VITE_CHECKOUT_ENABLED\?\.trim\(\)\.toLowerCase\(\)\s*===\s*"true"/
      );
    }
  });

  it("verifies server/firebase-admin.ts rejects missing/invalid credentials and normalizes wrapped PEM keys", async () => {
    const adminMod = await import("../../server/firebase-admin.js");
    const src = fs.readFileSync(path.join(ROOT, "server", "firebase-admin.ts"), "utf8");
    expect(src).not.toMatch(/-----BEGIN\s+PRIVATE\s+KEY-----/);
    expect(src).toContain("['-----BEGIN', 'PRIVATE KEY-----'].join(' ')");
    expect(src).toContain("['-----END', 'PRIVATE KEY-----'].join(' ')");

    expect(typeof adminMod.getAdminApp).toBe("function");
    expect(typeof adminMod.getAdminDb).toBe("function");
    expect(typeof adminMod.getAdminAuth).toBe("function");
    expect(typeof adminMod.isFirebaseAdminInitError).toBe("function");

    // Clean any pre-existing app so lazy initialization is exercised
    for (const app of getApps()) {
      await deleteApp(app);
    }

    // 1. Missing env vars -> sanitized ADMIN_MISSING_ENV error
    delete process.env.FIREBASE_PROJECT_ID;
    delete process.env.VITE_FIREBASE_PROJECT_ID;
    delete process.env.FIREBASE_CLIENT_EMAIL;
    delete process.env.FIREBASE_PRIVATE_KEY;

    let missingErr: any = null;
    try {
      adminMod.getAdminApp();
    } catch (e) {
      missingErr = e;
    }
    expect(adminMod.isFirebaseAdminInitError(missingErr)).toBe(true);
    expect(missingErr.code).toBe("ADMIN_MISSING_ENV");

    // 2. Malformed PEM -> sanitized ADMIN_INVALID_PRIVATE_KEY error
    process.env.FIREBASE_PROJECT_ID = "demo-guard-test";
    process.env.FIREBASE_CLIENT_EMAIL = "mock@example.invalid";
    process.env.FIREBASE_PRIVATE_KEY = '"not-a-valid-pem"';

    let badPemErr: any = null;
    try {
      adminMod.getAdminApp();
    } catch (e) {
      badPemErr = e;
    }
    expect(adminMod.isFirebaseAdminInitError(badPemErr)).toBe(true);
    expect(badPemErr.code).toBe("ADMIN_INVALID_PRIVATE_KEY");

    // 3. Synthetic RSA key with accidental wrapping quotes + double-escaped newlines -> initializes cleanly
    const { privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
    const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
    process.env.FIREBASE_PRIVATE_KEY = `"${pem.replace(/\n/g, "\\\\n")}"`;

    const app = adminMod.getAdminApp();
    expect(app).toBeTruthy();
    expect(adminMod.getAdminApp()).toBe(app); // singleton check
    expect(adminMod.getAdminDb()).toBeTruthy();
    expect(adminMod.getAdminAuth()).toBeTruthy();

    await deleteApp(app);
  });
});
