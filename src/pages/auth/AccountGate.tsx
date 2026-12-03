import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router";
import {
  dashboardPath,
  isRoleProtectedPath,
  onboardingPath,
  useLiveSession,
} from "./session";

export function AccountGate({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const session = useLiveSession();
  if (session?.needsOnboarding && isRoleProtectedPath(pathname)) {
    return <Navigate to={onboardingPath} replace />;
  }
  if (pathname === onboardingPath) {
    if (!session) return <Navigate to="/login" replace state={{ from: onboardingPath }} />;
    if (!session.needsOnboarding) return <Navigate to={dashboardPath(session.role)} replace />;
  }
  return children;
}
