import { useState, useEffect } from "react";
import { db } from "@/integrations/firebase/client";
import { collection, getDocs, updateDoc, deleteDoc, doc, query, where, orderBy, getDoc } from "firebase/firestore";
import { useAuth } from "@/hooks/useAuth";
import { logAdminActivity } from "@/lib/auditLogger";
import { PRIMARY_SUPER_ADMIN_EMAIL } from "@/types/permissions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { 
  Users, 
  Search, 
  Eye, 
  UserMinus, 
  UserCheck, 
  Trash2, 
  Store, 
  Loader2, 
  Clock, 
  CheckCircle, 
  XCircle, 
  AlertTriangle,
  Award,
  TrendingUp,
  FolderOpen,
  Shield,
  Pencil,
  KeyRound
} from "lucide-react";
import { motion } from "framer-motion";
import { PERMISSION_CATEGORIES, PermissionKey, getAllPermissions } from "@/types/permissions";
import { deleteSubAdmin, toggleSubAdminStatus, updateSubAdminPermissions, updateSubAdminProfile } from "@/lib/subAdminService";

interface UserProfile {
  id: string;
  name: string;
  email: string;
  phone?: string;
  role: "user" | "seller" | "admin" | "super_admin" | "sub_admin";
  status: "Active" | "Suspended" | "UNVERIFIED" | "PENDING";
  emailVerified?: boolean;
  created_at?: any;
  totalProjects?: number;
  totalPurchases?: number;
  is_super_admin?: boolean;
  permissions?: PermissionKey[];
}

interface SellerStats {
  totalUploaded: number;
  approvedCount: number;
  pendingCount: number;
  rejectedCount: number;
  totalSales: number;
  totalEarnings: number;
  projects: any[];
}

