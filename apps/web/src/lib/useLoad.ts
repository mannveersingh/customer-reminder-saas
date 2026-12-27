import { useEffect, useState } from "react";
import type { PostgrestError } from "@supabase/supabase-js";
import { dbErrorMessage } from "./errors";

type Result<T> = { key: string; data?: T; error?: string };

// Unwraps a Supabase result for useLoad: the data, or a thrown error.
export function must<T>(result: { data: T | null; error: PostgrestError | null }): T {
  if (result.error) throw result.error;
  return result.data as T;
}

function errorText(error: unknown) {
  if (error && typeof error === "object" && "code" in error) return dbErrorMessage(error as PostgrestError);
  return "Something went wrong. Please try again.";
}

// Loads a page's data, and again whenever `key` changes. `key` must describe every
// input that `load` uses. Old data stays on screen while new data loads, so search
// results don't flicker.
export function useLoad<T>(key: string, load: () => Promise<T>) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Result<T> | null>(null);
  const current = `${key}|${attempt}`;

  useEffect(() => {
    let ignore = false;
    load().then(
      (data) => {
        if (!ignore) setResult({ key: current, data });
      },
      (error: unknown) => {
        if (ignore) return;
        console.error(error);
        setResult((old) => ({ key: current, data: old?.data, error: errorText(error) }));
      },
    );
    return () => {
      ignore = true;
    };
  }, [current]); // `key` covers everything `load` reads

  return {
    data: result?.data,
    error: result?.key === current ? result.error : undefined,
    loading: result?.key !== current,
    reload: () => setAttempt((n) => n + 1),
    // Replace the data after a change on this page, without asking the server again.
    setData: (data: T) => setResult({ key: current, data }),
  };
}

export function useDebounced<T>(value: T, ms = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return debounced;
}
