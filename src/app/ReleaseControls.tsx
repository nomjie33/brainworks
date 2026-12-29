"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
type Item = { id: string; reference: string; tutor: string; reason: string; status: string };
const button = "rounded-full border border-slate-400 px-4 py-2 font-semibold";
function useChange() {
  const router = useRouter();
  const [message, set] = useState("");
  async function send(path: string, data: object, method = "POST") {
    set("Saving…");
    try {
      const response = await fetch(path, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const json = await response.json();
      if (!response.ok) {
        set(json.error.message);
        return false;
      }
      set("Saved · " + json.status);
      router.refresh();
      return true;
    } catch {
      set("Check the current status before retrying.");
      return false;
    }
  }
  return { send, message, busy: message === "Saving…" };
}
export function AskRelease({ id }: { id: string }) {
  const { send, message, busy } = useChange();
  return (
    <details>
      <summary className="cursor-pointer underline">Request release</summary>
      <form
        className="space-y-3 py-3"
        onSubmit={(e) => {
          e.preventDefault();
          void send("/api/tutor/release-requests", {
            enrollmentId: id,
            reason: new FormData(e.currentTarget).get("reason"),
          });
        }}
      >
        <label>
          Reason for admin review
          <textarea
            required
            name="reason"
            maxLength={500}
            className="block w-full rounded-lg border p-2"
          />
        </label>
        <button className={button} disabled={busy}>
          Send request
        </button>
        {message && <p role="status">{message}</p>}
      </form>
    </details>
  );
}
export function ReleaseHistory({ admin = false }: { admin?: boolean }) {
  const [rows, update] = useState<Item[]>([]);
  const [notice, set] = useState("");
  const { send, message, busy } = useChange();
  const path = admin ? "/api/admin/release-requests" : "/api/tutor/release-requests";
  async function load() {
    set("Loading…");
    try {
      const r = await fetch(path, { cache: "no-store" });
      if (!r.ok) throw Error();
      const items = await r.json();
      update(items);
      set(items.length ? "" : "No requests yet.");
    } catch {
      update([]);
      set("Could not load requests. Retry.");
    }
  }
  return (
    <details
      onToggle={(e) => {
        if (e.currentTarget.open) void load();
      }}
    >
      <summary className="cursor-pointer font-bold underline">Release requests</summary>
      <button type="button" className={button} onClick={() => void load()}>
        Reload requests
      </button>
      {(notice || message) && <p role="status">{notice || message}</p>}
      {rows.map((row) => (
        <section className="my-3 rounded-xl border border-slate-300 p-4 wrap-anywhere" key={row.id}>
          <p>
            {row.reference} · {row.tutor} · {row.status}
          </p>
          <p>{row.reason}</p>
          {admin &&
            row.status === "PENDING" &&
            (["approve", "decline"] as const).map((decision) => (
              <button
                key={decision}
                className={button}
                disabled={busy}
                onClick={async () => {
                  if (
                    !window.confirm(
                      decision === "approve"
                        ? "Release " +
                            row.reference +
                            " and cancel all unstarted lessons without charge?"
                        : "Decline the request for " + row.reference + "?",
                    )
                  )
                    return;
                  if (await send(path, { id: row.id, decision, confirm: true }, "PATCH"))
                    await load();
                }}
              >
                {decision === "approve" ? "Approve release" : "Decline request"}
              </button>
            ))}
        </section>
      ))}
    </details>
  );
}
export function EnrollmentActions({
  id,
  status,
  reference,
}: {
  id: string;
  status: string;
  reference: string;
}) {
  const { send, message, busy } = useChange();
  if (!["SUBMITTED", "ASSIGNED", "PAYMENT_CONFIRMED"].includes(status)) return null;
  return (
    <details>
      <summary>Enrollment actions</summary>
      {(status === "ASSIGNED" ? ["release", "cancel"] : ["cancel"]).map((action) => (
        <button
          key={action}
          disabled={busy}
          className={button}
          onClick={() => {
            if (
              window.confirm(
                (action === "release" ? "Return to the paid pool" : "Cancel enrollment") +
                  " · " +
                  reference +
                  "? All unstarted lessons will be cancelled without charge.",
              )
            )
              void send("/api/admin/enrollments/" + encodeURIComponent(id) + "/" + action, {
                confirm: true,
              });
          }}
        >
          {action === "release" ? "Return to pool" : "Cancel enrollment"}
        </button>
      ))}
      {message && <p role="status">{message}</p>}
    </details>
  );
}
