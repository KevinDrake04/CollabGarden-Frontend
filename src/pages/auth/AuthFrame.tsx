import type { ReactNode } from "react";
import { Link } from "react-router";
import type { GoogleEntry } from "./googleAuth";

export const authCardClass =
  "w-full min-w-0 max-w-full rounded-2xl border border-[var(--cg-border)] bg-white p-5 shadow-sm sm:p-6 md:p-8";

export const authHeadingClass =
  "text-3xl font-bold tracking-tight text-balance text-[var(--cg-primary-dark)] md:text-4xl";

export const authLeadClass = "mt-2 text-sm leading-6 text-[var(--cg-muted)]";

export function AuthReturnLink({ to }: { to: GoogleEntry }) {
  return (
    <Link to={to} replace className="cg-focus mt-4 inline-flex min-h-11 items-center font-semibold text-[var(--cg-primary-dark)]">
      {to === "/signup" ? "Back to sign up" : "Back to login"}
    </Link>
  );
}

export function AuthFrame({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 py-10 md:px-8 md:py-14">
      <div className="my-auto grid w-full items-center gap-8 md:grid-cols-2 md:gap-12">
        <div className="hidden overflow-hidden rounded-2xl md:block">
          <img
            src="/images/cafe-collab.jpg"
            alt="People meeting over coffee and a laptop in a cafe"
            className="aspect-[4/5] w-full object-cover"
          />
        </div>
        <div className="mx-auto w-full min-w-0 max-w-[32rem] md:mx-0 md:max-w-none">
          {children}
        </div>
      </div>
    </div>
  );
}
