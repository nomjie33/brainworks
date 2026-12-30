import { centerSettings } from "@/server/services/center";
import Link from "next/link";
import { auth, signOut } from "@/server/services/auth";
import { requireRole } from "@/server/services/access.service";
import { redirect, notFound } from "next/navigation";
import { getEnv } from "@/lib/env";
import { statuses } from "@/schemas/admin";
import CenterEditor from "./CenterEditor";
import Editor from "./editor";
import {
  dashboard,
  branchDashboard,
  directoryDashboard,
} from "@/server/services/dashboard.service";
import Directory from "./Directory";
import { ReleaseHistory, EnrollmentActions } from "../ReleaseControls";
import BranchEditor from "./Branches";
import "./admin.css";
export default async function Portal({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; view?: string; offset?: string }>;
}) {
  if (!getEnv().FLAG_ADMIN_PORTAL) notFound();
  const result = await requireRole((await auth())?.user?.id, "ADMIN");
  if (result.status === 401) redirect("/login");
  if (result.status !== 200) notFound();
  const { q = "", status = "", view, offset = "0" } = await searchParams;
  const center = await centerSettings();
  const pricing = view === "pricing";
  const locations = view === "branches" ? await branchDashboard() : null;
  const directory = view === "directory" ? await directoryDashboard() : null;
  const data =
    locations || view === "directory" ? null : await dashboard({ q, status, offset }, pricing);
  const page = (skip: number) =>
    "/admin?" + new URLSearchParams({ q, status, offset: String(skip) });
  return (
    <main className="office">
      <aside>
        <div className="office-logo">
          <i>B</i>rainworks
        </div>
        <nav aria-label="Admin">
          <Link
            href="/admin"
            aria-current={!pricing && !locations && view !== "directory" ? "page" : undefined}
          >
            Enrollments
          </Link>
          <Link href="/admin?view=pricing" aria-current={pricing ? "page" : undefined}>
            Rates & payment
          </Link>
          <Link href="/admin?view=branches" aria-current={locations ? "page" : undefined}>
            Branches
          </Link>
          <Link
            href="/admin?view=directory"
            aria-current={view === "directory" ? "page" : undefined}
          >
            Tutors & programs
          </Link>
        </nav>
        <form
          action={async () => {
            "use server";
            await signOut({ redirectTo: "/login" });
          }}
        >
          <button>Sign out</button>
        </form>
      </aside>
      <section>
        <header>
          <span>Administration · {result.staff.name}</span>
          <h1>
            {view === "directory"
              ? "Tutors & programs"
              : locations
                ? "Branches"
                : pricing
                  ? "Rates & payment"
                  : "Enrollments"}
          </h1>
        </header>
        {directory ? (
          <Directory {...directory} />
        ) : locations ? (
          <>
            <p>
              Capacity is the number of simultaneous in-person sessions. Inactive branches keep
              existing bookings and stop accepting new ones.
            </p>
            <BranchEditor />
            {locations.map((branch) => (
              <BranchEditor key={branch.id} branch={branch} />
            ))}
          </>
        ) : !data ? (
          <p role="alert">
            We couldn’t load these records. <Link href="/admin">Reset filters and retry</Link>
          </p>
        ) : data.kind === "pricing" ? (
          <>
            <CenterEditor center={center} />
            <h2>Payment instructions</h2>
            <Editor kind="instructions" value={data.paymentInstructions} />
            <h2>Hourly rates</h2>
            <p>Updates apply to new requests. Existing payment amounts stay the same.</p>
            {data.offerings.map((o) => (
              <article key={o.id}>
                <Editor kind="rate" id={o.id} title={o.name} value={o.hourlyRate ?? ""} />
              </article>
            ))}
          </>
        ) : (
          <>
            <ReleaseHistory admin />
            <form key={q + status} className="tools" action="/admin">
              <label>
                Student or reference
                <input type="search" name="q" maxLength={160} defaultValue={q} />
              </label>
              <label>
                Status
                <select name="status" defaultValue={status}>
                  <option value="">All statuses</option>
                  {statuses.map((s) => (
                    <option key={s} value={s}>
                      {s.replaceAll("_", " ")}
                    </option>
                  ))}
                </select>
              </label>
              <button>Search</button>
              <Link href="/admin">Clear</Link>
            </form>
            {!data.enrollments.length && (
              <p role="status">No matching enrollments. Try another name or status.</p>
            )}
            {data.enrollments.map((e) => (
              <article key={e.id}>
                <div className="row">
                  <h2>{e.name}</h2>
                  <strong>{e.status.replaceAll("_", " ")}</strong>
                </div>
                <p>
                  {e.reference} · {e.minutes / 60} hours{" "}
                  {e.paymentAmount
                    ? "· Paid PHP " + e.paymentAmount
                    : e.amountDue
                      ? "· Due PHP " + e.amountDue
                      : ""}
                </p>
                {e.status === "SUBMITTED" && (
                  <details>
                    <summary>Record payment</summary>
                    <Editor
                      zone={center.timeZone}
                      kind="payment"
                      id={e.id}
                      value={e.amountDue ?? ""}
                    />
                  </details>
                )}
                <EnrollmentActions id={e.id} reference={e.reference} status={e.status} />
              </article>
            ))}
            <div className="row">
              {data.offset > 0 && <Link href={page(Math.max(0, data.offset - 50))}>Previous</Link>}
              {data.enrollments.length === 50 && <Link href={page(data.offset + 50)}>Next</Link>}
            </div>
          </>
        )}
      </section>
    </main>
  );
}

export const dynamic = "force-dynamic";
