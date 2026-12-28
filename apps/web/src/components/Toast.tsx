import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";

type Tone = "success" | "error";
type Toast = { id: number; text: string; tone: Tone };
type Show = (text: string, tone?: Tone) => void;

const ToastContext = createContext<Show>(() => {});
const SHOW_FOR_MS = 5000;

// Short messages after an action ("Customer added"), shown above the bottom menu.
// They never block taps. Errors that need fixing stay next to the form instead.
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const lastId = useRef(0);

  const show = useCallback<Show>((text, tone = "success") => {
    const id = ++lastId.current;
    setToasts((list) => [...list.slice(-2), { id, text, tone }]);
    window.setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), SHOW_FOR_MS);
  }, []);

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div
        role="status"
        className="pointer-events-none fixed inset-x-0 bottom-20 z-40 flex flex-col items-center gap-2 px-4 pb-[env(safe-area-inset-bottom)] md:bottom-6"
      >
        {toasts.map((t) => (
          <p
            key={t.id}
            className={`w-full max-w-md rounded-xl px-4 py-3 text-base font-medium text-white shadow-lg ${
              t.tone === "error" ? "bg-red-800" : "bg-gray-900"
            }`}
          >
            {t.tone === "success" && <span aria-hidden="true">✓ </span>}
            {t.text}
          </p>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
