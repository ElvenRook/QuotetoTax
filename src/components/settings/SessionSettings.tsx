"use client";

import { useEffect, useState, useTransition } from "react";
import { Monitor, Smartphone, Globe, Trash2 } from "lucide-react";
import { authClient, revokeSession, revokeOtherSessions } from "@/lib/auth-client";
import { Card, Spinner } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";

interface SessionInfo {
  id: string;
  token: string;
  createdAt: Date;
  updatedAt: Date;
  expiresAt: Date;
  ipAddress?: string | null;
  userAgent?: string | null;
}

function deviceIcon(userAgent?: string | null) {
  if (!userAgent) return <Globe className="size-4" aria-hidden />;
  const ua = userAgent.toLowerCase();
  if (/mobile|android|iphone|ipad/.test(ua)) return <Smartphone className="size-4" aria-hidden />;
  return <Monitor className="size-4" aria-hidden />;
}

function deviceLabel(userAgent?: string | null) {
  if (!userAgent) return "Unknown device";
  if (/iphone/i.test(userAgent)) return "iPhone";
  if (/ipad/i.test(userAgent)) return "iPad";
  if (/android/i.test(userAgent)) return "Android device";
  if (/windows/i.test(userAgent)) return "Windows PC";
  if (/mac os/i.test(userAgent)) return "Mac";
  if (/linux/i.test(userAgent)) return "Linux PC";
  return userAgent.slice(0, 60);
}

function timeAgo(date: Date) {
  const seconds = Math.floor((Date.now() - new Date(date).getTime()) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export function SessionSettings() {
  const { data: currentSession, isPending: sessionPending } = authClient.useSession();
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [isWorking, startTransition] = useTransition();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const res = await authClient.listSessions();
      if (!cancelled) {
        if (res.error) {
          setError("Failed to load sessions.");
        } else {
          setSessions((res.data as unknown as SessionInfo[]) ?? []);
        }
        setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  function handleRevoke(token: string) {
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const res = await revokeSession({ token });
      if (res.error) {
        setError("Failed to revoke session. Try again.");
        return;
      }
      setSessions((prev) => prev.filter((s) => s.token !== token));
      setMessage("Session signed out.");
    });
  }

  function handleRevokeAllOthers() {
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const res = await revokeOtherSessions();
      if (res.error) {
        setError("Failed to sign out other sessions. Try again.");
        return;
      }
      const currentToken = currentSession?.session?.token;
      setSessions((prev) => prev.filter((s) => s.token === currentToken));
      setMessage("All other sessions signed out.");
    });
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

  const currentToken = currentSession?.session?.token;
  const otherSessions = sessions.filter((s) => s.token !== currentToken);

  return (
    <div className="flex flex-col gap-6">
      {error ? (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      ) : null}
      {message ? (
        <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700">{message}</p>
      ) : null}

      <Card className="p-5 sm:p-6">
        <h2 className="text-base font-semibold text-slate-900">Current session</h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">This is the device you&apos;re using right now.</p>
        {sessions.filter((s) => s.token === currentToken).map((s) => (
          <div key={s.id} className="mt-4 flex items-center gap-3 rounded-lg border border-green-200 bg-green-50 p-3">
            <div className="flex size-9 items-center justify-center rounded-lg bg-green-100 text-green-700">
              {deviceIcon(s.userAgent)}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-slate-900">{deviceLabel(s.userAgent)}</p>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                {s.ipAddress ? `${s.ipAddress} · ` : ""}Active {timeAgo(s.updatedAt)}
              </p>
            </div>
            <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-700">
              Current
            </span>
          </div>
        ))}
      </Card>

      {otherSessions.length > 0 ? (
        <Card className="p-5 sm:p-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Other sessions</h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
                {otherSessions.length} other {otherSessions.length === 1 ? "device" : "devices"} signed in.
              </p>
            </div>
            <Button
              type="button"
              variant="danger"
              size="sm"
              loading={isWorking}
              loadingLabel="Signing out…"
              onClick={handleRevokeAllOthers}
            >
              Sign out all
            </Button>
          </div>

          <div className="mt-4 flex flex-col gap-2">
            {otherSessions.map((s) => (
              <div key={s.id} className="flex items-center gap-3 rounded-lg border border-slate-200 p-3">
                <div className="flex size-9 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                  {deviceIcon(s.userAgent)}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-900">{deviceLabel(s.userAgent)}</p>
                  <p className="text-xs text-slate-500 dark:text-zinc-400">
                    {s.ipAddress ? `${s.ipAddress} · ` : ""}Signed in {timeAgo(s.createdAt)}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  loading={isWorking}
                  loadingLabel="Signing out…"
                  onClick={() => handleRevoke(s.token)}
                  aria-label={`Sign out ${deviceLabel(s.userAgent)}`}
                >
                  <Trash2 className="size-4" aria-hidden />
                </Button>
              </div>
            ))}
          </div>
        </Card>
      ) : (
        <Card className="p-5 sm:p-6">
          <p className="text-sm text-slate-500 dark:text-zinc-400">No other active sessions.</p>
        </Card>
      )}
    </div>
  );
}
