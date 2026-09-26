import { useState, useEffect, createContext, useContext } from "react";
import { auth, db, googleProvider } from "@/integrations/firebase/client";
import { 
  onAuthStateChanged, 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword, 
  signOut as firebaseSignOut,
  sendEmailVerification,
  signInWithPopup,
  updateProfile,
  User 
} from "firebase/auth";
import { doc, getDoc, setDoc, updateDoc, collection, query, where, getDocs } from "firebase/firestore";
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
import { validateEmailForSeller } from "@/lib/emailValidator";
import { canResendVerification, recordResendVerification } from "@/lib/rateLimiter";

interface AuthContextType {
  user: User | null;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  isSubAdmin: boolean;
  isSeller: boolean;
  isEmailVerified: boolean;
  sellerStatus: "UNVERIFIED" | "PENDING" | "ACTIVE" | "SUSPENDED" | null;
  userRole: string | null;
  permissions: PermissionKey[];
  loading: boolean;
  signIn: (email: string, password: string) => Promise<{ error: any }>;
  signUp: (email: string, password: string) => Promise<{ error: any }>;
  signUpSeller: (email: string, password: string, name: string, phone: string) => Promise<{ error: any }>;
  signUpAdmin: (email: string, password: string) => Promise<{ error: any }>;
  resetPassword: (email: string) => Promise<{ error: any }>;
  signOut: () => Promise<void>;
  sendVerificationEmail: () => Promise<{ error: any }>;
  checkEmailVerification: () => Promise<boolean>;
  signInWithGoogle: (targetRole?: "seller" | "user") => Promise<{ error: any; user?: User }>;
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
  const [sellerStatusState, setSellerStatusState] = useState<"UNVERIFIED" | "PENDING" | "ACTIVE" | "SUSPENDED" | null>(null);
  const [userRole, setUserRole] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const isEmailVerified = (user?.emailVerified ?? false) || isSuperAdminState || isAdmin;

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
    
