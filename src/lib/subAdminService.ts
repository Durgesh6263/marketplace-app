import { initializeApp, deleteApp } from "firebase/app";
import { getAuth, createUserWithEmailAndPassword, signOut as secondarySignOut, sendPasswordResetEmail } from "firebase/auth";
import { 
  collection, 
  doc, 
  setDoc, 
  getDoc, 
  getDocs, 
  updateDoc, 
  deleteDoc, 
  query, 
  where, 
  serverTimestamp 
} from "firebase/firestore";
import { db, auth, firebaseConfig } from "@/integrations/firebase/client";
import { PermissionKey, SubAdminProfile, isSuperAdmin, PRIMARY_SUPER_ADMIN_EMAIL } from "@/types/permissions";
import { logAdminActivity } from "./auditLogger";

export interface CreateSubAdminInput {
  name: string;
  email: string;
  password: string;
  phone?: string;
  permissions: PermissionKey[];
}

/**
 * Creates a new Sub Admin account without logging out the active Super Admin.
 * Uses a temporary secondary Firebase app instance for account creation.
 */
export async function createSubAdmin(
  input: CreateSubAdminInput
): Promise<{ success: boolean; error?: string; subAdmin?: SubAdminProfile }> {
  let secondaryApp: any = null;

  try {
    if (!input.email || !input.password || !input.name) {
      return { success: false, error: "Name, email, and password are required." };
    }

    if (input.password.length < 6) {
      return { success: false, error: "Password must be at least 6 characters." };
    }

    // Check if an account with this email already exists in user_roles
    const existingQ = query(collection(db, "user_roles"), where("email", "==", input.email.trim()));
    const existingSnap = await getDocs(existingQ);
    if (!existingSnap.empty) {
      return { success: false, error: "An account with this email already exists." };
    }

    // Create Firebase Auth user using isolated secondary app instance
    const appName = `SubAdminProvisioner_${Date.now()}_${Math.random().toString(36).substring(7)}`;
    secondaryApp = initializeApp(firebaseConfig, appName);
    const secondaryAuth = getAuth(secondaryApp);

    const userCredential = await createUserWithEmailAndPassword(
      secondaryAuth,
      input.email.trim(),
      input.password
    );

    const newUid = userCredential.user.uid;

    // Clean up secondary auth session immediately
    await secondarySignOut(secondaryAuth);
    await deleteApp(secondaryApp);
    secondaryApp = null;

    // Build Sub Admin Profile
    const profile: SubAdminProfile = {
      id: newUid,
      name: input.name.trim(),
      email: input.email.trim().toLowerCase(),
      phone: input.phone?.trim() || "",
      role: "sub_admin",
      status: "Active",
      permissions: input.permissions || [],
      created_at: new Date().toISOString(),
      created_by: auth.currentUser?.uid || "admin",
      is_super_admin: false,
    };

    // Store in Firestore using the primary authenticated session
    await setDoc(doc(db, "user_roles", newUid), profile);

    // Record Audit Log
    await logAdminActivity({
      action: "Created Sub Admin",
      target_type: "sub_admin",
      target_id: newUid,
      target_label: `${profile.name} (${profile.email})`,
      details: {
        permissionsCount: profile.permissions.length,
        permissions: profile.permissions,
      },
      result: "success",
    });

    return { success: true, subAdmin: profile };
  } catch (error: any) {
    if (secondaryApp) {
      try {
        await deleteApp(secondaryApp);
      } catch (_) {}
    }
    console.error("Error creating Sub Admin:", error);
    return { success: false, error: error.message || "Failed to create Sub Admin account." };
  }
}

/**
 * Fetches all administration accounts (Super Admin & Sub Admins).
 */
export async function fetchAdminUsers(): Promise<SubAdminProfile[]> {
  try {
    const q = query(
      collection(db, "user_roles"),
      where("role", "in", ["admin", "super_admin", "sub_admin"])
    );
    const snapshot = await getDocs(q);

    const admins: SubAdminProfile[] = snapshot.docs.map((docSnap) => {
      const data = docSnap.data();
      const role = data.role;
      const superFlag = isSuperAdmin(role, data.is_super_admin);

      return {
        id: docSnap.id,
        name: data.name || data.email?.split("@")[0] || "Administrator",
        email: data.email || "",
        phone: data.phone || "",
        role: superFlag ? "super_admin" : "sub_admin",
        status: data.status || "Active",
        permissions: Array.isArray(data.permissions) ? data.permissions : [],
        created_at: data.created_at || null,
        created_by: data.created_by || "",
        last_login: data.last_login || null,
        is_super_admin: superFlag,
      };
    });

    // Sort: Super Admin on top, then newest Sub Admins first
    return admins.sort((a, b) => {
      if (a.is_super_admin) return -1;
      if (b.is_super_admin) return 1;
      return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
    });
  } catch (error) {
    console.error("Error fetching administrative users:", error);
    return [];
  }
}

/**
 * Updates the assigned permissions of a Sub Admin.
 */
