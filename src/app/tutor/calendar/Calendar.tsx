"use client";
import { useState, useEffect, useRef } from "react";
import Booking from "./Booking";
import {
  addDays,
  formatLocalDate,
  instantToZoned,
  startOfIsoWeek,
  isoDayOfWeek,
  parseLocalDate,
} from "@/domain/time/zoned";
import { getSessionStatus } from "@/domain/sessions/status";
import { computeCancellationCharge } from "@/domain/hours/cancellation";
import type { SchedulingConfig } from "@/domain/config";

const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const style =
  "rounded-full border border-slate-400 bg-white px-4 py-2 font-semibold hover:bg-blue-50 focus-visible:outline-4 focus-visible:outline-blue-700";
type Entry = {
  source: string;
  id: string;
  student: string;
  lesson: string;
  startsAt: string;
  endsAt: string;
  cancelledAt: string | null;
  chargedMinutes: number;
  branch: string | null;
};
const timing = (s: Entry) => ({
  startsAt: new Date(s.startsAt),
  endsAt: new Date(s.endsAt),
  cancelledAt: s.cancelledAt ? new Date(s.cancelledAt) : null,
});

const colors = {
  UPCOMING: "bg-blue-50 border-blue-500",
  ONGOING: "bg-emerald-50 border-emerald-600",
  COMPLETED: "bg-slate-100 border-slate-500",
  CANCELLED: "bg-rose-50 border-rose-600",
};
export default function Calendar({
  initialTime,
  center,
}: {
  initialTime: number;
  center: SchedulingConfig;
}) {
  const zone = center.timeZone;
  const local = (ms: number) => instantToZoned(new Date(ms), zone).date;
  const clock = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    hour: "numeric",
    minute: "2-digit",
  });
  const period = (s: Entry) =>
    clock.format(new Date(s.startsAt)) + " – " + clock.format(new Date(s.endsAt));
  const [now, setNow] = useState(initialTime);
  const [day, setDay] = useState(local(initialTime));
  const week = startOfIsoWeek(day);
  const start = formatLocalDate(week);
  const [show, setShow] = useState(false);
  const [data, setData] = useState<{ key: string; items: Entry[]; failed?: boolean }>();
  const [version, setVersion] = useState(0);
  const [selected, select] = useState<Entry>();
  const [message, notify] = useState("");
  const [saving, save] = useState(false);
  const [booking, setBooking] = useState("");
  const [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const key = start + ":" + show + ":" + version;
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    const abort = new AbortController();
    async function load() {
      try {
        const r = await fetch(
          "/api/tutor/sessions?weekStart=" + start + "&includeCancelled=" + show,
          { signal: abort.signal, cache: "no-store" },
        );
        if (!r.ok) throw Error();
        const items = await r.json();
        if (!abort.signal.aborted) setData({ key, items });
      } catch {
        if (!abort.signal.aborted) setData({ key, items: [], failed: true });
      }
    }
    void load();
    return () => abort.abort();
  }, [start, show, key]);
  const state = (s: Entry) => getSessionStatus(timing(s), new Date(now));
  const charge = selected && computeCancellationCharge(timing(selected), new Date(now));
  async function cancel(form: FormData) {
    if (!selected || saving) return;
    save(true);
    setError("");
    try {
      const r = await fetch("/api/tutor/sessions/" + encodeURIComponent(selected.id), {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: form.get("reason") }),
      });
      const result = await r.json();
      if (!r.ok) {
        setError(result.error.message);
        return;
      }
      dialog.current?.close();
      notify("Session cancelled. " + result.chargedMinutes + " minutes charged.");
      setVersion((v) => v + 1);
    } catch {
      setError("Could not confirm cancellation. Check the calendar before trying again.");
    } finally {
      save(false);
    }
  }
  const days = weekdays.map((name, i) => ({ name, date: addDays(week, i) }));
  return (
    <div className="space-y-5">
      {booking && (
        <Booking
          center={center}
          date={booking}
          onClose={() => setBooking("")}
          onSaved={(date) => {
            setBooking("");
            setDay(parseLocalDate(date)!);
            setVersion((v) => v + 1);
            setShow(false);
            notify("Saved. Calendar updated.");
          }}
        />
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button
          className="rounded-full bg-blue-900 px-5 py-2 font-bold text-white"
          onClick={() => setBooking(formatLocalDate(day))}
        >
          Add session
        </button>
        <button
          className={style}
          aria-label="Previous week"
          onClick={() => setDay(addDays(day, -7))}
        >
          ←
        </button>
        <button className={style} onClick={() => setDay(local(Date.now()))}>
          Today
        </button>
        <button className={style} aria-label="Next week" onClick={() => setDay(addDays(day, 7))}>
          →
        </button>
        <p className="font-bold">
          {start} – {formatLocalDate(days[6].date)} · {zone}
        </p>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} />
          Show cancelled
        </label>
      </div>
      <div className="grid grid-cols-7 gap-1 lg:hidden">
        {days.map(({ name, date }, i) => (
          <button
            key={name}
            aria-pressed={i === isoDayOfWeek(day) - 1}
            className="rounded-lg bg-white py-3 text-sm aria-pressed:bg-blue-900 aria-pressed:text-white"
            onClick={() => setDay(date)}
          >
            {name}
            <br />
            {date.day}
          </button>
        ))}
      </div>
      <p role="status">{data?.key !== key ? "Loading calendar…" : message}</p>
      {data?.key === key &&
        (data.failed ? (
          <p role="alert">
            Calendar unavailable.{" "}
            <button className={style} onClick={() => setVersion((v) => v + 1)}>
              Try again
            </button>
          </p>
        ) : (
          <div className="grid gap-3">
            {days.map(({ date, name }, i) => {
              const entries = data.items.filter(
                (s) => formatLocalDate(local(Date.parse(s.startsAt))) === formatLocalDate(date),
              );
              return (
                <section
                  key={name}
                  className={
                    (isoDayOfWeek(day) === i + 1 ? "grid " : "hidden lg:grid ") +
                    "min-w-0 items-start gap-3 rounded-2xl border border-slate-200 bg-white p-3 lg:grid-cols-[7rem_1fr]"
                  }
                >
                  <h2 className="p-2 font-bold text-blue-900">
                    {name} {date.day}
                  </h2>
                  <div className="grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
                    {!entries.length && (
                      <button
                        className="col-span-full p-2 text-left text-sm text-blue-900 underline"
                        onClick={() => setBooking(formatLocalDate(date))}
                      >
                        No sessions · Add on {name} {date.day}
                      </button>
                    )}
                    {entries.map((s) => (
                      <button
                        key={s.id}
                        className={
                          "block w-full min-w-0 space-y-2 rounded-xl border-l-4 p-3 text-left text-sm wrap-anywhere focus-visible:outline-4 focus-visible:outline-blue-700 " +
                          colors[state(s)] +
                          (s.source === "MAKEUP" || s.source === "ADDITIONAL"
                            ? " border-dashed"
                            : "")
                        }
                        onClick={() => {
                          select(s);
                          setError("");
                          setNow(Date.now());
                          dialog.current?.showModal();
                        }}
                      >
                        <span className="block font-bold">{s.student}</span>
                        <span className="block">{period(s)}</span>
                        <span className="block">{s.lesson}</span>
                        {s.source === "MAKEUP"
                          ? "Make-up"
                          : s.source === "ADDITIONAL"
                            ? "Extra"
                            : null}
                        <span className="block text-xs font-bold">{state(s)}</span>
                      </button>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        ))}
      <dialog
        ref={dialog}
        aria-labelledby="session-title"
        onCancel={(e) => {
          if (saving) e.preventDefault();
        }}
        onClose={() => select(undefined)}
        className="m-auto w-[min(92vw,30rem)] space-y-4 rounded-2xl bg-white p-6 wrap-anywhere text-slate-900 backdrop:bg-slate-900/50"
      >
        <h2 id="session-title" className="text-xl font-bold">
          {selected?.student}
        </h2>
        {selected && charge && (
          <>
            <p>
              {selected.lesson} · {selected.branch ?? "Online"}
            </p>
            <p>
              {formatLocalDate(local(Date.parse(selected.startsAt)))} · {period(selected)} {zone}
            </p>
            <p>{state(selected)}</p>
            <button disabled={saving} className={style} onClick={() => dialog.current?.close()}>
              Close
            </button>
            {selected.cancelledAt ? (
              <p>{selected.chargedMinutes} minutes charged</p>
            ) : (
              <form
                className="space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  void cancel(new FormData(e.currentTarget));
                }}
              >
                <p>
                  Cancel this session? Estimated charge now is {charge.chargedMinutes} minutes. The
                  final charge depends on the cancellation time. No replacement is booked.
                </p>
                <label className="block">
                  Reason {charge.reasonRequired ? "(required)" : "(optional)"}
                  <textarea
                    className="block w-full rounded border p-2"
                    name="reason"
                    required={charge.reasonRequired}
                    maxLength={500}
                  />
                </label>
                {error && <p role="alert">{error}</p>}
                <button
                  disabled={saving}
                  className="rounded-full bg-rose-800 px-4 py-3 font-semibold text-white"
                >
                  {saving ? "Cancelling…" : "Confirm cancellation"}
                </button>
              </form>
            )}
          </>
        )}
      </dialog>
    </div>
  );
}
