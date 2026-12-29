"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
export type Branch = {
  id: string;
  name: string;
  address: string;
  capacity: number;
  active: boolean;
};
export default function BranchEditor({ branch }: { branch?: Branch }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  return (
    <article className="block!">
      <h2 className="wrap-anywhere">{branch?.name ?? "New branch"}</h2>
      <form
        aria-label={branch?.name ?? "New branch"}
        className="grid gap-4 sm:grid-cols-2"
        onChange={() => setSaved(false)}
        onSubmit={async (event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const values = new FormData(form);
          setBusy(true);
          setError("");
          setSaved(false);
          try {
            const res = await fetch("/api/admin/branches", {
              method: branch ? "PATCH" : "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                id: branch?.id,
                name: values.get("name"),
                address: values.get("address"),
                capacity: Number(values.get("capacity")),
                active: values.get("active") === "yes",
              }),
            });
            if (!res.ok) {
              setError((await res.json()).error.message);
              return;
            }
            if (!branch) form.reset();
            setSaved(true);
            router.refresh();
          } catch {
            setError("Unable to save. Refresh and check the branch before retrying.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          Branch name
          <input name="name" defaultValue={branch?.name} required maxLength={160} />
        </label>
        <label>
          Address
          <input name="address" defaultValue={branch?.address} required maxLength={500} />
        </label>
        <label>
          Capacity
          <input
            name="capacity"
            type="number"
            min={1}
            step={1}
            required
            defaultValue={branch?.capacity}
          />
        </label>
        <label>
          Booking status
          <select name="active" defaultValue={branch?.active === false ? "no" : "yes"}>
            <option value="yes">Active</option>
            <option value="no">Inactive</option>
          </select>
        </label>
        <button disabled={busy}>{busy ? "Saving…" : branch ? "Save branch" : "Add branch"}</button>
        {error && <p role="alert">{error}</p>}
        {saved && <p role="status">Saved</p>}
      </form>
    </article>
  );
}