const AdminUsers = () => {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  
  const [selectedUser, setSelectedUser] = useState<UserProfile | null>(null);
  const [profileDialogOpen, setProfileDialogOpen] = useState(false);
  const [sellerStats, setSellerStats] = useState<SellerStats | null>(null);
  const [loadingSellerStats, setLoadingSellerStats] = useState(false);

  // Sub-Admin Management Dialog States
  const [deleteSubAdminDialogOpen, setDeleteSubAdminDialogOpen] = useState(false);
  const [subAdminToDelete, setSubAdminToDelete] = useState<UserProfile | null>(null);
  const [deletingSubAdmin, setDeletingSubAdmin] = useState(false);

  const [editSubAdminOpen, setEditSubAdminOpen] = useState(false);
  const [editingSubAdmin, setEditingSubAdmin] = useState<UserProfile | null>(null);
  const [editName, setEditName] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [savingSubAdmin, setSavingSubAdmin] = useState(false);

  const [permModalOpen, setPermModalOpen] = useState(false);
  const [permSubAdmin, setPermSubAdmin] = useState<UserProfile | null>(null);
  const [assignedPerms, setAssignedPerms] = useState<PermissionKey[]>([]);
  const [savingPerms, setSavingPerms] = useState(false);

  const { toast } = useToast();
  const { isSuperAdmin, hasPermission } = useAuth();
  const canDisable = isSuperAdmin || hasPermission("users.disable");
  const canDelete = isSuperAdmin || hasPermission("users.delete");

  const fetchUsers = async () => {
    setLoading(true);
    try {
      const snapshot = await getDocs(collection(db, "user_roles"));
      const projectsSnap = await getDocs(collection(db, "projects"));
      const ordersSnap = await getDocs(collection(db, "orders"));

      // Pre-calculate project counts per seller
      const sellerProjectsMap: Record<string, number> = {};
      projectsSnap.forEach((doc) => {
        const data = doc.data();
        if (data.seller_id) {
          sellerProjectsMap[data.seller_id] = (sellerProjectsMap[data.seller_id] || 0) + 1;
        }
      });

      // Pre-calculate paid purchase counts per user email
      const buyerPurchasesMap: Record<string, number> = {};
      ordersSnap.forEach((doc) => {
        const data = doc.data();
        if ((data.status === "paid" || data.status === "completed") && data.buyer_email) {
          const email = data.buyer_email.toLowerCase();
          buyerPurchasesMap[email] = (buyerPurchasesMap[email] || 0) + 1;
        }
      });

      const items = snapshot.docs.map((d) => {
        const data = d.data();
        const role = data.role || "user";
        const email = data.email || "";
        const id = d.id;
        const isSuper = data.is_super_admin === true || role === "super_admin" || email.toLowerCase() === PRIMARY_SUPER_ADMIN_EMAIL.toLowerCase();

        const isEmailVerified = data.emailVerified === true || isSuper;

        return {
          id,
          name: data.name || data.email?.split("@")[0] || "Anonymous",
          email,
          phone: data.phone || "",
          role,
          status: data.status || "Active",
          emailVerified: isEmailVerified,
          created_at: data.created_at || null,
          totalProjects: role === "seller" ? (sellerProjectsMap[id] || 0) : 0,
          totalPurchases: buyerPurchasesMap[email.toLowerCase()] || 0,
          is_super_admin: isSuper,
          permissions: Array.isArray(data.permissions) ? data.permissions : [],
        } as UserProfile;
      });
      setUsers(items);
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  const handleStatusChange = async (userId: string, currentStatus: "Active" | "Suspended", userRole?: string, userEmail?: string) => {
    const isProtectedAdmin = 
      userRole === "admin" || 
      userRole === "super_admin" || 
      userRole === "sub_admin" || 
      userEmail?.toLowerCase() === PRIMARY_SUPER_ADMIN_EMAIL.toLowerCase();

    if (isProtectedAdmin) {
      toast({ title: "Action Forbidden", description: "Super Admin and Administrator accounts are permanently protected and cannot be suspended.", variant: "destructive" });
      return;
    }

    if (!canDisable) {
      toast({ title: "Permission Denied", description: "You do not have permission to disable or activate users.", variant: "destructive" });
      return;
    }

    const newStatus = currentStatus === "Active" ? "Suspended" : "Active";
    try {
      await updateDoc(doc(db, "user_roles", userId), { status: newStatus });
      setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, status: newStatus } : u)));
      
      await logAdminActivity({
        action: newStatus === "Suspended" ? "Suspended User" : "Activated User",
        target_type: "user",
        target_id: userId,
        target_label: userEmail || userId,
        details: { previousStatus: currentStatus, newStatus },
      });

      toast({ 
        title: newStatus === "Suspended" ? "User Suspended 🚫" : "User Activated ✅", 
        description: `Account has been marked as ${newStatus.toLowerCase()}.` 
      });
    } catch (err: any) {
      toast({ title: "Status Change Failed", description: err.message, variant: "destructive" });
    }
  };

  const handleDeleteUser = async (userId: string, name: string, userRole?: string, userEmail?: string) => {
    const isProtectedAdmin = 
      userRole === "admin" || 
      userRole === "super_admin" || 
      userRole === "sub_admin" || 
      userEmail?.toLowerCase() === PRIMARY_SUPER_ADMIN_EMAIL.toLowerCase();

    if (isProtectedAdmin) {
      toast({ title: "Action Forbidden", description: "Super Admin and Administrator accounts are permanently protected and cannot be deleted.", variant: "destructive" });
      return;
    }

    if (!canDelete) {
      toast({ title: "Permission Denied", description: "You do not have permission to delete users.", variant: "destructive" });
      return;
    }

    if (!confirm(`Are you sure you want to delete ${name}'s profile document?`)) return;
    try {
      await deleteDoc(doc(db, "user_roles", userId));
      setUsers((prev) => prev.filter((u) => u.id !== userId));

      await logAdminActivity({
        action: "Deleted User Profile",
        target_type: "user",
        target_id: userId,
        target_label: `${name} (${userEmail || "no-email"})`,
        details: { userName: name, userRole },
      });

      toast({ title: "Deleted User Profile", description: "The database record was deleted." });
    } catch (err: any) {
      toast({ title: "Delete Failed", description: err.message, variant: "destructive" });
    }
  };

  const handleOpenDeleteSubAdmin = (user: UserProfile) => {
    setSubAdminToDelete(user);
    setDeleteSubAdminDialogOpen(true);
  };

  const handleConfirmDeleteSubAdmin = async () => {
    if (!subAdminToDelete) return;
    setDeletingSubAdmin(true);
    try {
      const res = await deleteSubAdmin(subAdminToDelete.id, subAdminToDelete.email);
      if (!res.success) {
        toast({ title: "Delete Failed", description: res.error, variant: "destructive" });
        return;
      }
      toast({
        title: "Sub-Admin Deleted",
        description: `Sub-Admin account ${subAdminToDelete.name} has been permanently deleted and administrative access revoked.`,
      });
      setDeleteSubAdminDialogOpen(false);
      setSubAdminToDelete(null);
      await fetchUsers();
    } catch (err: any) {
      toast({ title: "Delete Failed", description: err.message, variant: "destructive" });
    } finally {
      setDeletingSubAdmin(false);
    }
  };

  const handleOpenEditSubAdmin = (user: UserProfile) => {
    setEditingSubAdmin(user);
    setEditName(user.name);
    setEditPhone(user.phone || "");
    setEditSubAdminOpen(true);
  };

  const handleSaveSubAdmin = async () => {
    if (!editingSubAdmin) return;
    if (!editName.trim()) {
      toast({ title: "Validation Error", description: "Name is required.", variant: "destructive" });
      return;
    }
    setSavingSubAdmin(true);
    try {
      const res = await updateSubAdminProfile(
        editingSubAdmin.id,
        {
          name: editName.trim(),
          phone: editPhone.trim(),
        },
        editingSubAdmin.email
      );
      if (!res.success) {
        toast({ title: "Update Failed", description: res.error, variant: "destructive" });
        return;
      }
      toast({ title: "Sub-Admin Updated", description: "Sub-Admin profile updated successfully." });
      setEditSubAdminOpen(false);
      setEditingSubAdmin(null);
      await fetchUsers();
    } catch (err: any) {
      toast({ title: "Update Failed", description: err.message, variant: "destructive" });
    } finally {
      setSavingSubAdmin(false);
    }
  };

  const handleOpenPermissions = (user: UserProfile) => {
    setPermSubAdmin(user);
    setAssignedPerms(user.permissions || []);
    setPermModalOpen(true);
  };

  const handleTogglePerm = (key: PermissionKey) => {
    setAssignedPerms((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const handleSelectAllPerms = () => {
    setAssignedPerms(getAllPermissions());
  };

  const handleClearAllPerms = () => {
    setAssignedPerms([]);
  };

  const handleSavePermissions = async () => {
    if (!permSubAdmin) return;
    setSavingPerms(true);
    try {
      const res = await updateSubAdminPermissions(
        permSubAdmin.id,
        assignedPerms,
        permSubAdmin.email
      );
      if (!res.success) {
        toast({ title: "Update Failed", description: res.error, variant: "destructive" });
        return;
      }
      toast({
        title: "Permissions Updated",
        description: `Updated permissions for ${permSubAdmin.name}.`,
      });
      setPermModalOpen(false);
      setPermSubAdmin(null);
      await fetchUsers();
    } catch (err: any) {
      toast({ title: "Update Failed", description: err.message, variant: "destructive" });
    } finally {
      setSavingPerms(false);
    }
  };

  const handleToggleSubAdminStatus = async (user: UserProfile) => {
    try {
      const res = await toggleSubAdminStatus(user.id, user.status, user.email);
      if (!res.success) {
        toast({ title: "Action Failed", description: res.error, variant: "destructive" });
        return;
      }
      toast({
        title: res.newStatus === "Suspended" ? "Sub-Admin Deactivated 🚫" : "Sub-Admin Activated ✅",
        description: `${user.name} is now ${res.newStatus?.toLowerCase()}.`,
      });
      await fetchUsers();
    } catch (err: any) {
      toast({ title: "Action Failed", description: err.message, variant: "destructive" });
    }
  };

  // Click View Profile
  const handleViewProfile = async (user: UserProfile) => {
    setSelectedUser(user);
    setProfileDialogOpen(true);
    
    if (user.role === "seller") {
      setLoadingSellerStats(true);
      setSellerStats(null);
      try {
        // Fetch projects by this seller
        const qProjects = query(collection(db, "projects"), where("seller_id", "==", user.id));
        const projSnap = await getDocs(qProjects);
        
        const projects: any[] = [];
        let approvedCount = 0;
        let pendingCount = 0;
        let rejectedCount = 0;
        let totalSales = 0;
        let totalEarnings = 0;

        projSnap.forEach((d) => {
          const data = d.data();
          const projStatus = (data.status || "Draft").toLowerCase();
          const sales = data.total_sales || 0;
          const price = data.price || 0;
          
          if (projStatus === "approved") approvedCount++;
          else if (projStatus === "submitted" || projStatus === "under review") pendingCount++;
          else if (projStatus === "rejected") rejectedCount++;
          
          totalSales += sales;
          totalEarnings += (sales * price * 0.4); // Cumulative earnings 40%

          projects.push({
            id: d.id,
            title: data.title || "Untitled",
            status: data.status || "Draft",
            total_sales: sales,
            price: price,
            created_at: data.created_at || null
          });
        });

        // Try getting exact earnings from verified orders
        const qOrders = query(
          collection(db, "orders"), 
          where("seller_id", "==", user.id),
          where("status", "==", "paid")
        );
        const ordersSnap = await getDocs(qOrders);
        if (!ordersSnap.empty) {
          let orderEarnings = 0;
          ordersSnap.forEach((d) => {
            const data = d.data();
            orderEarnings += (data.seller_earning !== undefined ? data.seller_earning : ((data.amount || 0) * 0.4));
          });
          totalEarnings = orderEarnings;
        }

        setSellerStats({
          totalUploaded: projSnap.size,
          approvedCount,
          pendingCount,
          rejectedCount,
          totalSales,
          totalEarnings,
          projects
        });
      } catch (err) {
        console.error("Error loading seller details:", err);
      } finally {
        setLoadingSellerStats(false);
      }
    }
  };

  const formatDate = (dateVal: any) => {
    if (!dateVal) return "N/A";
    const date = dateVal.toDate ? dateVal.toDate() : new Date(dateVal);
    return date.toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric"
    });
  };

  // Filtering
  const filteredUsers = users.filter((u) => {
    const matchSearch = 
      u.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
      u.email.toLowerCase().includes(searchTerm.toLowerCase());
      
    const isSuper = u.role === "super_admin" || u.is_super_admin === true || u.email?.toLowerCase() === PRIMARY_SUPER_ADMIN_EMAIL.toLowerCase();
    const isSub = (u.role === "sub_admin" || u.role === "admin") && !isSuper;

    let matchRole = true;
    if (roleFilter === "user") matchRole = u.role === "user";
    else if (roleFilter === "seller") matchRole = u.role === "seller";
    else if (roleFilter === "super_admin") matchRole = isSuper;
    else if (roleFilter === "sub_admin") matchRole = isSub;
    else if (roleFilter === "admin") matchRole = isSuper || isSub;
    else matchRole = true;

    let matchStatus = true;
    if (statusFilter === "Active") matchStatus = u.status === "Active";
    else if (statusFilter === "Suspended") matchStatus = u.status === "Suspended";
    else if (statusFilter === "verified") matchStatus = u.emailVerified === true;
    else if (statusFilter === "unverified") matchStatus = u.emailVerified !== true;
    else matchStatus = true;
    
    return matchSearch && matchRole && matchStatus;
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold text-foreground">Users Directory</h1>
          <p className="text-sm text-muted-foreground font-body">Manage buyer roles, merchant sellers, and security status</p>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-col sm:flex-row gap-4">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search by name or email..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-10 bg-card border-border font-body"
          />
        </div>

        <div className="flex gap-2">
          <Select value={roleFilter} onValueChange={setRoleFilter}>
            <SelectTrigger className="w-36 bg-card border-border font-body">
              <SelectValue placeholder="Role" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Roles</SelectItem>
              <SelectItem value="user">Buyer</SelectItem>
              <SelectItem value="seller">Seller</SelectItem>
              <SelectItem value="sub_admin">Sub-Admin</SelectItem>
              <SelectItem value="super_admin">Super Admin</SelectItem>
              <SelectItem value="admin">All Admins</SelectItem>
            </SelectContent>
          </Select>

          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-36 bg-card border-border font-body">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              <SelectItem value="Active">Active</SelectItem>
              <SelectItem value="Suspended">Suspended</SelectItem>
              <SelectItem value="verified">Email: Verified</SelectItem>
              <SelectItem value="unverified">Email: Unverified</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Directory Table */}
      {loading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-16 rounded-xl border border-border bg-card animate-pulse" />
          ))}
        </div>
      ) : filteredUsers.length === 0 ? (
        <div className="rounded-xl border border-border bg-card p-12 text-center font-body text-muted-foreground">
          No users matching criteria found.
        </div>
      ) : (
        <div className="rounded-xl border border-border bg-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-border bg-secondary/20">
                  <th className="px-5 py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground font-body">Name</th>
                  <th className="px-5 py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground font-body">Email</th>
                  <th className="px-5 py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground font-body">Role</th>
                  <th className="px-5 py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground font-body">Email Status</th>
                  <th className="px-5 py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground font-body text-center">Projects</th>
                  <th className="px-5 py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground font-body text-center">Purchases</th>
                  <th className="px-5 py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground font-body">Join Date</th>
                  <th className="px-5 py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground font-body">Status</th>
                  <th className="px-5 py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground font-body">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((userProfile, idx) => {
                  const roleColors: Record<string, string> = {
                    super_admin: "bg-amber-500/10 text-amber-400 border border-amber-500/20 font-semibold",
                    admin: "bg-purple-500/10 text-purple-400 border border-purple-500/20 font-semibold",
                    sub_admin: "bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 font-semibold",
                    seller: "bg-primary/10 text-primary border border-primary/20",
                    user: "bg-blue-500/10 text-blue-400 border border-blue-500/20",
                  };
                  const statusColors: Record<string, string> = {
                    Active: "bg-primary/10 text-primary border border-primary/20",
                    Suspended: "bg-destructive/10 text-destructive border border-destructive/20"
                  };

                  const isSuperAdminRow = 
                    userProfile.role === "super_admin" || 
                    userProfile.is_super_admin === true || 
                    userProfile.email?.toLowerCase() === PRIMARY_SUPER_ADMIN_EMAIL.toLowerCase();

                  const isSubAdminRow = 
                    (userProfile.role === "sub_admin" || userProfile.role === "admin") && !isSuperAdminRow;

                  return (
                    <motion.tr
                      key={userProfile.id}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ delay: idx * 0.03 }}
                      className="border-b border-border hover:bg-secondary/20 transition-colors"
                    >
                      <td className="px-5 py-4 text-sm font-semibold text-foreground">
                        {userProfile.name}
                      </td>
                      <td className="px-5 py-4 text-sm text-muted-foreground font-body">
                        {userProfile.email}
                      </td>
                      <td className="px-5 py-4">
                        <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium font-body ${roleColors[userProfile.role] || roleColors.user}`}>
                          {isSuperAdminRow
                            ? "Super Admin"
                            : isSubAdminRow
                            ? "Sub Admin"
                            : userProfile.role === "user"
                            ? "Buyer"
                            : userProfile.role.charAt(0).toUpperCase() + userProfile.role.slice(1)}
                        </span>
                      </td>
                      <td className="px-5 py-4">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium font-body ${
                            userProfile.emailVerified
                              ? "bg-primary/10 text-primary border border-primary/20"
                              : "bg-amber-500/10 text-amber-400 border border-amber-500/20"
                          }`}
                        >
                          {userProfile.emailVerified ? (
                            <>
                              <CheckCircle className="h-3 w-3" /> Verified
                            </>
                          ) : (
                            <>
                              <AlertTriangle className="h-3 w-3" /> Unverified
                            </>
                          )}
                        </span>
                      </td>
                      <td className="px-5 py-4 text-center text-sm font-semibold text-foreground font-body">
                        {userProfile.role === "seller" ? userProfile.totalProjects : "—"}
                      </td>
                      <td className="px-5 py-4 text-center text-sm font-semibold text-foreground font-body">
                        {userProfile.totalPurchases || 0}
                      </td>
                      <td className="px-5 py-4 text-xs text-muted-foreground font-body">
                        {formatDate(userProfile.created_at)}
                      </td>
                      <td className="px-5 py-4">
                        <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold font-body ${statusColors[userProfile.status] || statusColors.Active}`}>
                          {userProfile.status}
                        </span>
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-1.5">
                          {/* View Action - always available */}
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleViewProfile(userProfile)}
                            className="text-primary hover:text-primary hover:bg-primary/10 h-8 w-8 p-0"
                            title="View Profile Details"
                          >
                            <Eye className="h-4 w-4" />
                          </Button>

                          {isSuperAdminRow ? (
                            /* Super Admin: View + Protected Badge only. No Delete, No Deactivate, No Edit Role */
                            <span 
                              className="inline-flex items-center gap-1 rounded-md bg-secondary/50 px-2.5 py-1 text-xs font-medium text-muted-foreground border border-border" 
                              title="Super Admin account is permanently protected and cannot be deleted, deactivated, or edited."
                            >
                              <Shield className="h-3.5 w-3.5 text-primary" />
                              Protected
                            </span>
                          ) : isSubAdminRow ? (
                            /* Sub-Admin Row: Super Admin can View, Edit, Permissions, Deactivate, Delete */
                            isSuperAdmin ? (
                              <>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleOpenEditSubAdmin(userProfile)}
                                  className="text-foreground/80 hover:text-foreground hover:bg-secondary/40 h-8 w-8 p-0"
                                  title="Edit Sub-Admin Details"
                                >
                                  <Pencil className="h-4 w-4" />
                                </Button>

                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleOpenPermissions(userProfile)}
                                  className="text-foreground/80 hover:text-foreground hover:bg-secondary/40 h-8 w-8 p-0"
                                  title="Manage Sub-Admin Permissions"
                                >
                                  <KeyRound className="h-4 w-4" />
                                </Button>

                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleToggleSubAdminStatus(userProfile)}
                                  className={userProfile.status === "Active" ? "text-amber-500 hover:bg-amber-500/10 h-8 w-8 p-0" : "text-primary hover:bg-primary/10 h-8 w-8 p-0"}
                                  title={userProfile.status === "Active" ? "Deactivate Sub-Admin" : "Activate Sub-Admin"}
                                >
                                  {userProfile.status === "Active" ? <UserMinus className="h-4 w-4" /> : <UserCheck className="h-4 w-4" />}
                                </Button>

                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleOpenDeleteSubAdmin(userProfile)}
                                  className="text-destructive hover:bg-destructive/10 h-8 w-8 p-0"
                                  title="Delete Sub-Admin"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </>
                            ) : (
                              <span 
                                className="inline-flex items-center gap-1 rounded-md bg-secondary/50 px-2.5 py-1 text-xs font-medium text-muted-foreground border border-border" 
                                title="Sub-Admin accounts can only be managed by Super Admin."
                              >
                                <Shield className="h-3.5 w-3.5 text-muted-foreground" />
                                Protected
                              </span>
                            )
                          ) : (
                            /* Standard User / Seller Rows */
                            <>
                              {canDisable && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleStatusChange(userProfile.id, userProfile.status, userProfile.role, userProfile.email)}
                                  className={userProfile.status === "Active" ? "text-destructive hover:bg-destructive/10 h-8 w-8 p-0" : "text-primary hover:bg-primary/10 h-8 w-8 p-0"}
                                  title={userProfile.status === "Active" ? "Suspend Account" : "Activate Account"}
                                >
                                  {userProfile.status === "Active" ? <UserMinus className="h-4 w-4" /> : <UserCheck className="h-4 w-4" />}
                                </Button>
                              )}

                              {canDelete && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleDeleteUser(userProfile.id, userProfile.name, userProfile.role, userProfile.email)}
                                  className="text-destructive hover:bg-destructive/10 h-8 w-8 p-0"
                                  title="Delete User Record"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </motion.tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* View Profile Overlay Dialog */}
      <Dialog open={profileDialogOpen} onOpenChange={setProfileDialogOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto border-border bg-card text-foreground">
          <DialogHeader className="border-b border-border pb-4">
            <DialogTitle className="font-display text-xl flex items-center gap-2">
              {selectedUser?.role === "seller" ? <Store className="h-5 w-5 text-primary animate-pulse" /> : <Users className="h-5 w-5 text-muted-foreground" />}
              {selectedUser?.role === "seller" ? "Seller Information & Stats" : "User Profile Details"}
            </DialogTitle>
          </DialogHeader>

          {selectedUser && (
            <div className="space-y-6 pt-4">
              {/* User Identity Details */}
              <div className="grid gap-4 md:grid-cols-2 rounded-xl border border-border bg-secondary/10 p-5 font-body">
                <div>
                  <p className="text-xs uppercase tracking-wider text-muted-foreground mb-1">Full Name</p>
                  <p className="text-sm font-semibold text-foreground">{selectedUser.name}</p>
                </div>
                <div>
                  <p className="text-xs uppercase tracking-wider text-muted-foreground mb-1">Email Address</p>
                  <p className="text-sm text-foreground">{selectedUser.email}</p>
                </div>
                <div>
                  <p className="text-xs uppercase tracking-wider text-muted-foreground mb-1">Mobile Phone</p>
                  <p className="text-sm text-foreground">{selectedUser.phone || "N/A"}</p>
                </div>
                <div>
                  <p className="text-xs uppercase tracking-wider text-muted-foreground mb-1">Join Date</p>
                  <p className="text-sm text-foreground">{formatDate(selectedUser.created_at)}</p>
                </div>
                <div>
                  <p className="text-xs uppercase tracking-wider text-muted-foreground mb-1">Account Role</p>
                  <p className="text-sm font-semibold text-foreground capitalize">
                    {selectedUser.role === "user" ? "Buyer" : selectedUser.role}
                  </p>
                </div>
                <div>
                  <p className="text-xs uppercase tracking-wider text-muted-foreground mb-1">Email Verification</p>
                  <p className={`text-sm font-semibold flex items-center gap-1.5 ${selectedUser.emailVerified ? "text-primary" : "text-amber-400"}`}>
                    {selectedUser.emailVerified ? <CheckCircle className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
                    {selectedUser.emailVerified ? "Verified (Confirmed)" : "Unverified (Pending)"}
                  </p>
                </div>
                <div>
                  <p className="text-xs uppercase tracking-wider text-muted-foreground mb-1">Security Status</p>
                  <p className="text-sm font-semibold text-foreground">{selectedUser.status}</p>
                </div>
              </div>

              {/* Seller-Specific Aggregated Metrics */}
              {selectedUser.role === "seller" && (
                <div className="space-y-6">
                  <h3 className="text-base font-bold border-b border-border pb-2 text-primary font-display">Merchant Performance Summary</h3>
                  
                  {loadingSellerStats ? (
                    <div className="flex items-center justify-center py-12">
                      <Loader2 className="h-6 w-6 animate-spin text-primary" />
                    </div>
                  ) : sellerStats ? (
                    <div className="space-y-6">
                      <div className="grid gap-4 grid-cols-2 md:grid-cols-6 font-body">
                        {[
                          { label: "Total Uploaded", value: sellerStats.totalUploaded, icon: FolderOpen },
                          { label: "Approved Projects", value: sellerStats.approvedCount, icon: CheckCircle, color: "text-primary bg-primary/10" },
                          { label: "Pending Review", value: sellerStats.pendingCount, icon: Clock, color: "text-blue-400 bg-blue-500/10" },
                          { label: "Rejected Projects", value: sellerStats.rejectedCount, icon: XCircle, color: "text-destructive bg-destructive/10" },
                          { label: "Total Sales Count", value: sellerStats.totalSales, icon: TrendingUp },
                          { label: "Total Earnings", value: `₹${sellerStats.totalEarnings.toLocaleString()}`, icon: Award, color: "text-primary bg-primary/10 border-primary/20" }
                        ].map((stat) => (
                          <div key={stat.label} className="rounded-lg border border-border bg-card p-3.5 relative text-center">
                            <stat.icon className={`h-4 w-4 mx-auto mb-2 ${stat.color ? stat.color.split(" ")[0] : "text-muted-foreground"}`} />
                            <p className="text-[10px] text-muted-foreground truncate">{stat.label}</p>
                            <p className="font-display font-bold text-lg mt-1 text-foreground">{stat.value}</p>
                          </div>
                        ))}
                      </div>

                      {/* Projects Table of Seller */}
                      <div className="rounded-lg border border-border overflow-hidden bg-card">
                        <div className="p-4 bg-secondary/15 border-b border-border">
                          <h4 className="font-semibold text-sm text-foreground">Seller Uploaded Projects</h4>
                        </div>
                        
                        <div className="max-h-60 overflow-y-auto">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead>
                              <tr className="border-b border-border bg-secondary/10 font-body text-muted-foreground uppercase">
                                <th className="px-4 py-2 font-medium">Project Name</th>
                                <th className="px-4 py-2 font-medium">Status</th>
                                <th className="px-4 py-2 font-medium">Sales</th>
                                <th className="px-4 py-2 font-medium">Upload Date</th>
                              </tr>
                            </thead>
                            <tbody>
                              {sellerStats.projects.map((proj) => {
                                const st = (proj.status || "Draft").toLowerCase();
                                const cnf = statusConfig[st] || statusConfig.draft;
                                
                                return (
                                  <tr key={proj.id} className="border-b border-border/60 hover:bg-secondary/25 transition-colors font-body">
                                    <td className="px-4 py-3 font-semibold text-foreground">{proj.title}</td>
                                    <td className="px-4 py-3">
                                      <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                        st === "approved" ? "bg-primary/10 text-primary border border-primary/20" :
                                        st === "submitted" || st === "under review" ? "bg-blue-500/10 text-blue-400 border border-blue-500/20" :
                                        st === "rejected" ? "bg-destructive/10 text-destructive border border-destructive/20" :
                                        "bg-muted text-muted-foreground"
                                      }`}>
                                        {proj.status}
                                      </span>
                                    </td>
                                    <td className="px-4 py-3 font-bold text-foreground">{proj.total_sales} sales</td>
                                    <td className="px-4 py-3 text-muted-foreground">{formatDate(proj.created_at)}</td>
                                  </tr>
                                );
                              })}
                              {sellerStats.projects.length === 0 && (
                                <tr>
                                  <td colSpan={4} className="py-6 text-center text-muted-foreground">No projects uploaded yet.</td>
                                </tr>
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground py-6 text-center font-body">Could not retrieve stats for this seller account.</p>
                  )}
                </div>
              )}

              <div className="flex justify-end pt-4 border-t border-border">
                <Button variant="outline" onClick={() => setProfileDialogOpen(false)}>Close Profile</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Delete Sub-Admin Confirmation Dialog */}
      <Dialog open={deleteSubAdminDialogOpen} onOpenChange={setDeleteSubAdminDialogOpen}>
        <DialogContent className="max-w-md border-border bg-card text-foreground">
          <DialogHeader className="border-b border-border pb-4">
            <DialogTitle className="font-display text-xl text-destructive flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-destructive" />
              Delete Sub-Admin?
            </DialogTitle>
            <DialogDescription className="text-sm text-muted-foreground pt-2">
              This will permanently remove this Sub-Admin account and revoke their administrative access.
            </DialogDescription>
          </DialogHeader>

          {subAdminToDelete && (
            <div className="rounded-lg border border-border bg-secondary/20 p-4 text-xs space-y-1 my-2 font-body">
              <p className="font-semibold text-sm text-foreground">{subAdminToDelete.name}</p>
              <p className="text-muted-foreground">{subAdminToDelete.email}</p>
              {subAdminToDelete.permissions && subAdminToDelete.permissions.length > 0 && (
                <p className="text-muted-foreground pt-1">
                  Active Permissions: <span className="text-primary font-medium">{subAdminToDelete.permissions.length} modules</span>
                </p>
              )}
            </div>
          )}

          <DialogFooter className="flex items-center justify-end gap-2 pt-4 border-t border-border">
            <Button 
              variant="outline" 
              onClick={() => setDeleteSubAdminDialogOpen(false)}
              disabled={deletingSubAdmin}
            >
              Cancel
            </Button>
            <Button 
              variant="destructive" 
              onClick={handleConfirmDeleteSubAdmin}
              disabled={deletingSubAdmin}
              className="gap-2"
            >
              {deletingSubAdmin ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Deleting...
                </>
              ) : (
                "Delete Sub-Admin"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Sub-Admin Profile Dialog */}
      <Dialog open={editSubAdminOpen} onOpenChange={setEditSubAdminOpen}>
        <DialogContent className="max-w-md border-border bg-card text-foreground">
          <DialogHeader className="border-b border-border pb-4">
            <DialogTitle className="font-display text-xl flex items-center gap-2">
              <Pencil className="h-5 w-5 text-primary" />
              Edit Sub-Admin
            </DialogTitle>
            <DialogDescription className="text-sm text-muted-foreground pt-1">
              Update profile information for this Sub-Admin account.
            </DialogDescription>
          </DialogHeader>

          {editingSubAdmin && (
            <div className="space-y-4 py-3 font-body">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Email Address (Read-Only)</label>
                <Input 
                  value={editingSubAdmin.email} 
                  disabled 
                  className="bg-secondary/40 border-border text-muted-foreground cursor-not-allowed text-sm"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Full Name</label>
                <Input 
                  value={editName} 
                  onChange={(e) => setEditName(e.target.value)} 
                  placeholder="Sub-Admin Full Name"
                  className="bg-background border-border text-foreground text-sm"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Phone Number</label>
                <Input 
                  value={editPhone} 
                  onChange={(e) => setEditPhone(e.target.value)} 
                  placeholder="e.g. +91 98765 43210"
                  className="bg-background border-border text-foreground text-sm"
                />
              </div>
            </div>
          )}

          <DialogFooter className="flex items-center justify-end gap-2 pt-4 border-t border-border">
            <Button 
              variant="outline" 
              onClick={() => setEditSubAdminOpen(false)}
              disabled={savingSubAdmin}
            >
              Cancel
            </Button>
            <Button 
              onClick={handleSaveSubAdmin}
              disabled={savingSubAdmin}
              className="gap-2"
            >
              {savingSubAdmin ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : (
                "Save Changes"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Sub-Admin Permissions Dialog */}
      <Dialog open={permModalOpen} onOpenChange={setPermModalOpen}>
        <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto border-border bg-card text-foreground">
          <DialogHeader className="border-b border-border pb-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <DialogTitle className="font-display text-xl flex items-center gap-2">
                  <KeyRound className="h-5 w-5 text-primary" />
                  Change Sub-Admin Permissions
                </DialogTitle>
                <DialogDescription className="text-sm text-muted-foreground pt-1">
                  Configure access modules for <strong className="text-foreground">{permSubAdmin?.name}</strong> ({permSubAdmin?.email}).
                </DialogDescription>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={handleSelectAllPerms} className="text-xs h-8">
                  Select All
                </Button>
                <Button variant="outline" size="sm" onClick={handleClearAllPerms} className="text-xs h-8">
                  Clear All
                </Button>
              </div>
            </div>
          </DialogHeader>

          <div className="space-y-6 py-4">
            {PERMISSION_CATEGORIES.map((cat) => (
              <div key={cat.id} className="rounded-lg border border-border bg-secondary/10 p-4 space-y-3 font-body">
                <div className="border-b border-border/60 pb-2">
                  <h4 className="font-semibold text-sm text-foreground flex items-center gap-2">
                    {cat.name}
                    {cat.isSensitive && (
                      <span className="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-500 border border-amber-500/20">
                        Sensitive
                      </span>
                    )}
                  </h4>
                  <p className="text-xs text-muted-foreground">{cat.description}</p>
                </div>

                <div className="grid gap-2 sm:grid-cols-2">
                  {cat.permissions.map((perm) => {
                    const isChecked = assignedPerms.includes(perm.key);
                    return (
                      <label
                        key={perm.key}
                        onClick={() => handleTogglePerm(perm.key)}
                        className={`flex items-start gap-2.5 p-2.5 rounded-md border text-xs cursor-pointer transition-colors ${
                          isChecked
                            ? "border-primary/40 bg-primary/10 text-foreground"
                            : "border-border/60 bg-card hover:bg-secondary/30 text-muted-foreground"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => {}}
                          className="mt-0.5 rounded border-border accent-primary h-3.5 w-3.5"
                        />
                        <div>
                          <p className={`font-semibold ${isChecked ? "text-primary" : "text-foreground"}`}>{perm.label}</p>
                          <p className="text-[11px] text-muted-foreground mt-0.5">{perm.description}</p>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <DialogFooter className="flex items-center justify-between pt-4 border-t border-border">
            <span className="text-xs text-muted-foreground font-body">
              Selected: <strong className="text-primary">{assignedPerms.length}</strong> permissions
            </span>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setPermModalOpen(false)} disabled={savingPerms}>
                Cancel
              </Button>
              <Button onClick={handleSavePermissions} disabled={savingPerms} className="gap-2">
                {savingPerms ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Saving...
                  </>
                ) : (
                  "Save Permissions"
                )}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

const statusConfig: Record<string, { label: string; icon: any; className: string }> = {
  draft: { label: "Draft", icon: Clock, className: "bg-muted text-muted-foreground" },
  submitted: { label: "Submitted", icon: Clock, className: "bg-blue-500/10 text-blue-400 border border-blue-500/20" },
  "under review": { label: "Under Review", icon: AlertTriangle, className: "bg-purple-500/10 text-purple-400 border border-purple-500/20" },
  approved: { label: "Approved", icon: CheckCircle, className: "bg-primary/10 text-primary border border-primary/20" },
  rejected: { label: "Rejected", icon: XCircle, className: "bg-destructive/10 text-destructive border border-destructive/20" },
};

export default AdminUsers;
