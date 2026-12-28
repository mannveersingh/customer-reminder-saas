import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { JobCard } from "../../components/JobCard";
import { useToast } from "../../components/Toast";
import { Button, buttonClass, EmptyState, Heading, Loading, PageError } from "../../components/ui";
import { useCurrentBusiness } from "../../lib/business";
import { todayIST } from "../../lib/dates";
import { listJobs, type JobTab } from "../../lib/jobs";
import { SECTIONS } from "../../lib/sections";
import { useLoad } from "../../lib/useLoad";

const TABS: { id: JobTab; label: string; empty: string; emptyHint: string }[] = [
  { id: "today", label: "Today", empty: "Aaj koi job nahi hai.", emptyHint: "No jobs for today. Naya kaam + Add job se jodo." },
  { id: "upcoming", label: "Upcoming", empty: "No upcoming jobs.", emptyHint: "Aage ki date ke jobs yahan dikhenge." },
  { id: "done", label: "Done", empty: "No finished jobs yet.", emptyHint: "Kaam poora hone par jobs yahan aayenge." },
];
const PAGE = 30;

export default function Jobs() {
  const { business } = useCurrentBusiness();
  const today = todayIST();
  const [params, setParams] = useSearchParams();
  const tab = TABS.find((t) => t.id === params.get("tab")) ?? TABS[0];
  const [limit, setLimit] = useState(PAGE);
  const toast = useToast();
  const list = useLoad(`jobs:${business.id}:${tab.id}:${today}:${limit}`, () => listJobs(business.id, tab.id, today, limit));

  return (
    <>
      <Heading title="Jobs" hint={SECTIONS.jobs.hint} />
      <Link to="/dashboard/jobs/new" className={buttonClass()}>
        + Add job
      </Link>
      <Link to="/dashboard/amc" className={buttonClass("secondary", "mt-3 mb-5")}>
        AMC renewals
      </Link>

      <div className="mb-5 grid grid-cols-3 gap-2" role="group" aria-label="Show jobs">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-pressed={tab.id === t.id}
            onClick={() => {
              setLimit(PAGE);
              setParams(t.id === "today" ? {} : { tab: t.id }, { replace: true });
            }}
            className={`min-h-12 rounded-xl border-2 text-base font-semibold ${
              tab.id === t.id ? "border-accent bg-accent-soft text-accent-dark" : "border-gray-200"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {!list.data && list.loading && <Loading />}
      {!list.data && list.error && <PageError message={list.error} onRetry={list.reload} />}
      {list.data?.rows.length === 0 && <EmptyState title={tab.empty} hint={tab.emptyHint} />}

      {list.data && list.data.rows.length > 0 && (
        <>
          <ul className="space-y-3">
            {list.data.rows.map((job) => (
              <JobCard
                key={job.id}
                job={job}
                business={business}
                today={today}
                onChanged={(text) => {
                  toast(text);
                  list.reload();
                }}
              />
            ))}
          </ul>
          {list.data.total > list.data.rows.length && (
            <Button variant="secondary" className="mt-4" onClick={() => setLimit((n) => n + PAGE)} disabled={list.loading}>
              Show more ({list.data.total - list.data.rows.length} left)
            </Button>
          )}
        </>
      )}
    </>
  );
}
