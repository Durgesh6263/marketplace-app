import { db, auth } from "@/integrations/firebase/client";
import { 
  collection, 
  addDoc, 
  getDocs, 
  query, 
  orderBy, 
  limit as firestoreLimit, 
  serverTimestamp, 
  onSnapshot 
} from "firebase/firestore";
import { AuditLogEntry } from "@/types/permissions";

export interface LogActivityParams {
  action: string;
  target_type: "user" | "project" | "seller" | "order" | "payout" | "sub_admin" | "system";
  target_id?: string;
  target_label?: string;
  admin_id?: string;
  admin_name?: string;
  admin_email?: string;
  details?: Record<string, any>;
  result?: "success" | "failure";
}

/**
 * Records an administrator activity to the Firestore 'admin_audit_logs' collection.
 * Designed to never throw or break caller operations if logging fails.
 */
export async function logAdminActivity(params: LogActivityParams): Promise<string | null> {
  try {
    const currentUser = auth.currentUser;
    const adminId = params.admin_id || currentUser?.uid || "unknown_admin";
    const adminEmail = params.admin_email || currentUser?.email || "unknown@domain.com";
    const adminName = params.admin_name || currentUser?.displayName || adminEmail.split("@")[0] || "Admin";

    const payload: Omit<AuditLogEntry, "id"> = {
      admin_id: adminId,
      admin_name: adminName,
      admin_email: adminEmail,
      action: params.action,
      target_type: params.target_type,
      target_id: params.target_id || "",
      target_label: params.target_label || "",
      details: params.details || {},
      result: params.result || "success",
      timestamp: serverTimestamp(),
    };

    const docRef = await addDoc(collection(db, "admin_audit_logs"), payload);
    return docRef.id;
  } catch (error) {
    console.warn("Failed to record admin audit log:", error);
    return null;
  }
}

/**
 * Fetches recent audit logs ordered by newest first.
 */
export async function fetchRecentAuditLogs(maxRecords: number = 100): Promise<AuditLogEntry[]> {
  try {
    const q = query(
      collection(db, "admin_audit_logs"),
      orderBy("timestamp", "desc"),
      firestoreLimit(maxRecords)
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map((docSnap) => {
      const data = docSnap.data();
      return {
        id: docSnap.id,
        admin_id: data.admin_id || "",
        admin_name: data.admin_name || "Admin",
        admin_email: data.admin_email || "",
        action: data.action || "",
        target_type: data.target_type || "system",
        target_id: data.target_id || "",
        target_label: data.target_label || "",
        details: data.details || {},
        result: data.result || "success",
        timestamp: data.timestamp,
      } as AuditLogEntry;
    });
  } catch (error) {
    console.error("Error fetching audit logs:", error);
    return [];
  }
}

/**
 * Real-time subscription to audit logs.
 */
export function subscribeToAuditLogs(
  onUpdate: (logs: AuditLogEntry[]) => void,
  maxRecords: number = 100
): () => void {
  try {
    const q = query(
      collection(db, "admin_audit_logs"),
      orderBy("timestamp", "desc"),
      firestoreLimit(maxRecords)
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const items = snapshot.docs.map((docSnap) => {
          const data = docSnap.data();
          return {
            id: docSnap.id,
            admin_id: data.admin_id || "",
            admin_name: data.admin_name || "Admin",
            admin_email: data.admin_email || "",
            action: data.action || "",
            target_type: data.target_type || "system",
            target_id: data.target_id || "",
            target_label: data.target_label || "",
            details: data.details || {},
            result: data.result || "success",
            timestamp: data.timestamp,
          } as AuditLogEntry;
        });
        onUpdate(items);
      },
      (error) => {
        console.error("Audit logs real-time listener error:", error);
      }
    );

    return unsubscribe;
  } catch (error) {
    console.error("Failed to start audit logs subscription:", error);
    return () => {};
  }
}
