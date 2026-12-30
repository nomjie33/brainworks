"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { centerZones } from "@/schemas/center";
import type { SchedulingConfig } from "@/domain/config";
import { clock } from "../SlotEditor";

export default function CenterEditor({ center }: { center: SchedulingConfig }) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const router = useRouter();
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        const data = new FormData(e.currentTarget);
        const next = {
          timeZone: String(data.get("timeZone")),
          onlineAllDay: data.has("onlineAllDay"),
          operatingStartMinute: Number(data.get("open")),
          operatingEndMinute: Number(data.get("close")),
        };
        if (next.operatingEndMinute <= next.operatingStartMinute)
          return setStatus("Closing time must be later than opening time.");
        if (
          !window.confirm(
            "Change center hours and time zone? Existing bookings keep their original instants. New schedules use these settings.",
          )
        )
          return;
        setBusy(true);
        setStatus("");
        try {
          const res = await fetch("/api/admin/settings", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ center: next }),
          });
          if (!res.ok) {
            setStatus(
              res.status === 403
                ? "Only administrators can change center hours."
                : "Could not save. Check the hours and try again.",
            );
            return;
          }
          setStatus("Center settings saved.");
          router.refresh();
        } catch {
          setStatus("Could not confirm the change. Refresh to check the saved hours.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <h2>Center hours</h2>
      <p>
        Times apply to new schedules. Existing sessions keep their original instants and display in
        the selected zone.
      </p>
      <label>
        Time zone
        <select name="timeZone" defaultValue={center.timeZone}>
          {centerZones.map((z) => (
            <option key={z}>{z}</option>
          ))}
        </select>
      </label>
      {(["open", "close"] as const).map((name, i) => (
        <label key={name}>
          {i ? "Closing time" : "Opening time"}
          <select
            name={name}
            defaultValue={i ? center.operatingEndMinute : center.operatingStartMinute}
          >
            {Array.from({ length: 48 }, (_, j) => (i + j) * 30).map((m) => (
              <option key={m} value={m}>
                {clock(m)}
              </option>
            ))}
          </select>
        </label>
      ))}
      <label>
        <input type="checkbox" name="onlineAllDay" defaultChecked={center.onlineAllDay} />
        Allow online lessons 24 hours a day. The hours above then apply only in person.
      </label>
      <button disabled={busy}>Save center hours</button>
      <p role="status">{status}</p>
    </form>
  );
}
