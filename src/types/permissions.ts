/**
 * Role and Permission Management System Types
 * 
 * Defines granular permissions, permission categories, role definitions,
 * audit log structures, and core permission checking utility functions.
 */

export const PERMISSIONS = {
  // USER MANAGEMENT
  USERS_VIEW: "users.view",
  USERS_CREATE: "users.create",
  USERS_EDIT: "users.edit",
  USERS_DELETE: "users.delete",
  USERS_DISABLE: "users.disable",

  // PROJECT MANAGEMENT
  PROJECTS_VIEW: "projects.view",
  PROJECTS_CREATE: "projects.create",
  PROJECTS_EDIT: "projects.edit",
  PROJECTS_DELETE: "projects.delete",
  PROJECTS_APPROVE: "projects.approve",
  PROJECTS_REJECT: "projects.reject",

  // SELLER MANAGEMENT
  SELLERS_VIEW: "sellers.view",
  SELLERS_APPROVE: "sellers.approve",
  SELLERS_EDIT: "sellers.edit",
  SELLERS_DISABLE: "sellers.disable",
  SELLERS_DELETE: "sellers.delete",

  // ORDER / SALES MANAGEMENT
  ORDERS_VIEW: "orders.view",
  ORDERS_TRANSACTIONS: "orders.transactions",
  ORDERS_UNITS_SOLD: "orders.units_sold",
  ORDERS_REVENUE: "orders.revenue",

  // PAYMENT MANAGEMENT
  PAYOUTS_VIEW: "payouts.view",
  PAYOUTS_STATUS: "payouts.status",
  PAYOUTS_MANAGE: "payouts.manage",

  // CONTENT MANAGEMENT
  CONTENT_CATEGORIES: "content.categories",
  CONTENT_FEATURED: "content.featured",
  CONTENT_SCREENSHOTS: "content.screenshots",
  CONTENT_VIDEOS: "content.videos",
  CONTENT_CONTACT_SUBMISSIONS: "content.contact_submissions",
  CONTENT_BRANDING: "content.branding",

  // REVIEWS / RATINGS
  REVIEWS_VIEW: "reviews.view",
  REVIEWS_EDIT: "reviews.edit",
  REVIEWS_MODERATE: "reviews.moderate",

  // DASHBOARD
  DASHBOARD_VIEW: "dashboard.view",
  DASHBOARD_ANALYTICS: "dashboard.analytics",
  DASHBOARD_REVENUE: "dashboard.revenue",

  // ADMIN MANAGEMENT (Restricted to Super Admin or explicitly permitted sub-admins)
  ADMIN_VIEW: "admin.view",
  ADMIN_CREATE: "admin.create",
  ADMIN_EDIT: "admin.edit",
  ADMIN_DELETE: "admin.delete",
  ADMIN_PERMISSIONS: "admin.permissions",
} as const;

export type PermissionKey = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export interface PermissionDefinition {
  key: PermissionKey;
  label: string;
  description: string;
}

export interface PermissionCategory {
  id: string;
  name: string;
  description: string;
  isSensitive?: boolean;
  permissions: PermissionDefinition[];
}

