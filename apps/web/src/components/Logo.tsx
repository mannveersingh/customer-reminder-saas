import { APP_NAME } from "../config";

// The brand mark: an "L" that is also a cart. Same shape as public/favicon.svg and the icons.
export function LogoMark({ className = "size-9" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className={`shrink-0 ${className}`}>
      <rect width="64" height="64" rx="14" className="fill-accent" />
      <g fill="none" stroke="#fff" strokeLinecap="round" strokeLinejoin="round">
        <path strokeWidth="6" d="M14 14h8v28h26" />
        <path strokeWidth="4.5" fill="#fff" d="M30 22h20l-4 11H30z" />
      </g>
      <circle cx="27" cy="51.5" r="3.6" fill="#fff" />
      <circle cx="43" cy="51.5" r="3.6" fill="#fff" />
    </svg>
  );
}

export function Logo() {
  return (
    <span className="flex items-center gap-2 text-lg font-bold text-accent">
      <LogoMark />
      {APP_NAME}
    </span>
  );
}
