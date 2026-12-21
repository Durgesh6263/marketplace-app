import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  addDoc,
  collection,
  query,
  where,
  getDocs,
  serverTimestamp,
} from "firebase/firestore";
import fs from "fs";
import path from "path";
import { beforeAll, afterAll, beforeEach, describe, it, expect } from "vitest";

const PROJECT_ID = "demo-lastminute-audit";
const SUPER_ADMIN_EMAIL = "durgeshjatale@gmail.com";

let testEnv: RulesTestEnvironment;

function ctxFor(role:
  | "anon"
  | "customer"
  | "unverified_seller"
  | "verified_seller"
  | "other_seller"
  | "suspended"
  | "sub_admin_edit"
  | "sub_admin_approve"
  | "sub_admin_orders"
  | "sub_admin_suspended"
  | "super_admin"
  | "super_admin_unverified_email"
) {
  switch (role) {
    case "anon":
      return testEnv.unauthenticatedContext();
    case "customer":
      return testEnv.authenticatedContext("customer_1", {
        email: "customer@example.test",
        email_verified: true,
      });
    case "unverified_seller":
      return testEnv.authenticatedContext("seller_unverified", {
        email: "unverified@example.test",
        email_verified: false,
      });
    case "verified_seller":
      return testEnv.authenticatedContext("seller_1", {
        email: "seller1@example.test",
        email_verified: true,
      });
    case "other_seller":
      return testEnv.authenticatedContext("seller_2", {
        email: "seller2@example.test",
        email_verified: true,
      });
    case "suspended":
      return testEnv.authenticatedContext("user_suspended", {
        email: "suspended@example.test",
        email_verified: true,
      });
    case "sub_admin_edit":
      return testEnv.authenticatedContext("sub_edit", {
        email: "subedit@example.test",
        email_verified: true,
      });
    case "sub_admin_approve":
      return testEnv.authenticatedContext("sub_approve", {
        email: "subapprove@example.test",
        email_verified: true,
      });
    case "sub_admin_orders":
      return testEnv.authenticatedContext("sub_orders", {
        email: "suborders@example.test",
        email_verified: true,
      });
    case "sub_admin_suspended":
      return testEnv.authenticatedContext("sub_suspended", {
        email: "subsuspended@example.test",
        email_verified: true,
      });
    case "super_admin":
      return testEnv.authenticatedContext("super_1", {
        email: SUPER_ADMIN_EMAIL,
        email_verified: true,
      });
    case "super_admin_unverified_email":
      return testEnv.authenticatedContext("super_unverified", {
        email: SUPER_ADMIN_EMAIL,
        email_verified: false,
      });
  }
}

beforeAll(async () => {
  const rules = fs.readFileSync(path.resolve(process.cwd(), "firestore.rules"), "utf8");
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules,
      host: "127.0.0.1",
      port: 8085,
    },
  });
});

