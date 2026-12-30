"use client";
import { useState, useEffect, useRef } from "react";
import { SlotEditor, clock, timeOptions, initialSlot } from "../../SlotEditor";
import { formatHours, type WeeklySlot } from "@/domain/schedule/types";
import { formatLocalDate, instantToZoned } from "@/domain/time/zoned";
import { lessonHours, type SchedulingConfig } from "@/domain/config";
type Student = {
  id: string;
  firstName: string;
  lastName: string;
  deliveryMode: string;
  programs: string[];
  startDate: string;
  cadence: string;
  ledger: { availableMinutes: number; scheduledMinutes: number };
};
type Options = { students: Student[]; branches: { id: string; name: string; address: string }[] };
const primary = "rounded-full bg-blue-900 text-white px-5 py-3 font-bold disabled:opacity-50";
export default function Booking({
  center,
  date,
  onClose,
  onSaved,
}: {
  center: SchedulingConfig;
  date: string;
  onClose: () => void;
  onSaved: (day: string) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [options, setOptions] = useState<Options>();
  const [id, choose] = useState("");
  const [repeat, toggle] = useState(false);
  const [room, setRoom] = useState(false);
  const [slots, setSlots] = useState<WeeklySlot[]>([initialSlot(center)]);
  const [error, report] = useState("");
  const [busy, save] = useState(false);
  const student = options?.students.find((s) => s.id === id);
  const hours = lessonHours(
    center,
    repeat ? (student?.deliveryMode ?? "IN_PERSON") : room ? "IN_PERSON" : "ONLINE",
  );
  const times = timeOptions(hours),
    slot = initialSlot(hours);
  const minimum = [
    formatLocalDate(instantToZoned(new Date(), center.timeZone).date),
    student?.startDate ?? "",
  ]
    .sort()
    .pop()!;
  useEffect(() => {
    ref.current?.showModal();
    const abort = new AbortController();
    async function load() {
      try {
        const res = await fetch("/api/tutor/booking-options", {
          cache: "no-store",
          signal: abort.signal,
        });
        if (!res.ok) throw Error();
        const data: Options = await res.json();
        setOptions(data);
        choose(data.students[0]?.id ?? "");
      } catch {
        if (!abort.signal.aborted) report("Unable to load students. Close and try again.");
      }
    }
    void load();
    return () => abort.abort();
  }, []);
  async function submit(data: FormData) {
    if (!student || busy) return;
    const day = String(data.get("date"));
    const payload = repeat
      ? { effectiveFrom: day, cadence: data.get("cadence"), slots }
      : {
          ...Object.fromEntries(data),
          enrollmentId: id,
          deliveryMode: room ? "IN_PERSON" : "ONLINE",
        };
    save(true);
    report("");
    try {
      const res = await fetch(
        repeat
          ? "/api/tutor/students/" + encodeURIComponent(id) + "/schedule"
          : "/api/tutor/sessions",
        {
          method: repeat ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      if (!res.ok) {
        const { error } = await res.json();
        report(
          error.message + (error.code === "BRANCH_FULL" ? " Choose another time or branch." : ""),
        );
        return;
      }
      onSaved(day);
    } catch {
      report("Could not confirm the change. Check your calendar before retrying.");
    } finally {
      save(false);
    }
  }
  return (
    <dialog
      ref={ref}
      aria-labelledby="booking-heading"
      onClose={onClose}
      onCancel={(e) => {
        if (busy) e.preventDefault();
      }}
      className="m-auto max-h-[92dvh] w-[min(94vw,39rem)] rounded-3xl bg-white p-6 text-slate-900 backdrop:bg-slate-900/50"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id="booking-heading" className="text-2xl font-bold">
          {repeat ? "Replace schedule" : "Add session"}
        </h2>
        <button disabled={busy} className="underline" onClick={onClose}>
          Close
        </button>
      </div>
      <p className="my-3 text-sm">All times are in {center.timeZone}.</p>
      {!options ? (
        !error && <p role="status">Loading students…</p>
      ) : !student ? (
        <p>No active students yet.</p>
      ) : (
        <form
          className="space-y-4 [&_.fields]:grid [&_.fields]:gap-2 sm:[&_.fields]:grid-cols-3 [&_button[type=button]]:underline [&_input]:w-full [&_input]:rounded-lg [&_input]:border [&_input]:p-2 [&_label]:block [&_label]:min-w-0 [&_select]:w-full [&_select]:rounded-lg [&_select]:border [&_select]:p-2"
          onSubmit={(e) => {
            e.preventDefault();
            void submit(new FormData(e.currentTarget));
          }}
        >
          <fieldset disabled={busy} className="min-w-0 space-y-4">
            <label>
              Student
              <select
                value={id}
                onChange={(e) => {
                  choose(e.target.value);
                  report("");
                  setSlots([initialSlot(center)]);
                }}
              >
                {options.students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.firstName} {s.lastName} · {s.programs.join(", ")} · {s.startDate} ·{" "}
                    {s.id.slice(0, 6)}
                  </option>
                ))}
              </select>
            </label>
            <p className="rounded-xl bg-blue-50 p-3">
              {formatHours(student.ledger.availableMinutes)} available ·{" "}
              {formatHours(student.ledger.scheduledMinutes)} scheduled
            </p>
            <label>
              Booking type
              <select
                value={repeat ? "repeat" : "single"}
                onChange={(e) => {
                  toggle(e.target.value === "repeat");
                  report("");
                  setRoom(false);
                }}
              >
                <option value="single">Single session</option>
                <option value="repeat">Replace recurring schedule</option>
              </select>
            </label>
            <label>
              {repeat ? "Effective from" : "Session date"}
              <input
                key={id}
                name="date"
                type="date"
                required
                min={minimum}
                defaultValue={date < minimum ? minimum : date}
              />
            </label>
            {repeat ? (
              <>
                <p>
                  All future generated sessions from this date will be replaced using the remaining
                  paid time. Manual bookings stay in place.
                </p>
                <label>
                  Repeat
                  <select key={id} name="cadence" defaultValue={student.cadence}>
                    <option value="WEEKLY">Weekly</option>
                    <option value="BIWEEKLY">Every two weeks</option>
                  </select>
                </label>
                <SlotEditor center={hours} slots={slots} setSlots={setSlots} />
              </>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3">
                  {["startTime", "endTime"].map((name, i) => (
                    <label key={name}>
                      {i ? "End time" : "Start time"}
                      <select
                        name={name}
                        defaultValue={clock(i ? slot.endMinute : slot.startMinute)}
                      >
                        {times.slice(i, i ? undefined : -1).map((t) => (
                          <option key={t}>{clock(t)}</option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
                <label>
                  Lesson
                  <input
                    key={id}
                    name="lesson"
                    required
                    maxLength={200}
                    defaultValue={student.programs.join(", ")}
                  />
                </label>
                <label>
                  Session type
                  <select name="source">
                    <option value="MAKEUP">Make-up</option>
                    <option value="ADDITIONAL">Additional</option>
                  </select>
                </label>
                <label>
                  Delivery
                  <select
                    value={room ? "room" : "online"}
                    onChange={(e) => setRoom(e.target.value === "room")}
                  >
                    <option value="online">Online</option>
                    <option value="room">In person</option>
                  </select>
                </label>
                {room && (
                  <label>
                    Branch
                    <select name="branchId" required defaultValue="">
                      <option value="">Choose a branch</option>
                      {options.branches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name} · {b.address}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </>
            )}
            <button type="submit" className={primary}>
              {busy ? "Saving…" : repeat ? "Replace future sessions" : "Book session"}
            </button>
          </fieldset>
        </form>
      )}
      {error && (
        <p role="alert" className="mt-3 text-red-800">
          {error}
        </p>
      )}
    </dialog>
  );
}
