"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

type UserRow = { id: string; name: string; email: string; role: "OWNER" | "STAFF"; is_active: boolean; created_at: string; last_login_at: string | null };
type Envelope<T> = { data: T; error?: { message?: string; code?: string } };
const inputClass = "h-10 w-full rounded-lg border bg-background px-3 text-sm";
const headers = { "Content-Type": "application/json", "X-Requested-With": "optical-web" };

async function responseData<T>(response: Response): Promise<T> {
  const result = await response.json() as Envelope<T>;
  if (!response.ok) throw Object.assign(new Error(result.error?.message ?? "The request could not be completed."), { code: result.error?.code });
  return result.data;
}

export default function UsersPage() {
  const client = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<UserRow | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<UserRow["role"]>("STAFF");
  const [active, setActive] = useState(true);
  const users = useQuery({ queryKey: ["users"], queryFn: async () => responseData<UserRow[]>(await fetch("/api/v1/users", { cache: "no-store" })) });
  const create = useMutation({ mutationFn: async () => responseData<UserRow>(await fetch("/api/v1/users", { method: "POST", headers, body: JSON.stringify({ name, email, password }) })), onSuccess: async () => { await client.invalidateQueries({ queryKey: ["users"] }); setCreateOpen(false); setName(""); setEmail(""); setPassword(""); } });
  const update = useMutation({ mutationFn: async () => {
    if (!editing) throw new Error("Choose a user first.");
    return responseData<UserRow>(await fetch(`/api/v1/users/${editing.id}`, { method: "PATCH", headers, body: JSON.stringify({ name, role, is_active: active, ...(password ? { password } : {}) }) }));
  }, onSuccess: async () => { await client.invalidateQueries({ queryKey: ["users"] }); setEditing(null); setPassword(""); } });
  function openEdit(user: UserRow) { setEditing(user); setName(user.name); setRole(user.role); setActive(user.is_active); setPassword(""); update.reset(); }
  const mutation = editing ? update : create;

  return <main className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
    <div className="flex flex-wrap items-center justify-between gap-4"><div><h1 className="text-lg font-semibold">User management</h1><p className="text-sm text-muted-foreground">Add staff accounts and manage shop access.</p></div><button type="button" onClick={() => { setCreateOpen(true); setEditing(null); setName(""); setEmail(""); setPassword(""); create.reset(); }} className="h-10 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground">Add staff user</button></div>
    <section className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
      {users.isLoading ? <div role="status" className="p-6 text-sm text-muted-foreground">Loading users…</div> : users.isError ? <div className="p-6 text-sm text-destructive">{users.error.message}<button type="button" onClick={() => void users.refetch()} className="ml-3 underline">Retry</button></div> : users.data?.length ? <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-left text-sm"><thead className="text-muted-foreground"><tr>{["Name", "Email", "Role", "Status", "Last sign in", ""].map((heading, index) => <th key={`${heading}-${index}`} className="p-4 font-medium">{heading}</th>)}</tr></thead><tbody>{users.data.map((user) => <tr key={user.id} className="border-t"><td className="p-4 font-medium">{user.name}</td><td className="p-4">{user.email}</td><td className="p-4">{user.role === "OWNER" ? "Owner" : "Staff"}</td><td className="p-4">{user.is_active ? "Active" : "Inactive"}</td><td className="p-4">{user.last_login_at ? new Date(user.last_login_at).toLocaleString("en-IN") : "Never"}</td><td className="p-4"><button type="button" onClick={() => openEdit(user)} className="rounded-lg border px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-2">Edit</button></td></tr>)}</tbody></table></div> : <div className="p-12 text-center"><p className="font-medium">No users found</p><p className="mt-1 text-sm text-muted-foreground">Add a staff account to give another person shop access.</p></div>}
    </section>
    {(createOpen || editing) && <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4"><section role="dialog" aria-modal="true" aria-labelledby="user-form-title" className="w-full max-w-lg space-y-4 rounded-xl bg-card p-6 shadow-xl"><div><h2 id="user-form-title" className="text-lg font-semibold">{editing ? `Edit ${editing.name}` : "Add staff user"}</h2><p className="text-sm text-muted-foreground">Passwords are hashed and never shown after saving.</p></div><label className="grid gap-2 text-sm font-medium">Name<input autoFocus required maxLength={80} value={name} onChange={(event) => setName(event.target.value)} className={inputClass} /></label><label className="grid gap-2 text-sm font-medium">Email<input required type="email" autoComplete="off" disabled={Boolean(editing)} value={editing ? editing.email : email} onChange={(event) => setEmail(event.target.value)} className={inputClass} /></label>{editing && <label className="grid gap-2 text-sm font-medium">Role<select value={role} onChange={(event) => setRole(event.target.value as UserRow["role"])} className={inputClass}><option value="STAFF">Staff</option><option value="OWNER">Owner</option></select></label>}<label className="grid gap-2 text-sm font-medium">{editing ? "New password (optional)" : "Temporary password"}<input required={!editing} type="password" minLength={10} autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} className={inputClass} />{!editing && <span className="text-xs font-normal text-muted-foreground">At least 10 characters. The user can change it after signing in.</span>}</label>{editing && <label className="flex items-center gap-3 text-sm font-medium"><input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} className="size-4" />Account is active</label>}{mutation.error && <p role="alert" className="text-sm text-destructive">{mutation.error.message}</p>}<div className="flex justify-end gap-3"><button type="button" onClick={() => { setCreateOpen(false); setEditing(null); mutation.reset(); }} className="h-10 rounded-lg border px-4 text-sm">Close</button><button type="button" disabled={mutation.isPending || !name.trim() || (!editing && (!email.trim() || password.length < 10)) || (Boolean(editing) && Boolean(password) && password.length < 10)} onClick={() => mutation.mutate()} className="h-10 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50">{mutation.isPending ? "Saving…" : editing ? "Save changes" : "Create user"}</button></div></section></div>}
  </main>;
}
