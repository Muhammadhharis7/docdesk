import { useEffect, useState, type ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useMe } from "../lib/auth";
import { errorMessage } from "../lib/api";
import { Alert, Button, FullPageSpinner } from "./ui";

/** Shown after a few seconds of waiting: Render's free tier sleeps when idle. */
function useSlowHint(active: boolean): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => setSlow(true), 4000);
    return () => clearTimeout(timer);
  }, [active]);
  return active && slow;
}

export function RequireAuth({ children }: { children: ReactNode }) {
  const me = useMe();
  const location = useLocation();
  const slow = useSlowHint(me.isPending);

  if (me.isPending) {
    return (
      <FullPageSpinner
        label="Loading your workspace…"
        hint={slow ? "The server may be waking up from sleep. This can take up to a minute on the first visit." : undefined}
      />
    );
  }
  if (me.isError) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-md items-center px-4">
        <Alert
          testId="session-error"
          action={
            <Button size="sm" variant="secondary" onClick={() => void me.refetch()} data-testid="session-retry-button">
              Retry
            </Button>
          }
        >
          {errorMessage(me.error)}
        </Alert>
      </div>
    );
  }
  if (!me.data) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  return children;
}

/** Login/Register: send already-signed-in owners straight to their bots. */
export function GuestOnly({ children }: { children: ReactNode }) {
  const me = useMe();
  if (me.data) return <Navigate to="/bots" replace />;
  return children;
}
