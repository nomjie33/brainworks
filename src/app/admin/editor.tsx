"use client";
import { useState, type FormEvent } from "react";
import { parseLocalDate, zonedToInstant } from "@/domain/time/zoned";
import { useRouter } from "next/navigation";
export default function Editor({
  zone,
  kind,
  id = "",
  title,
  value,
}: {
  zone?: string;
  kind: "rate" | "payment" | "instructions";
  id?: string;
  title?: string;
  value: string;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const payment = kind === "payment";
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending || (payment && saved)) return;
    const values = Object.fromEntries(new FormData(e.currentTarget));
    setPending(true);
    setError("");
    setSaved(false);
    try {
      if (payment) {
        const day = parseLocalDate(String(values.paidAt));
        const date = day && zone ? zonedToInstant(day, 0, zone) : new Date(NaN);
        if (!Number.isFinite(+date) || +date > Date.now()) {
          setError("Enter a valid payment date up to today.");
          return;
        }
        values.paidAt = date.toISOString();
      }
      const path = payment
        ? "enrollments/" + encodeURIComponent(id) + "/confirm-payment"
        : kind === "rate"
          ? "offerings"
          : "settings";
      const response = await fetch("/api/admin/" + path, {
        method: payment ? "POST" : kind === "rate" ? "PATCH" : "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...values, id }),
      });
      if (!response.ok) {
        setError((await response.json()).error.message);
        return;
      }
      setSaved(true);
      router.refresh();
    } catch {
      setError("Could not verify this change. Refresh before retrying.");
    } finally {
      setPending(false);
    }
  }
  return (
    <form
      onSubmit={save}
      onChange={() => {
        setError("");
        setSaved(false);
      }}
    >
      <fieldset disabled={pending || (payment && saved)} className="tools">
        {kind === "instructions" ? (
          <label>
            Instructions shown to families
            <textarea
              name="paymentInstructions"
              defaultValue={value}
              required
              maxLength={4000}
              rows={4}
            />
          </label>
        ) : (
          <label>
            {payment ? "Amount received (PHP)" : title + " (PHP/hour)"}
            <input
              name={payment ? "amount" : "hourlyRate"}
              type="number"
              min="0.01"
              max="99999999.99"
              step="0.01"
              required
              defaultValue={value}
            />
          </label>
        )}
        {payment && (
          <>
            <label>
              Payment date ({zone})
              <input name="paidAt" type="date" required />
            </label>
            <label>
              Method
              <input name="method" maxLength={160} required />
            </label>
            <label>
              Payment reference
              <input name="reference" required maxLength={160} />
            </label>
          </>
        )}
        <button>
          {pending
            ? "Saving…"
            : payment
              ? "Confirm payment"
              : kind === "rate"
                ? "Save rate"
                : "Save instructions"}
        </button>
      </fieldset>
      {error && <p role="alert">{error}</p>}
      {saved && <p role="status">Saved</p>}
    </form>
  );
}
