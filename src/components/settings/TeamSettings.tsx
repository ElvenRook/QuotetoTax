"use client";

import { useCallback, useEffect, useState, useTransition, type FormEvent } from "react";
import { Users, UserPlus, Crown, Shield, User, Trash2, ChevronDown, Mail, Clock, Sparkles } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { Card, Spinner } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/inputs";
import { Field } from "@/components/ui/Field";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { cn } from "@/lib/cn";
import { clientApi } from "@/lib/client-api";
import { RBAC_PRESETS, matchPreset } from "@/lib/rbac-presets";

interface MemberUser {
  id: string;
  name: string;
  email: string;
  image?: string | null;
}

interface Member {
  id: string;
  organizationId: string;
  userId: string;
  role: string;
  createdAt: string;
  user: MemberUser;
}

interface Invitation {
  id: string;
  email: string;
  role: string;
  status: string;
  expiresAt: string;
  createdAt: string;
}

const ROLE_STYLES: Record<string, string> = {
  owner: "bg-amber-50 text-amber-700 border-amber-200",
  admin: "bg-blue-50 text-blue-700 border-blue-200",
  member: "bg-slate-100 text-slate-600 border-slate-200",
};

const ROLE_ICONS: Record<string, typeof Crown> = {
  owner: Crown,
  admin: Shield,
  member: User,
};

function RoleBadge({ role }: { role: string }) {
  const Icon = ROLE_ICONS[role] ?? User;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize",
        ROLE_STYLES[role] ?? ROLE_STYLES.member,
      )}
    >
      <Icon className="size-3" aria-hidden />
      {role}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Grouped permissions — used for the regrouped checkbox list
// ---------------------------------------------------------------------------

interface PermissionGroup {
  label: string;
  permissions: string[];
}

const PERMISSION_GROUPS: PermissionGroup[] = [
  {
    label: "Quotations",
    permissions: ["quotation:create", "quotation:read", "quotation:update", "quotation:delete"],
  },
  {
    label: "Invoices",
    permissions: ["invoice:create", "invoice:read", "invoice:update", "invoice:delete"],
  },
  {
    label: "Recurring Invoices",
    permissions: ["recurringInvoice:create", "recurringInvoice:read", "recurringInvoice:update", "recurringInvoice:delete"],
  },
  {
    label: "Clients",
    permissions: ["client:create", "client:read", "client:update", "client:delete"],
  },
  {
    label: "Calendar",
    permissions: ["calendar:create", "calendar:read", "calendar:update", "calendar:delete"],
  },
  {
    label: "Jobs",
    permissions: ["job:create", "job:read", "job:update", "job:delete"],
  },
  {
    label: "Expenses & Receipts",
    permissions: ["expense:create", "expense:read", "expense:update", "expense:delete", "receipt:create", "receipt:read"],
  },
  {
    label: "Mileage",
    permissions: ["mileage:create", "mileage:read", "mileage:update", "mileage:delete"],
  },
  {
    label: "Time Tracking",
    permissions: ["timeTracking:create", "timeTracking:read", "timeTracking:update", "timeTracking:delete"],
  },
  {
    label: "Assets",
    permissions: ["asset:read", "asset:create", "asset:update", "asset:delete"],
  },
  {
    label: "Bank",
    permissions: ["bank:read", "bank:create", "bank:update", "bank:delete"],
  },
  {
    label: "VAT",
    permissions: ["vat:read", "vat:create", "vat:update", "vat:delete"],
  },
  {
    label: "CIS",
    permissions: ["cis:read", "cis:create", "cis:update", "cis:delete"],
  },
  {
    label: "Tax & Self Assessment",
    permissions: ["tax:read", "tax:create", "tax:update", "tax:delete"],
  },
  {
    label: "Floor Plans",
    permissions: ["floorPlan:create", "floorPlan:read", "floorPlan:update", "floorPlan:delete"],
  },
  {
    label: "Certificates",
    permissions: ["certificate:create", "certificate:read", "certificate:update", "certificate:delete"],
  },
  {
    label: "Team",
    permissions: ["team:create", "team:read", "team:update", "team:delete"],
  },
  {
    label: "Audit & Notifications",
    permissions: ["audit:read", "notification:*"],
  },
];

