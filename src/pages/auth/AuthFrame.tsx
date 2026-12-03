import type { ReactNode } from "react";
import { Link } from "react-router";
import type { GoogleEntry } from "./googleAuth";

export const authCardClass =
  "rounded-2xl border border-[var(--cg-border)] bg-white p-6 shadow-sm md:p-8";

export function AuthReturnLink({ to }: { to: GoogleEntry }) {
  return (
    <Link to={to} replace className="mt-4 inline-block font-semibold text-[var(--cg-primary-dark)]">
      {to === "/signup" ? "Back to sign up" : "Back to login"}
    </Link>
  );
}

export function AuthFrame({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-8 px-4 py-10 md:grid-cols-2 md:gap-12 md:px-8 md:py-14">
        <div className="hidden overflow-hidden rounded-2xl md:block">
          <img
            src="/images/cafe-collab.jpg"
            alt="People meeting over coffee and a laptop in a cafe"
            className="aspect-[4/5] w-full object-cover"
          />
        </div>
        {children}
    </div>
  );
}