export const PERMISSION_CATEGORIES: PermissionCategory[] = [
  {
    id: "user_management",
    name: "User Management",
    description: "Manage registered buyers, general users, and accounts",
    permissions: [
      { key: PERMISSIONS.USERS_VIEW, label: "View Users", description: "View the list of registered users and buyer details" },
      { key: PERMISSIONS.USERS_CREATE, label: "Add Users", description: "Create or register new user profiles" },
      { key: PERMISSIONS.USERS_EDIT, label: "Edit Users", description: "Update user contact information and details" },
      { key: PERMISSIONS.USERS_DELETE, label: "Delete Users", description: "Delete user records from the database" },
      { key: PERMISSIONS.USERS_DISABLE, label: "Disable / Suspend Users", description: "Suspend or reactivate user accounts" },
    ],
  },
  {
    id: "project_management",
    name: "Project Management",
    description: "Manage marketplace project listings, reviews, and uploads",
    permissions: [
      { key: PERMISSIONS.PROJECTS_VIEW, label: "View Projects", description: "Browse and view project listings" },
      { key: PERMISSIONS.PROJECTS_CREATE, label: "Add Projects", description: "Upload and publish new projects" },
      { key: PERMISSIONS.PROJECTS_EDIT, label: "Edit Projects", description: "Modify project details, prices, and media" },
      { key: PERMISSIONS.PROJECTS_DELETE, label: "Delete Projects", description: "Permanently delete projects from marketplace" },
      { key: PERMISSIONS.PROJECTS_APPROVE, label: "Approve Projects", description: "Approve submitted projects to go live" },
      { key: PERMISSIONS.PROJECTS_REJECT, label: "Reject Projects", description: "Reject submitted projects with feedback" },
    ],
  },
  {
    id: "seller_management",
    name: "Seller Management",
    description: "Manage seller partner onboarding, requests, and profiles",
    permissions: [
      { key: PERMISSIONS.SELLERS_VIEW, label: "View Sellers", description: "View seller requests and seller directory" },
      { key: PERMISSIONS.SELLERS_APPROVE, label: "Approve Sellers", description: "Approve onboarding seller applications" },
      { key: PERMISSIONS.SELLERS_EDIT, label: "Edit Sellers", description: "Update seller credentials and profile details" },
      { key: PERMISSIONS.SELLERS_DISABLE, label: "Disable Sellers", description: "Suspend seller accounts" },
      { key: PERMISSIONS.SELLERS_DELETE, label: "Delete Sellers", description: "Remove seller profiles from the database" },
    ],
  },
  {
    id: "orders_sales_management",
    name: "Order & Sales Management",
    description: "View financial orders, transactions, and sales metrics",
    permissions: [
      { key: PERMISSIONS.ORDERS_VIEW, label: "View Orders", description: "View client purchase orders" },
      { key: PERMISSIONS.ORDERS_TRANSACTIONS, label: "View Transactions", description: "Inspect payment gateway IDs and transaction signatures" },
      { key: PERMISSIONS.ORDERS_UNITS_SOLD, label: "View Units Sold", description: "Inspect units sold and product breakdown" },
      { key: PERMISSIONS.ORDERS_REVENUE, label: "View Revenue", description: "View total marketplace earnings" },
    ],
  },
  {
    id: "payment_management",
    name: "Payment Management",
    description: "Manage seller payouts, commission distribution, and refunds",
    permissions: [
      { key: PERMISSIONS.PAYOUTS_VIEW, label: "View Payments", description: "Access the seller payouts page" },
      { key: PERMISSIONS.PAYOUTS_STATUS, label: "View Payment Status", description: "Check paid and pending payout statuses" },
      { key: PERMISSIONS.PAYOUTS_MANAGE, label: "Manage Payouts / Refunds", description: "Mark payouts as completed or process payment adjustments" },
    ],
  },
  {
    id: "content_management",
    name: "Content Management",
    description: "Manage project categories, screenshots, videos, and branding",
    permissions: [
      { key: PERMISSIONS.CONTENT_CATEGORIES, label: "Manage Categories", description: "Add or modify marketplace categories" },
      { key: PERMISSIONS.CONTENT_FEATURED, label: "Manage Featured Projects", description: "Pin and prioritize featured projects" },
      { key: PERMISSIONS.CONTENT_SCREENSHOTS, label: "Manage Screenshots", description: "Upload and update project preview screenshots" },
      { key: PERMISSIONS.CONTENT_VIDEOS, label: "Manage Demo Videos", description: "Attach or change demo video links" },
      { key: PERMISSIONS.CONTENT_CONTACT_SUBMISSIONS, label: "Contact Submissions", description: "Review and respond to contact submissions" },
      { key: PERMISSIONS.CONTENT_BRANDING, label: "Manage Branding", description: "Edit site branding, banners, and logos" },
    ],
  },
  {
    id: "reviews_ratings",
    name: "Reviews & Ratings",
    description: "Moderate user testimonials, project feedback, and ratings",
    permissions: [
      { key: PERMISSIONS.REVIEWS_VIEW, label: "View Reviews", description: "Read project reviews and ratings" },
      { key: PERMISSIONS.REVIEWS_EDIT, label: "Edit Ratings", description: "Adjust project rating scores when necessary" },
      { key: PERMISSIONS.REVIEWS_MODERATE, label: "Moderate Reviews", description: "Approve, edit, or delete submitted user reviews" },
    ],
  },
  {
    id: "dashboard",
    name: "Dashboard & Analytics",
    description: "Access administrative summary cards, charts, and statistics",
    permissions: [
      { key: PERMISSIONS.DASHBOARD_VIEW, label: "View Dashboard", description: "Access the primary admin dashboard view" },
      { key: PERMISSIONS.DASHBOARD_ANALYTICS, label: "View Analytics", description: "Inspect charts, trends, and performance metrics" },
      { key: PERMISSIONS.DASHBOARD_REVENUE, label: "View Revenue Statistics", description: "Inspect detailed financial cards and figures" },
    ],
  },
  {
    id: "admin_management",
    name: "Admin Management",
    description: "Super Admin privileges to manage Sub Admins and permissions",
    isSensitive: true,
    permissions: [
      { key: PERMISSIONS.ADMIN_VIEW, label: "View Sub Admins", description: "View the list of Sub Admin accounts and their permissions" },
      { key: PERMISSIONS.ADMIN_CREATE, label: "Create Sub Admin", description: "Provision new Sub Admin accounts" },
      { key: PERMISSIONS.ADMIN_EDIT, label: "Edit Sub Admin", description: "Update Sub Admin profile information and status" },
      { key: PERMISSIONS.ADMIN_DELETE, label: "Delete Sub Admin", description: "Remove Sub Admin accounts" },
      { key: PERMISSIONS.ADMIN_PERMISSIONS, label: "Manage Permissions", description: "Grant or revoke permissions on Sub Admin accounts" },
    ],
  },
];

