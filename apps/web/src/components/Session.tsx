import { logout } from "../lib/auth";
import { problemCode, problemOf, PROBLEM_MESSAGES } from "../lib/errors";
import { Alert, Button, Screen } from "./ui";

// The parts of the page frame that need the login session (and so Supabase).

// Something extra is missing; everything else on the page works.
export function PartWarning({ parts, error, onRetry }: { parts: string; error: unknown; onRetry?: () => void }) {
  return (
    <div role="status" className="mb-5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      <strong>Abhi nahi dikh raha: {parts}.</strong> {PROBLEM_MESSAGES[problemOf(error)]} (Code: {problemCode(error)})
      {onRetry && (
        <button type="button" onClick={onRetry} className="ml-1 min-h-11 font-semibold underline">
          Phir try karo
        </button>
      )}
    </div>
  );
}

export function LogoutButton() {
  return (
    <button type="button" onClick={logout} className="h-11 shrink-0 rounded-xl px-3 text-base font-medium text-gray-700 hover:bg-gray-50">
      Logout
    </button>
  );
}

export function LoadError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <Screen>
      <Alert tone="error">
        <strong className="block">Aapki dukaan ki jaankari nahi khuli.</strong>
        {PROBLEM_MESSAGES[problemOf(error)]}
        <span className="mt-1 block text-sm">Code: {problemCode(error)}</span>
      </Alert>
      <div className="space-y-3">
        <Button onClick={onRetry}>Phir try karo</Button>
        <Button variant="secondary" onClick={logout}>
          Logout
        </Button>
      </div>
    </Screen>
  );
}
