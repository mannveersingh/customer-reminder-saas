import type { ReactNode } from "react";
import { APP_NAME } from "../config";

export default function Page({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <main className="mx-auto min-h-screen max-w-md p-4">
      <p className="text-sm text-gray-500">{APP_NAME}</p>
      <h1 className="mb-4 text-2xl font-bold">{title}</h1>
      {children}
    </main>
  );
}