afterAll(async () => {
  await testEnv?.cleanup();
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();

    // Seed synthetic user_roles for all 7 identity categories
    await setDoc(doc(db, "user_roles", "customer_1"), {
      role: "user",
      email: "customer@example.test",
      phone: "+910000000001",
      status: "Active",
      emailVerified: true,
    });
    await setDoc(doc(db, "user_roles", "seller_unverified"), {
      role: "seller",
      email: "unverified@example.test",
      status: "UNVERIFIED",
      emailVerified: false,
    });
    await setDoc(doc(db, "user_roles", "seller_1"), {
      role: "seller",
      email: "seller1@example.test",
      status: "ACTIVE",
      emailVerified: true,
    });
    await setDoc(doc(db, "user_roles", "seller_2"), {
      role: "seller",
      email: "seller2@example.test",
      status: "ACTIVE",
      emailVerified: true,
    });
    await setDoc(doc(db, "user_roles", "user_suspended"), {
      role: "seller",
      email: "suspended@example.test",
      status: "Suspended",
      emailVerified: true,
    });
    await setDoc(doc(db, "user_roles", "sub_edit"), {
      role: "sub_admin",
      email: "subedit@example.test",
      status: "Active",
      emailVerified: true,
      permissions: ["projects.view", "projects.edit", "projects.create"],
    });
    await setDoc(doc(db, "user_roles", "sub_approve"), {
      role: "sub_admin",
      email: "subapprove@example.test",
      status: "Active",
      emailVerified: true,
      permissions: ["projects.view", "projects.approve"],
    });
    await setDoc(doc(db, "user_roles", "sub_orders"), {
      role: "sub_admin",
      email: "suborders@example.test",
      status: "Active",
      emailVerified: true,
      permissions: ["orders.view", "sellers.view", "content.contact_submissions"],
    });
    await setDoc(doc(db, "user_roles", "sub_suspended"), {
      role: "sub_admin",
      email: "subsuspended@example.test",
      status: "Suspended",
      emailVerified: true,
      permissions: ["orders.view", "projects.approve", "users.edit"],
    });
    await setDoc(doc(db, "user_roles", "super_1"), {
      role: "super_admin",
      is_super_admin: true,
      email: SUPER_ADMIN_EMAIL,
      status: "Active",
      emailVerified: true,
    });

    // Seed synthetic projects
    await setDoc(doc(db, "projects", "proj_approved_pub"), {
      title: "Approved Published Project",
      price: 1000,
      status: "Approved",
      is_published: true,
      seller_id: "seller_1",
      total_sales: 5,
      rating: 4.5,
      total_ratings: 10,
      download_url: "https://synthetic.invalid/legacy-exposed-download",
    });
    await setDoc(doc(db, "projects", "proj_approved_unpub"), {
      title: "Approved Unpublished Project",
      price: 1000,
      status: "Approved",
      is_published: false,
      seller_id: "seller_1",
      total_sales: 0,
      rating: 0,
      total_ratings: 0,
    });
    await setDoc(doc(db, "projects", "proj_draft_s1"), {
      title: "Seller 1 Draft",
      price: 500,
      status: "Draft",
      is_published: false,
      seller_id: "seller_1",
      total_sales: 0,
      rating: 0,
      total_ratings: 0,
    });

    // Seed server-only secrets & ledger
    await setDoc(doc(db, "project_secrets", "proj_approved_pub"), {
      download_url: "https://synthetic.invalid/private-secret-link",
    });
    await setDoc(doc(db, "payment_ledger", "pay_synth_1"), {
      order_id: "order_1",
      amount_paise: 100000,
      currency: "INR",
    });

    // Seed orders
    await setDoc(doc(db, "orders", "order_1"), {
      project_id: "proj_approved_pub",
      seller_id: "seller_1",
      buyer_uid: "customer_1",
      buyer_email: "customer@example.test",
      amount: 1000,
      status: "paid",
      razorpay_order_id: "rzp_ord_1",
      razorpay_payment_id: "pay_synth_1",
    });
    await setDoc(doc(db, "orders", "order_s2"), {
      project_id: "proj_other",
      seller_id: "seller_2",
      buyer_uid: "other_customer",
      amount: 2000,
      status: "paid",
      razorpay_order_id: "rzp_ord_2",
      razorpay_payment_id: "pay_synth_2",
    });
  });
});

describe("1. Anonymous Role Security", () => {
  it("denies reading user_roles (PII protection)", async () => {
    const db = ctxFor("anon").firestore();
    await assertFails(getDoc(doc(db, "user_roles", "customer_1")));
    await assertFails(getDocs(collection(db, "user_roles")));
  });

  it("denies reading orders, seller_requests, contact_submissions, audit_logs", async () => {
    const db = ctxFor("anon").firestore();
    await assertFails(getDocs(collection(db, "orders")));
    await assertFails(getDocs(collection(db, "seller_requests")));
    await assertFails(getDocs(collection(db, "contact_submissions")));
    await assertFails(getDocs(collection(db, "admin_audit_logs")));
  });

  it("denies creating/updating/deleting orders", async () => {
    const db = ctxFor("anon").firestore();
    await assertFails(
      setDoc(doc(db, "orders", "forged_order"), { status: "paid", amount: 1 })
    );
    await assertFails(updateDoc(doc(db, "orders", "order_1"), { status: "refunded" }));
    await assertFails(deleteDoc(doc(db, "orders", "order_1")));
  });

  it("allows frontend public query with BOTH Approved and is_published == true", async () => {
    const db = ctxFor("anon").firestore();
    const q = query(
      collection(db, "projects"),
      where("status", "==", "Approved"),
      where("is_published", "==", true)
    );
    const snap = await assertSucceeds(getDocs(q));
    expect(snap.size).toBe(1);
    expect(snap.docs[0].id).toBe("proj_approved_pub");
  });

  it("denies legacy public query missing is_published == true", async () => {
    const db = ctxFor("anon").firestore();
    const q = query(collection(db, "projects"), where("status", "==", "Approved"));
    await assertFails(getDocs(q));
  });

  it("denies reading Draft or Approved-unpublished projects", async () => {
    const db = ctxFor("anon").firestore();
    await assertFails(getDoc(doc(db, "projects", "proj_approved_unpub")));
    await assertFails(getDoc(doc(db, "projects", "proj_draft_s1")));
  });

  it("REGRESSION NOTE: public projects document STILL exposes legacy download_url until migration", async () => {
    const db = ctxFor("anon").firestore();
    const snap = await assertSucceeds(getDoc(doc(db, "projects", "proj_approved_pub")));
    // Explicitly documents known unresolved vulnerability pending project_secrets migration
    expect(Boolean(snap.data()?.download_url)).toBe(true);
  });

  it("validates project_ratings bounds (1..5)", async () => {
    const db = ctxFor("anon").firestore();
    await assertSucceeds(
      setDoc(doc(db, "project_ratings", "r_ok"), {
        project_id: "proj_approved_pub",
        session_id: "sess_1",
        rating: 5,
      })
    );
    await assertFails(
      setDoc(doc(db, "project_ratings", "r_bad"), {
        project_id: "proj_approved_pub",
        session_id: "sess_2",
        rating: 99,
      })
    );
  });
});

