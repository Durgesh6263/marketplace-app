import crypto from "crypto";
import { beforeAll, afterAll, beforeEach, describe, it, expect, vi } from "vitest";
import { initializeApp, deleteApp, getApps } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getAuth } from "firebase-admin/auth";

const PROJECT_ID = "demo-lastminute-audit";
const MOCK_RZP_ID = "rzp_test_emulator_only";
const MOCK_RZP_SECRET = "mock_emulator_secret_only";

// Ensure strict Emulator isolation (zero production connections!)
process.env.GCLOUD_PROJECT = PROJECT_ID;
process.env.FIREBASE_PROJECT_ID = PROJECT_ID;
process.env.VITE_FIREBASE_PROJECT_ID = PROJECT_ID;
process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:8085";
process.env.FIREBASE_AUTH_EMULATOR_HOST = "127.0.0.1:9099";
process.env.RAZORPAY_KEY_ID = MOCK_RZP_ID;
process.env.RAZORPAY_KEY_SECRET = MOCK_RZP_SECRET;
delete process.env.CHECKOUT_ENABLED;

// Pre-initialize default Admin app bound strictly to demo emulator project
const adminApp = initializeApp({ projectId: PROJECT_ID });
const db = getFirestore(adminApp);
const auth = getAuth(adminApp);

const sign = (orderId: string, paymentId: string) =>
  crypto.createHmac("sha256", MOCK_RZP_SECRET).update(`${orderId}|${paymentId}`).digest("hex");

function makeRes() {
  const res: any = { statusCode: 200, body: null };
  res.status = (code: number) => {
    res.statusCode = code;
    return res;
  };
  res.json = (data: any) => {
    res.body = data;
    return res;
  };
  return res;
}

async function createEmulatorIdToken(uid: string): Promise<string> {
  const customToken = await auth.createCustomToken(uid);
  const res = await fetch(
    `http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=demo-api-key`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: customToken, returnSecureToken: true }),
    }
  );
  const json: any = await res.json();
  if (!json.idToken) throw new Error("Failed to mint emulator ID token");
  return json.idToken;
}

async function clearCollection(name: string) {
  const snap = await db.collection(name).get();
  const batch = db.batch();
  snap.docs.forEach((d) => batch.delete(d.ref));
  await batch.commit();
}

let createOrderHandler: any;
let verifyPaymentHandler: any;
const originalFetch = globalThis.fetch;

beforeAll(async () => {
  createOrderHandler = (await import("../../api/createOrder.js")).default;
  verifyPaymentHandler = (await import("../../api/verifyPayment.js")).default;

  // Create synthetic Auth Emulator users
  for (const uid of ["buyer_a", "buyer_b"]) {
    try {
      await auth.createUser({ uid, email: `${uid}@example.test`, emailVerified: true });
    } catch {
      // Already exists
    }
  }
});

afterAll(async () => {
  globalThis.fetch = originalFetch;
  for (const app of getApps()) {
    await deleteApp(app);
  }
});

beforeEach(async () => {
  globalThis.fetch = originalFetch;
  delete process.env.CHECKOUT_ENABLED;
  for (const c of ["orders", "projects", "project_secrets", "payment_ledger", "seller_notifications"]) {
    await clearCollection(c);
  }

  await db.collection("projects").doc("proj_ok").set({
    title: "Demo Marketplace App",
    price: 1000,
    status: "Approved",
    is_published: true,
    seller_id: "seller_1",
    total_sales: 5,
    download_url: "https://legacy.invalid/public-old",
  });
  await db.collection("project_secrets").doc("proj_ok").set({
    download_url: "https://private.invalid/secret-migrated",
  });
  await db.collection("projects").doc("proj_unpub").set({
    title: "Approved No Publish Flag",
    price: 1000,
    status: "Approved",
    seller_id: "seller_1",
    total_sales: 0,
  });
  await db.collection("projects").doc("proj_draft").set({
    title: "Draft Project",
    price: 500,
    status: "Draft",
    is_published: false,
    seller_id: "seller_1",
    total_sales: 0,
  });
});

