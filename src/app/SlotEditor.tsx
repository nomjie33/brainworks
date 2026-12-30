import type { SchedulingConfig } from "@/domain/config";
import type { WeeklySlot } from "@/domain/schedule/types";
export const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const timeOptions = (c: SchedulingConfig) =>
  Array.from(
    { length: 1 + (c.operatingEndMinute - c.operatingStartMinute) / 30 },
    (_, i) => c.operatingStartMinute + i * 30,
  );
export const clock = (m: number) =>
  String(Math.floor(m / 60)).padStart(2, "0") + ":" + (m % 60 ? "30" : "00");
export function initialSlot(c: SchedulingConfig) {
  const startMinute = Math.max(c.operatingStartMinute, Math.min(960, c.operatingEndMinute - 60));
  return { dayOfWeek: 1, startMinute, endMinute: Math.min(startMinute + 60, c.operatingEndMinute) };
}
export function SlotEditor({
  center,
  slots,
  setSlots,
}: {
  center: SchedulingConfig;
  slots: WeeklySlot[];
  setSlots: (value: WeeklySlot[]) => void;
}) {
  const times = timeOptions(center),
    slot = initialSlot(center);
  function edit(index: number, patch: Partial<WeeklySlot>) {
    setSlots(slots.map((s, i) => (i === index ? { ...s, ...patch } : s)));
  }
  return (
    <>
      {" "}
      {slots.map((s, i) => (
        <fieldset key={i}>
          <legend>Slot {i + 1}</legend>
          <div className="fields">
            <label>
              Day
              <select value={s.dayOfWeek} onChange={(e) => edit(i, { dayOfWeek: +e.target.value })}>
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
    </>
  );
}
