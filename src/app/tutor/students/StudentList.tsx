"use client";
import { useEffect, useRef, useState } from "react";
import type { HoursLedger } from "@/domain/hours/ledger";
import { formatHours } from "@/domain/schedule/types";
import { ReleaseHistory, AskRelease } from "../../ReleaseControls";
type Student = {
  id: string;
  firstName: string;
  lastName: string;
  programs: string[];
  ledger: HoursLedger;
  nextSession: string | null;
};
type Details = Student & {
  email: string;
  phone: string;
  guardianName?: string;
  guardianPhone?: string;
  guardianEmail?: string;
  sessions: { id: string; lesson: string; startsAt: string; status: string }[];
};

const button =
  "rounded-full border border-slate-400 px-5 py-2 font-semibold aria-pressed:bg-blue-900 aria-pressed:text-white";
function Balance({ ledger: l }: { ledger: HoursLedger }) {
  return (
    <dl className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-5">
      {(
        [
          ["Purchased", l.purchasedMinutes],
          ["Completed", l.completedMinutes],
          ["Late charges", l.lateCancellationMinutes],
          ["Scheduled", l.scheduledMinutes],
          ["Available", l.availableMinutes],
        ] as const
      ).map(([label, value]) => (
        <div key={label}>
          <dt className="text-sm text-slate-600">{label}</dt>
          <dd className="text-lg font-bold">{formatHours(value)}</dd>
        </div>
      ))}
    </dl>
  );
}
export default function StudentList({ zone }: { zone: string }) {
  const date = new Intl.DateTimeFormat("en-PH", {
    timeZone: zone,
    dateStyle: "medium",
    timeStyle: "short",
  });
  const fmt = (iso: string) => date.format(new Date(iso));
  const [status, filter] = useState("active");
  const [list, setList] = useState<{ status: string; items: Student[]; failed?: boolean }>();
  const [refresh, reload] = useState(0);
  const [detail, open] = useState<Details>();
  const [notice, setNotice] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const update = () => reload((n) => n + 1);
    window.addEventListener("focus", update);
    const interval = setInterval(update, 60000);
    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", update);
    };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const r = await fetch("/api/tutor/students?status=" + status, {
          signal: controller.signal,
          cache: "no-store",
        });
        if (!r.ok) throw Error();
        const items = await r.json();
        if (!controller.signal.aborted) setList({ status, items });
      } catch {
        if (!controller.signal.aborted) setList({ status, items: [], failed: true });
      }
    }
    void load();
    return () => controller.abort();
  }, [status, refresh]);
  async function show(id: string) {
    setNotice("Loading student…");
    try {
      const r = await fetch("/api/tutor/students/" + encodeURIComponent(id), { cache: "no-store" });
      if (!r.ok) throw Error();
      open(await r.json());
      setNotice("");
      dialog.current?.showModal();
    } catch {
      setNotice("Student unavailable. Refresh the list or sign in again.");
    }
  }
  return (
    <div className="space-y-4 wrap-anywhere">
      <div className="flex flex-wrap gap-2">
        <button
          className={button}
          aria-pressed={status === "active"}
          onClick={() => filter("active")}
        >
          Active
        </button>
        <button
          className={button}
          aria-pressed={status === "completed"}
          onClick={() => filter("completed")}
        >
          Past students
        </button>
        <button className={button} onClick={() => reload((n) => n + 1)}>
          Refresh
        </button>
      </div>
      <ReleaseHistory />
      <p role="status">{list?.status !== status ? "Loading students…" : notice}</p>
      {list?.status === status &&
        (list.failed ? (
          <p role="alert">Could not load students. Try Refresh.</p>
        ) : !list.items.length ? (
          <p>{status === "active" ? "No active students yet." : "No completed enrollments yet."}</p>
        ) : (
          list.items.map((s) => (
            <article
              className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5"
              key={s.id}
              data-enrollment={s.id}
            >
              <h2 className="text-xl font-bold">
                {s.firstName} {s.lastName}
              </h2>
              <p>{s.programs.join(" · ")}</p>
              <Balance ledger={s.ledger} />
              <p>
                {s.nextSession
                  ? "Next session · " + fmt(s.nextSession) + " " + zone
                  : "No upcoming session"}
              </p>
              {!s.ledger.availableMinutes && (
                <p>No paid hours available for additional sessions.</p>
              )}
              <button
                className={button}
                disabled={notice === "Loading student…"}
                onClick={() => show(s.id)}
              >
                Student details
              </button>
              {status === "active" && <AskRelease id={s.id} />}
            </article>
          ))
        ))}
      <dialog
        ref={dialog}
        aria-labelledby="student-heading"
        className="m-auto max-h-[90dvh] w-[min(92vw,40rem)] space-y-4 rounded-2xl bg-white p-6 wrap-anywhere text-slate-900 backdrop:bg-slate-900/50"
        onClose={() => open(undefined)}
      >
        <h2 id="student-heading" className="text-xl font-bold">
          {detail?.firstName} {detail?.lastName}
        </h2>
        <button className={button} onClick={() => dialog.current?.close()}>
          Close
        </button>
        {detail && (
          <>
            <p>
              {detail.email} · {detail.phone}
            </p>
            {detail.guardianName && (
              <p>
                Guardian · {detail.guardianName} · {detail.guardianPhone} · {detail.guardianEmail}
              </p>
            )}
            <h3 className="font-bold">Sessions · {zone}</h3>
            <ul className="divide-y">
              {detail.sessions.map((s) => (
                <li key={s.id} className="py-3">
                  {fmt(s.startsAt)} · {s.lesson} · {s.status}
                </li>
              ))}
            </ul>
          </>
        )}
      </dialog>
    </div>
  );
}
