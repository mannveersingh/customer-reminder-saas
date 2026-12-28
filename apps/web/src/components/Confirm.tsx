import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Button, buttonClass } from "./ui";

export type ConfirmOptions = {
  title: string;
  message?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean; // red button, for deletes
};
type Ask = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<Ask>(() => Promise.resolve(false));

// "Pakka?" before deleting or other changes that can't be undone. A real dialog instead of
// window.confirm, so the buttons are big and the words are ours. Esc, the phone's back
// button and a tap outside all mean "no".
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [asking, setAsking] = useState<(ConfirmOptions & { answer: (ok: boolean) => void }) | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);

  const ask = useCallback<Ask>((options) => new Promise((answer) => setAsking({ ...options, answer })), []);

  useEffect(() => {
    if (!asking) return;
    dialog.current?.showModal();
    cancel.current?.focus(); // the safe choice is the default
  }, [asking]);

  function close(ok: boolean) {
    dialog.current?.close();
    asking?.answer(ok);
    setAsking(null);
  }

  return (
    <ConfirmContext.Provider value={ask}>
      {children}
      <dialog
        ref={dialog}
        aria-labelledby="confirm-title"
        onCancel={(e) => {
          e.preventDefault();
          close(false);
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) close(false); // the dark area around the box
        }}
        className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl bg-white p-0 text-gray-900 shadow-xl backdrop:bg-black/50"
      >
        {asking && (
          <div className="p-5">
            <h2 id="confirm-title" className="text-xl font-bold break-words">
              {asking.title}
            </h2>
            {asking.message && <div className="mt-2 text-base text-gray-700">{asking.message}</div>}
            <div className="mt-6 space-y-2">
              <Button variant={asking.danger ? "danger" : "primary"} onClick={() => close(true)}>
                {asking.confirmLabel}
              </Button>
              <button ref={cancel} type="button" onClick={() => close(false)} className={buttonClass("secondary")}>
                {asking.cancelLabel ?? "Nahi, rehne do"}
              </button>
            </div>
          </div>
        )}
      </dialog>
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  return useContext(ConfirmContext);
}
