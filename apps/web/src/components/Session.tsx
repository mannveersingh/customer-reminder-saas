import { logout } from "../lib/auth";
import { Alert, Button, Screen } from "./ui";

// The parts of the page frame that need the login session (and so Supabase).

export function LogoutButton() {
  return (
    <button type="button" onClick={logout} className="h-11 shrink-0 rounded-xl px-3 text-base font-medium text-gray-700 hover:bg-gray-50">
      Logout
    </button>
  );
}

export function LoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <Screen>
      <Alert tone="error">Could not load your business. Please check your internet and try again.</Alert>
      <div className="space-y-3">
        <Button onClick={onRetry}>Try again</Button>
        <Button variant="secondary" onClick={logout}>
          Logout
        </Button>
      </div>
    </Screen>
  );
}
