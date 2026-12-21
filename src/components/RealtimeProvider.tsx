import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { db } from "@/integrations/firebase/client";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { useProjectsRealtime } from "@/hooks/useProjects";
import { useBrandingRealtime, useBrandingSync, useBranding } from "@/hooks/useBranding";
import { useAuth } from "@/hooks/useAuth";

const useSellerRequestsRealtime = (enabled: boolean) => {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!enabled) return;
    const unsub = onSnapshot(
      collection(db, "seller_requests"),
      () => {
        queryClient.invalidateQueries({ queryKey: ["seller-requests"] });
      },
      (err) => console.warn("seller_requests realtime error:", err.message)
    );

    return () => unsub();
  }, [enabled, queryClient]);
};

const useOrdersRealtime = (enabled: boolean, sellerUid: string | null) => {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!enabled) return;
    const ordersTarget = sellerUid
      ? query(collection(db, "orders"), where("seller_id", "==", sellerUid))
      : collection(db, "orders");
    const unsub = onSnapshot(
      ordersTarget,
      () => {
        queryClient.invalidateQueries({ queryKey: ["projects"] });
        queryClient.invalidateQueries({ queryKey: ["project"] });
      },
      (err) => console.warn("orders realtime error:", err.message)
    );

    return () => unsub();
  }, [enabled, sellerUid, queryClient]);
};

const useContactSubmissionsRealtime = (enabled: boolean) => {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!enabled) return;
    const unsub = onSnapshot(
      collection(db, "contact_submissions"),
      () => {
        queryClient.invalidateQueries({ queryKey: ["contact-submissions"] });
      },
      (err) => console.warn("contact_submissions realtime error:", err.message)
    );

    return () => unsub();
  }, [enabled, queryClient]);
};

const RealtimeProvider = ({ children }: { children: React.ReactNode }) => {
  const { data: branding } = useBranding();
  const { user, isAdmin, isSeller, hasPermission, loading } = useAuth();

  const canViewSellerRequests = !loading && Boolean(user) && isAdmin && hasPermission("sellers.view");
  const canViewAllOrders = !loading && Boolean(user) && isAdmin && hasPermission("orders.view");
  const canViewOrders = canViewAllOrders || (!loading && Boolean(user) && isSeller);
  const sellerOrdersUid = !canViewAllOrders && isSeller && user ? user.uid : null;
  const canViewContacts = !loading && Boolean(user) && isAdmin && hasPermission("content.contact_submissions");

  useProjectsRealtime();
  useSellerRequestsRealtime(canViewSellerRequests);
  useOrdersRealtime(canViewOrders, sellerOrdersUid);
  useContactSubmissionsRealtime(canViewContacts);
  useBrandingRealtime();
  useBrandingSync(branding?.favicon_url, branding?.site_name);

  return <>{children}</>;
};

export default RealtimeProvider;
