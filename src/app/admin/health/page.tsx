import { DayColumns, RankedBars } from "@/components/charts";
import { databaseResponseMs, getSystemHealth } from "@/lib/admin";
import { count, plural, showDay, supabaseDashboardUrl } from "@/lib/admin-rules";
import { fileSize } from "@/lib/format";
import { AdminPage, Card, ExternalLink, Tile } from "../ui";

export const metadata = { title: "System health" };
const grid = "grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4";

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="space-y-3"><h2 className="font-semibold">{title}</h2>{children}</section>;
}

async function Health() {
  // One after the other, so the timing isn't slowed by the bigger question.
  const ms = await databaseResponseMs();
  const h = await getSystemHealth();
  const { documents: d, sign_in: s } = h;
  const tokens = h.ai_days.reduce((n, x) => n + x.tokens, 0);
  const problems = d.rejected + d.unreadable + d.unfinished;
  return (
    <div className="space-y-6">
      <Group title="Website and database">
        <div className={grid}>
          <Tile label="Database" value="Reachable" hint="Checked just now" />
          <Tile label="Database response time" value={`${count(ms)} ms`} hint="One small question, there and back" />
          <Tile label="Page speed" value={null} hint="See Vercel" />
          <Tile label="Server errors" value={null} hint="See Vercel and Supabase" />
        </div>
        <p className="text-sm text-slate-600">
          Page speed and server errors are kept by the hosting services:{" "}
          <ExternalLink href="https://vercel.com/dashboard">open Vercel</ExternalLink> or{" "}
          <ExternalLink href={supabaseDashboardUrl(process.env.NEXT_PUBLIC_SUPABASE_URL)}>open Supabase</ExternalLink>.
          If the database is ever down, this whole page won&apos;t open, so check there first.
        </p>
      </Group>

      <Group title="Reading documents, last 30 days">
        <div className={grid}>
          <Tile label="Couldn't be read" value={count(problems)} tone={problems ? "warn" : "default"} hint={`Of ${plural(d.uploaded, "document")} uploaded`} />
          <Tile label="File problem" value={count(d.rejected)} hint="Didn't arrive, too large, or not a real PDF or image" />
          <Tile label="AI couldn't read it" value={count(d.unreadable)} hint="The customer was asked to type the details in" />
          <Tile label="Never finished" value={count(d.unfinished)} hint="Upload started over an hour ago and stopped" />
        </div>
      </Group>

      <Group title="Signing in">
        <div className={grid}>
          <Tile label="Failed sign-ins" value={count(s.failures_1d)} hint="Last day, not counting people who then got in" />
          <Tile label="Lockouts" value={count(s.lockouts_1d)} tone={s.lockouts_1d ? "warn" : "default"} hint={`Last day, ${count(s.locked_now)} still locked`} />
          <Tile label="Impossible travel" value={count(s.travel_blocks_30d)} tone={s.travel_blocks_30d ? "warn" : "default"} hint="Sign-ins blocked in the last 30 days" />
          <Tile label="New country" value={count(s.new_country_30d)} hint="Sign-ins allowed in the last 30 days, with an email to the person" />
          <Tile label="Failed sign-ins over time" value={null} hint="Failed attempts are deleted after a day" />
        </div>
      </Group>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card title="AI use by day" note="Tokens are how AI use is measured and billed: roughly, pieces of words read and written."
          action={<span className="text-right text-sm text-slate-500">{count(tokens)} tokens in 30 days</span>}>
          <DayColumns values={h.ai_days.map((x) => x.tokens)} labels={h.ai_days.map((x) => showDay(x.day))} noun={["token", "tokens"]} />
        </Card>
        <Card title="AI use by business" note="Tokens in the last 30 days. The ten highest.">
          <RankedBars unit="count" items={h.ai_businesses.map((b) => ({ key: b.id, label: b.name, value: b.tokens, detail: plural(b.reads, "read") }))} />
        </Card>
        <Card title="Storage by business" note="Uploaded documents. The ten highest."
          action={<span className="text-right text-sm text-slate-500">{fileSize(h.storage_bytes)} in all</span>}>
          <RankedBars unit="bytes" items={h.storage_businesses.map((b) => ({ key: b.id, label: b.name, value: b.bytes }))} />
        </Card>
      </div>
    </div>
  );
}

export default function HealthPage() {
  return <AdminPage title="System health" intro="Measured when you open this page. Days are in Pacific time."><Health /></AdminPage>;
}
