import { Navigate, Link } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { PermissionKey } from "@/types/permissions";
import { ShieldAlert, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";

interface ProtectedAdminRouteProps {
  children: React.ReactNode;
  requiredPermission?: PermissionKey;
  requiredPermissions?: PermissionKey[];
  requireSuperAdmin?: boolean;
}

const ProtectedAdminRoute = ({ 
  children, 
  requiredPermission, 
  requiredPermissions,
  requireSuperAdmin 
}: ProtectedAdminRouteProps) => {
  const { user, isAdmin, isSuperAdmin, hasPermission, hasAnyPermission, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="h-10 w-10 rounded-lg bg-primary/20 animate-pulse" />
          <p className="text-sm text-muted-foreground">Loading...</p>
        </div>
      </div>
    );
  }

  if (!user || !isAdmin) {
    return <Navigate to="/admin/login" replace />;
  }

  if (requireSuperAdmin && !isSuperAdmin) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <div className="max-w-md w-full rounded-2xl border border-destructive/20 bg-card p-8 text-center space-y-4 shadow-lg">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-xl bg-destructive/10 text-destructive">
            <ShieldAlert className="h-8 w-8" />
          </div>
          <h2 className="text-xl font-bold text-foreground">Super Admin Access Required</h2>
          <p className="text-sm text-muted-foreground">
            This administration section is restricted to the Super Administrator.
          </p>
          <div className="pt-2">
            <Button asChild variant="outline" className="gap-2">
              <Link to="/admin">
                <ArrowLeft className="h-4 w-4" /> Return to Dashboard
              </Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (requiredPermission && !hasPermission(requiredPermission)) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <div className="max-w-md w-full rounded-2xl border border-destructive/20 bg-card p-8 text-center space-y-4 shadow-lg">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-xl bg-destructive/10 text-destructive">
            <ShieldAlert className="h-8 w-8" />
          </div>
          <h2 className="text-xl font-bold text-foreground">Access Denied</h2>
          <p className="text-sm text-muted-foreground">
            You do not have the required permission ({requiredPermission}) to view or manage this section.
          </p>
          <div className="pt-2">
            <Button asChild variant="outline" className="gap-2">
              <Link to="/admin">
                <ArrowLeft className="h-4 w-4" /> Return to Dashboard
              </Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (requiredPermissions && requiredPermissions.length > 0 && !hasAnyPermission(requiredPermissions)) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <div className="max-w-md w-full rounded-2xl border border-destructive/20 bg-card p-8 text-center space-y-4 shadow-lg">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-xl bg-destructive/10 text-destructive">
            <ShieldAlert className="h-8 w-8" />
          </div>
          <h2 className="text-xl font-bold text-foreground">Access Denied</h2>
          <p className="text-sm text-muted-foreground">
            You do not have sufficient permissions to access this administrative resource.
          </p>
          <div className="pt-2">
            <Button asChild variant="outline" className="gap-2">
              <Link to="/admin">
                <ArrowLeft className="h-4 w-4" /> Return to Dashboard
              </Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
};

export default ProtectedAdminRoute;
