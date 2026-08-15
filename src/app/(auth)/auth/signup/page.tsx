"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { signUp } from "@/lib/auth-client";
import { Card } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/inputs";
import { Field } from "@/components/ui/Field";

export default function SignUpPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [honeypot, setHoneypot] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function validate(): string | null {
    if (!name.trim()) return "Please enter your name.";
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return "Please enter a valid email address.";
    if (password.length < 12) return "Password must be at least 12 characters.";
    if (password !== confirm) return "Passwords do not match.";
    return null;
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    // Honeypot: real users never see this field; bots fill it. Drop silently.
    if (honeypot) return;
    const problem = validate();
    if (problem) {
      setError(problem);
      return;
    }
    startTransition(async () => {
      const res = await signUp.email({ name: name.trim(), email, password });
      if (res.error) {
        setError(prettySignUpError(res.error));
        return;
      }
      router.push("/onboarding");
      router.refresh();
    });
  }

  return (
    <Card className="p-6 sm:p-8">
      <h1 className="text-xl font-semibold text-slate-900">Create your account</h1>
      <p className="mt-1 text-sm text-slate-500">
        Set up your account, then add your business details.
      </p>

      <form onSubmit={submit} className="mt-6 flex flex-col gap-4" noValidate>
        {/* Honeypot field — hidden from real users, present for bots. */}
        <div className="absolute -left-[9999px] top-auto h-px w-px overflow-hidden" aria-hidden="true">
          <Field label="Company website" htmlFor="website">
            <Input id="website" type="url" autoComplete="off" tabIndex={-1} value={honeypot} onChange={(e) => setHoneypot(e.target.value)} />
          </Field>
        </div>
        <Field label="Your name" htmlFor="name">
          <Input id="name" autoComplete="name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Jane Doe" />
        </Field>
        <Field label="Email" htmlFor="email">
          <Input id="email" type="email" autoComplete="email" inputMode="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        </Field>
        <Field label="Password" htmlFor="password" hint="At least 12 characters.">
          <Input id="password" type="password" autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" />
        </Field>
        <Field label="Confirm password" htmlFor="confirm">
          <Input id="confirm" type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="••••••••" />
        </Field>

        {error ? (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        ) : null}

        <Button type="submit" loading={isPending} loadingLabel="Creating account…" fullWidth>
          Create account
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-slate-500">
        Already registered?{" "}
        <Link href="/auth/signin" className="font-medium text-primary-700 hover:underline">
          Sign in
        </Link>
      </p>
    </Card>
  );
}

function prettySignUpError(error: { message?: string; code?: string; status?: number } | null) {
  if (!error) return "Unable to create your account.";
  if (error.status === 429) return "Too many attempts. Please wait a minute and try again.";
  if (error.message) return error.message;
  return "Unable to create your account.";
}