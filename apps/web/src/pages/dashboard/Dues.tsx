import { Link } from "react-router-dom";
import { DueGroups } from "../../components/DueCard";
import { buttonClass, EmptyState, Heading, Loading, PageError } from "../../components/ui";
import { useCurrentBusiness } from "../../lib/business";
import { todayIST } from "../../lib/dates";
import { applyDueChange, openDues } from "../../lib/dues";
import { useLoad } from "../../lib/useLoad";

// Every open due item, grouped by date.
export default function Dues() {
  const { business } = useCurrentBusiness();
  const today = todayIST();
  const dues = useLoad(`dues:${business.id}:${today}`, () => openDues(business.id));

  return (
    <>
      <Heading title="Reminders" hint="Kis customer ko kab yaad dilana hai, sab yahan." />
      <Link to="/dashboard/dues/new" className={buttonClass("primary", "mb-6")}>
        + Reminder jodo
      </Link>
      {!dues.data && dues.loading && <Loading />}
      {dues.error && <PageError message={dues.error} onRetry={dues.reload} />}
      {dues.data && dues.data.length === 0 && (
        <EmptyState title="Abhi koi reminder nahi hai." hint="Customer ke liye reorder, service ya payment ka reminder jodo." />
      )}
      {dues.data && (
        <DueGroups
          dues={dues.data}
          business={business}
          today={today}
          onChange={(saved) => dues.setData(applyDueChange(dues.data!, saved))}
        />
      )}
      {dues.data?.length === 500 && <p className="text-sm text-gray-600">Pehle 500 reminders dikh rahe hain.</p>}
    </>
  );
}
