import { Component, type ReactNode } from "react";
import { isLoadError, mayAutoReload, reloadPage } from "../lib/reload";
import { OWN_SHOP } from "../lib/ownDomain";
import { Button, buttonClass, Screen } from "./ui";

// Without this, React takes the whole page away when any part of it fails: a blank screen.
// `fallback` replaces the full-page message, for a part of a page.
type Props = { children: ReactNode; fallback?: ReactNode };

export class ErrorBoundary extends Component<Props, { error: unknown; failed: boolean }> {
  state = { error: null as unknown, failed: false };

  static getDerivedStateFromError(error: unknown) {
    return { error, failed: true };
  }

  componentDidCatch(error: unknown) {
    // A file of the app that didn't load usually works the second time.
    if (this.props.fallback === undefined && isLoadError(error) && mayAutoReload()) void reloadPage(error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return this.props.fallback ?? <PageCrash error={this.state.error} path={window.location.pathname} />;
  }
}

export function PageCrash({ error, path }: { error: unknown; path: string }) {
  const shop = OWN_SHOP ? "/" : /^\/s\/[^/]+/.exec(path)?.[0];
  return (
    <Screen>
      <div role="alert">
        <h1 className="mb-2 text-2xl font-bold">Kuch gadbad ho gayi</h1>
        <p className="mb-5 text-lg text-gray-700">
          Page theek se nahi khula. Internet check karo aur phir try karo.
          {shop && " Agar order bhej diya tha to wo dukaan tak pahunch gaya hoga; dobara bhejne se pehle dukaan se pooch lo."}
        </p>
      </div>
      <div className="space-y-3">
        <Button onClick={() => void reloadPage(error)}>Phir try karo</Button>
        {/* A normal link, not a router link: it starts the app afresh. */}
        <a href={shop ?? "/"} className={buttonClass("secondary")}>
          {shop ? "Dukaan ka page kholo" : "Home par jao"}
        </a>
      </div>
    </Screen>
  );
}
