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
      <Alert tone="error">Aapki dukaan ki jaankari nahi khuli. Internet check karo aur phir try karo.</Alert>
      <div className="space-y-3">
        <Button onClick={onRetry}>Phir try karo</Button>
        <Button variant="secondary" onClick={logout}>
          Logout
        </Button>
      </div>
    </Screen>
  );
}
