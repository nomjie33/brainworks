"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
type Item = {
  id: string;
  name: string;
  active: boolean;
  email?: string;
  categoryId?: string;
  hourlyRate?: string | null;
};
type Section = "Tutor" | "Category" | "Program";
const paths = { Tutor: "tutors", Category: "offering-categories", Program: "offerings" };
export default function Directory({
  tutors,
  categories,
  offerings,
}: {
  tutors: Item[];
  categories: Item[];
  offerings: Item[];
}) {
  const [section, set] = useState<Section>("Tutor");
  const rows = { Tutor: tutors, Category: categories, Program: offerings }[section];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {(["Tutor", "Category", "Program"] as const).map((label) => (
          <button
            key={label}
            className="border aria-pressed:bg-blue-900 aria-pressed:text-white"
            aria-pressed={section === label}
            onClick={() => set(label)}
          >
            {label === "Category" ? "Categories" : label + "s"}
          </button>
        ))}
      </div>
      <p>
        Inactive records stay in enrollment history. Deactivating a tutor ends access immediately.
        Arrange a handover for their students first.
      </p>
      <Edit key={section} section={section} categories={categories} />
      {rows.map((row) => (
        <Edit key={section + row.id} section={section} categories={categories} row={row} />
      ))}
    </div>
  );
}
function Edit({ section, categories, row }: { section: Section; categories: Item[]; row?: Item }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const heading = row?.name ?? "New " + section.toLowerCase();
  async function submit(form: HTMLFormElement) {
    const data = new FormData(form);
    const active = data.get("active") === "yes";
    if (
      row?.active &&
      !active &&
      !window.confirm("Deactivate " + row.name + "? This removes it from new enrollment choices.")
    )
      return;
    setError("");
    setStatus("Saving…");
    try {
      const result = await fetch("/api/admin/" + paths[section], {
        method: row ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...Object.fromEntries(data), active, id: row?.id }),
      });
      if (!result.ok) {
        setError((await result.json()).error.message);
        setStatus("");
        return;
      }
      if (!row) form.reset();
      router.refresh();
      setStatus("Saved");
    } catch {
      setError("Check the list before retrying. The update could not be confirmed.");
      setStatus("");
    }
  }
  return (
    <article>
      <h2>{heading}</h2>
      {row?.email && <p>{row.email}</p>}
      <form
        className="mt-3 grid min-w-0 gap-4 sm:grid-cols-2"
        aria-label={heading}
        onChange={() => setStatus("")}
        onSubmit={(e) => {
          e.preventDefault();
          void submit(e.currentTarget);
        }}
      >
        <label>
          {section} name
          <input name="name" defaultValue={row?.name} required maxLength={160} />
        </label>
        {section === "Tutor" && !row && (
          <label>
            Work email
            <input type="email" name="email" required maxLength={254} />
          </label>
        )}
        {section === "Program" && (
          <>
            <label>
              Category
              <select required name="categoryId" defaultValue={row?.categoryId ?? ""}>
                <option value="">Choose a category</option>
                {categories
                  .filter((c) => c.active || c.id === row?.categoryId)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                      {!c.active ? " (inactive)" : ""}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Hourly rate (PHP)
              <input
                type="number"
                required
                min="0.01"
                step="0.01"
                name="hourlyRate"
                defaultValue={row?.hourlyRate ?? ""}
              />
            </label>
          </>
        )}
        <label>
          Availability
          <select name="active" defaultValue={row?.active === false ? "no" : "yes"}>
            <option value="yes">Active</option>
            <option value="no">Inactive</option>
          </select>
        </label>
        <button className="bg-blue-900 text-white" disabled={status === "Saving…"}>
          {row ? "Save" : "Add"} {section.toLowerCase()}
        </button>
        {status && <p role="status">{status}</p>}
        {error && <p role="alert">{error}</p>}
      </form>
    </article>
  );
}