describe("2. Customer Role & Signup/Onboarding Security", () => {
  it("allows reading own user_roles and own order, denies cross-user reads", async () => {
    const db = ctxFor("customer").firestore();
    await assertSucceeds(getDoc(doc(db, "user_roles", "customer_1")));
    await assertFails(getDoc(doc(db, "user_roles", "seller_1")));
    await assertSucceeds(getDoc(doc(db, "orders", "order_1")));
    await assertFails(getDoc(doc(db, "orders", "order_s2")));
  });

  it("denies self-escalation of role, permissions, or is_super_admin", async () => {
    const db = ctxFor("customer").firestore();
    await assertFails(updateDoc(doc(db, "user_roles", "customer_1"), { role: "admin" }));
    await assertFails(updateDoc(doc(db, "user_roles", "customer_1"), { role: "super_admin" }));
    await assertFails(updateDoc(doc(db, "user_roles", "customer_1"), { is_super_admin: true }));
    await assertFails(updateDoc(doc(db, "user_roles", "customer_1"), { permissions: ["orders.view"] }));
  });

  it("blocks unauthorized privileged role creation on signup", async () => {
    const newCtx = testEnv.authenticatedContext("new_signup", {
      email: "newbie@example.test",
      email_verified: false,
    });
    const db = newCtx.firestore();

    // Seller signup creating own standard seller profile (valid)
    await assertSucceeds(
      setDoc(doc(db, "user_roles", "new_signup"), {
        role: "seller",
        email: "newbie@example.test",
        status: "UNVERIFIED",
        emailVerified: false,
      })
    );

    // Forged admin/super_admin/sub_admin/permissions on signup (blocked!)
    await testEnv.clearFirestore();
    await assertFails(
      setDoc(doc(db, "user_roles", "new_signup"), {
        role: "admin",
        email: "newbie@example.test",
        status: "Active",
      })
    );
    await assertFails(
      setDoc(doc(db, "user_roles", "new_signup"), {
        role: "sub_admin",
        email: "newbie@example.test",
        status: "Active",
      })
    );
    await assertFails(
      setDoc(doc(db, "user_roles", "new_signup"), {
        role: "user",
        email: "newbie@example.test",
        permissions: ["orders.view"],
      })
    );
    await assertFails(
      setDoc(doc(db, "user_roles", "new_signup"), {
        role: "user",
        email: "spoofed@example.test",
      })
    );
  });

  it("denies customer creating projects or modifying orders", async () => {
    const db = ctxFor("customer").firestore();
    await assertFails(
      setDoc(doc(db, "projects", "cust_proj"), {
        title: "Unauthorized",
        price: 100,
        seller_id: "customer_1",
        status: "Draft",
        is_published: false,
      })
    );
    await assertFails(updateDoc(doc(db, "orders", "order_1"), { status: "refunded" }));
  });
});

describe("3. Unverified Seller Security", () => {
  it("blocks email verification bypass (UNVERIFIED -> ACTIVE without verified token)", async () => {
    const db = ctxFor("unverified_seller").firestore();
    await assertFails(
      updateDoc(doc(db, "user_roles", "seller_unverified"), {
        status: "ACTIVE",
        emailVerified: true,
        updated_at: "2026-12-20T00:00:00Z",
      })
    );
  });

  it("blocks unverified seller from creating projects", async () => {
    const db = ctxFor("unverified_seller").firestore();
    await assertFails(
      setDoc(doc(db, "projects", "unver_proj"), {
        title: "Unverified Submission",
        price: 500,
        seller_id: "seller_unverified",
        status: "Draft",
        is_published: false,
        total_sales: 0,
        rating: 0,
        total_ratings: 0,
      })
    );
  });
});