export async function updateSubAdminPermissions(
  subAdminId: string,
  newPermissions: PermissionKey[],
  subAdminEmail?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const docRef = doc(db, "user_roles", subAdminId);
    const docSnap = await getDoc(docRef);

    if (!docSnap.exists()) {
      return { success: false, error: "Sub Admin record not found." };
    }

    const data = docSnap.data();
    if (isSuperAdmin(data.role, data.is_super_admin, data.email) || data.email?.toLowerCase() === PRIMARY_SUPER_ADMIN_EMAIL.toLowerCase()) {
      return { success: false, error: "Cannot modify permissions of the Super Admin account." };
    }

    const oldPermissions = Array.isArray(data.permissions) ? data.permissions : [];

    await updateDoc(docRef, {
      permissions: newPermissions,
      updated_at: serverTimestamp(),
    });

    // Record Audit Log
    await logAdminActivity({
      action: "Updated Permissions",
      target_type: "sub_admin",
      target_id: subAdminId,
      target_label: subAdminEmail || data.email || subAdminId,
      details: {
        previousCount: oldPermissions.length,
        newCount: newPermissions.length,
        added: newPermissions.filter((p) => !oldPermissions.includes(p)),
        removed: oldPermissions.filter((p) => !newPermissions.includes(p)),
      },
      result: "success",
    });

    return { success: true };
  } catch (error: any) {
    console.error("Error updating Sub Admin permissions:", error);
    return { success: false, error: error.message || "Failed to update permissions." };
  }
}

/**
 * Toggles a Sub Admin account between Active and Suspended.
 */
export async function toggleSubAdminStatus(
  subAdminId: string,
  currentStatus: "Active" | "Suspended",
  subAdminEmail?: string
): Promise<{ success: boolean; newStatus?: "Active" | "Suspended"; error?: string }> {
  try {
    const docRef = doc(db, "user_roles", subAdminId);
    const docSnap = await getDoc(docRef);

    if (!docSnap.exists()) {
      return { success: false, error: "Sub Admin record not found." };
    }

    const data = docSnap.data();
    if (isSuperAdmin(data.role, data.is_super_admin, data.email) || data.email?.toLowerCase() === PRIMARY_SUPER_ADMIN_EMAIL.toLowerCase()) {
      return { success: false, error: "Cannot disable the Super Admin account." };
    }

    const newStatus = currentStatus === "Active" ? "Suspended" : "Active";

    await updateDoc(docRef, {
      status: newStatus,
      updated_at: serverTimestamp(),
    });

    // Record Audit Log
    await logAdminActivity({
      action: newStatus === "Suspended" ? "Disabled Sub Admin" : "Enabled Sub Admin",
      target_type: "sub_admin",
      target_id: subAdminId,
      target_label: subAdminEmail || data.email || subAdminId,
      details: { previousStatus: currentStatus, newStatus },
      result: "success",
    });

    return { success: true, newStatus };
  } catch (error: any) {
    console.error("Error toggling Sub Admin status:", error);
    return { success: false, error: error.message || "Failed to update status." };
  }
}

/**
 * Deletes a Sub Admin account from the system with Super Admin deletion protection.
 */
export async function deleteSubAdmin(
  subAdminId: string,
  subAdminEmail?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const docRef = doc(db, "user_roles", subAdminId);
    const docSnap = await getDoc(docRef);

    if (!docSnap.exists()) {
      return { success: false, error: "Sub Admin record not found." };
    }

    const data = docSnap.data();
    // Safety check: Never delete Super Admin
    if (isSuperAdmin(data.role, data.is_super_admin, data.email) || data.email?.toLowerCase() === PRIMARY_SUPER_ADMIN_EMAIL.toLowerCase()) {
      return { success: false, error: "PROTECTION: Super Admin account cannot be deleted!" };
    }

    // Safety check: Cannot delete self
    if (auth.currentUser?.uid === subAdminId) {
      return { success: false, error: "You cannot delete your own account." };
    }

    await deleteDoc(docRef);

    // Record Audit Log
    await logAdminActivity({
      action: "Deleted Sub Admin",
      target_type: "sub_admin",
      target_id: subAdminId,
      target_label: subAdminEmail || data.email || subAdminId,
      details: {
        deletedAdminName: data.name,
        deletedAdminEmail: data.email,
        deletedPermissions: data.permissions || [],
      },
      result: "success",
    });

    return { success: true };
  } catch (error: any) {
    console.error("Error deleting Sub Admin:", error);
    return { success: false, error: error.message || "Failed to delete Sub Admin." };
  }
}

/**
 * Updates basic profile details of a Sub Admin.
 */
export async function updateSubAdminProfile(
  subAdminId: string,
  updates: { name?: string; phone?: string },
  subAdminEmail?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const docRef = doc(db, "user_roles", subAdminId);
    await updateDoc(docRef, {
      ...updates,
      updated_at: serverTimestamp(),
    });

    await logAdminActivity({
      action: "Updated Sub Admin Profile",
      target_type: "sub_admin",
      target_id: subAdminId,
      target_label: subAdminEmail || subAdminId,
      details: updates,
      result: "success",
    });

    return { success: true };
  } catch (error: any) {
    console.error("Error updating Sub Admin profile:", error);
    return { success: false, error: error.message || "Failed to update profile." };
  }
}

/**
 * Triggers a password reset email for an administrator.
 */
export async function sendAdminPasswordReset(
  email: string
): Promise<{ success: boolean; error?: string }> {
  try {
    await sendPasswordResetEmail(auth, email);

    await logAdminActivity({
      action: "Sent Admin Password Reset Email",
      target_type: "sub_admin",
      target_label: email,
      details: { email },
      result: "success",
    });

    return { success: true };
  } catch (error: any) {
    console.error("Error sending admin password reset:", error);
    return { success: false, error: error.message || "Failed to send password reset email." };
  }
}
