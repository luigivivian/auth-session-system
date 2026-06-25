"use client";

import { useEffect, useState } from "react";
import {
  adminUsers,
  createUser,
  updateUser,
  deleteUser,
  setUserRole,
  setUserPermissions,
  type AdminUser,
} from "@/lib/api";
import { Badge, Button, Card, Input, Select } from "@/components/ui";

const CAPS = ["users:list", "users:create", "users:update", "users:delete"];

export type Me = { id: string; role: string; permissions: string[] };

function can(me: Me, cap: string) {
  return me.role === "admin" || me.permissions.includes(cap);
}

// `reloadKey` bumps whenever a permission event arrives so the list refreshes live.
export default function UserManagement({ me, reloadKey }: { me: Me; reloadKey: number }) {
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [error, setError] = useState("");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");

  const isAdmin = me.role === "admin";
  const canList = can(me, "users:list");
  const anyCap = CAPS.some((c) => can(me, c));

  useEffect(() => {
    if (!canList) {
      setUsers(null);
      return;
    }
    adminUsers().then(setUsers).catch(() => setUsers(null));
  }, [canList, reloadKey]);

  async function run(fn: () => Promise<unknown>) {
    setError("");
    try {
      await fn();
      if (canList) setUsers(await adminUsers());
    } catch (e) {
      setError(e instanceof Error ? e.message : "action failed");
    }
  }

  if (!anyCap) return null; // no management capability → no card at all

  return (
    <Card>
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-lg font-semibold tracking-tight text-ink">User management</h2>
        {canList && users && <Badge tone="muted">{users.length} users</Badge>}
      </div>
      {error && (
        <p className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
          {error}
        </p>
      )}

      {can(me, "users:create") && (
        <form
          className="mb-5 flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              await createUser(email, name, password);
              setEmail("");
              setName("");
              setPassword("");
            });
          }}
        >
          <Input
            className="flex-1 basis-40"
            aria-label="New user email"
            placeholder="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <Input
            className="flex-1 basis-32"
            aria-label="New user name"
            placeholder="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
          <Input
            className="flex-1 basis-32"
            aria-label="New user password"
            placeholder="password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <Button type="submit" size="sm">
            Create user
          </Button>
        </form>
      )}

      {canList && users && (
        <ul className="flex flex-col gap-3">
          {users.map((u) => (
            <li
              key={u.id}
              className="flex flex-col gap-3 rounded-xl border border-line/70 bg-surface-2/60 p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong className="truncate font-medium text-ink">{u.email}</strong>
                    <Badge tone={u.role === "admin" ? "brand" : "muted"}>{u.role}</Badge>
                    {u.hasSession && <Badge tone="ok">online</Badge>}
                  </div>
                  <div className="text-xs text-muted">
                    {u.permissions.join(", ") || "no capabilities"}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {can(me, "users:update") && (
                    <Button
                      variant="ghost"
                      size="sm"
                      type="button"
                      aria-label={`Rename ${u.email}`}
                      onClick={() => {
                        const n = window.prompt("New name", u.name);
                        if (n) run(() => updateUser(u.id, n));
                      }}
                    >
                      Rename
                    </Button>
                  )}
                  {isAdmin && (
                    <Select value={u.role} onChange={(e) => run(() => setUserRole(u.id, e.target.value))}>
                      <option value="user">user</option>
                      <option value="admin">admin</option>
                    </Select>
                  )}
                  {can(me, "users:delete") && (
                    <Button
                      variant="danger"
                      size="sm"
                      type="button"
                      aria-label={`Delete ${u.email}`}
                      onClick={() => run(() => deleteUser(u.id))}
                    >
                      Delete
                    </Button>
                  )}
                </div>
              </div>

              {isAdmin && (
                <div className="flex flex-wrap gap-x-4 gap-y-2 border-t border-line/60 pt-3">
                  {CAPS.map((c) => (
                    <label key={c} className="flex items-center gap-1.5 text-xs text-muted">
                      <input
                        type="checkbox"
                        className="h-3.5 w-3.5 accent-brand"
                        checked={u.permissions.includes(c)}
                        onChange={(e) => {
                          const next = e.target.checked
                            ? [...u.permissions, c]
                            : u.permissions.filter((x) => x !== c);
                          run(() => setUserPermissions(u.id, next));
                        }}
                      />
                      {c}
                    </label>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