describe("4. Verified Seller Security", () => {
  it("allows valid Draft/Submitted project create with zeroed stats", async () => {
    const db = ctxFor("verified_seller").firestore();
    await assertSucceeds(
      setDoc(doc(db, "projects", "valid_draft"), {
        title: "Valid Project",
        price: 999,
        seller_id: "seller_1",
        status: "Submitted",
        is_published: false,
        total_sales: 0,
        rating: 0,
        total_ratings: 0,
      })
    );
  });

  it("blocks seller self-approval, publishing, zero price, forged ownership, forged sales", async () => {
    const db = ctxFor("verified_seller").firestore();
    await assertFails(
      setDoc(doc(db, "projects", "bad_approve"), {
        title: "Bad",
        price: 500,
        seller_id: "seller_1",
        status: "Approved",
        is_published: true,
        total_sales: 0,
        rating: 0,
        total_ratings: 0,
      })
    );
    await assertFails(
      setDoc(doc(db, "projects", "bad_sales"), {
        title: "Bad Sales",
        price: 500,
        seller_id: "seller_1",
        status: "Draft",
        is_published: false,
        total_sales: 999,
        rating: 5,
        total_ratings: 100,
      })
    );
    await assertFails(updateDoc(doc(db, "projects", "proj_draft_s1"), { status: "Approved" }));
    await assertFails(updateDoc(doc(db, "projects", "proj_draft_s1"), { is_published: true }));
    await assertFails(updateDoc(doc(db, "projects", "proj_draft_s1"), { price: 0 }));
    await assertFails(updateDoc(doc(db, "projects", "proj_draft_s1"), { seller_id: "seller_2" }));
    await assertFails(updateDoc(doc(db, "projects", "proj_draft_s1"), { total_sales: 100 }));
  });

  it("blocks seller modifying own Approved project (price/ownership/status)", async () => {
    const db = ctxFor("verified_seller").firestore();
    await assertFails(updateDoc(doc(db, "projects", "proj_approved_pub"), { price: 1 }));
    await assertFails(updateDoc(doc(db, "projects", "proj_approved_pub"), { seller_id: "seller_2" }));
    await assertFails(updateDoc(doc(db, "projects", "proj_approved_pub"), { status: "Draft" }));
  });

  it("enforces seller order query isolation (RealtimeProvider compatibility)", async () => {
    const db = ctxFor("verified_seller").firestore();
    // Filtered own orders succeeds
    const ownQ = query(collection(db, "orders"), where("seller_id", "==", "seller_1"));
    const ownSnap = await assertSucceeds(getDocs(ownQ));
    expect(ownSnap.size).toBe(1);
    // Unfiltered all-orders query fails
    await assertFails(getDocs(collection(db, "orders")));
    // Cross-seller order read fails
    await assertFails(getDoc(doc(db, "orders", "order_s2")));
  });
});

describe("5. Suspended Account Security", () => {
  it("blocks suspended seller from creating projects or self-reactivating", async () => {
    const db = ctxFor("suspended").firestore();
    await assertFails(
      updateDoc(doc(db, "user_roles", "user_suspended"), { status: "ACTIVE" })
    );
    await assertFails(
      setDoc(doc(db, "projects", "susp_proj"), {
        title: "Blocked",
        price: 500,
        seller_id: "user_suspended",
        status: "Draft",
        is_published: false,
        total_sales: 0,
        rating: 0,
        total_ratings: 0,
      })
    );
  });

  it("blocks suspended sub-admin from accessing privileged collections", async () => {
    const db = ctxFor("sub_admin_suspended").firestore();
    await assertFails(getDocs(collection(db, "orders")));
    await assertFails(updateDoc(doc(db, "projects", "proj_draft_s1"), { status: "Approved" }));
    await assertFails(getDoc(doc(db, "user_roles", "customer_1")));
  });
});

