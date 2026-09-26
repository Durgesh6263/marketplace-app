import { useState } from "react";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/useAuth";
import { useNavigate, Link } from "react-router-dom";
import { Lock, Mail, ArrowLeft, Loader2, Store } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { doc, getDoc } from "firebase/firestore";
import { db, auth } from "@/integrations/firebase/client";
import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import { canAttemptLogin, recordFailedLogin, clearFailedLogin } from "@/lib/rateLimiter";

const GoogleIcon = () => (
  <svg className="h-4 w-4 mr-2" viewBox="0 0 24 24">
    <path
      fill="#4285F4"
      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.8-2.4 3.65v3.03h3.88c2.27-2.09 3.665-5.17 3.665-9.12z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.03c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.13C3.27 21.43 7.34 24 12 24z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.29c-.25-.72-.38-1.49-.38-2.29s.13-1.57.38-2.29V6.57H1.25C.45 8.16 0 10.02 0 12s.45 3.84 1.25 5.43l4.03-3.14z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.34 0 3.27 2.57 1.25 6.57l4.03 3.14c.95-2.83 3.6-4.96 6.72-4.96z"
    />
  </svg>
);

const SellerLogin = () => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  
  const { signIn, signInWithGoogle, signOut } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();

  const handleGoogleLogin = async () => {
    setGoogleLoading(true);
    const { error } = await signInWithGoogle("seller");
    setGoogleLoading(false);

    if (error) {
      toast({
        title: "Google Sign-In Failed",
        description: error.message || "Could not log in with Google.",
        variant: "destructive",
      });
      return;
    }

    toast({ title: "Welcome back! 👋", description: "Logged in via Google." });
    navigate("/seller");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      toast({ title: "Validation Error", description: "Please enter your email and password.", variant: "destructive" });
      return;
    }

    // Rate limiting check
    const rateCheck = canAttemptLogin(email);
    if (!rateCheck.allowed) {
      toast({
        title: "Login Locked",
        description: rateCheck.message,
        variant: "destructive",
      });
      return;
    }

    setLoading(true);
    const { error } = await signIn(email, password);

    if (error) {
      recordFailedLogin(email);
      toast({ title: "Login Failed", description: error.message || "Invalid credentials.", variant: "destructive" });
      setLoading(false);
      return;
    }

    clearFailedLogin(email);

    // Direct role check immediately after sign in
    try {
      const currentUser = auth.currentUser;
      if (currentUser) {
        // Reload user to verify emailVerified state
        try {
          await currentUser.reload();
        } catch {
          // ignore
        }

        const docRef = doc(db, "user_roles", currentUser.uid);
        const docSnap = await getDoc(docRef);
        
        if (docSnap.exists() && (docSnap.data().role === "seller" || docSnap.data().role === "admin" || docSnap.data().role === "super_admin")) {
          if (!currentUser.emailVerified && docSnap.data().role === "seller") {
            toast({
              title: "Email Verification Required",
              description: "Please verify your email address before continuing to the dashboard.",
            });
          } else {
            toast({ title: "Welcome back! 👋", description: "Successfully logged in to the Seller Portal." });
          }
          navigate("/seller");
        } else {
          // Not authorized as seller
          await signOut();
          toast({
            title: "Access Denied",
            description: "This account is not registered as a seller. Please sign up to become a seller.",
            variant: "destructive"
          });
        }
      } else {
        toast({ title: "Error", description: "User session not found.", variant: "destructive" });
      }
    } catch (err: any) {
      console.error("Direct role check error during login:", err);
      await signOut();
      toast({ title: "Error", description: "Could not verify user role. Please try again.", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background flex flex-col justify-between">
      <Navbar />
      <main className="flex-1 flex items-center justify-center pt-24 pb-12 px-4 bg-grid-pattern">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="w-full max-w-md"
        >
          {/* Back button */}
          <Link
            to="/sell-with-us"
            className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors mb-6"
          >
            <ArrowLeft className="h-4 w-4" /> Sell with Us info
          </Link>

          <div className="rounded-2xl border border-border bg-card p-8 md:p-10 shadow-2xl relative overflow-hidden">
            <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-primary to-transparent" />
            
            {/* Logo */}
            <div className="flex justify-center mb-6">
              <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-primary/10 text-primary glow-green-sm">
                <Store className="h-7 w-7" />
              </div>
            </div>

            <h1 className="font-display text-3xl font-bold text-foreground text-center mb-1">
              Seller <span className="text-gradient-green">Login</span>
            </h1>
            <p className="text-sm text-muted-foreground text-center mb-6">
              Sign in to manage your projects and view earnings
            </p>

            {/* Continue with Google */}
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="w-full mb-6 font-display font-medium border-border hover:bg-secondary/40 transition-colors"
              onClick={handleGoogleLogin}
              disabled={googleLoading || loading}
            >
              {googleLoading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Signing In with Google...
                </>
              ) : (
                <>
                  <GoogleIcon /> Continue with Google
                </>
              )}
            </Button>

            <div className="relative mb-6">
              <div className="absolute inset-0 flex items-center">
                <span className="w-full border-t border-border" />
              </div>
              <div className="relative flex justify-center text-xs uppercase">
                <span className="bg-card px-3 text-muted-foreground font-body">Or with email</span>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="email">Email Address</Label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="email"
                    type="email"
                    placeholder="seller@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="pl-10 bg-secondary/30 border-border focus-visible:ring-primary"
                    required
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="password">Password</Label>
                  <Link
                    to="/seller/forgot-password"
                    className="text-xs text-muted-foreground hover:text-primary transition-colors"
                  >
                    Forgot Password?
                  </Link>
                </div>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="password"
                    type="password"
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="pl-10 bg-secondary/30 border-border focus-visible:ring-primary"
                    required
                  />
                </div>
              </div>

              <Button
                type="submit"
                variant="hero"
                size="lg"
                className="w-full mt-2 font-display font-semibold transition-all hover:glow-green"
                disabled={loading || googleLoading}
              >
                {loading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Logging In...
                  </>
                ) : (
                  "Log In"
                )}
              </Button>
            </form>

            <div className="mt-6 text-center">
              <p className="text-sm text-muted-foreground">
                Don't have a seller account yet?{" "}
                <Link to="/seller/signup" className="text-primary hover:underline font-medium">
                  Register here
                </Link>
              </p>
            </div>
          </div>
        </motion.div>
      </main>
      <Footer />
    </div>
  );
};

export default SellerLogin;
