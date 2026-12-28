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
      <Heading title="Dues" hint="Kis customer ko kab yaad dilana hai, sab yahan." />
      <Link to="/dashboard/dues/new" className={buttonClass("primary", "mb-6")}>
        + Add due
      </Link>
      {!dues.data && dues.loading && <Loading />}
      {dues.error && <PageError message={dues.error} onRetry={dues.reload} />}
      {dues.data && dues.data.length === 0 && (
        <EmptyState title="No dues yet." hint="Add one for a customer, like a reorder, service or payment reminder." />
      )}
      {dues.data && (
        <DueGroups
          dues={dues.data}
          business={business}
          today={today}
          onChange={(saved) => dues.setData(applyDueChange(dues.data!, saved))}
        />
      )}
      {dues.data?.length === 500 && <p className="text-sm text-gray-600">Showing the first 500 dues.</p>}
    </>
  );
}
