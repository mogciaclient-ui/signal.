"use client";
import { SignalLoader } from "../../components/SignalLoader";
export default function WorkspaceError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <SignalLoader
      size="page"
      error={{ code: "WORKSPACE_LOAD_FAILED" }}
      onRetry={reset}
    />
  );
}
