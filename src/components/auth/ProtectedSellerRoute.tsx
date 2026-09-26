import { useState, useEffect } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Mail, RefreshCw, LogOut, ShieldAlert, CheckCircle2, Loader2, ArrowRight } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { motion } from "framer-motion";

const ProtectedSellerRoute = ({ children }: { children: React.ReactNode }) => {
  const { 
    user, 
    isSeller, 
    isAdmin, 
    isEmailVerified, 
    sellerStatus, 
    loading, 
    signOut, 
    sendVerificationEmail, 
    checkEmailVerification 
  } = useAuth();
  
  const { toast } = useToast();
  const [checking, setChecking] = useState(false);
  const [resending, setResending] = useState(false);
  const [countdown, setCountdown] = useState<number>(0);

  // Countdown timer for resend email cooldown
  useEffect(() => {
    if (countdown <= 0) return;
    const timer = setInterval(() => {
      setCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [countdown]);

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="h-10 w-10 rounded-lg bg-primary/20 animate-pulse" />
          <p className="text-sm text-muted-foreground font-body">Loading Seller Portal...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/seller/login" replace />;
  }

  // Admins bypass seller checks for management purposes
  if (isAdmin) {
    return <>{children}</>;
  }

  if (!isSeller) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center px-4">
        <div className="text-center space-y-4 max-w-md rounded-2xl border border-border bg-card p-8 glow-green-sm">
          <h1 className="font-display text-2xl font-bold text-foreground">Access Denied</h1>
          <p className="text-muted-foreground font-body text-sm">
            This section is only accessible to registered sellers. Please register or log in with a seller account.
          </p>
          <div className="flex flex-col gap-2 pt-2">
            <Navigate to="/seller/login" replace />
          </div>
        </div>
      </div>
    );
  }

  // Handle Suspended Sellers
  if (sellerStatus === "SUSPENDED") {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center px-4 bg-grid-pattern">
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-center space-y-5 max-w-md rounded-2xl border border-destructive/30 bg-card p-8 shadow-2xl relative"
        >
          <div className="flex justify-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-destructive/10 text-destructive">
              <ShieldAlert className="h-7 w-7" />
            </div>
          </div>
          <h1 className="font-display text-2xl font-bold text-foreground">Account Suspended</h1>
          <p className="text-muted-foreground font-body text-sm leading-relaxed">
            Your seller account has been suspended by the marketplace administrator. If you believe this is an error, please contact support.
          </p>
          <Button
            variant="outline"
            onClick={() => signOut()}
            className="w-full text-muted-foreground hover:text-foreground"
          >
            <LogOut className="mr-2 h-4 w-4" /> Sign Out
          </Button>
        </motion.div>
      </div>
    );
  }

  // Handle Unverified Email
  if (!isEmailVerified || sellerStatus === "UNVERIFIED") {
    const handleCheckVerification = async () => {
      setChecking(true);
      const verified = await checkEmailVerification();
      setChecking(false);

      if (verified) {
        toast({
          title: "Email Verified! 🎉",
          description: "Your seller account is now verified. Welcome to the portal!",
        });
      } else {
        toast({
          title: "Not Verified Yet",
          description: "We haven't received your email verification yet. Please click the link in your inbox and try again.",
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
          description: error.message || "Failed to resend verification email.",
          variant: "destructive",
        });
        return;
      }

      setCountdown(60);
      toast({
        title: "Verification Email Sent ✉️",
        description: `A fresh verification link has been sent to ${user.email}. Please check your inbox and spam folder.`,
      });
    };

    return (
      <div className="min-h-screen bg-background flex items-center justify-center px-4 bg-grid-pattern">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="w-full max-w-md rounded-2xl border border-border bg-card p-8 md:p-10 shadow-2xl relative text-center space-y-6"
        >
          <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-primary to-transparent" />

          {/* Mail Icon */}
          <div className="flex justify-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10 text-primary glow-green-sm">
              <Mail className="h-8 w-8 animate-bounce" />
            </div>
          </div>

          <div className="space-y-2">
            <h1 className="font-display text-2xl font-bold text-foreground">
              Email Verification <span className="text-gradient-green">Required</span>
            </h1>
            <p className="text-sm text-muted-foreground font-body leading-relaxed">
              We've sent a verification link to:
            </p>
            <p className="text-sm font-semibold text-primary font-mono bg-primary/5 py-1.5 px-3 rounded-lg border border-primary/20 inline-block break-all">
              {user.email}
            </p>
          </div>

          <div className="rounded-xl border border-border bg-secondary/20 p-4 text-xs text-muted-foreground text-left space-y-1.5 font-body">
            <p className="font-semibold text-foreground flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-primary" /> Why is verification required?
            </p>
            <p>
              To protect marketplace buyers and prevent fraudulent project submissions, sellers must confirm ownership of a permanent email address.
            </p>
          </div>

          <div className="space-y-3 pt-2">
            <Button
              variant="hero"
              size="lg"
              className="w-full font-display font-semibold transition-all hover:glow-green"
              onClick={handleCheckVerification}
              disabled={checking}
            >
              {checking ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Checking Status...
                </>
              ) : (
                <>
                  <RefreshCw className="mr-2 h-4 w-4" /> I've Verified My Email — Continue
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
                  <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" /> Sending Email...
                </>
              ) : countdown > 0 ? (
                `Resend in ${countdown}s`
              ) : (
                "Resend Verification Link"
              )}
            </Button>

            <Button
              variant="ghost"
              size="sm"
              onClick={() => signOut()}
              className="w-full text-xs text-muted-foreground hover:text-foreground"
            >
              <LogOut className="mr-1.5 h-3.5 w-3.5" /> Sign Out / Use Another Account
            </Button>
          </div>
        </motion.div>
      </div>
    );
  }

  return <>{children}</>;
};

export default ProtectedSellerRoute;
