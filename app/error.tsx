"use client";
import { SignalLoader } from "../components/SignalLoader";
export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <SignalLoader
      size="page"
      error={{ code: "PAGE_LOAD_FAILED" }}
      onRetry={reset}
    />
  );
}
