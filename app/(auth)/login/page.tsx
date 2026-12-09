import { LoginForm } from "./login-form";

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/40 px-4 py-8">
      <section className="w-full max-w-md rounded-xl bg-card p-6 text-card-foreground ring-1 ring-foreground/10 sm:p-8">
        <div className="mb-6 space-y-1">
          <p className="text-sm font-medium text-muted-foreground">PARIGH OPTICALS</p>
          <h1 className="text-lg font-semibold">Sign in to billing</h1>
          <p className="text-sm text-muted-foreground">Use your shop account to continue.</p>
        </div>
        <LoginForm />
      </section>
    </main>
  );
}