export type AdminRole = "super_admin" | "sub_admin" | "admin";
export type UserRole = "user" | "seller" | "admin" | "super_admin" | "sub_admin";

export interface SubAdminProfile {
  id: string;
  name: string;
  email: string;
  phone?: string;
  role: "sub_admin" | "super_admin" | "admin";
  status: "Active" | "Suspended";
  permissions: PermissionKey[];
  created_at?: any;
  created_by?: string;
  last_login?: any;
  is_super_admin?: boolean;
}

export interface AuditLogEntry {
  id?: string;
  admin_id: string;
  admin_name: string;
  admin_email: string;
  action: string;
  target_type: "user" | "project" | "seller" | "order" | "payout" | "sub_admin" | "system";
  target_id?: string;
  target_label?: string;
  details?: Record<string, any>;
  timestamp: any;
  result: "success" | "failure";
}

/**
 * Returns a flat list of all defined permission keys.
 */
export function getAllPermissions(): PermissionKey[] {
  return Object.values(PERMISSIONS);
}

export const PRIMARY_SUPER_ADMIN_EMAIL = "durgeshjatale@gmail.com";

/**
 * Verifies if a given role is a Super Admin.
 * Handles primary Super Admin email, the new 'super_admin' role, an explicit 'is_super_admin' flag,
 * and backwards-compatible legacy 'admin' accounts.
 */
export function isSuperAdmin(role: string | null | undefined, isSuperAdminFlag?: boolean, email?: string | null): boolean {
  if (email && email.toLowerCase() === PRIMARY_SUPER_ADMIN_EMAIL.toLowerCase()) return true;
  if (!role) return false;
  return role === "super_admin" || (role === "admin" && isSuperAdminFlag !== false) || isSuperAdminFlag === true;
}

/**
 * Core permission checking logic.
 * 
 * Rules:
 * 1. Super Admin always returns true for any permission.
 * 2. Legacy 'admin' accounts without a sub_admin role return true (full access).
 * 3. Sub Admins require the exact permission string to exist in their permissions array.
 * 4. Sensitive Admin Management permissions are forbidden unless explicitly present.
 */
export function hasPermissionCheck(
  role: string | null | undefined,
  permissions: string[] | undefined | null,
  requiredPermission: PermissionKey,
  isSuperAdminFlag?: boolean
): boolean {
  if (!role) return false;

  // Super Admin has unrestricted access to everything
  if (isSuperAdmin(role, isSuperAdminFlag)) {
    return true;
  }

  // Sub Admin check
  if (role === "sub_admin") {
    if (!Array.isArray(permissions)) return false;
    return permissions.includes(requiredPermission);
  }

  return false;
}

/**
 * Checks if the user has AT LEAST ONE of the requested permissions.
 */
export function hasAnyPermissionCheck(
  role: string | null | undefined,
  permissions: string[] | undefined | null,
  requiredPermissions: PermissionKey[],
  isSuperAdminFlag?: boolean
): boolean {
  if (!role) return false;
  if (isSuperAdmin(role, isSuperAdminFlag)) return true;
  if (role === "sub_admin" && Array.isArray(permissions)) {
    return requiredPermissions.some((perm) => permissions.includes(perm));
  }
  return false;
}

/**
 * Checks if the user has ALL of the requested permissions.
 */
export function hasAllPermissionsCheck(
  role: string | null | undefined,
  permissions: string[] | undefined | null,
  requiredPermissions: PermissionKey[],
  isSuperAdminFlag?: boolean
): boolean {
  if (!role) return false;
  if (isSuperAdmin(role, isSuperAdminFlag)) return true;
  if (role === "sub_admin" && Array.isArray(permissions)) {
    return requiredPermissions.every((perm) => permissions.includes(perm));
  }
  return false;
}
