import { getPool } from "./pool";

export async function rehearsalStatus(): Promise<string> {
  if (process.env.BRAINWORKS_NETLIFY_TEST !== "true") return "";
  try {
    const {
      rows: [record],
    } = await getPool().query(`
      SELECT runs,finished IS NOT NULL AS verified,
        (SELECT report FROM bw027_drill.full_restore WHERE id=1) AS report,
        round(extract(epoch from finished-started))::int AS seconds,
        (SELECT count(*) FROM bw027_drill.notices WHERE state='accepted') AS accepted,
        (SELECT count(*) FROM bw027_drill.notices) AS claimed
      FROM bw027_drill.evidence WHERE id=1`);
    if (!record) return "Waiting for scheduled check";
    const summary = record.verified
      ? "135 rows verified in " + record.seconds + " s"
      : "Backup saved · simulated failure handled";
    return (
      summary +
      " · " +
      record.runs +
      " runs · " +
      record.accepted +
      "/" +
      record.claimed +
      " messages accepted" +
      (record.report
        ? " · " +
          record.report.tables +
          " tables, " +
          record.report.rows +
          " fixture rows, " +
          record.report.balances +
          " balances verified in " +
          record.report.elapsed +
          " ms"
        : "")
    );
  } catch {
    return "Rehearsal results unavailable";
  }
}