    // Normalize seller status
    const rawStatus = (data?.status || "").toUpperCase();
    if (rawStatus === "SUSPENDED") {
      setSellerStatusState("SUSPENDED");
    } else if (rawStatus === "UNVERIFIED" || (!data?.emailVerified && !auth.currentUser?.emailVerified && role === "seller")) {
      setSellerStatusState("UNVERIFIED");
    } else if (rawStatus === "PENDING") {
      setSellerStatusState("PENDING");
    } else {
      setSellerStatusState("ACTIVE");
    }
  };

  const resetUserState = () => {
    setUser(null);
    setUserRole(null);
    setIsAdmin(false);
    setIsSuperAdminState(false);
    setIsSubAdminState(false);
    setPermissions([]);
    setIsSeller(false);
    setSellerStatusState(null);
  };

  const refreshUserProfile = async () => {
    if (!auth.currentUser) {
      resetUserState();
      return;
    }
    try {
      await auth.currentUser.reload();
      const currentUser = auth.currentUser;
      const isPrimary = (currentUser.email || "").toLowerCase() === PRIMARY_SUPER_ADMIN_EMAIL.toLowerCase();
      const docRef = doc(db, "user_roles", currentUser.uid);
      const docSnap = await getDoc(docRef);

      if (docSnap.exists()) {
        const data = docSnap.data();
        if (data.status === "Suspended" && !isPrimary) {
          await firebaseSignOut(auth);
          resetUserState();
          alert("Your account has been suspended by the administrator.");
          return;
        }

        // Auto-heal verified email in Firestore if currentUser.emailVerified is true
        if (currentUser.emailVerified && (data.status === "UNVERIFIED" || !data.emailVerified)) {
          await updateDoc(docRef, {
            emailVerified: true,
            status: "ACTIVE",
            updated_at: new Date().toISOString()
          });
          data.emailVerified = true;
          data.status = "ACTIVE";
        }

        applyUserProfile(data, currentUser.email);
        setUser(currentUser);
      } else {
        if (isPrimary) {
          await setDoc(docRef, {
            role: "super_admin",
            is_super_admin: true,
            email: PRIMARY_SUPER_ADMIN_EMAIL,
            name: "Durgesh (Super Admin)",
            status: "Active",
            emailVerified: true,
            created_at: new Date().toISOString()
          }, { merge: true });
          applyUserProfile({ role: "super_admin", is_super_admin: true }, currentUser.email);
        } else {
          setUserRole("user");
          setIsAdmin(false);
          setIsSuperAdminState(false);
          setIsSubAdminState(false);
          setPermissions([]);
          setIsSeller(false);
          setSellerStatusState(null);
        }
        setUser(currentUser);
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
              emailVerified: true,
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
              const data = docSnap.data();
              // Auto-sync email verification status
              if (currentUser.emailVerified && (data.status === "UNVERIFIED" || !data.emailVerified)) {
                try {
                  await updateDoc(docRef, {
                    emailVerified: true,
                    status: "ACTIVE",
                    updated_at: new Date().toISOString()
                  });
                  data.emailVerified = true;
                  data.status = "ACTIVE";
                } catch (e) {
                  // Non-fatal
                }
              }
              applyUserProfile(data, currentUser.email);
            } else if (isPrimary) {
              applyUserProfile({ role: "super_admin", is_super_admin: true }, currentUser.email);
            } else {
              setUserRole("user");
              setIsAdmin(false);
              setIsSuperAdminState(false);
              setIsSubAdminState(false);
              setPermissions([]);
              setIsSeller(false);
              setSellerStatusState(null);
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
          emailVerified: true,
          updated_at: new Date().toISOString(),
        }, { merge: true });
      }

      // Check suspension and update profile
      const docRef = doc(db, "user_roles", userCredential.user.uid);
      const docSnap = await getDoc(docRef);
      if (docSnap.exists() && docSnap.data().status === "Suspended" && !isPrimary) {
        await firebaseSignOut(auth);
        resetUserState();
        return { error: new Error("Your account has been suspended by the administrator.") };
      }

      // Reload auth to obtain fresh emailVerified state
      try {
        await userCredential.user.reload();
      } catch (e) {
        // Continue
      }

      if (docSnap.exists()) {
        const data = docSnap.data();
        if (userCredential.user.emailVerified && (data.status === "UNVERIFIED" || !data.emailVerified)) {
          await updateDoc(docRef, {
            emailVerified: true,
            status: "ACTIVE",
            updated_at: new Date().toISOString()
          });
          data.emailVerified = true;
          data.status = "ACTIVE";
        }
        applyUserProfile(data, email);
      } else if (isPrimary) {
        applyUserProfile({ role: "super_admin", is_super_admin: true }, email);
      }
      setUser(userCredential.user);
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
            emailVerified: true,
            created_at: new Date().toISOString(),
          }, { merge: true });
          applyUserProfile({ role: "super_admin", is_super_admin: true }, email);
          setUser(createCred.user);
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
      await setDoc(doc(db, "user_roles", userCredential.user.uid), {
        role: "user",
        email: email.trim().toLowerCase(),
        status: "Active",
        emailVerified: userCredential.user.emailVerified,
        created_at: new Date().toISOString()
      });
      return { error: null };
    } catch (error) {
      return { error };
    }
  };

  const signUpSeller = async (email: string, password: string, name: string, phone: string) => {
    try {
      const normalizedEmail = email.trim().toLowerCase();

      // 1. Validate email format & disposable domain
      const emailValidation = validateEmailForSeller(normalizedEmail);
      if (!emailValidation.valid) {
        return { error: new Error(emailValidation.error) };
      }

      // 2. Prevent duplicate seller profiles in database
      const existingQuery = query(collection(db, "user_roles"), where("email", "==", normalizedEmail));
      const existingSnap = await getDocs(existingQuery);
      if (!existingSnap.empty) {
        return { error: new Error("An account with this email address already exists. Please log in.") };
      }

      // 3. Create user in Firebase Auth
      const userCredential = await createUserWithEmailAndPassword(auth, normalizedEmail, password);
      
      // Update display name
      if (name.trim()) {
        try {
          await updateProfile(userCredential.user, { displayName: name.trim() });
        } catch (e) {
          // Non-fatal
        }
      }

      // 4. Send Firebase Auth Email Verification Link automatically
      try {
        await sendEmailVerification(userCredential.user);
        recordResendVerification(normalizedEmail);
      } catch (verificationErr: any) {
        console.warn("Could not automatically send verification email:", verificationErr);
      }

      // 5. Create unverified seller profile entry in Firestore
      await setDoc(doc(db, "user_roles", userCredential.user.uid), {
        role: "seller",
        name: name.trim(),
        email: normalizedEmail,
        phone: phone.trim(),
        status: "UNVERIFIED",
        emailVerified: false,
        created_at: new Date().toISOString()
      });

      setUser(userCredential.user);
      setIsSeller(true);
      setSellerStatusState("UNVERIFIED");

      return { error: null };
    } catch (error: any) {
      if (error.code === "auth/email-already-in-use") {
        return { error: new Error("An account with this email address already exists. Please log in instead.") };
      }
      return { error };
    }
  };

  const sendVerificationEmail = async () => {
    if (!auth.currentUser) {
      return { error: new Error("No active user session. Please log in first.") };
    }

    const email = auth.currentUser.email || "";
    const rateCheck = canResendVerification(email);
    if (!rateCheck.allowed) {
      return { error: new Error(rateCheck.message) };
    }

    try {
      await sendEmailVerification(auth.currentUser);
      recordResendVerification(email);
      return { error: null };
    } catch (error: any) {
      return { error };
    }
  };

  const checkEmailVerification = async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    try {
      await auth.currentUser.reload();
      await auth.currentUser.getIdToken(true);
      const isVerified = auth.currentUser.emailVerified;

      if (isVerified) {
        const docRef = doc(db, "user_roles", auth.currentUser.uid);
        const docSnap = await getDoc(docRef);
        if (docSnap.exists()) {
          const data = docSnap.data();
          if (data.status === "UNVERIFIED" || !data.emailVerified) {
            await updateDoc(docRef, {
              emailVerified: true,
              status: "ACTIVE",
              updated_at: new Date().toISOString()
            });
            setSellerStatusState("ACTIVE");
          }
        }
        setUser(auth.currentUser);
        return true;
      }
      return false;
    } catch (err) {
      console.error("Error checking email verification:", err);
      return false;
    }
  };

  const signInWithGoogle = async (targetRole: "seller" | "user" = "seller") => {
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const googleUser = result.user;
      const normalizedEmail = (googleUser.email || "").toLowerCase();

      // Check if doc exists in user_roles
      const docRef = doc(db, "user_roles", googleUser.uid);
      const docSnap = await getDoc(docRef);

      if (docSnap.exists()) {
        const data = docSnap.data();
        if (data.status === "Suspended") {
          await firebaseSignOut(auth);
          resetUserState();
          return { error: new Error("Your account has been suspended by the administrator.") };
        }

        // Google sign-in guarantees a verified email identity
        if (data.status === "UNVERIFIED" || !data.emailVerified) {
          await updateDoc(docRef, {
            emailVerified: true,
            status: "ACTIVE",
            updated_at: new Date().toISOString()
          });
          data.status = "ACTIVE";
          data.emailVerified = true;
        }
        applyUserProfile(data, normalizedEmail);
      } else {
        // Prevent duplicate seller profiles by email lookup
        const existingQuery = query(collection(db, "user_roles"), where("email", "==", normalizedEmail));
        const existingSnap = await getDocs(existingQuery);
        
        let initialRole = targetRole;
        if (!existingSnap.empty) {
          initialRole = existingSnap.docs[0].data().role || targetRole;
        }

        const newProfile = {
          role: initialRole,
          name: googleUser.displayName || normalizedEmail.split("@")[0] || "Seller",
          email: normalizedEmail,
          phone: googleUser.phoneNumber || "",
          status: "ACTIVE", // Google OAuth verifies email ownership
          emailVerified: true,
          created_at: new Date().toISOString()
        };
        await setDoc(docRef, newProfile);
        applyUserProfile(newProfile, normalizedEmail);
      }
      setUser(googleUser);
      return { error: null, user: googleUser };
    } catch (error: any) {
      if (error.code === "auth/popup-closed-by-user" || error.code === "auth/cancelled-popup-request") {
        return { error: new Error("Sign-in cancelled.") };
      }
      if (error.code === "auth/account-exists-with-different-credential") {
        return { error: new Error("An account already exists with this email using password sign-in. Please log in with email and password.") };
      }
      return { error };
    }
  };

  const signUpAdmin = async (email: string, password: string) => {
    try {
      const q = query(collection(db, "user_roles"), where("role", "in", ["admin", "super_admin"]));
      const querySnapshot = await getDocs(q);
      if (!querySnapshot.empty) {
        return { error: new Error("Only one Super Admin account is allowed.") };
      }

      const userCredential = await createUserWithEmailAndPassword(auth, email, password);
      await setDoc(doc(db, "user_roles", userCredential.user.uid), {
        role: "super_admin",
        is_super_admin: true,
        email,
        status: "Active",
        emailVerified: userCredential.user.emailVerified,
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
        isEmailVerified,
        sellerStatus: sellerStatusState,
        userRole,
        permissions,
        loading,
        signIn,
        signUp,
        signUpSeller,
        signUpAdmin,
        resetPassword,
        signOut,
        sendVerificationEmail,
        checkEmailVerification,
        signInWithGoogle,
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