function mockRazorpayPaymentFetch(paymentMap: Record<string, any>) {
  globalThis.fetch = vi.fn(async (url: any, init?: any) => {
    const u = String(url);
    if (u.startsWith("https://api.razorpay.com/v1/payments/")) {
      const id = decodeURIComponent(u.split("/").pop() || "");
      const item = paymentMap[id];
      if (!item) {
        return new Response(JSON.stringify({ error: { description: "Not found" } }), { status: 404 });
      }
      return new Response(JSON.stringify(item), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return originalFetch(url, init);
  }) as any;
}

describe("Payment API Security Tests (Isolated Auth + Firestore Emulators, Mocked Razorpay)", () => {
  it("keeps checkout disabled by default (503 CHECKOUT_DISABLED)", async () => {
    const res = makeRes();
    await createOrderHandler({ method: "POST", body: { project_id: "proj_ok", buyer_email: "a@example.test" } }, res);
    expect(res.statusCode).toBe(503);
    expect(res.body.code).toBe("CHECKOUT_DISABLED");
  });

  it("createOrder rejects missing/false is_published and Draft projects when enabled", async () => {
    process.env.CHECKOUT_ENABLED = "true";
    for (const pid of ["proj_unpub", "proj_draft"]) {
      const res = makeRes();
      await createOrderHandler({ method: "POST", body: { project_id: pid, buyer_email: "a@example.test" } }, res);
      expect(res.statusCode).toBe(400);
    }
  });

  it("verifyPayment enforces authenticated buyer_uid ownership (401/403/200)", async () => {
    await db.collection("orders").doc("ord_auth").set({
      project_id: "proj_ok",
      buyer_uid: "buyer_a",
      seller_id: "seller_1",
      amount: 1000,
      expected_amount_paise: 100000,
      currency: "INR",
      status: "pending",
      razorpay_order_id: "rzp_ord_auth",
    });
    mockRazorpayPaymentFetch({
      pay_auth: { id: "pay_auth", order_id: "rzp_ord_auth", amount: 100000, currency: "INR", status: "captured" },
    });
    const body = {
      razorpay_order_id: "rzp_ord_auth",
      razorpay_payment_id: "pay_auth",
      razorpay_signature: sign("rzp_ord_auth", "pay_auth"),
      order_id: "ord_auth",
    };

    // Missing token -> 401
    const rNoAuth = makeRes();
    await verifyPaymentHandler({ method: "POST", headers: {}, body }, rNoAuth);
    expect(rNoAuth.statusCode).toBe(401);

    // Wrong user token -> 403
    const tokenB = await createEmulatorIdToken("buyer_b");
    const rWrong = makeRes();
    await verifyPaymentHandler({ method: "POST", headers: { authorization: `Bearer ${tokenB}` }, body }, rWrong);
    expect(rWrong.statusCode).toBe(403);

    // Legitimate owner token -> 200 (even while CHECKOUT_ENABLED is disabled!)
    const tokenA = await createEmulatorIdToken("buyer_a");
    const rOk = makeRes();
    await verifyPaymentHandler({ method: "POST", headers: { authorization: `Bearer ${tokenA}` }, body }, rOk);
    expect(rOk.statusCode).toBe(200);
    expect(rOk.body.data.download_url).toBe("https://private.invalid/secret-migrated");
  });

  it("verifyPayment blocks uncaptured, amount-mismatch, currency-mismatch, and order-mismatch payments", async () => {
    await db.collection("orders").doc("ord_chk").set({
      project_id: "proj_ok",
      seller_id: "seller_1",
      amount: 1000,
      expected_amount_paise: 100000,
      currency: "INR",
      status: "pending",
      razorpay_order_id: "rzp_ord_chk",
    });

    const cases = [
      { id: "pay_uncap", order_id: "rzp_ord_chk", amount: 100000, currency: "INR", status: "authorized" },
      { id: "pay_amt", order_id: "rzp_ord_chk", amount: 100, currency: "INR", status: "captured" },
      { id: "pay_cur", order_id: "rzp_ord_chk", amount: 100000, currency: "USD", status: "captured" },
      { id: "pay_ord", order_id: "rzp_other_ord", amount: 100000, currency: "INR", status: "captured" },
    ];
    mockRazorpayPaymentFetch(Object.fromEntries(cases.map((c) => [c.id, c])));

    for (const c of cases) {
      const r = makeRes();
      await verifyPaymentHandler(
        {
          method: "POST",
          headers: {},
          body: {
            razorpay_order_id: "rzp_ord_chk",
            razorpay_payment_id: c.id,
            razorpay_signature: sign("rzp_ord_chk", c.id),
            order_id: "ord_chk",
          },
        },
        r
      );
      expect(r.statusCode).toBe(400);
    }
  });

  it("verifyPayment handles concurrent verification safely (increments sales ONCE, 1 notification)", async () => {
    await db.collection("orders").doc("ord_race").set({
      project_id: "proj_ok",
      seller_id: "seller_1",
      amount: 1000,
      expected_amount_paise: 100000,
      currency: "INR",
      status: "pending",
      razorpay_order_id: "rzp_ord_race",
    });
    mockRazorpayPaymentFetch({
      pay_race: { id: "pay_race", order_id: "rzp_ord_race", amount: 100000, currency: "INR", status: "captured" },
    });
    const req = {
      method: "POST",
      headers: {},
      body: {
        razorpay_order_id: "rzp_ord_race",
        razorpay_payment_id: "pay_race",
        razorpay_signature: sign("rzp_ord_race", "pay_race"),
        order_id: "ord_race",
      },
    };

    const [r1, r2, r3] = await Promise.all([
      verifyPaymentHandler(req, makeRes()),
      verifyPaymentHandler(req, makeRes()),
      verifyPaymentHandler(req, makeRes()),
    ]);

    expect([r1.statusCode, r2.statusCode, r3.statusCode]).toEqual([200, 200, 200]);

    const projSnap = await db.collection("projects").doc("proj_ok").get();
    expect(projSnap.data()?.total_sales).toBe(6);

    const notifs = await db.collection("seller_notifications").get();
    expect(notifs.size).toBe(1);

    const ledger = await db.collection("payment_ledger").doc("pay_race").get();
    expect(ledger.exists).toBe(true);
    expect(ledger.data()?.order_id).toBe("ord_race");
  });

  it("verifyPayment blocks reusing the same payment_id on a second order (409)", async () => {
    await db.collection("orders").doc("ord_first").set({
      project_id: "proj_ok",
      seller_id: "seller_1",
      amount: 1000,
      expected_amount_paise: 100000,
      currency: "INR",
      status: "pending",
      razorpay_order_id: "rzp_shared_ord",
    });
    await db.collection("orders").doc("ord_second").set({
      project_id: "proj_ok",
      seller_id: "seller_1",
      amount: 1000,
      expected_amount_paise: 100000,
      currency: "INR",
      status: "pending",
      razorpay_order_id: "rzp_shared_ord",
    });
    mockRazorpayPaymentFetch({
      pay_reuse: { id: "pay_reuse", order_id: "rzp_shared_ord", amount: 100000, currency: "INR", status: "captured" },
    });

    const r1 = makeRes();
    await verifyPaymentHandler(
      {
        method: "POST",
        headers: {},
        body: {
          razorpay_order_id: "rzp_shared_ord",
          razorpay_payment_id: "pay_reuse",
          razorpay_signature: sign("rzp_shared_ord", "pay_reuse"),
          order_id: "ord_first",
        },
      },
      r1
    );
    expect(r1.statusCode).toBe(200);

    const r2 = makeRes();
    await verifyPaymentHandler(
      {
        method: "POST",
        headers: {},
        body: {
          razorpay_order_id: "rzp_shared_ord",
          razorpay_payment_id: "pay_reuse",
          razorpay_signature: sign("rzp_shared_ord", "pay_reuse"),
          order_id: "ord_second",
        },
      },
      r2
    );
    expect(r2.statusCode).toBe(409);

    const projSnap = await db.collection("projects").doc("proj_ok").get();
    expect(projSnap.data()?.total_sales).toBe(6);
  });

  it("verifyPayment allows guest checkout pending order verification while CHECKOUT_ENABLED is disabled", async () => {
    await db.collection("orders").doc("ord_guest").set({
      project_id: "proj_ok",
      seller_id: "seller_1",
      amount: 1000,
      expected_amount_paise: 100000,
      currency: "INR",
      status: "pending",
      razorpay_order_id: "rzp_ord_guest",
    });
    mockRazorpayPaymentFetch({
      pay_guest: { id: "pay_guest", order_id: "rzp_ord_guest", amount: 100000, currency: "INR", status: "captured" },
    });
    const r = makeRes();
    await verifyPaymentHandler(
      {
        method: "POST",
        headers: {},
        body: {
          razorpay_order_id: "rzp_ord_guest",
          razorpay_payment_id: "pay_guest",
          razorpay_signature: sign("rzp_ord_guest", "pay_guest"),
          order_id: "ord_guest",
        },
      },
      r
    );
    expect(r.statusCode).toBe(200);
    expect(r.body.data.download_url).toBe("https://private.invalid/secret-migrated");
  });
});
