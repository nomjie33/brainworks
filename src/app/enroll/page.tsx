import Link from "next/link";
import { notFound } from "next/navigation";
import { getEnv } from "@/lib/env";
import { enrollmentOptions } from "@/server/services/enrollment-options.service";
import Wizard from "./wizard";
import "./enroll.css";
export const dynamic = "force-dynamic";
export default async function Enrollment() {
  if (!getEnv().FLAG_PUBLIC_ENROLLMENT) notFound();
  const data = await enrollmentOptions();
  return (
    <main className="sky">
      <Link className="brand" href="/">
        <i>B</i>rainworks
      </Link>
      <section className="paper">
        <h1>
          Request a <em>tutor</em>
        </h1>
        {data ? (
          <Wizard data={data} />
        ) : (
          <p role="alert">
            We couldn’t load the programs. <Link href="/enroll">Try again</Link> or contact the
            center.
          </p>
        )}
      </section>
    </main>
  );
}
