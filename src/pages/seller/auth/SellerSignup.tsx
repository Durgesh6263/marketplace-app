import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/useAuth";
import { useNavigate, Link } from "react-router-dom";
import { Lock, Mail, User, Phone, ArrowLeft, Loader2, Store, CheckCircle2, RefreshCw } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import { validateEmailForSeller } from "@/lib/emailValidator";
import { canAttemptSignup, recordSignupAttempt } from "@/lib/rateLimiter";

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

const SellerSignup = () => {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [isVerificationSent, setIsVerificationSent] = useState(false);
  const [checkingVerification, setCheckingVerification] = useState(false);
  const [resending, setResending] = useState(false);
  const [countdown, setCountdown] = useState<number>(0);
  
  const { signUpSeller, signInWithGoogle, sendVerificationEmail, checkEmailVerification } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();

  useEffect(() => {
    if (countdown <= 0) return;
    const interval = setInterval(() => {
      setCountdown((c) => (c > 0 ? c - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [countdown]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !email || !phone || !password) {
      toast({ title: "Validation Error", description: "All fields are required.", variant: "destructive" });
      return;
    }

    if (password.length < 6) {
      toast({ title: "Validation Error", description: "Password must be at least 6 characters.", variant: "destructive" });
      return;
    }

    // 1. Email format and disposable validation
    const emailResult = validateEmailForSeller(email);
    if (!emailResult.valid) {
      toast({
        title: "Invalid Email Address",
        description: emailResult.error || "Please provide a valid permanent email address.",
        variant: "destructive",
      });
      return;
    }

    // 2. Rate limiting check
    const rateCheck = canAttemptSignup();
    if (!rateCheck.allowed) {
      toast({
        title: "Signup Rate Limited",
        description: rateCheck.message,
        variant: "destructive",
      });
      return;
    }

    setLoading(true);
    recordSignupAttempt();
    const { error } = await signUpSeller(emailResult.normalizedEmail!, password, name, phone);
    setLoading(false);

    if (error) {
      toast({ title: "Signup Failed", description: error.message || "An error occurred during signup.", variant: "destructive" });
      return;
    }

    // Show verification pending state
    setIsVerificationSent(true);
    setCountdown(60);
    toast({
      title: "Account Created! ✉️",
      description: "A verification email has been sent. Please verify your email before continuing.",
    });
  };

  const handleGoogleSignup = async () => {
    setGoogleLoading(true);
    const { error } = await signInWithGoogle("seller");
    setGoogleLoading(false);

    if (error) {
      toast({
        title: "Google Sign-In Failed",
        description: error.message || "Could not complete Google Sign-In.",
        variant: "destructive",
      });
      return;
    }

    toast({
      title: "Welcome! 🎉",
      description: "Successfully signed up with your verified Google account.",
    });
    navigate("/seller");
  };

  const handleCheckVerification = async () => {
    setCheckingVerification(true);
    const verified = await checkEmailVerification();
    setCheckingVerification(false);

    if (verified) {
      toast({
        title: "Email Verified! 🎉",
        description: "Welcome to the Seller Portal!",
      });
      navigate("/seller");
    } else {
      toast({
        title: "Verification Pending",
        description: "We haven't detected your email verification yet. Please click the link in your email and try again.",
        variant: "destructive",
      });
    }
  };

  const handleResend = async () => {
    setResending(true);
    const { error } = await sendVerificationEmail();
    setResending(false);

    if (error) {
      toast({
        title: "Resend Failed",
        description: error.message || "Could not resend verification email.",
        variant: "destructive",
      });
      return;
    }

    setCountdown(60);
    toast({
      title: "Verification Email Sent ✉️",
      description: `A new link has been sent to ${email}.`,
    });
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

            {isVerificationSent ? (
              // Verification Link Sent State
              <div className="space-y-6 text-center">
                <div className="space-y-2">
                  <h1 className="font-display text-2xl font-bold text-foreground">
                    Verify Your <span className="text-gradient-green">Email</span>
                  </h1>
                  <p className="text-sm text-muted-foreground font-body leading-relaxed">
                    We've sent a verification link to your email address:
                  </p>
                  <p className="text-sm font-semibold text-primary font-mono bg-primary/5 py-1.5 px-3 rounded-lg border border-primary/20 inline-block break-all">
                    {email}
                  </p>
                </div>

                <div className="rounded-xl border border-border bg-secondary/20 p-4 text-xs text-muted-foreground text-left space-y-1.5 font-body">
                  <p className="font-semibold text-foreground flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 text-primary" /> Verification Required
                  </p>
                  <p>
                    Please verify your email before continuing. Your seller privileges and dashboard will activate once your email ownership is confirmed.
                  </p>
                </div>

                <div className="space-y-3 pt-2">
                  <Button
                    variant="hero"
                    size="lg"
                    className="w-full font-display font-semibold transition-all hover:glow-green"
                    onClick={handleCheckVerification}
                    disabled={checkingVerification}
                  >
                    {checkingVerification ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Verifying...
                      </>
                    ) : (
                      <>
                        <RefreshCw className="mr-2 h-4 w-4" /> I've Verified — Continue
                      </>
                    )}
                  </Button>

                  <Button
                    variant="outline-glow"
                    size="default"
                    className="w-full font-body text-xs"
                    onClick={handleResend}
                    disabled={resending || countdown > 0}
                  >
                    {resending ? (
                      <>
                        <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" /> Resending...
                      </>
                    ) : countdown > 0 ? (
                      `Resend Email in ${countdown}s`
                    ) : (
                      "Resend Verification Email"
                    )}
                  </Button>

                  <Link
                    to="/seller/login"
                    className="inline-block text-xs text-muted-foreground hover:text-primary transition-colors pt-1"
                  >
                    Back to Seller Login
                  </Link>
                </div>
              </div>
            ) : (
              // Standard Signup Form
              <>
                <h1 className="font-display text-3xl font-bold text-foreground text-center mb-1">
                  Seller <span className="text-gradient-green">Sign Up</span>
                </h1>
                <p className="text-sm text-muted-foreground text-center mb-6">
                  Create a seller account and start listing your projects
                </p>

                {/* Continue with Google */}
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  className="w-full mb-6 font-display font-medium border-border hover:bg-secondary/40 transition-colors"
                  onClick={handleGoogleSignup}
                  disabled={googleLoading || loading}
                >
                  {googleLoading ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Connecting to Google...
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
                    <Label htmlFor="name">Full Name</Label>
                    <div className="relative">
                      <User className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <Input
                        id="name"
                        type="text"
                        placeholder="Enter your name"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        className="pl-10 bg-secondary/30 border-border focus-visible:ring-primary"
                        required
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="email">Permanent Email Address</Label>
                    <div className="relative">
                      <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <Input
                        id="email"
                        type="email"
                        placeholder="name@gmail.com"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="pl-10 bg-secondary/30 border-border focus-visible:ring-primary"
                        required
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="phone">Phone Number</Label>
                    <div className="relative">
                      <Phone className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <Input
                        id="phone"
                        type="tel"
                        placeholder="+91 XXXXX XXXXX"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        className="pl-10 bg-secondary/30 border-border focus-visible:ring-primary"
                        required
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="password">Password</Label>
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
                        minLength={6}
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
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Creating Account...
                      </>
                    ) : (
                      "Create Seller Account"
                    )}
                  </Button>
                </form>

                <div className="mt-6 text-center space-y-2">
                  <p className="text-sm text-muted-foreground">
                    Already have a seller account?{" "}
                    <Link to="/seller/login" className="text-primary hover:underline font-medium">
                      Login here
                    </Link>
                  </p>
                </div>
              </>
            )}
          </div>
        </motion.div>
      </main>
      <Footer />
    </div>
  );
};

export default SellerSignup;
