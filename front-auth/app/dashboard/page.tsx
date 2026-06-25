"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { gql, logout } from "@/lib/api";
import { subscribePermissionChanged } from "@/lib/sse";
import UserManagement from "@/components/UserManagement";
import { Badge, Button, Card } from "@/components/ui";

type Me = { id: string; name: string; email: string; role: string; permissions: string[] };
type DashboardData = {
  me: Me | null;
  dashboard: { welcome: string; stats: { label: string; value: string }[] } | null;
};

const QUERY = `{
  me { id name email role permissions }
  dashboard { welcome stats { label value } }
}`;

export default function DashboardPage() {
  const router = useRouter();
  const [data, setData] = useState<DashboardData | null>(null);
  const [tick, setTick] = useState(0);
  const myId = useRef<string | null>(null);

  useEffect(() => {
    let unsub = () => {};
    gql<DashboardData>(QUERY)
      .then((d) => {
        if (!d.me) {
          router.replace("/login");
          return;
        }
        myId.current = d.me.id;
        setData(d);
        unsub = subscribePermissionChanged((e) => {
          // Any event → refresh the management list live (US2/US3).
          setTick((t) => t + 1);
          if (e.userId === myId.current) {
            if (e.deleted) {
              logout().finally(() => router.replace("/login"));
              return;
            }
            // My own role/capabilities changed → re-fetch so components re-render.
            gql<DashboardData>(QUERY).then(setData).catch(() => {});
          }
        });
      })
      .catch(() => router.replace("/login"));
    return () => unsub();
  }, [router]);

  async function onLogout() {
    await logout();
    router.replace("/login");
  }

  if (!data || !data.me) {
    return (
      <main className="flex min-h-screen items-center justify-center px-4">
        <p className="animate-pulse text-sm text-muted">Loading…</p>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-2xl flex-col gap-5 px-4 py-10">
      <Card>
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight text-ink">Dashboard</h1>
            <p className="text-sm text-muted">{data.dashboard?.welcome}</p>
          </div>
          <Button variant="ghost" size="sm" type="button" onClick={onLogout}>
            Logout
          </Button>
        </div>

        <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {data.dashboard?.stats.map((s) => (
            <li
              key={s.label}
              className="rounded-xl border border-line/70 bg-surface-2/70 px-3 py-3"
            >
              <div className="text-xs uppercase tracking-wide text-muted">{s.label}</div>
              <div className="mt-1 text-lg font-semibold text-ink">{s.value}</div>
            </li>
          ))}
        </ul>

        <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-line/60 pt-4 text-sm text-muted">
          <span>{data.me.email}</span>
          <Badge tone="brand">{data.me.role}</Badge>
          {data.me.permissions.length ? (
            data.me.permissions.map((p) => (
              <Badge key={p} tone="muted">
                {p}
              </Badge>
            ))
          ) : (
            <span className="text-xs">no extra capabilities</span>
          )}
        </div>
      </Card>

      <UserManagement me={data.me} reloadKey={tick} />
    </main>
  );
}