const VISIBILITY_GROUP: PermissionGroup = {
  label: "Section visibility (controls sidebar display)",
  permissions: [
    "dashboard:visibility", "quotations:visibility", "invoices:visibility",
    "recurringInvoices:visibility", "calendar:visibility", "expenses:visibility",
    "bank:visibility", "mileage:visibility", "timeTracking:visibility",
    "jobs:visibility", "assets:visibility", "certificates:visibility",
    "cis:visibility", "vat:visibility", "selfAssessment:visibility",
    "clients:visibility", "settings:visibility", "help:visibility",
  ],
};

// ---------------------------------------------------------------------------

export function TeamSettings() {
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("member");
  const [inviting, startInvite] = useTransition();
  const [inviteSuccess, setInviteSuccess] = useState<string | null>(null);
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const [updatingRole, setUpdatingRole] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [permissionsExpanded, setPermissionsExpanded] = useState<string | null>(null);
  const [memberPermissions, setMemberPermissions] = useState<Record<string, string[]>>({});
  const [savingPermissions, setSavingPermissions] = useState<string | null>(null);
  const confirmAction = useConfirm();

  const currentUserId = session?.user?.id;
  const currentUserMember = members.find((m) => m.userId === currentUserId);
  const currentUserRole = currentUserMember?.role;
  const canManage = currentUserRole === "owner" || currentUserRole === "admin";

  const loadMembers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authClient.organization.listMembers();
      if (res.error) {
        setError(res.error.message ?? "Failed to load members");
        return;
      }
      const data = res.data as unknown as { members: Member[] };
      setMembers(data.members ?? []);
    } catch {
      setError("Failed to load team members");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const run = async () => { await loadMembers(); };
    void run();
  }, [loadMembers]);

  const loadInvitations = useCallback(async () => {
    if (!canManage) return;
    try {
      const res = await authClient.organization.listInvitations();
      if (!res.error) {
        const data = res.data as unknown as { invitations: Invitation[] };
        setInvitations((data.invitations ?? []).filter((i) => i.status === "pending"));
      }
    } catch {
      // Silently ignore
    }
  }, [canManage]);

  useEffect(() => {
    const run = async () => { await loadInvitations(); };
    void run();
  }, [loadInvitations]);

  async function cancelInvitation(invitationId: string) {
    if (!await confirmAction({ title: "Cancel invitation?", message: "This invitation will no longer be accepted.", variant: "danger", confirmLabel: "Cancel invitation" })) return;
    try {
      const res = await authClient.organization.cancelInvitation({ invitationId });
      if (!res.error) {
        setInvitations((prev) => prev.filter((i) => i.id !== invitationId));
      }
    } catch {
      // Silently ignore
    }
  }

  function invite(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setInviteSuccess(null);
    setInviteLink(null);
    const email = inviteEmail.trim();
    if (!email) return;
    startInvite(async () => {
      try {
        const data = await clientApi<{ email: string; role: string; acceptUrl: string }>(
          "/api/team/invite",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email, role: inviteRole }),
          },
        );
        setInviteSuccess(`Invite sent to ${email}`);
        setInviteLink(data.acceptUrl || null);
        setInviteEmail("");
        setInviteRole("member");
        void loadMembers();
        void loadInvitations();
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : "Failed to send invite";
        setError(msg);
      }
    });
  }

  async function changeRole(memberId: string, newRole: string) {
    setUpdatingRole(memberId);
    setError(null);
    try {
      const res = await authClient.organization.updateMemberRole({
        memberId,
        role: newRole,
      });
      if (res.error) {
        setError(res.error.message ?? "Failed to update role");
        return;
      }
      setMembers((prev) =>
        prev.map((m) => (m.id === memberId ? { ...m, role: newRole } : m)),
      );
    } catch {
      setError("Failed to update role");
    } finally {
      setUpdatingRole(null);
    }
  }

  async function removeMember(member: Member) {
    const confirmed = await confirmAction({
      title: "Remove team member?",
      message: `Remove ${member.user.name || member.user.email} from your team? They will lose access to all team data.`,
      variant: "danger",
      confirmLabel: "Remove",
    });
    if (!confirmed) return;
    setRemoving(member.id);
    setError(null);
    try {
      const res = await authClient.organization.removeMember({
        memberIdOrEmail: member.id,
      });
      if (res.error) {
        setError(res.error.message ?? "Failed to remove member");
        return;
      }
      setMembers((prev) => prev.filter((m) => m.id !== member.id));
    } catch {
      setError("Failed to remove member");
    } finally {
      setRemoving(null);
    }
  }

  async function loadPermissions(userId: string) {
    try {
      const res = await clientApi<{ permissions: string[] }>(`/api/team-members/permissions?userId=${userId}`);
      setMemberPermissions((prev) => ({ ...prev, [userId]: res.permissions }));
    } catch {
      // Silently ignore
    }
  }

  async function savePermissions(userId: string, permissions: string[]) {
    setSavingPermissions(userId);
    try {
      await clientApi(`/api/team-members/permissions?userId=${userId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, permissions }),
      });
      setMemberPermissions((prev) => ({ ...prev, [userId]: permissions }));
    } catch {
      // Silently ignore
    } finally {
      setSavingPermissions(null);
    }
  }

  /** Apply a preset: set role to "member" and replace all custom permissions. */
  async function applyPreset(memberId: string, userId: string, presetId: string) {
    const preset = RBAC_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;

    // Set base role to "member" (all presets use member as base)
    await changeRole(memberId, "member");
    // Set custom permissions
    await savePermissions(userId, preset.permissions);
  }

  function togglePermission(perms: string[], perm: string): string[] {
    return perms.includes(perm) ? perms.filter((p) => p !== perm) : [...perms, perm];
  }

  if (sessionPending || loading) {
    return (
      <Card className="p-6">
        <div className="flex justify-center py-8">
          <Spinner />
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {canManage ? (
        <Card className="p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-lg bg-primary-50 text-primary-700">
              <UserPlus className="size-5" aria-hidden />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Invite a team member
              </h2>
              <p className="text-sm text-slate-500">
                They will receive an email with instructions to join.
              </p>
            </div>
          </div>

          {inviteSuccess ? (
            <div className="mt-4 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700">
              <p>{inviteSuccess}</p>
              {inviteLink ? (
                <div className="mt-2">
                  <p className="text-xs text-green-600">Share this link with the invitee (valid for 48 hours):</p>
                  <div className="mt-1 flex items-center gap-2">
                    <input
                      readOnly
                      value={inviteLink}
                      className="flex-1 truncate rounded border border-green-200 bg-white px-2 py-1 text-xs text-slate-700"
                      onClick={(e) => (e.target as HTMLInputElement).select()}
                    />
                    <button
                      type="button"
                      onClick={() => void navigator.clipboard.writeText(inviteLink)}
                      className="shrink-0 rounded bg-green-100 px-2 py-1 text-xs font-medium text-green-700 hover:bg-green-200"
                    >
                      Copy
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          <form onSubmit={invite} className="mt-5 flex flex-col gap-4 sm:flex-row sm:items-end">
            <Field label="Email address" htmlFor="invite-email" className="flex-1">
              <Input
                id="invite-email"
                type="email"
                required
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="colleague@example.com"
              />
            </Field>
            <Field label="Role" htmlFor="invite-role" className="w-full sm:w-40">
              <select
                id="invite-role"
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base text-slate-900 shadow-sm transition-colors hover:border-slate-400 focus:border-primary-600 focus:outline-none focus:ring-2 focus:ring-primary-600/20 min-h-[44px] dark:bg-zinc-900 dark:text-zinc-100 dark:border-zinc-700 dark:hover:border-zinc-600 dark:focus:border-primary-500 dark:focus:ring-primary-500/20"
              >
                <option value="member">Member</option>
                <option value="admin">Admin</option>
              </select>
            </Field>
            <Button
              type="submit"
              loading={inviting}
              loadingLabel="Sending…"
              className="sm:self-end"
            >
              Send invite
            </Button>
          </form>
        </Card>
      ) : null}

      {error ? (
        <p
          role="alert"
          className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700"
        >
          {error}
        </p>
      ) : null}

      <Card className="p-5 sm:p-6">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-lg bg-primary-50 text-primary-700">
            <Users className="size-5" aria-hidden />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Team members
            </h2>
            <p className="text-sm text-slate-500">
              {members.length} member{members.length !== 1 ? "s" : ""}
            </p>
          </div>
        </div>

        {members.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500">No members found.</p>
        ) : (
          <ul className="mt-5 divide-y divide-slate-100">
            {members.map((member) => {
              const memberUser = member.user;
              const isCurrentUser = member.userId === currentUserId;
              const isOwner = member.role === "owner";
              const canEditMember =
                canManage && !isCurrentUser && !isOwner;
              const isUpdating = updatingRole === member.id;
              const isRemovingMember = removing === member.id;
              const perms = memberPermissions[member.userId] ?? [];
              const matchedPresetId = matchPreset(perms);

              return (
                <li
                  key={member.id}
                  className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-medium text-slate-900">
                        {memberUser.name || "Unnamed"}
                      </p>
                      {isCurrentUser ? (
                        <span className="text-xs text-slate-400">(you)</span>
                      ) : null}
                      <RoleBadge role={member.role} />
                      {matchedPresetId !== "custom" && perms.length > 0 ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-primary-50 px-2 py-0.5 text-[10px] font-medium text-primary-700">
                          <Sparkles className="size-2.5" aria-hidden />
                          {RBAC_PRESETS.find((p) => p.id === matchedPresetId)?.label ?? matchedPresetId}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-0.5 truncate text-sm text-slate-500">
                      {memberUser.email}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-400">
                      Joined{" "}
                      {new Date(member.createdAt).toLocaleDateString("en-GB", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                    </p>
                  </div>

                  {canEditMember ? (
                    <div className="flex items-center gap-2">
                      {currentUserRole === "owner" && !isOwner ? (
                        <div className="relative">
                          <select
                            value={member.role}
                            onChange={(e) =>
                              void changeRole(member.id, e.target.value)
                            }
                            disabled={isUpdating}
                            className="h-9 appearance-none rounded-lg border border-slate-200 bg-white pl-3 pr-8 text-xs font-medium text-slate-700 shadow-sm transition-colors hover:border-slate-300 focus:border-primary-600 focus:outline-none focus:ring-2 focus:ring-primary-600/20 disabled:opacity-50 dark:bg-zinc-900 dark:text-zinc-300 dark:border-zinc-700 dark:hover:border-zinc-600"
                          >
                            <option value="admin">Admin</option>
                            <option value="member">Member</option>
                          </select>
                          <ChevronDown className="pointer-events-none absolute right-2 top-1/2 size-3 -translate-y-1/2 text-slate-400" />
                        </div>
                      ) : null}
                      {member.role !== "owner" ? (
                        <>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              const expanded = permissionsExpanded === member.userId;
                              if (!expanded) void loadPermissions(member.userId);
                              setPermissionsExpanded(expanded ? null : member.userId);
                            }}
                            className="text-slate-600 hover:bg-slate-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
                            aria-label={`Permissions for ${memberUser.name || memberUser.email}`}
                          >
                            <Shield className="size-4" />
                          </Button>
                          {permissionsExpanded === member.userId ? (
                            <div className="absolute right-0 z-10 mt-1 w-80 rounded-lg border border-slate-200 bg-white p-3 shadow-lg dark:border-zinc-700 dark:bg-zinc-900 sm:w-96">
                              <p className="mb-2 text-xs font-semibold text-slate-700 dark:text-zinc-300">
                                Permissions & access
                              </p>

                              {/* Preset selector */}
                              <div className="mb-3 rounded-lg bg-slate-50 p-2 dark:bg-zinc-800">
                                <label className="mb-1 block text-[10px] font-medium text-slate-500 dark:text-zinc-400">
                                  Quick preset
                                </label>
                                <div className="flex flex-wrap gap-1">
                                  {RBAC_PRESETS.map((preset) => (
                                    <button
                                      key={preset.id}
                                      type="button"
                                      onClick={() => void applyPreset(member.id, member.userId, preset.id)}
                                      disabled={savingPermissions === member.userId}
                                      className={cn(
                                        "rounded-md px-2 py-1 text-[10px] font-medium transition-colors",
                                        matchedPresetId === preset.id
                                          ? "bg-primary-100 text-primary-700 ring-1 ring-primary-300"
                                          : "bg-white text-slate-600 hover:bg-slate-100 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-700",
                                      )}
                                      title={preset.description}
                                    >
                                      {preset.label}
                                    </button>
                                  ))}
                                </div>
                              </div>

                              {/* Grouped permissions */}
                              <div className="max-h-64 overflow-y-auto space-y-3">
                                {PERMISSION_GROUPS.map((group) => (
                                  <div key={group.label}>
                                    <p className="mb-1 text-[10px] font-semibold text-slate-500 uppercase tracking-wider dark:text-zinc-500">
                                      {group.label}
                                    </p>
                                    <div className="space-y-0.5">
                                      {group.permissions.map((perm) => {
                                        const checked = perms.includes(perm);
                                        return (
                                          <label key={perm} className="flex items-center gap-2 cursor-pointer py-0.5">
                                            <input
                                              type="checkbox"
                                              checked={checked}
                                              onChange={() => {
                                                const next = togglePermission(perms, perm);
                                                setMemberPermissions((prev) => ({ ...prev, [member.userId]: next }));
                                              }}
                                              className="size-3.5 rounded border-slate-300 text-primary-600 focus:ring-primary-600/20 dark:border-zinc-600"
                                            />
                                            <span className="text-xs text-slate-600 dark:text-zinc-400">{perm}</span>
                                          </label>
                                        );
                                      })}
                                    </div>
                                  </div>
                                ))}

                                {/* Visibility section */}
                                <div>
                                  <p className="mb-1 text-[10px] font-semibold text-slate-500 uppercase tracking-wider dark:text-zinc-500">
                                    {VISIBILITY_GROUP.label}
                                  </p>
                                  <div className="space-y-0.5">
                                    {VISIBILITY_GROUP.permissions.map((perm) => {
                                      const checked = perms.includes(perm);
                                      const label = perm.replace(":visibility", "").replace(/([A-Z])/g, " $1").replace(/^./, (s) => s.toUpperCase());
                                      return (
                                        <label key={perm} className="flex items-center gap-2 cursor-pointer py-0.5">
                                          <input
                                            type="checkbox"
                                            checked={checked}
                                            onChange={() => {
                                              const next = togglePermission(perms, perm);
                                              setMemberPermissions((prev) => ({ ...prev, [member.userId]: next }));
                                            }}
                                            className="size-3.5 rounded border-slate-300 text-primary-600 focus:ring-primary-600/20 dark:border-zinc-600"
                                          />
                                          <span className="text-xs text-slate-600 dark:text-zinc-400">{label}</span>
                                        </label>
                                      );
                                    })}
                                  </div>
                                </div>
                              </div>

                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                loading={savingPermissions === member.userId}
                                loadingLabel="Saving…"
                                onClick={() => void savePermissions(member.userId, memberPermissions[member.userId] ?? [])}
                                className="mt-2 w-full"
                              >
                                Save permissions
                              </Button>
                            </div>
                          ) : null}
                        </>
                      ) : null}
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        loading={isRemovingMember}
                        loadingLabel=""
                        onClick={() => void removeMember(member)}
                        className="text-red-600 hover:bg-red-50 hover:text-red-700"
                        aria-label={`Remove ${memberUser.name || memberUser.email}`}
                      >
                        <Trash2 className="size-4" aria-hidden />
                      </Button>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {canManage && invitations.length > 0 ? (
        <Card className="p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
              <Mail className="size-5" aria-hidden />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Pending invitations
              </h2>
              <p className="text-sm text-slate-500">
                {invitations.length} invitation{invitations.length !== 1 ? "s" : ""} awaiting response
              </p>
            </div>
          </div>
          <ul className="mt-5 divide-y divide-slate-100">
            {invitations.map((inv) => {
              const expiresAt = new Date(inv.expiresAt);
              const now = new Date();
              const hoursLeft = Math.max(0, Math.round((expiresAt.getTime() - now.getTime()) / (1000 * 60 * 60)));
              return (
                <li key={inv.id} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-900">{inv.email}</p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <RoleBadge role={inv.role} />
                      <span className="inline-flex items-center gap-1">
                        <Clock className="size-3" aria-hidden />
                        {hoursLeft > 0 ? `Expires in ${hoursLeft}h` : "Expired"}
                      </span>
                      <span>
                        Sent {new Date(inv.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
                      </span>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => void cancelInvitation(inv.id)}
                    className="text-red-600 hover:bg-red-50 hover:text-red-700"
                  >
                    Cancel
                  </Button>
                </li>
              );
            })}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}
