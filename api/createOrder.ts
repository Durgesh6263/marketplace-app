import { VercelRequest, VercelResponse } from '@vercel/node';
import Razorpay from 'razorpay';
import { getAdminDb, getAdminAuth, FieldValue, isFirebaseAdminInitError } from '../server/firebase-admin.js';

function isCheckoutEnabled(): boolean {
  return process.env.CHECKOUT_ENABLED?.trim().toLowerCase() === 'true';
}

function isValidEmail(email: unknown): email is string {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) && email.trim().length <= 255;
}

function isValidProjectId(id: unknown): id is string {
  return typeof id === 'string' && id.trim().length > 0 && id.trim().length <= 128 && !/^__.*__$/.test(id.trim()) && !id.includes('/');
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    if (req.method !== 'POST') {
      return res.status(405).json({ success: false, message: 'Method Not Allowed' });
    }

    if (!isCheckoutEnabled()) {
      return res.status(503).json({
        success: false,
        code: 'CHECKOUT_DISABLED',
        message: 'Checkout is temporarily unavailable for maintenance. Existing purchases and account access remain available.',
      });
    }

    const { project_id, buyer_email, buyer_name, buyer_phone } = req.body || {};
    
    if (!isValidProjectId(project_id) || !isValidEmail(buyer_email)) {
      return res.status(400).json({ success: false, message: "Missing or invalid required fields" });
    }

    const razorpayKeyId = process.env.RAZORPAY_KEY_ID;
    const razorpayKeySecret = process.env.RAZORPAY_KEY_SECRET;

    if (!razorpayKeyId || !razorpayKeySecret) {
      console.error("Missing RAZORPAY_KEY_ID or RAZORPAY_KEY_SECRET in server environment variables");
      return res.status(500).json({ success: false, message: "Payment service configuration error" });
    }

    const db = getAdminDb();

    // Optionally bind order to authenticated buyer UID when Bearer token is present
    let buyerUid: string | null = null;
    const authHeader = req.headers?.authorization;
    if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
      try {
        const decoded = await getAdminAuth().verifyIdToken(authHeader.slice(7).trim());
        buyerUid = decoded.uid;
      } catch {
        return res.status(401).json({ success: false, message: "Invalid authentication token" });
      }
    }

    const razorpay = new Razorpay({
      key_id: razorpayKeyId,
      key_secret: razorpayKeySecret,
    });

    const normalizedProjectId = project_id.trim();
    const projectRef = db.collection("projects").doc(normalizedProjectId);
    const projectDoc = await projectRef.get();

    if (!projectDoc.exists) {
      return res.status(404).json({ success: false, message: "Project not found" });
    }

    const project = projectDoc.data();
    // Strictly require BOTH Approved status AND explicit is_published === true
    if (project?.status !== "Approved" || project?.is_published !== true) {
      return res.status(400).json({ success: false, message: "Project is not available for purchase" });
    }

    const rawPrice = Number(project?.price);
    if (!Number.isFinite(rawPrice) || rawPrice <= 0) {
      return res.status(400).json({ success: false, message: "Invalid project price" });
    }

    const amount = Math.round(rawPrice * 100);

    const order = await razorpay.orders.create({
      amount,
      currency: "INR",
      receipt: `receipt_${Date.now()}`
    });

    const orderRef = await db.collection("orders").add({
      project_id: normalizedProjectId,
      project_title: project!.title,
      buyer_uid: buyerUid,
      buyer_email: buyer_email.trim().toLowerCase(),
      buyer_name: typeof buyer_name === 'string' ? buyer_name.trim().slice(0, 120) : "",
      buyer_phone: typeof buyer_phone === 'string' ? buyer_phone.trim().slice(0, 20) : "",
      amount: rawPrice,
      expected_amount_paise: amount,
      currency: "INR",
      status: "pending",
      razorpay_order_id: order.id,
      seller_id: project!.seller_id || "admin",
      created_at: FieldValue.serverTimestamp()
    });

    return res.status(200).json({
      success: true,
      message: "Payment order created",
      data: {
        order_id: orderRef.id,
        razorpay_order_id: order.id,
        razorpay_key_id: razorpayKeyId,
        amount,
        currency: "INR",
        project_title: project!.title
      }
    });
  } catch (error: any) {
    if (isFirebaseAdminInitError(error)) {
      console.error("Create Order Admin Init Error:", error.code);
      return res.status(500).json({ success: false, message: "Server configuration error" });
    }
    console.error("Create Order Error:", error?.message || "Unknown error");
    return res.status(500).json({ success: false, message: error?.message || "Internal Server Error" });
  }
}
