import { useEffect, useState, type ChangeEvent, type ReactNode } from "react";
import { checkPhoto, type PreparedPhoto } from "../lib/images";
import { Button, buttonClass } from "./ui";

export type NewPhoto = { prepared: PreparedPhoto; preview: string };

type Props = {
  label: string;
  hint: ReactNode;
  current: string | null; // address of the saved photo
  value: NewPhoto | null | "remove";
  onChange: (value: NewPhoto | null | "remove") => void;
  prepare: (file: File) => Promise<PreparedPhoto>;
  shape: string; // classes for the preview
};

// Choose, change or remove one photo. It is checked and made smaller on the phone; the upload
// happens when the form is saved.
export function PhotoField({ label, hint, current, value, onChange, prepare, shape }: Props) {
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const preview = value && value !== "remove" ? value.preview : null;
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);
  const shown = value === "remove" ? null : (preview ?? current);

  async function onPick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const problem = await checkPhoto(file);
    setError(problem ?? "");
    if (problem) return;
    setWorking(true);
    try {
      const prepared = await prepare(file);
      onChange({ prepared, preview: URL.createObjectURL(prepared.main) });
    } catch {
      setError("Ye photo nahi khuli. Koi aur photo chuno.");
    }
    setWorking(false);
  }

  return (
    <div className="mb-6">
      <p className="mb-1 text-base font-medium">{label}</p>
      {shown ? (
        <img src={shown} alt={label} className={`mb-3 border border-gray-200 object-cover ${shape}`} />
      ) : (
        <div className={`mb-3 flex items-center justify-center border-2 border-dashed border-gray-300 bg-gray-50 p-2 text-center text-sm text-gray-600 ${shape}`}>Photo nahi hai</div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <label className={buttonClass("secondary", "cursor-pointer has-focus-visible:outline-2 has-focus-visible:outline-accent", "sm")}>
          {working ? "Taiyaar ho rahi hai…" : shown ? "Photo badlo" : "Photo chuno"}
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={onPick} className="sr-only" disabled={working} />
        </label>
        {shown && (
          <Button size="sm" variant="secondary" onClick={() => onChange(current ? "remove" : null)}>
            Hatao
          </Button>
        )}
      </div>
      <p className="mt-1 text-sm text-gray-600">{hint}</p>
      {error && <p className="mt-1 text-sm font-medium text-red-700">{error}</p>}
    </div>
  );
}
