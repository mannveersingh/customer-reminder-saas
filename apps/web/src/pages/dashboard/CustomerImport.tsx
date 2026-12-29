import { useState, type ChangeEvent } from "react";
import { Link } from "react-router-dom";
import { Alert, Button, buttonClass, Card, Heading } from "../../components/ui";
import { CUSTOMER_LIMITS, effectivePlan, useCurrentBusiness } from "../../lib/business";
import {
  customerCount,
  existingPhones,
  readCustomerCsv,
  type ImportProblem,
  type ImportRow,
} from "../../lib/customers";
import { dbErrorMessage } from "../../lib/errors";
import { supabase } from "../../lib/supabase";
import { formatPhone } from "../../lib/validation";

const MAX_FILE_BYTES = 1_000_000;
const BATCH = 100;

type Check = {
  fileName: string;
  total: number;
  toImport: ImportRow[];
  existing: ImportRow[];
  problems: ImportProblem[];
  limit: number | null;
  current: number;
  overLimit: number;
};

export default function CustomerImport() {
  const { business } = useCurrentBusiness();
  const [stage, setStage] = useState<"choose" | "checking" | "preview" | "importing" | "done">("choose");
  const [check, setCheck] = useState<Check | null>(null);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState(0);
  const [added, setAdded] = useState(0);

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow choosing the same file again
    if (!file) return;
    setError("");
    if (file.size > MAX_FILE_BYTES) return setError("This file is too big. The most is 1 MB (about 20,000 rows).");

    setStage("checking");
    try {
      const read = readCustomerCsv(await file.text());
      if (read.error) throw new Error(read.error);
      if (read.total === 0) throw new Error("This file has no rows.");
      const [saved, current] = await Promise.all([
        existingPhones(business.id, read.rows.map((r) => r.phone)),
        customerCount(business.id),
      ]);
      const fresh = read.rows.filter((r) => !saved.has(r.phone));
      const limit = CUSTOMER_LIMITS[effectivePlan(business)];
      const room = limit === null ? fresh.length : Math.max(0, limit - current);
      setCheck({
        fileName: file.name,
        total: read.total,
        toImport: fresh.slice(0, room),
        existing: read.rows.filter((r) => saved.has(r.phone)),
        problems: read.problems,
        limit,
        current,
        overLimit: Math.max(0, fresh.length - room),
      });
      setStage("preview");
    } catch (err) {
      setError(err instanceof Error ? err.message : "File nahi khuli. Internet check karo aur phir try karo.");
      setStage("choose");
    }
  }

  async function runImport() {
    if (!check) return;
    setStage("importing");
    setError("");
    let count = 0;
    for (let i = 0; i < check.toImport.length; i += BATCH) {
      const rows = check.toImport
        .slice(i, i + BATCH)
        .map((r) => ({ business_id: business.id, name: r.name, phone: r.phone, address: r.address }));
      // Skips a number that someone added meanwhile, instead of failing the whole batch.
      const { data, error } = await supabase
        .from("customers")
        .upsert(rows, { onConflict: "business_id,phone", ignoreDuplicates: true })
        .select("id");
      if (error) {
        setError(`${count} imported, then it stopped: ${dbErrorMessage(error)}`);
        break;
      }
      count += data.length;
      setProgress(Math.min(i + BATCH, check.toImport.length));
    }
    setAdded(count);
    setStage("done");
  }

  return (
    <>
      <Link to="/dashboard/customers" className="mb-3 inline-block py-2 text-base font-medium text-accent">
        ‹ Customers
      </Link>
      <Heading title="Customer list upload karo" hint="Excel ya Google Sheets se CSV file upload karo." />
      {error && <Alert tone="error">{error}</Alert>}

      {stage === "choose" && (
        <>
          <Card title="Aapki file">
            <ul className="mb-4 list-disc space-y-1 pl-5 text-base text-gray-700">
              <li>Columns: name, phone, address (address zaroori nahi).</li>
              <li>Pehli line mein column ke naam ho sakte hain.</li>
              <li>Excel mein: File → Save As → CSV.</li>
              <li>Phone number 9.87E+09 jaisa dikhe to save karne se pehle Excel mein us column ko Text banao.</li>
            </ul>
            <label className={buttonClass()}>
              CSV file chuno
              <input type="file" accept=".csv,text/csv" onChange={onFile} className="sr-only" />
            </label>
          </Card>
        </>
      )}

      {stage === "checking" && <Alert>File check ho rahi hai…</Alert>}

      {stage === "preview" && check && (
        <>
          <Card title={check.fileName}>
            <ul className="space-y-1 text-base">
              <li>File mein {check.total} lines</li>
              <li className="font-semibold text-accent-dark">✓ {check.toImport.length} jodne ke liye taiyaar</li>
              {check.existing.length > 0 && <li>{check.existing.length} pehle se aapki list mein (chhod diye)</li>}
              {check.problems.length > 0 && <li className="text-red-700">{check.problems.length} mein gadbad (chhod diye)</li>}
            </ul>
          </Card>

          {check.overLimit > 0 && (
            <Alert tone="warning">
              Your plan allows {check.limit} customers and you have {check.current}.{" "}
              {check.toImport.length === 0
                ? "There is no room for more."
                : `Only the first ${check.toImport.length} can be added.`}{" "}
              {check.overLimit} rows will not be imported. Upgrade your plan to add more.
            </Alert>
          )}

          {check.toImport.length > 0 && (
            <Card title="Preview">
              <ul className="divide-y divide-gray-200">
                {check.toImport.slice(0, 10).map((r) => (
                  <li key={r.line} className="py-2">
                    <p className="font-semibold">{r.name}</p>
                    <p className="text-sm text-gray-700">
                      {formatPhone(r.phone)}
                      {r.address ? ` · ${r.address}` : ""}
                    </p>
                  </li>
                ))}
              </ul>
              {check.toImport.length > 10 && (
                <p className="mt-2 text-sm text-gray-600">and {check.toImport.length - 10} more</p>
              )}
            </Card>
          )}

          {check.problems.length > 0 && (
            <Card title="Gadbad wali lines">
              <p className="mb-2 text-sm text-gray-600">Inhe apni sheet mein theek karke dobara upload karo. Line number aapki sheet wale hain.</p>
              <ul className="space-y-1 text-base">
                {check.problems.slice(0, 50).map((p) => (
                  <li key={p.line}>
                    <span className="font-semibold">Line {p.line}:</span> {p.reason}
                  </li>
                ))}
              </ul>
              {check.problems.length > 50 && <p className="mt-2 text-sm text-gray-600">and {check.problems.length - 50} more</p>}
            </Card>
          )}

          <div className="space-y-3">
            <Button onClick={runImport} disabled={check.toImport.length === 0}>
              Import {check.toImport.length} customers
            </Button>
            <Button variant="secondary" onClick={() => setStage("choose")}>
              Doosri file chuno
            </Button>
          </div>
        </>
      )}

      {stage === "importing" && check && (
        <Alert>
          Importing… {progress} of {check.toImport.length}
        </Alert>
      )}

      {stage === "done" && (
        <>
          <Alert tone="success">
            {added === 1 ? "1 customer imported." : `${added} customers imported.`}
          </Alert>
          <Link to="/dashboard/customers" className={buttonClass()}>
            See customers
          </Link>
        </>
      )}
    </>
  );
}
