"use client";
import Challenge from "./challenge";
import { useRef, useState } from "react";
import { planSchedule, type WeeklySlot, type Cadence } from "@/domain";
import type { Options } from "@/server/services/enrollment-options.service";
const steps = ["Details", "Program", "Schedule", "Review"];
const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const times = Array.from({ length: 37 }, (_, i) => 360 + i * 30);
const clock = (m: number) =>
  String(Math.floor(m / 60)).padStart(2, "0") + ":" + (m % 60 ? "30" : "00");
const slot = { dayOfWeek: 1, startMinute: 960, endMinute: 1020 };
const money = (cents: number) =>
  new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(
    Math.round(cents) / 100,
  );
export default function Wizard({ data }: { data: Options }) {
  const [step, setStep] = useState(0);
  const [info, setInfo] = useState<Record<string, string>>({});
  const [ids, setIds] = useState<string[]>([]);
  const [slots, setSlots] = useState<WeeklySlot[]>([slot]);
  const [cadence, setCadence] = useState<Cadence>("WEEKLY");
  const [error, setError] = useState("");
  const submissionKey = useRef("");
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [reference, setReference] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const alert = useRef<HTMLParagraphElement>(null);
  const minor = info.age === "Under 18";
  const hours = Number(info.hours);
  const plan = planSchedule(
    { purchasedHours: hours, startDate: info.startDate ?? "", cadence, slots },
    { now: new Date() },
  );
  const preview = plan.ok ? plan.value.preview : null;
  const selected = data.groups.flatMap((g) => g.offerings).filter((o) => ids.includes(o.id));
  const rate = data.rates[ids[0]];
  const priced = rate != null && ids.every((id) => data.rates[id] === rate);
  const change = (name: string, v: string) => setInfo({ ...info, [name]: v });
  const field = (key: string, label: string, type = "text", required = true) => (
    <label>
      {label}
      <input
        type={type}
        required={required}
        value={info[key] ?? ""}
        onChange={(e) => change(key, e.target.value)}
        maxLength={160}
        pattern={
          type === "tel" ? "[+0-9 \\(\\)\\-]{7,25}" : type === "text" ? ".*\\S.*" : undefined
        }
      />
    </label>
  );
  const fail = (message: string) => {
    setError(message);
    requestAnimationFrame(() => alert.current?.focus());
  };
  const move = (next: number) => {
    setError("");
    setStep(next);
    requestAnimationFrame(() => heading.current?.focus());
  };
  function edit(index: number, patch: Partial<WeeklySlot>) {
    setSlots(slots.map((s, i) => (i === index ? { ...s, ...patch } : s)));
  }
  async function advance(form: HTMLFormElement) {
    if (step === 1 && !ids.length) return fail("Select at least one program.");
    if (step === 1 && ids.some((id) => data.rates[id] == null))
      return fail("A rate is unavailable. Remove that program or contact the center.");
    if (step === 1 && !priced)
      return fail(
        "Choose programs with the same hourly rate. Submit a separate request for each different rate.",
      );
    if (step >= 2 && !plan.ok) return fail(plan.issues[0].message);
    if (step < 3) return move(step + 1);
    if (busy) return;
    const values = new FormData(form);
    const token = values.get("cf-turnstile-response");
    if (!token) return fail("Complete the verification before submitting.");
    submissionKey.current ||= crypto.randomUUID();
    setBusy(true);
    try {
      const res = await fetch("/api/public/enrollments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...Object.fromEntries(
            Object.entries(info).filter(([key]) => minor || !key.startsWith("guardian")),
          ),
          deliveryMode: info.deliveryMode ?? "ONLINE",
          branchId: info.deliveryMode === "IN_PERSON" ? info.branchId : undefined,
          submissionKey: submissionKey.current,
          token,
          website: values.get("website"),
          isMinor: minor,
          offeringIds: ids,
          purchasedHours: hours,
          cadence,
          slots,
        }),
      });
      if (!res.headers.get("content-type")?.includes("application/json"))
        return fail("Enrollment submission is unavailable. Please contact the center.");
      const result = await res.json();
      if (!res.ok || !result.referenceCode)
        return fail(result.error?.message ?? "Please check your request and try again.");
      setReference(result.referenceCode);
    } catch {
      fail("Connection interrupted. Please check with the center before retrying.");
    } finally {
      setAttempt((a) => a + 1);
      setBusy(false);
    }
  }
  if (reference)
    return (
      <p role="status">
        Request received. Your reference is <strong>{reference}</strong>.
      </p>
    );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void advance(e.currentTarget);
      }}
    >
      <ol>
        {steps.map((s, i) => (
          <li key={s} aria-current={i === step ? "step" : undefined}>
            {i + 1}. {s}
          </li>
        ))}
      </ol>
      <h2 ref={heading} tabIndex={-1}>
        {
          ["Student details", "Choose your program", "Plan your sessions", "Review your request"][
            step
          ]
        }
      </h2>
      {step === 0 && (
        <>
          <div className="fields">
            {field("firstName", "First name")}
            {field("lastName", "Last name")}
            {field("email", "Student email", "email")}
            {field("phone", "Student phone", "tel")}
            {field("gradeLevel", "Grade level")}
            {field("school", "School (optional)", "text", false)}
            <label>
              Student age
              <select
                required
                value={info.age ?? ""}
                onChange={(e) => change("age", e.target.value)}
              >
                <option value="">Select age group</option>
                <option>Under 18</option>
                <option>18 or older</option>
              </select>
            </label>
          </div>
          {minor && (
            <fieldset>
              <legend>Guardian details</legend>
              <div className="fields">
                {field("guardianName", "Guardian name")}
                {field("guardianRelation", "Relationship")}
                {field("guardianEmail", "Guardian email", "email")}
                {field("guardianPhone", "Guardian phone", "tel")}
              </div>
            </fieldset>
          )}
          <label className="choice">
            <input
              type="checkbox"
              required
              checked={info.consent === "yes"}
              onChange={(e) => change("consent", e.target.checked ? "yes" : "")}
            />
            I consent to Brainworks using these details to process this request and contact us about
            tutoring.
          </label>
        </>
      )}
      {step === 1 && (
        <>
          <p>
            Programs at the same hourly rate can share hours. Use a separate request for each
            different rate.
          </p>
          <div className="fields">
            {data.groups.map((g) => (
              <fieldset key={g.id}>
                <legend>{g.name}</legend>
                {g.offerings.map((o) => (
                  <label className="choice" key={o.id}>
                    <input
                      type="checkbox"
                      aria-label={o.name}
                      checked={ids.includes(o.id)}
                      onChange={(e) => {
                        setError("");
                        setIds(e.target.checked ? [...ids, o.id] : ids.filter((id) => id !== o.id));
                      }}
                    />
                    {o.name} ·{" "}
                    {data.rates[o.id] == null
                      ? "Rate unavailable"
                      : money(data.rates[o.id]) + "/hour"}
                  </label>
                ))}
              </fieldset>
            ))}
          </div>
          <label>
            Preferred tutor
            <select
              value={info.preferredTutorId ?? ""}
              onChange={(e) => change("preferredTutorId", e.target.value)}
            >
              <option value="">No preference</option>
              {data.tutors.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          {field("notes", "Topics (optional)", "text", false)}
        </>
      )}
      {step === 2 && (
        <>
          <div className="fields">
            <label>
              Hours
              <input
                type="number"
                min="1"
                max="200"
                step="0.5"
                required
                value={info.hours ?? ""}
                onChange={(e) => change("hours", e.target.value)}
              />
            </label>
            {field("startDate", "Start date", "date")}
            <label>
              Repeat
              <select value={cadence} onChange={(e) => setCadence(e.target.value as Cadence)}>
                <option value="WEEKLY">Weekly</option>
                <option value="BIWEEKLY">Every other week</option>
              </select>
            </label>
            <label>
              Delivery
              <select
                value={info.deliveryMode ?? "ONLINE"}
                onChange={(e) => change("deliveryMode", e.target.value)}
              >
                <option value="ONLINE">Online</option>
                <option value="IN_PERSON" disabled={!data.branches.length}>
                  In person
                </option>
              </select>
            </label>
            {info.deliveryMode === "IN_PERSON" && (
              <label>
                Branch
                <select
                  required
                  value={info.branchId ?? ""}
                  onChange={(e) => change("branchId", e.target.value)}
                >
                  <option value="">Choose a branch</option>
                  {data.branches.map((b) => (
                    <option value={b.id} key={b.id}>
                      {b.name} · {b.address}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <p>Manila time (UTC+8) · 06:00 to midnight</p>
          {slots.map((s, i) => (
            <fieldset key={i}>
              <legend>Slot {i + 1}</legend>
              <div className="fields">
                <label>
                  Day
                  <select
                    value={s.dayOfWeek}
                    onChange={(e) => edit(i, { dayOfWeek: +e.target.value })}
                  >
                    {days.map((d, j) => (
                      <option key={d} value={j + 1}>
                        {d}
                      </option>
                    ))}
                  </select>
                </label>
                {(["startMinute", "endMinute"] as const).map((k) => (
                  <label key={k}>
                    {k === "startMinute" ? "From" : "To"}
                    <select value={s[k]} onChange={(e) => edit(i, { [k]: +e.target.value })}>
                      {times.map((t) => (
                        <option key={t} value={t}>
                          {clock(t)}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
                {slots.length > 1 && (
                  <button type="button" onClick={() => setSlots(slots.filter((_, j) => j !== i))}>
                    Remove slot {i + 1}
                  </button>
                )}
              </div>
            </fieldset>
          ))}
          <button
            type="button"
            onClick={() => setSlots([...slots, { ...slot, dayOfWeek: (slots.length % 7) + 1 }])}
          >
            + Add time slot
          </button>
          {!plan.ok && info.hours && info.startDate && (
            <p role="status">{plan.issues[0].message}</p>
          )}
        </>
      )}
      {step === 3 && (
        <>
          <p>
            {info.firstName} {info.lastName} · {info.email} · {info.phone} · {info.gradeLevel}{" "}
            {info.school}
          </p>
          {minor && (
            <p>
              Guardian · {info.guardianName} ({info.guardianRelation}) · {info.guardianEmail} ·{" "}
              {info.guardianPhone}
            </p>
          )}
          <p>Contact and data consent given</p>
          <p>
            {selected.map((o) => o.name).join(", ")} ·{" "}
            {data.tutors.find((t) => t.id === info.preferredTutorId)?.name ?? "No preference"}{" "}
          </p>
          <p>{info.notes}</p>
          <p>
            {info.deliveryMode === "IN_PERSON"
              ? data.branches.find((b) => b.id === info.branchId)?.name
              : "Online"}{" "}
            · {cadence === "WEEKLY" ? "Weekly" : "Every other week"} from {info.startDate}
          </p>
          {slots.map((s, i) => (
            <p key={i}>
              {days[s.dayOfWeek - 1]} {clock(s.startMinute)}–{clock(s.endMinute)} Manila
            </p>
          ))}
        </>
      )}
      {step >= 2 && preview && (
        <p role="status" className="preview">
          {preview.sessionCount} sessions · {hours} hours · {preview.firstDate} to{" "}
          {preview.lastDate}
          {preview.shortenedFinal &&
            " · Shortened final session: " + preview.shortenedFinal.durationMinutes + " minutes"}
        </p>
      )}
      {step === 3 && (
        <>
          <h3>Payment</h3>
          <input type="text" name="website" hidden tabIndex={-1} autoComplete="off" />
          <p>
            {priced
              ? money(rate) + " per hour · " + money(rate * hours) + " due"
              : "Review the rates before submitting."}
          </p>
          <p>{data.instructions || "Contact the center for payment instructions."}</p>
          <Challenge key={attempt} />
        </>
      )}
      {error && !(step === 2 && plan.ok) && (
        <p ref={alert} tabIndex={-1} role="alert">
          {error}
        </p>
      )}
      <footer>
        {step > 0 && (
          <button disabled={busy} type="button" onClick={() => move(step - 1)}>
            Back
          </button>
        )}
        <button disabled={busy} type="submit">
          {step < 3 ? "Continue" : busy ? "Sending…" : "Submit request"}
        </button>
      </footer>
    </form>
  );
}
