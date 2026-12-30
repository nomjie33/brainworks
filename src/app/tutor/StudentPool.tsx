"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { WeeklySlot } from "@/domain/schedule/types";
type Card = {
  id: string;
  first_name: string;
  grade_level: string;
  programs: string;
  branch: string | null;
  purchased_minutes: number;
  preference: string | null;
  requested: boolean;
  slots: WeeklySlot[] | null;
  start_date: string;
  cadence: string;
};
type Detail = Card & {
  last_name: string;
  email: string;
  phone: string;
  guardian_name: string | null;
  guardian_email: string | null;
  guardian_phone: string | null;
  notes: string | null;
};
const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const time = (m: number) =>
  String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
const primary = "rounded-full bg-[#194f81] px-5 py-3 font-semibold text-white disabled:opacity-50";
function Pattern({ card }: { card: Card }) {
  return (
    <div className="space-y-1">
      <p>
        {card.cadence === "WEEKLY" ? "Weekly" : "Every other week"} from {card.start_date}
      </p>
      {card.slots?.map((slot) => (
        <p key={slot.dayOfWeek + "-" + slot.startMinute}>
          {days[slot.dayOfWeek - 1]} {time(slot.startMinute)}–{time(slot.endMinute)}
        </p>
      ))}
    </div>
  );
}
export default function StudentPool({
  requestedMe,
  others,
}: {
  requestedMe: Card[];
  others: Card[];
}) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [student, setStudent] = useState<Detail | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [visible, setVisible] = useState<Record<string, number>>({});
  async function load(id: string, accept = false) {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(
        "/api/tutor/pool/" + encodeURIComponent(id) + (accept ? "/accept" : ""),
        { method: accept ? "POST" : "GET", cache: "no-store" },
      );
      const data = await response.json();
      if (!response.ok) {
        dialog.current?.close();
        setMessage(data.error?.message ?? "Please sign in again.");
        router.refresh();
        return;
      }
      if (accept) {
        dialog.current?.close();
        setMessage("Student accepted. Your sessions have been scheduled.");
        router.refresh();
      } else {
        setStudent(data);
        setConfirm(false);
        dialog.current?.showModal();
      }
    } catch {
      dialog.current?.close();
      setMessage("Could not verify this request. Refresh the list before retrying.");
    } finally {
      setBusy(false);
    }
  }
  function group(label: string, cards: Card[], empty: string) {
    const limit = visible[label] ?? 12;
    return (
      <section className="space-y-3">
        <h2 className="text-xl font-bold">
          {label} <span className="text-slate-500">({cards.length})</span>
        </h2>
        {!cards.length && <p>{empty}</p>}
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {cards.slice(0, limit).map((card) => (
            <button
              key={card.id}
              disabled={busy}
              onClick={() => load(card.id)}
              className="rounded-2xl border border-blue-200 bg-white p-5 text-left shadow-sm hover:border-blue-700 focus-visible:outline-4 focus-visible:outline-blue-700"
            >
              <span className="block text-lg font-bold">
                {card.first_name} · {card.grade_level}
              </span>
              {card.preference && (
                <span className="my-2 inline-block rounded-full bg-blue-100 px-3 py-1 text-sm text-blue-900">
                  {card.requested ? "Requested you" : "Prefers: " + card.preference}
                </span>
              )}
              <span className="block font-semibold">{card.programs}</span>
              <span className="mb-3 block">
                {card.branch ?? "Online"} · {card.purchased_minutes / 60} h
              </span>
              <Pattern card={card} />
              <span className="mt-4 block font-bold text-blue-800">Review request →</span>
            </button>
          ))}
        </div>
        {limit < cards.length && (
          <button
            className={primary}
            onClick={() => setVisible((v) => ({ ...v, [label]: limit + 12 }))}
          >
            Show more · {label} ({cards.length - limit} remaining)
          </button>
        )}
      </section>
    );
  }
  return (
    <div className="space-y-6 wrap-anywhere">
      <p role="status">{busy ? "Updating…" : message}</p>
      {group("Requested you", requestedMe, "No students have requested you yet.")}
      {group("Other students", others, "No other requests available.")}
      <dialog
        className="m-auto max-h-[90dvh] w-[min(92vw,32rem)] space-y-4 rounded-2xl bg-white p-6 text-slate-900 backdrop:bg-slate-900/50"
        ref={dialog}
        aria-labelledby="request-title"
        onClose={() => setStudent(null)}
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <h2 id="request-title" className="text-2xl font-bold">
          {student?.first_name} {student?.last_name}
        </h2>
        {student && (
          <>
            <p>
              {student.programs} · {student.purchased_minutes / 60} h · {student.branch ?? "Online"}
            </p>
            <div className="grid grid-cols-7 gap-1 text-center text-xs" aria-hidden="true">
              {days.map((d, i) => (
                <span
                  key={d}
                  className={
                    student.slots?.some((s) => s.dayOfWeek === i + 1)
                      ? "rounded bg-blue-800 py-2 text-white"
                      : "py-2"
                  }
                >
                  {d}
                </span>
              ))}
            </div>
            <Pattern card={student} />
            <p>
              {student.email} · {student.phone}
            </p>
            {student.guardian_name && (
              <p>
                Guardian · {student.guardian_name}
                <br />
                {student.guardian_email} · {student.guardian_phone}
              </p>
            )}
            {student.notes && <p>{student.notes}</p>}
            {confirm && (
              <p role="status">Accept this student and add these sessions to your calendar?</p>
            )}
            <div className="flex flex-wrap gap-3">
              <button
                disabled={busy}
                className="rounded-full border px-4 py-2"
                onClick={() => dialog.current?.close()}
              >
                Close
              </button>
              <button
                className={primary}
                disabled={busy}
                onClick={() => (confirm ? load(student.id, true) : setConfirm(true))}
              >
                {busy ? "Saving…" : confirm ? "Confirm acceptance" : "Accept student"}
              </button>
            </div>
          </>
        )}
      </dialog>
    </div>
  );
}
