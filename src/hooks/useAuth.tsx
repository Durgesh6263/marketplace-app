import { useState, useEffect, createContext, useContext } from "react";
import { auth, db } from "@/integrations/firebase/client";
import { 
  onAuthStateChanged, 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword, 
  signOut as firebaseSignOut,
  User 
} from "firebase/auth";
import { doc, getDoc, setDoc, collection, query, where, getDocs } from "firebase/firestore";
import { sendPasswordResetEmail } from "firebase/auth";
import { 
  PermissionKey, 
  hasPermissionCheck, 
  hasAnyPermissionCheck, 
  hasAllPermissionsCheck, 
  isSuperAdmin as checkIsSuperAdmin,
  PRIMARY_SUPER_ADMIN_EMAIL,
  getAllPermissions
} from "@/types/permissions";

interface AuthContextType {
  user: User | null;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  isSubAdmin: boolean;
  isSeller: boolean;
  userRole: string | null;
  permissions: PermissionKey[];
  loading: boolean;
  signIn: (email: string, password: string) => Promise<{ error: any }>;
  signUp: (email: string, password: string) => Promise<{ error: any }>;
  signUpSeller: (email: string, password: string, name: string, phone: string) => Promise<{ error: any }>;
  signUpAdmin: (email: string, password: string) => Promise<{ error: any }>;
  resetPassword: (email: string) => Promise<{ error: any }>;
  signOut: () => Promise<void>;
  hasPermission: (permission: PermissionKey) => boolean;
  hasAnyPermission: (permissions: PermissionKey[]) => boolean;
  hasAllPermissions: (permissions: PermissionKey[]) => boolean;
  refreshUserProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isSuperAdminState, setIsSuperAdminState] = useState(false);
  const [isSubAdminState, setIsSubAdminState] = useState(false);
  const [permissions, setPermissions] = useState<PermissionKey[]>([]);
  const [isSeller, setIsSeller] = useState(false);
  const [userRole, setUserRole] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const applyUserProfile = (data: any, emailOverride?: string | null) => {
    const userEmail = (emailOverride || auth.currentUser?.email || "").toLowerCase();
    const isPrimarySuperAdmin = userEmail === PRIMARY_SUPER_ADMIN_EMAIL.toLowerCase();
    const role = isPrimarySuperAdmin ? "super_admin" : (data?.role || "user");
    const isSuper = isPrimarySuperAdmin || checkIsSuperAdmin(role, data?.is_super_admin, userEmail);
    const isSub = !isPrimarySuperAdmin && role === "sub_admin";
    const userPerms: PermissionKey[] = isSuper ? getAllPermissions() : (Array.isArray(data?.permissions) ? data.permissions : []);

    setUserRole(role);
    setIsAdmin(role === "admin" || isSuper || isSub);
    setIsSuperAdminState(isSuper);
    setIsSubAdminState(isSub);
    setPermissions(userPerms);
    setIsSeller(role === "seller");
  };

  const resetUserState = () => {
    setUser(null);
    setUserRole(null);
    setIsAdmin(false);
    setIsSuperAdminState(false);
    setIsSubAdminState(false);
    setPermissions([]);
    setIsSeller(false);
  };

  const refreshUserProfile = async () => {
    if (!auth.currentUser) {
      resetUserState();
      return;
    }
    try {
      const isPrimary = (auth.currentUser.email || "").toLowerCase() === PRIMARY_SUPER_ADMIN_EMAIL.toLowerCase();
      const docRef = doc(db, "user_roles", auth.currentUser.uid);
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) {
        const data = docSnap.data();
        if (data.status === "Suspended" && !isPrimary) {
          await firebaseSignOut(auth);
          resetUserState();
          alert("Your account has been suspended by the administrator.");
          return;
        }
        applyUserProfile(data, auth.currentUser.email);
      } else {
        if (isPrimary) {
          await setDoc(docRef, {
            role: "super_admin",
            is_super_admin: true,
            email: PRIMARY_SUPER_ADMIN_EMAIL,
            name: "Durgesh (Super Admin)",
            status: "Active",
            created_at: new Date().toISOString()
          }, { merge: true });
          applyUserProfile({ role: "super_admin", is_super_admin: true }, auth.currentUser.email);
        } else {
          setUserRole("user");
          setIsAdmin(false);
          setIsSuperAdminState(false);
          setIsSubAdminState(false);
          setPermissions([]);
          setIsSeller(false);
        }
      }
    } catch (error) {
      console.error("Error refreshing user profile:", error);
    }
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (currentUser) {
        try {
          const isPrimary = (currentUser.email || "").toLowerCase() === PRIMARY_SUPER_ADMIN_EMAIL.toLowerCase();
          const docRef = doc(db, "user_roles", currentUser.uid);
          const docSnap = await getDoc(docRef);

          if (isPrimary && (!docSnap.exists() || docSnap.data()?.role !== "super_admin")) {
            await setDoc(docRef, {
              role: "super_admin",
              is_super_admin: true,
              email: PRIMARY_SUPER_ADMIN_EMAIL,
              name: "Durgesh (Super Admin)",
              status: "Active",
              updated_at: new Date().toISOString(),
            }, { merge: true });
          }

          if (docSnap.exists() && docSnap.data().status === "Suspended" && !isPrimary) {
            await firebaseSignOut(auth);
            resetUserState();
            alert("Your account has been suspended by the administrator.");
          } else {
            setUser(currentUser);
            if (docSnap.exists()) {
              applyUserProfile(docSnap.data(), currentUser.email);
            } else if (isPrimary) {
              applyUserProfile({ role: "super_admin", is_super_admin: true }, currentUser.email);
            } else {
              setUserRole("user");
              setIsAdmin(false);
              setIsSuperAdminState(false);
              setIsSubAdminState(false);
              setPermissions([]);
              setIsSeller(false);
            }
          }
        } catch (error) {
          console.error("Error checking user role on auth state change:", error);
          setUser(currentUser);
          resetUserState();
          setUser(currentUser);
        }
      } else {
        resetUserState();
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const signIn = async (email: string, password: string) => {
    try {
      const isPrimary = email.trim().toLowerCase() === PRIMARY_SUPER_ADMIN_EMAIL.toLowerCase();
      const userCredential = await signInWithEmailAndPassword(auth, email.trim(), password);

      if (isPrimary) {
        await setDoc(doc(db, "user_roles", userCredential.user.uid), {
          role: "super_admin",
          is_super_admin: true,
          email: PRIMARY_SUPER_ADMIN_EMAIL,
          name: "Durgesh (Super Admin)",
          status: "Active",
          updated_at: new Date().toISOString(),
        }, { merge: true });
      }

      // Double check suspension status
      const docRef = doc(db, "user_roles", userCredential.user.uid);
      const docSnap = await getDoc(docRef);
      if (docSnap.exists() && docSnap.data().status === "Suspended" && !isPrimary) {
        await firebaseSignOut(auth);
        resetUserState();
        return { error: new Error("Your account has been suspended by the administrator.") };
      }
      if (docSnap.exists()) {
        applyUserProfile(docSnap.data(), email);
      } else if (isPrimary) {
        applyUserProfile({ role: "super_admin", is_super_admin: true }, email);
      }
      return { error: null };
    } catch (error: any) {
      // Auto-provision primary Super Admin if account doesn't exist in Firebase Auth yet
      const isPrimary = email.trim().toLowerCase() === PRIMARY_SUPER_ADMIN_EMAIL.toLowerCase();
      if (
        isPrimary &&
        (error.code === "auth/user-not-found" || error.code === "auth/invalid-credential" || error.code === "auth/invalid-login-credentials")
      ) {
        try {
          const createCred = await createUserWithEmailAndPassword(auth, email.trim(), password);
          await setDoc(doc(db, "user_roles", createCred.user.uid), {
            role: "super_admin",
            is_super_admin: true,
            email: PRIMARY_SUPER_ADMIN_EMAIL,
            name: "Durgesh (Super Admin)",
            status: "Active",
            created_at: new Date().toISOString(),
          }, { merge: true });
          applyUserProfile({ role: "super_admin", is_super_admin: true }, email);
          return { error: null };
        } catch (createErr: any) {
          if (createErr.code === "auth/email-already-in-use") {
            return { error: new Error("Invalid password for Super Admin account.") };
          }
          return { error: createErr };
        }
      }
      return { error };
    }
  };

  const signUp = async (email: string, password: string) => {
    try {
      const userCredential = await createUserWithEmailAndPassword(auth, email, password);
      // Create a default user role entry in Firestore
      await setDoc(doc(db, "user_roles", userCredential.user.uid), {
        role: "user"
      });
      return { error: null };
    } catch (error) {
      return { error };
    }
  };

  const signUpSeller = async (email: string, password: string, name: string, phone: string) => {
    try {
      const userCredential = await createUserWithEmailAndPassword(auth, email, password);
      // Create a seller role entry in Firestore
      await setDoc(doc(db, "user_roles", userCredential.user.uid), {
        role: "seller",
        name,
        email,
        phone,
        created_at: new Date().toISOString()
      });
      return { error: null };
    } catch (error) {
      return { error };
    }
  };

  const signUpAdmin = async (email: string, password: string) => {
    try {
      // Check if a super admin / admin already exists
      const q = query(collection(db, "user_roles"), where("role", "in", ["admin", "super_admin"]));
      const querySnapshot = await getDocs(q);
      if (!querySnapshot.empty) {
        return { error: new Error("Only one Super Admin account is allowed.") };
      }

      const userCredential = await createUserWithEmailAndPassword(auth, email, password);
      // Create a super_admin role entry in Firestore
      await setDoc(doc(db, "user_roles", userCredential.user.uid), {
        role: "super_admin",
        is_super_admin: true,
        email,
        status: "Active",
        created_at: new Date().toISOString()
      });
      return { error: null };
    } catch (error) {
      return { error };
    }
  };

  const resetPassword = async (email: string) => {
    try {
      await sendPasswordResetEmail(auth, email);
      return { error: null };
    } catch (error) {
      return { error };
    }
  };

  const signOut = async () => {
    try {
      await firebaseSignOut(auth);
      resetUserState();
    } catch (error) {
      console.error("Error signing out:", error);
    }
  };

  const hasPermission = (permission: PermissionKey): boolean => {
    return hasPermissionCheck(userRole, permissions, permission, isSuperAdminState);
  };

  const hasAnyPermission = (requiredPermissions: PermissionKey[]): boolean => {
    return hasAnyPermissionCheck(userRole, permissions, requiredPermissions, isSuperAdminState);
  };

  const hasAllPermissions = (requiredPermissions: PermissionKey[]): boolean => {
    return hasAllPermissionsCheck(userRole, permissions, requiredPermissions, isSuperAdminState);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isAdmin,
        isSuperAdmin: isSuperAdminState,
        isSubAdmin: isSubAdminState,
        isSeller,
        userRole,
        permissions,
        loading,
        signIn,
        signUp,
        signUpSeller,
        signUpAdmin,
        resetPassword,
        signOut,
        hasPermission,
        hasAnyPermission,
        hasAllPermissions,
        refreshUserProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within an AuthProvider");
  return context;
};