describe("6. Sub Admin Permission Boundaries & Overlapping Rules", () => {
  it("projects.edit sub-admin can edit Draft description but CANNOT approve, publish, reject, or alter Approved price/ownership", async () => {
    const db = ctxFor("sub_admin_edit").firestore();
    await assertSucceeds(updateDoc(doc(db, "projects", "proj_draft_s1"), { title: "Edited Title" }));
    await assertFails(updateDoc(doc(db, "projects", "proj_draft_s1"), { status: "Approved" }));
    await assertFails(updateDoc(doc(db, "projects", "proj_draft_s1"), { is_published: true }));
    await assertFails(updateDoc(doc(db, "projects", "proj_draft_s1"), { status: "Rejected" }));
    await assertFails(updateDoc(doc(db, "projects", "proj_approved_pub"), { price: 1 }));
    await assertFails(updateDoc(doc(db, "projects", "proj_approved_pub"), { seller_id: "seller_2" }));
  });

  it("projects.create without projects.approve cannot create Approved/published project", async () => {
    const db = ctxFor("sub_admin_edit").firestore();
    await assertFails(
      setDoc(doc(db, "projects", "sub_direct_pub"), {
        title: "Bypass",
        price: 500,
        seller_id: "sub_edit",
        status: "Approved",
        is_published: true,
      })
    );
  });

  it("projects.approve sub-admin can approve Draft project, cannot change Approved price or create audit log for another admin", async () => {
    const db = ctxFor("sub_admin_approve").firestore();
    await assertSucceeds(
      updateDoc(doc(db, "projects", "proj_draft_s1"), { status: "Approved", is_published: true })
    );
    await assertFails(updateDoc(doc(db, "projects", "proj_approved_pub"), { price: 10 }));
    await assertFails(
      addDoc(collection(db, "admin_audit_logs"), {
        admin_id: "super_1",
        action: "forged",
        timestamp: serverTimestamp(),
      })
    );
  });

  it("orders.view sub-admin can read orders, seller_requests, contact_submissions, cannot modify orders or super_admin", async () => {
    const db = ctxFor("sub_admin_orders").firestore();
    await assertSucceeds(getDocs(collection(db, "orders")));
    await assertSucceeds(getDocs(collection(db, "seller_requests")));
    await assertSucceeds(getDocs(collection(db, "contact_submissions")));
    await assertFails(updateDoc(doc(db, "orders", "order_1"), { status: "refunded" }));
    await assertFails(updateDoc(doc(db, "user_roles", "super_1"), { status: "Suspended" }));
    await assertFails(deleteDoc(doc(db, "user_roles", "super_1")));
    await assertFails(updateDoc(doc(db, "user_roles", "sub_edit"), { permissions: ["orders.view"] }));
  });
});

describe("7. Super Admin & Server-Only Collections Security", () => {
  it("blocks UNVERIFIED email from claiming hardcoded Super Admin fallback", async () => {
    const db = ctxFor("super_admin_unverified_email").firestore();
    await assertFails(getDocs(collection(db, "orders")));
    await assertFails(getDoc(doc(db, "user_roles", "customer_1")));
  });

  it("allows verified Super Admin to manage roles, sub_admins, and Approved project prices", async () => {
    const db = ctxFor("super_admin").firestore();
    await assertSucceeds(getDoc(doc(db, "user_roles", "customer_1")));
    await assertSucceeds(
      setDoc(doc(db, "user_roles", "new_sub"), {
        role: "sub_admin",
        email: "newsub@example.test",
        status: "Active",
        permissions: ["projects.view"],
      })
    );
    await assertSucceeds(updateDoc(doc(db, "projects", "proj_approved_pub"), { price: 1500 }));
  });

  it("blocks Super Admin client SDK from creating/deleting super_admin or writing orders", async () => {
    const db = ctxFor("super_admin").firestore();
    await assertFails(
      setDoc(doc(db, "user_roles", "extra_super"), {
        role: "super_admin",
        is_super_admin: true,
        email: "extra@example.test",
      })
    );
    await assertFails(deleteDoc(doc(db, "user_roles", "super_1")));
    await assertFails(updateDoc(doc(db, "orders", "order_1"), { status: "paid" }));
  });

  it("STRICT DENY-ALL: project_secrets and payment_ledger blocked even for Super Admin", async () => {
    for (const role of ["anon", "customer", "verified_seller", "sub_admin_orders", "super_admin"] as const) {
      const db = ctxFor(role).firestore();
      await assertFails(getDoc(doc(db, "project_secrets", "proj_approved_pub")));
      await assertFails(setDoc(doc(db, "project_secrets", "proj_approved_pub"), { download_url: "x" }));
      await assertFails(getDoc(doc(db, "payment_ledger", "pay_synth_1")));
      await assertFails(setDoc(doc(db, "payment_ledger", "pay_synth_9"), { order_id: "x" }));
    }
  });
});
