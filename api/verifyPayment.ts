import { VercelRequest, VercelResponse } from '@vercel/node';
import * as crypto from 'crypto';
import { getAdminDb, getAdminAuth, FieldValue, isFirebaseAdminInitError } from '../server/firebase-admin.js';

function verifySignatureTimingSafe(expectedHex: string, receivedSig: string): boolean {
  if (typeof receivedSig !== 'string' || !/^[a-f0-9]+$/i.test(receivedSig)) {
    return false;
  }
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const receivedBuf = Buffer.from(receivedSig, 'hex');
  if (expectedBuf.length !== receivedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, receivedBuf);
}

interface RazorpayPaymentSnapshot {
  id: string;
  order_id: string;
  amount: number;
  currency: string;
  status: string;
}

async function fetchRazorpayPayment(
  paymentId: string,
  keyId: string,
  keySecret: string
): Promise<RazorpayPaymentSnapshot> {
  const auth = 'Basic ' + Buffer.from(`${keyId}:${keySecret}`).toString('base64');
  const response = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, {
    method: 'GET',
    headers: { Authorization: auth },
  });
  if (!response.ok) {
    throw new Error(`PAYMENT_FETCH_FAILED:${response.status}`);
  }
  return (await response.json()) as RazorpayPaymentSnapshot;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    if (req.method !== 'POST') {
      return res.status(405).json({ success: false, message: 'Method Not Allowed' });
    }

    const { razorpay_order_id, razorpay_payment_id, razorpay_signature, order_id } = req.body || {};
    
    if (
      typeof razorpay_order_id !== 'string' || !razorpay_order_id.trim() ||
      typeof razorpay_payment_id !== 'string' || !razorpay_payment_id.trim() ||
      typeof razorpay_signature !== 'string' || !razorpay_signature.trim() ||
      typeof order_id !== 'string' || !order_id.trim() ||
      /^__.*__$/.test(order_id.trim()) || order_id.includes('/')
    ) {
      return res.status(400).json({ success: false, message: "Missing or invalid required fields" });
    }

    const razorpayKeyId = process.env.RAZORPAY_KEY_ID;
    const razorpayKeySecret = process.env.RAZORPAY_KEY_SECRET;
    if (!razorpayKeyId || !razorpayKeySecret) {
      console.error("Missing RAZORPAY_KEY_ID or RAZORPAY_KEY_SECRET in server environment variables");
      return res.status(500).json({ success: false, message: "Payment service configuration error" });
    }

    const body = razorpay_order_id + "|" + razorpay_payment_id;
    const expectedSignature = crypto
      .createHmac("sha256", razorpayKeySecret)
      .update(body.toString())
      .digest("hex");

    if (!verifySignatureTimingSafe(expectedSignature, razorpay_signature)) {
      return res.status(400).json({ success: false, message: "Invalid payment signature" });
    }

    const db = getAdminDb();
    const orderRef = db.collection("orders").doc(order_id.trim());

    // Pre-read order to validate authenticated ownership (when bound) before hitting Razorpay API
    const preOrderSnap = await orderRef.get();
    if (!preOrderSnap.exists) {
      return res.status(404).json({ success: false, message: "Order not found" });
    }
    const preOrderData = preOrderSnap.data() || {};

    if (preOrderData.buyer_uid) {
      const authHeader = req.headers?.authorization;
      if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ success: false, message: "Authentication required for this order" });
      }
      try {
        const decoded = await getAdminAuth().verifyIdToken(authHeader.slice(7).trim());
        if (decoded.uid !== preOrderData.buyer_uid) {
          return res.status(403).json({ success: false, message: "Forbidden: order belongs to another account" });
        }
      } catch {
        return res.status(401).json({ success: false, message: "Invalid authentication token" });
      }
    }

    if (!preOrderData.razorpay_order_id || preOrderData.razorpay_order_id !== razorpay_order_id) {
      return res.status(400).json({ success: false, message: "Order ID does not match payment order" });
    }

    // Verify actual payment state, amount, currency, and order binding directly with Razorpay
    let paymentSnapshot: RazorpayPaymentSnapshot | null = null;
    if (preOrderData.status === "pending") {
      try {
        paymentSnapshot = await fetchRazorpayPayment(razorpay_payment_id, razorpayKeyId, razorpayKeySecret);
      } catch {
        return res.status(502).json({ success: false, message: "Unable to verify payment status with gateway" });
      }

      const expectedAmountPaise = Number.isFinite(Number(preOrderData.expected_amount_paise))
        ? Math.round(Number(preOrderData.expected_amount_paise))
        : Math.round(Number(preOrderData.amount ?? 0) * 100);
      const expectedCurrency = typeof preOrderData.currency === 'string' ? preOrderData.currency : 'INR';

      if (paymentSnapshot.status !== 'captured') {
        return res.status(400).json({ success: false, message: "Payment has not been captured" });
      }
      if (paymentSnapshot.order_id !== razorpay_order_id) {
        return res.status(400).json({ success: false, message: "Payment does not match order ID" });
      }
      if (!Number.isFinite(expectedAmountPaise) || expectedAmountPaise <= 0 || paymentSnapshot.amount !== expectedAmountPaise) {
        return res.status(400).json({ success: false, message: "Payment amount mismatch" });
      }
      if (paymentSnapshot.currency !== expectedCurrency) {
        return res.status(400).json({ success: false, message: "Payment currency mismatch" });
      }
    }

    const ledgerRef = db.collection("payment_ledger").doc(razorpay_payment_id);

    const txResult = await db.runTransaction(async (transaction) => {
      const [orderDoc, ledgerDoc] = await Promise.all([
        transaction.get(orderRef),
        transaction.get(ledgerRef),
      ]);

      if (!orderDoc.exists) {
        return { kind: 'NOT_FOUND' as const, status: 404, message: 'Order not found' };
      }

      const orderData = orderDoc.data() || {};

      // Re-verify strict binding inside transaction
      if (!orderData.razorpay_order_id || orderData.razorpay_order_id !== razorpay_order_id) {
        return { kind: 'MISMATCH' as const, status: 400, message: 'Order ID does not match payment order' };
      }

      // Block reusing the same Razorpay payment ID across two different orders
      if (ledgerDoc.exists && ledgerDoc.data()?.order_id !== order_id.trim()) {
        return { kind: 'PAYMENT_REUSED' as const, status: 409, message: 'Payment ID has already been used for another order' };
      }

      const projectRef = db.collection("projects").doc(orderData.project_id);
      const secretRef = db.collection("project_secrets").doc(orderData.project_id);
      const [projectDoc, secretDoc] = await Promise.all([
        transaction.get(projectRef),
        transaction.get(secretRef),
      ]);

      if (!projectDoc.exists) {
        return { kind: 'PROJECT_NOT_FOUND' as const, status: 404, message: 'Project not found' };
      }

      const projectData = projectDoc.data() || {};
      const downloadUrl =
        (secretDoc.exists ? secretDoc.data()?.download_url : undefined) ||
        projectData.download_url ||
        "";

      // Idempotent handling: legitimate duplicate verification returns existing entitlement without double-counting
      if (orderData.status === "paid") {
        if (orderData.razorpay_payment_id && orderData.razorpay_payment_id !== razorpay_payment_id) {
          return { kind: 'CONFLICT' as const, status: 409, message: 'Order already fulfilled with a different payment' };
        }
        return {
          kind: 'ALREADY_PAID' as const,
          status: 200,
          project_title: projectData.title || "Project",
          download_url: downloadUrl,
        };
      }

      // Only allow legitimate pending orders to transition to paid
      if (orderData.status !== "pending") {
        return { kind: 'INVALID_STATE' as const, status: 409, message: 'Order is not eligible for verification' };
      }

      // Compute commission split: 40% seller, 60% platform
      const price = Number(orderData.amount ?? projectData.price ?? 0);
      const seller_id = projectData.seller_id || orderData.seller_id || "admin";
      const seller_earning = price * 0.4;
      const platform_earning = price * 0.6;

      transaction.set(ledgerRef, {
        order_id: order_id.trim(),
        project_id: orderData.project_id,
        razorpay_order_id,
        amount_paise: paymentSnapshot?.amount ?? Math.round(price * 100),
        currency: paymentSnapshot?.currency ?? 'INR',
        verified_at: FieldValue.serverTimestamp(),
      });

      transaction.update(orderRef, {
        status: "paid",
        razorpay_payment_id,
        seller_id,
        seller_earning,
        platform_earning,
        updated_at: FieldValue.serverTimestamp(),
      });

      const currentSales = Number(projectData.total_sales || 0);
      transaction.update(projectRef, {
        total_sales: currentSales + 1,
        updated_at: FieldValue.serverTimestamp(),
      });

      return {
        kind: 'VERIFIED' as const,
        status: 200,
        project_id: orderData.project_id,
        project_title: projectData.title || "Project",
        download_url: downloadUrl,
        seller_id,
        seller_earning,
      };
    });

    if (txResult.kind !== 'VERIFIED' && txResult.kind !== 'ALREADY_PAID') {
      return res.status(txResult.status).json({ success: false, message: txResult.message });
    }

    // Write seller notification only on initial transition from pending -> paid
    if (txResult.kind === 'VERIFIED' && txResult.seller_id && txResult.seller_id !== "admin") {
      try {
        await db.collection("seller_notifications").add({
          seller_id: txResult.seller_id,
          title: "Project Sold! 💰",
          message: `Great news! Your project "${txResult.project_title}" has been purchased. You earned ₹${txResult.seller_earning.toLocaleString()}.`,
          type: "sold",
          read: false,
          project_id: txResult.project_id,
          project_title: txResult.project_title,
          created_at: FieldValue.serverTimestamp()
        });
      } catch (err) {
        console.error("Error creating seller notification:", err instanceof Error ? err.message : "Unknown error");
      }
    }

    return res.status(200).json({
      success: true,
      message: txResult.kind === 'ALREADY_PAID' ? "Payment already verified" : "Payment verified",
      data: {
        order_id: order_id.trim(),
        project_title: txResult.project_title,
        download_url: txResult.download_url
      }
    });
  } catch (error: any) {
    if (isFirebaseAdminInitError(error)) {
      console.error("Verify Payment Admin Init Error:", error.code);
      return res.status(500).json({ success: false, message: "Server configuration error" });
    }
    console.error("Verify Payment Error:", error?.message || "Unknown error");
    return res.status(500).json({ success: false, message: "Internal Server Error" });
  }
}
