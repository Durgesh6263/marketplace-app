import { useState, useEffect } from "react";
import { 
  ShieldCheck, 
  Shield, 
  UserPlus, 
  Search, 
  RefreshCw, 
  Pencil, 
  Trash2, 
  KeyRound, 
  UserCheck, 
  UserX, 
  Clock, 
  AlertTriangle, 
  CheckCircle, 
  XCircle, 
  ListFilter,
  Check,
  X,
  History,
  Users
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { 
  PERMISSION_CATEGORIES, 
  PermissionKey, 
  SubAdminProfile, 
  AuditLogEntry, 
  getAllPermissions 
} from "@/types/permissions";
import { 
  fetchAdminUsers, 
  createSubAdmin, 
  updateSubAdminPermissions, 
  toggleSubAdminStatus, 
  deleteSubAdmin, 
  updateSubAdminProfile,
  sendAdminPasswordReset,
  CreateSubAdminInput 
} from "@/lib/subAdminService";
import { subscribeToAuditLogs } from "@/lib/auditLogger";

const emptyCreateForm: CreateSubAdminInput = {
  name: "",
  email: "",
  password: "",
  phone: "",
  permissions: [],
};

export const AdminManagement = () => {
  const { user, isSuperAdmin, hasPermission } = useAuth();
  const { toast } = useToast();

  const [admins, setAdmins] = useState<SubAdminProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [activeTab, setActiveTab] = useState<string>("admins");

  // Create Modal
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [createForm, setCreateForm] = useState<CreateSubAdminInput>(emptyCreateForm);
  const [creating, setCreating] = useState(false);

  // Edit Permissions Modal
  const [permModalOpen, setPermModalOpen] = useState(false);
  const [selectedAdminForPerms, setSelectedAdminForPerms] = useState<SubAdminProfile | null>(null);
  const [selectedPerms, setSelectedPerms] = useState<PermissionKey[]>([]);
  const [savingPerms, setSavingPerms] = useState(false);

  // Edit Profile Modal
  const [editProfileOpen, setEditProfileOpen] = useState(false);
  const [editingAdmin, setEditingAdmin] = useState<SubAdminProfile | null>(null);
  const [profileName, setProfileName] = useState("");
  const [profilePhone, setProfilePhone] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);

  // Audit Logs State
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [logFilter, setLogFilter] = useState<string>("all");
  const [logSearch, setLogSearch] = useState("");

  // Delete Sub Admin Modal State
  const [deleteAdminModalOpen, setDeleteAdminModalOpen] = useState(false);
  const [adminToDelete, setAdminToDelete] = useState<SubAdminProfile | null>(null);
  const [deletingAdmin, setDeletingAdmin] = useState(false);

  // Strictly enforce Super Admin only control over Sub-Admins
  const canCreate = isSuperAdmin;
  const canEdit = isSuperAdmin;
  const canDelete = isSuperAdmin;
  const canManagePerms = isSuperAdmin;

  const loadAdmins = async () => {
    setLoading(true);
    try {
      const data = await fetchAdminUsers();
      setAdmins(data);
    } catch (err: any) {
      toast({ title: "Failed to load admins", description: err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAdmins();
  }, []);

  // Real-time audit logs subscription
  useEffect(() => {
    const unsub = subscribeToAuditLogs((logs) => {
      setAuditLogs(logs);
    });
    return () => unsub();
  }, []);

  // Filtered admin records
  const filteredAdmins = admins.filter((admin) => {
    const matchesSearch = 
      admin.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      admin.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (admin.phone && admin.phone.includes(searchQuery));
    
    if (roleFilter === "super_admin") return matchesSearch && admin.is_super_admin;
    if (roleFilter === "sub_admin") return matchesSearch && !admin.is_super_admin;
    if (roleFilter === "active") return matchesSearch && admin.status === "Active";
    if (roleFilter === "suspended") return matchesSearch && admin.status === "Suspended";
    return matchesSearch;
  });

  // Filtered audit logs
  const filteredAuditLogs = auditLogs.filter((log) => {
    const matchesSearch =
      log.action.toLowerCase().includes(logSearch.toLowerCase()) ||
      log.admin_email.toLowerCase().includes(logSearch.toLowerCase()) ||
      (log.target_label && log.target_label.toLowerCase().includes(logSearch.toLowerCase()));

    if (logFilter === "all") return matchesSearch;
    return matchesSearch && log.target_type === logFilter;
  });

  // Handle Create Sub Admin
  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createForm.name.trim() || !createForm.email.trim() || !createForm.password) {
      toast({ title: "Required Fields Missing", description: "Please provide a name, valid email, and password.", variant: "destructive" });
      return;
    }

    setCreating(true);
    const result = await createSubAdmin(createForm);
    setCreating(false);

    if (!result.success) {
      toast({ title: "Sub Admin Creation Failed", description: result.error, variant: "destructive" });
      return;
    }

    toast({ 
      title: "Sub Admin Created! 🎉", 
      description: `${createForm.name} (${createForm.email}) has been provisioned with ${createForm.permissions.length} permissions.` 
    });
    setCreateModalOpen(false);
    setCreateForm(emptyCreateForm);
    loadAdmins();
  };

  // Open Permission Modal
  const openPermissionModal = (admin: SubAdminProfile) => {
    setSelectedAdminForPerms(admin);
    setSelectedPerms(admin.permissions || []);
    setPermModalOpen(true);
  };

  // Save Permissions
  const handleSavePermissions = async () => {
    if (!selectedAdminForPerms) return;
    setSavingPerms(true);
    const result = await updateSubAdminPermissions(
      selectedAdminForPerms.id,
      selectedPerms,
      selectedAdminForPerms.email
    );
    setSavingPerms(false);

    if (!result.success) {
      toast({ title: "Failed to Update Permissions", description: result.error, variant: "destructive" });
      return;
    }

    toast({ 
      title: "Permissions Updated ✅", 
      description: `Permissions for ${selectedAdminForPerms.name} have been updated (${selectedPerms.length} assigned).` 
    });
    setPermModalOpen(false);
    loadAdmins();
  };

  // Toggle Permission
  const togglePermission = (perm: PermissionKey) => {
    setSelectedPerms((prev) => 
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]
    );
  };

  // Toggle Category Permissions
  const toggleCategory = (categoryPerms: PermissionKey[]) => {
    const allSelected = categoryPerms.every((p) => selectedPerms.includes(p));
    if (allSelected) {
      setSelectedPerms((prev) => prev.filter((p) => !categoryPerms.includes(p)));
    } else {
      setSelectedPerms((prev) => Array.from(new Set([...prev, ...categoryPerms])));
    }
  };

  // Select / Deselect All
  const handleSelectAllPerms = () => {
    setSelectedPerms(getAllPermissions());
  };

  const handleClearAllPerms = () => {
    setSelectedPerms([]);
  };

  // Toggle Create Form Permission
  const toggleCreatePermission = (perm: PermissionKey) => {
    setCreateForm((prev) => ({
      ...prev,
      permissions: prev.permissions.includes(perm)
        ? prev.permissions.filter((p) => p !== perm)
        : [...prev.permissions, perm],
    }));
  };

  const toggleCreateCategory = (categoryPerms: PermissionKey[]) => {
    const allSelected = categoryPerms.every((p) => createForm.permissions.includes(p));
    if (allSelected) {
      setCreateForm((prev) => ({
        ...prev,
        permissions: prev.permissions.filter((p) => !categoryPerms.includes(p)),
      }));
    } else {
      setCreateForm((prev) => ({
        ...prev,
        permissions: Array.from(new Set([...prev.permissions, ...categoryPerms])),
      }));
    }
  };

  // Toggle Status
  const handleToggleStatus = async (admin: SubAdminProfile) => {
    if (admin.is_super_admin) {
      toast({ title: "Action Forbidden", description: "The Super Admin account cannot be suspended.", variant: "destructive" });
      return;
    }

    const action = admin.status === "Active" ? "Suspend" : "Activate";
    if (!confirm(`Are you sure you want to ${action.toLowerCase()} ${admin.name}'s account?`)) return;

    const result = await toggleSubAdminStatus(admin.id, admin.status, admin.email);
    if (!result.success) {
      toast({ title: "Failed to update status", description: result.error, variant: "destructive" });
      return;
    }

    toast({ 
      title: result.newStatus === "Suspended" ? "Sub Admin Suspended 🚫" : "Sub Admin Activated ✅",
      description: `${admin.name}'s account is now ${result.newStatus?.toLowerCase()}.`
    });
    loadAdmins();
  };

  // Open Delete Sub Admin Modal
  const openDeleteModal = (admin: SubAdminProfile) => {
    if (admin.is_super_admin) {
      toast({ title: "Action Forbidden", description: "The Super Admin account cannot be deleted!", variant: "destructive" });
      return;
    }
    setAdminToDelete(admin);
    setDeleteAdminModalOpen(true);
  };

  const handleConfirmDeleteAdmin = async () => {
    if (!adminToDelete) return;
    setDeletingAdmin(true);
    try {
      const result = await deleteSubAdmin(adminToDelete.id, adminToDelete.email);
      if (!result.success) {
        toast({ title: "Delete Failed", description: result.error, variant: "destructive" });
        return;
      }
      toast({ title: "Sub-Admin Deleted", description: `${adminToDelete.name} was successfully removed.` });
      setDeleteAdminModalOpen(false);
      setAdminToDelete(null);
      loadAdmins();
    } catch (err: any) {
      toast({ title: "Delete Failed", description: err.message, variant: "destructive" });
    } finally {
      setDeletingAdmin(false);
    }
  };

  // Open Edit Profile
  const openEditProfile = (admin: SubAdminProfile) => {
    setEditingAdmin(admin);
    setProfileName(admin.name);
    setProfilePhone(admin.phone || "");
    setEditProfileOpen(true);
  };

  // Save Profile
  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAdmin) return;
    setSavingProfile(true);

    const result = await updateSubAdminProfile(
      editingAdmin.id,
      { name: profileName.trim(), phone: profilePhone.trim() },
      editingAdmin.email
    );
    setSavingProfile(false);

    if (!result.success) {
      toast({ title: "Profile Update Failed", description: result.error, variant: "destructive" });
      return;
    }

    toast({ title: "Profile Updated", description: "Admin details were updated." });
    setEditProfileOpen(false);
    loadAdmins();
  };

  // Password Reset
  const handlePasswordReset = async (email: string) => {
    if (!confirm(`Send password reset instructions to ${email}?`)) return;
    const result = await sendAdminPasswordReset(email);
    if (!result.success) {
      toast({ title: "Failed to send reset email", description: result.error, variant: "destructive" });
      return;
    }
    toast({ title: "Password Reset Sent", description: `Password reset email dispatched to ${email}.` });
  };

  const formatDate = (dateVal: any) => {
    if (!dateVal) return "N/A";
    const date = dateVal.toDate ? dateVal.toDate() : new Date(dateVal);
    if (isNaN(date.getTime())) return "N/A";
    return date.toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  };

  const formatDateTime = (dateVal: any) => {
    if (!dateVal) return "N/A";
    const date = dateVal.toDate ? dateVal.toDate() : new Date(dateVal);
    if (isNaN(date.getTime())) return "N/A";
    return date.toLocaleString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  return (
    <div className="space-y-8">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <h1 className="font-display text-2xl font-bold text-foreground">Admin Management</h1>
              <p className="text-sm text-muted-foreground">
                Super Admin Control Panel: Manage Sub Admins, grant granular permissions, and inspect audit activity.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={loadAdmins} disabled={loading} className="gap-2">
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>

          {canCreate && (
            <Button 
              size="sm" 
              onClick={() => {
                setCreateForm(emptyCreateForm);
                setCreateModalOpen(true);
              }}
              className="gap-2"
            >
              <UserPlus className="h-4 w-4" />
              Create Sub Admin
            </Button>
          )}
        </div>
      </div>

      {/* Main Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
        <TabsList className="bg-secondary/50 p-1 border border-border">
          <TabsTrigger value="admins" className="gap-2">
            <Users className="h-4 w-4" />
            Administrators ({admins.length})
          </TabsTrigger>
          <TabsTrigger value="audit" className="gap-2">
            <History className="h-4 w-4" />
            Audit Activity Logs ({auditLogs.length})
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: ADMINISTRATORS */}
        <TabsContent value="admins" className="space-y-6">
          {/* Filter Bar */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 rounded-xl border border-border bg-card p-4">
            <div className="relative w-full sm:w-80">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search by name, email, phone..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 bg-background"
              />
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <ListFilter className="h-4 w-4 text-muted-foreground" />
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="h-9 rounded-md border border-border bg-background px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                <option value="all">All Roles & Status</option>
                <option value="super_admin">Super Admins Only</option>
                <option value="sub_admin">Sub Admins Only</option>
                <option value="active">Active Only</option>
                <option value="suspended">Suspended Only</option>
              </select>
            </div>
          </div>

          {/* Table Container */}
          <div className="rounded-xl border border-border bg-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-secondary/40 text-xs font-semibold uppercase text-muted-foreground border-b border-border">
                  <tr>
                    <th className="px-6 py-4">Administrator</th>
                    <th className="px-6 py-4">Email & Contact</th>
                    <th className="px-6 py-4">Role</th>
                    <th className="px-6 py-4">Status</th>
                    <th className="px-6 py-4">Permissions</th>
                    <th className="px-6 py-4">Created Date</th>
                    <th className="px-6 py-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredAdmins.map((admin) => (
                    <motion.tr 
                      key={admin.id}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      className="hover:bg-secondary/20 transition-colors"
                    >
                      {/* Name & Avatar */}
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <div className={`h-10 w-10 rounded-full flex items-center justify-center font-bold text-sm ${
                            admin.is_super_admin 
                              ? "bg-amber-500/10 text-amber-500 border border-amber-500/20" 
                              : "bg-primary/10 text-primary border border-primary/20"
                          }`}>
                            {admin.is_super_admin ? <ShieldCheck className="h-5 w-5" /> : <Shield className="h-5 w-5" />}
                          </div>
                          <div>
                            <div className="font-semibold text-foreground flex items-center gap-2">
                              {admin.name}
                              {admin.is_super_admin && (
                                <Badge variant="outline" className="bg-amber-500/10 text-amber-500 border-amber-500/30 text-[10px]">
                                  Super Admin
                                </Badge>
                              )}
                            </div>
                            <div className="text-xs text-muted-foreground">ID: {admin.id.substring(0, 10)}...</div>
                          </div>
                        </div>
                      </td>

                      {/* Email & Phone */}
                      <td className="px-6 py-4">
                        <div className="text-foreground">{admin.email}</div>
                        {admin.phone ? (
                          <div className="text-xs text-muted-foreground">{admin.phone}</div>
                        ) : (
                          <div className="text-xs text-muted-foreground italic">No phone</div>
                        )}
                      </td>

                      {/* Role Badge */}
                      <td className="px-6 py-4">
                        {admin.is_super_admin ? (
                          <Badge className="bg-amber-500 text-black font-semibold hover:bg-amber-600">
                            Super Admin
                          </Badge>
                        ) : (
                          <Badge variant="secondary" className="font-medium">
                            Sub Admin
                          </Badge>
                        )}
                      </td>

                      {/* Status */}
                      <td className="px-6 py-4">
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium ${
                          admin.status === "Active" 
                            ? "bg-emerald-500/10 text-emerald-500 border border-emerald-500/20" 
                            : "bg-destructive/10 text-destructive border border-destructive/20"
                        }`}>
                          {admin.status === "Active" ? <CheckCircle className="h-3 w-3" /> : <XCircle className="h-3 w-3" />}
                          {admin.status}
                        </span>
                      </td>

                      {/* Permissions Summary */}
                      <td className="px-6 py-4">
                        {admin.is_super_admin ? (
                          <span className="text-xs font-semibold text-amber-500 flex items-center gap-1">
                            <ShieldCheck className="h-3.5 w-3.5" /> Full Unrestricted Access
                          </span>
                        ) : (
                          <div className="flex items-center gap-2">
                            <Badge variant="outline" className="text-xs bg-background">
                              {admin.permissions?.length || 0} permissions
                            </Badge>
                            {canManagePerms && (
                              <button
                                onClick={() => openPermissionModal(admin)}
                                className="text-xs text-primary hover:underline font-medium"
                              >
                                Edit
                              </button>
                            )}
                          </div>
                        )}
                      </td>

                      {/* Created Date */}
                      <td className="px-6 py-4 text-xs text-muted-foreground">
                        {formatDate(admin.created_at)}
                      </td>

                      {/* Actions */}
                      <td className="px-6 py-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {admin.is_super_admin ? (
                            <span 
                              className="inline-flex items-center gap-1 rounded-md bg-secondary/50 px-2.5 py-1 text-xs font-medium text-muted-foreground border border-border" 
                              title="Super Admin account is permanently protected and cannot be deleted, deactivated, or edited."
                            >
                              <Shield className="h-3.5 w-3.5 text-primary" />
                              Protected
                            </span>
                          ) : (
                            <>
                              {/* Manage Permissions */}
                              {canManagePerms && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  title="Manage Permissions"
                                  onClick={() => openPermissionModal(admin)}
                                  className="h-8 w-8 p-0 text-primary hover:bg-primary/10"
                                >
                                  <ShieldCheck className="h-4 w-4" />
                                </Button>
                              )}

                              {/* Edit Details */}
                              {canEdit && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  title="Edit Details"
                                  onClick={() => openEditProfile(admin)}
                                  className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
                                >
                                  <Pencil className="h-4 w-4" />
                                </Button>
                              )}

                              {/* Password Reset */}
                              <Button
                                variant="ghost"
                                size="sm"
                                title="Send Password Reset Email"
                                onClick={() => handlePasswordReset(admin.email)}
                                className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
                              >
                                <KeyRound className="h-4 w-4" />
                              </Button>

                              {/* Toggle Active / Suspended */}
                              {canEdit && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  title={admin.status === "Active" ? "Suspend Account" : "Activate Account"}
                                  onClick={() => handleToggleStatus(admin)}
                                  className={`h-8 w-8 p-0 ${
                                    admin.status === "Active" 
                                      ? "text-amber-500 hover:bg-amber-500/10" 
                                      : "text-emerald-500 hover:bg-emerald-500/10"
                                  }`}
                                >
                                  {admin.status === "Active" ? <UserX className="h-4 w-4" /> : <UserCheck className="h-4 w-4" />}
                                </Button>
                              )}

                              {/* Delete Account */}
                              {canDelete && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  title="Delete Sub Admin"
                                  onClick={() => openDeleteModal(admin)}
                                  className="h-8 w-8 p-0 text-destructive hover:bg-destructive/10"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </motion.tr>
                  ))}

                  {filteredAdmins.length === 0 && !loading && (
                    <tr>
                      <td colSpan={7} className="text-center py-12 text-muted-foreground">
                        <Shield className="h-10 w-10 mx-auto mb-3 opacity-30" />
                        <p className="font-medium">No administrators found</p>
                        <p className="text-xs mt-1">Try adjusting your search criteria or create a new Sub Admin.</p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </TabsContent>

        {/* TAB 2: AUDIT ACTIVITY LOGS */}
        <TabsContent value="audit" className="space-y-6">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 rounded-xl border border-border bg-card p-4">
            <div className="relative w-full sm:w-80">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search audit actions, admin email..."
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                className="pl-9 bg-background"
              />
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <ListFilter className="h-4 w-4 text-muted-foreground" />
              <select
                value={logFilter}
                onChange={(e) => setLogFilter(e.target.value)}
                className="h-9 rounded-md border border-border bg-background px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                <option value="all">All Action Types</option>
                <option value="sub_admin">Sub Admin Actions</option>
                <option value="project">Project Actions</option>
                <option value="user">User Actions</option>
                <option value="seller">Seller Actions</option>
                <option value="order">Order Actions</option>
                <option value="payout">Payout Actions</option>
              </select>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-secondary/40 text-xs font-semibold uppercase text-muted-foreground border-b border-border">
                  <tr>
                    <th className="px-6 py-3.5">Timestamp</th>
                    <th className="px-6 py-3.5">Administrator</th>
                    <th className="px-6 py-3.5">Action Performed</th>
                    <th className="px-6 py-3.5">Target Record</th>
                    <th className="px-6 py-3.5">Result</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border font-mono text-xs">
                  {filteredAuditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-secondary/20 transition-colors">
                      <td className="px-6 py-3.5 text-muted-foreground font-sans">
                        {formatDateTime(log.timestamp)}
                      </td>
                      <td className="px-6 py-3.5 font-sans">
                        <span className="font-medium text-foreground">{log.admin_name}</span>
                        <div className="text-muted-foreground text-[11px]">{log.admin_email}</div>
                      </td>
                      <td className="px-6 py-3.5 font-sans">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md font-medium text-xs bg-primary/10 text-primary border border-primary/20">
                          {log.action}
                        </span>
                      </td>
                      <td className="px-6 py-3.5 font-sans">
                        <div className="text-foreground font-medium">{log.target_label || log.target_id || "—"}</div>
                        <div className="text-[11px] text-muted-foreground uppercase">{log.target_type}</div>
                      </td>
                      <td className="px-6 py-3.5 font-sans">
                        <Badge variant="outline" className={`text-[10px] ${
                          log.result === "success" 
                            ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/30" 
                            : "bg-destructive/10 text-destructive border-destructive/30"
                        }`}>
                          {log.result}
                        </Badge>
                      </td>
                    </tr>
                  ))}

                  {filteredAuditLogs.length === 0 && (
                    <tr>
                      <td colSpan={5} className="text-center py-12 text-muted-foreground font-sans">
                        <History className="h-8 w-8 mx-auto mb-2 opacity-30" />
                        <p>No audit log events match this filter</p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </TabsContent>
      </Tabs>

      {/* MODAL 1: CREATE SUB ADMIN */}
      <Dialog open={createModalOpen} onOpenChange={setCreateModalOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto bg-card border-border">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold flex items-center gap-2">
              <UserPlus className="h-5 w-5 text-primary" />
              Create Sub Admin Account
            </DialogTitle>
            <DialogDescription>
              Set up credentials and assign explicit permissions for the new Sub Admin.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateSubmit} className="space-y-6 pt-2">
            {/* Account Credentials */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl bg-secondary/30 border border-border">
              <div className="space-y-2">
                <Label htmlFor="subName">Full Name *</Label>
                <Input
                  id="subName"
                  placeholder="e.g. Rahul Sharma"
                  value={createForm.name}
                  onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="subEmail">Email Address *</Label>
                <Input
                  id="subEmail"
                  type="email"
                  placeholder="rahul@example.com"
                  value={createForm.email}
                  onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })}
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="subPassword">Initial Password * (min 6 characters)</Label>
                <Input
                  id="subPassword"
                  type="password"
                  placeholder="••••••••"
                  value={createForm.password}
                  onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })}
                  required
                  minLength={6}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="subPhone">Phone Number (Optional)</Label>
                <Input
                  id="subPhone"
                  placeholder="+91 9876543210"
                  value={createForm.phone}
                  onChange={(e) => setCreateForm({ ...createForm, phone: e.target.value })}
                />
              </div>
            </div>

            {/* Permission Checklist Header */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h3 className="font-semibold text-foreground text-base">Assign Permissions</h3>
                  <p className="text-xs text-muted-foreground">
                    Selected permissions ({createForm.permissions.length} total)
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button 
                    type="button" 
                    variant="outline" 
                    size="sm" 
                    onClick={() => setCreateForm({ ...createForm, permissions: getAllPermissions() })}
                  >
                    Select All
                  </Button>
                  <Button 
                    type="button" 
                    variant="outline" 
                    size="sm" 
                    onClick={() => setCreateForm({ ...createForm, permissions: [] })}
                  >
                    Clear All
                  </Button>
                </div>
              </div>

              {/* Categorized Permissions Accordions */}
              <div className="space-y-4">
                {PERMISSION_CATEGORIES.map((category) => {
                  const catPermKeys = category.permissions.map((p) => p.key);
                  const isAllCatSelected = catPermKeys.every((k) => createForm.permissions.includes(k));
                  const selectedCatCount = catPermKeys.filter((k) => createForm.permissions.includes(k)).length;

                  return (
                    <div 
                      key={category.id} 
                      className={`rounded-xl border p-4 transition-colors ${
                        category.isSensitive 
                          ? "border-amber-500/30 bg-amber-500/5" 
                          : "border-border bg-card/60"
                      }`}
                    >
                      <div className="flex items-center justify-between pb-3 border-b border-border/50">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-sm text-foreground">{category.name}</span>
                            {category.isSensitive && (
                              <Badge variant="outline" className="bg-amber-500/10 text-amber-500 border-amber-500/30 text-[10px]">
                                <AlertTriangle className="h-3 w-3 mr-1" /> Sensitive
                              </Badge>
                            )}
                            <Badge variant="secondary" className="text-[10px]">
                              {selectedCatCount} / {category.permissions.length}
                            </Badge>
                          </div>
                          <p className="text-xs text-muted-foreground">{category.description}</p>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => toggleCreateCategory(catPermKeys)}
                          className="text-xs h-7 px-2"
                        >
                          {isAllCatSelected ? "Deselect Group" : "Select Group"}
                        </Button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3">
                        {category.permissions.map((perm) => {
                          const checked = createForm.permissions.includes(perm.key);
                          return (
                            <label
                              key={perm.key}
                              className={`flex items-start gap-3 p-2.5 rounded-lg border cursor-pointer transition-all ${
                                checked 
                                  ? "border-primary/40 bg-primary/5" 
                                  : "border-border/60 hover:border-border hover:bg-secondary/20"
                              }`}
                            >
                              <Checkbox
                                checked={checked}
                                onCheckedChange={() => toggleCreatePermission(perm.key)}
                                className="mt-0.5"
                              />
                              <div className="space-y-0.5">
                                <div className="text-xs font-medium text-foreground">{perm.label}</div>
                                <div className="text-[11px] text-muted-foreground leading-tight">{perm.description}</div>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <DialogFooter className="gap-2 sm:gap-0 pt-4 border-t border-border">
              <Button type="button" variant="outline" onClick={() => setCreateModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={creating} className="gap-2">
                {creating ? "Provisioning..." : (<><UserPlus className="h-4 w-4" /> Create Sub Admin</>)}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL 2: EDIT PERMISSIONS */}
      <Dialog open={permModalOpen} onOpenChange={setPermModalOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto bg-card border-border">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-primary" />
              Manage Permissions: {selectedAdminForPerms?.name}
            </DialogTitle>
            <DialogDescription>
              Enable or disable granular permissions for {selectedAdminForPerms?.email}.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-6 pt-2">
            <div className="flex items-center justify-between p-3 rounded-lg bg-secondary/30 border border-border">
              <span className="text-sm font-medium text-foreground">
                Assigned: <strong className="text-primary">{selectedPerms.length}</strong> of {getAllPermissions().length} permissions
              </span>
              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" size="sm" onClick={handleSelectAllPerms}>
                  Select All
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={handleClearAllPerms}>
                  Clear All
                </Button>
              </div>
            </div>

            {/* Categorized Permission Checkboxes */}
            <div className="space-y-4">
              {PERMISSION_CATEGORIES.map((category) => {
                const catPermKeys = category.permissions.map((p) => p.key);
                const isAllCatSelected = catPermKeys.every((k) => selectedPerms.includes(k));
                const selectedCatCount = catPermKeys.filter((k) => selectedPerms.includes(k)).length;

                return (
                  <div 
                    key={category.id} 
                    className={`rounded-xl border p-4 transition-colors ${
                      category.isSensitive 
                        ? "border-amber-500/30 bg-amber-500/5" 
                        : "border-border bg-card/60"
                    }`}
                  >
                    <div className="flex items-center justify-between pb-3 border-b border-border/50">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-sm text-foreground">{category.name}</span>
                          {category.isSensitive && (
                            <Badge variant="outline" className="bg-amber-500/10 text-amber-500 border-amber-500/30 text-[10px]">
                              <AlertTriangle className="h-3 w-3 mr-1" /> Sensitive
                            </Badge>
                          )}
                          <Badge variant="secondary" className="text-[10px]">
                            {selectedCatCount} / {category.permissions.length}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground">{category.description}</p>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => toggleCategory(catPermKeys)}
                        className="text-xs h-7 px-2"
                      >
                        {isAllCatSelected ? "Deselect Group" : "Select Group"}
                      </Button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3">
                      {category.permissions.map((perm) => {
                        const checked = selectedPerms.includes(perm.key);
                        return (
                          <label
                            key={perm.key}
                            className={`flex items-start gap-3 p-2.5 rounded-lg border cursor-pointer transition-all ${
                              checked 
                                ? "border-primary/40 bg-primary/5" 
                                : "border-border/60 hover:border-border hover:bg-secondary/20"
                            }`}
                          >
                            <Checkbox
                              checked={checked}
                              onCheckedChange={() => togglePermission(perm.key)}
                              className="mt-0.5"
                            />
                            <div className="space-y-0.5">
                              <div className="text-xs font-medium text-foreground">{perm.label}</div>
                              <div className="text-[11px] text-muted-foreground leading-tight">{perm.description}</div>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            <DialogFooter className="gap-2 sm:gap-0 pt-4 border-t border-border">
              <Button type="button" variant="outline" onClick={() => setPermModalOpen(false)}>
                Cancel
              </Button>
              <Button onClick={handleSavePermissions} disabled={savingPerms} className="gap-2">
                {savingPerms ? "Saving Changes..." : (<><Check className="h-4 w-4" /> Save Permissions</>)}
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      {/* MODAL 3: EDIT PROFILE */}
      <Dialog open={editProfileOpen} onOpenChange={setEditProfileOpen}>
        <DialogContent className="max-w-md bg-card border-border">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold flex items-center gap-2">
              <Pencil className="h-5 w-5 text-primary" />
              Edit Administrator Details
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSaveProfile} className="space-y-4 pt-2">
            <div className="space-y-2">
              <Label htmlFor="editName">Full Name</Label>
              <Input
                id="editName"
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="editPhone">Phone Number</Label>
              <Input
                id="editPhone"
                value={profilePhone}
                onChange={(e) => setProfilePhone(e.target.value)}
                placeholder="+91 9876543210"
              />
            </div>

            <div className="space-y-2">
              <Label className="text-xs text-muted-foreground">Email (Managed via Firebase Auth)</Label>
              <Input
                value={editingAdmin?.email || ""}
                disabled
                className="bg-secondary/30 text-muted-foreground cursor-not-allowed"
              />
            </div>

            <DialogFooter className="pt-4 border-t border-border">
              <Button type="button" variant="outline" onClick={() => setEditProfileOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={savingProfile}>
                {savingProfile ? "Saving..." : "Save Details"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL 4: DELETE SUB-ADMIN CONFIRMATION */}
      <Dialog open={deleteAdminModalOpen} onOpenChange={setDeleteAdminModalOpen}>
        <DialogContent className="max-w-md bg-card border-border">
          <DialogHeader className="border-b border-border pb-4">
            <DialogTitle className="text-xl font-bold flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-5 w-5 text-destructive" />
              Delete Sub-Admin?
            </DialogTitle>
            <DialogDescription className="text-sm text-muted-foreground pt-2">
              This will permanently remove this Sub-Admin account and revoke their administrative access.
            </DialogDescription>
          </DialogHeader>

          {adminToDelete && (
            <div className="rounded-lg border border-border bg-secondary/20 p-4 text-xs space-y-1 my-2">
              <p className="font-semibold text-sm text-foreground">{adminToDelete.name}</p>
              <p className="text-muted-foreground">{adminToDelete.email}</p>
              {adminToDelete.permissions && adminToDelete.permissions.length > 0 && (
                <p className="text-muted-foreground pt-1">
                  Active Permissions: <span className="text-primary font-medium">{adminToDelete.permissions.length} modules</span>
                </p>
              )}
            </div>
          )}

          <DialogFooter className="flex items-center justify-end gap-2 pt-4 border-t border-border">
            <Button 
              variant="outline" 
              onClick={() => setDeleteAdminModalOpen(false)}
              disabled={deletingAdmin}
            >
              Cancel
            </Button>
            <Button 
              variant="destructive" 
              onClick={handleConfirmDeleteAdmin}
              disabled={deletingAdmin}
              className="gap-2"
            >
              {deletingAdmin ? "Deleting..." : "Delete Sub-Admin"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default AdminManagement;
