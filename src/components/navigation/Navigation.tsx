import { useEffect, useId, useRef, useState } from "react";
import { Link, NavLink, useLocation } from "react-router";
import { Menu, X, type LucideIcon } from "lucide-react";
import { CountiesMenu } from "./CountiesMenu";
import { AppAvatar } from "../ui/Avatar";

export interface NavItem {
  label: string;
  to: string;
  icon?: LucideIcon;
  end?: boolean;
  isCurrent?: (location: { pathname: string; search: string }) => boolean;
}

const linkClass =
  "inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm no-underline";
const focusClass = "cg-focus";
const currentClass = "bg-[var(--cg-background)] font-semibold text-[var(--cg-primary-dark)]";
const idleClass =
  "font-medium text-[var(--cg-muted)] hover:bg-[var(--cg-background)] hover:text-[var(--cg-text)]";
const barLink =
  "inline-flex h-9 items-center whitespace-nowrap rounded-lg px-2 text-sm leading-none no-underline min-[1160px]:px-2.5";
const menuLink =
  "flex min-h-11 w-full items-center rounded-lg px-2 text-sm no-underline";

interface PublicAction {
  label: string;
  to: string;
  onPress?: () => void;
  expanded?: boolean;
}

interface PublicNavbarProps {
  links: NavItem[];
  account?: { label: string; to: string };
  identity?: string;
  identityName?: string;
  identityImage?: string;
  identityTo?: string;
  action?: PublicAction;
  navLabel?: string;
}

function accountClass(isActive: boolean, menu = false) {
  const layout = menu
    ? "flex min-h-11 w-full items-center rounded-lg px-2 text-sm font-medium no-underline"
    : "inline-flex h-9 shrink-0 items-center whitespace-nowrap rounded-lg px-2 text-sm font-medium no-underline";
  return `${focusClass} ${layout} ${
    isActive
      ? "bg-[var(--cg-background)] text-[var(--cg-primary-dark)]"
      : "text-[var(--cg-text)] hover:bg-[var(--cg-background)] hover:text-[var(--cg-primary-dark)]"
  }`;
}

function PublicActionControl({
  action,
  className,
  onSelect,
}: {
  action: PublicAction;
  className: string;
  onSelect?: () => void;
}) {
  if (action.onPress) {
    return (
      <button
        type="button"
        className={`${className} ${focusClass} cursor-pointer`}
        aria-haspopup="dialog"
        aria-expanded={Boolean(action.expanded)}
        onClick={() => {
          onSelect?.();
          action.onPress?.();
        }}
      >
        {action.label}
      </button>
    );
  }

  return (
    <Link to={action.to} onClick={onSelect} className={`${className} ${focusClass}`}>
      {action.label}
    </Link>
  );
}

function itemClass(active: boolean, menu = false) {
  return `${menu ? menuLink : barLink} ${focusClass} ${active ? currentClass : idleClass}`;
}

function NavItemLink({
  item,
  menu = false,
  onSelect,
}: {
  item: NavItem;
  menu?: boolean;
  onSelect?: () => void;
}) {
  const location = useLocation();
  if (item.isCurrent) {
    const active = item.isCurrent({ pathname: location.pathname, search: location.search });
    return (
      <Link
        to={item.to}
        onClick={onSelect}
        aria-current={active ? "page" : undefined}
        className={itemClass(active, menu)}
      >
        {item.label}
      </Link>
    );
  }

  return (
    <NavLink
      to={item.to}
      end={item.end ?? true}
      onClick={onSelect}
      className={({ isActive }) => itemClass(isActive, menu)}
    >
      {item.label}
    </NavLink>
  );
}

function PublicLinks({
  links,
  menu = false,
  onSelect,
}: {
  links: NavItem[];
  menu?: boolean;
  onSelect?: () => void;
}) {
  return (
    <>
      {links.map((item) => (
        <NavItemLink key={item.label} item={item} menu={menu} onSelect={onSelect} />
      ))}
    </>
  );
}

export function PublicNavbar({
  links,
  account,
  identity,
  identityName,
  identityImage,
  identityTo,
  action,
  navLabel = "Public",
}: PublicNavbarProps) {
  const { pathname, search } = useLocation();
  const [open, setOpen] = useState(false);
  const mobileNavId = useId();
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const closeMenu = () => setOpen(false);

  useEffect(() => {
    setOpen(false);
  }, [pathname, search]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      setOpen(false);
      menuButtonRef.current?.focus();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const identityLabel = identityName ? `${identityName}, ${identity}` : identity;

  return (
    <div
      className={`flex max-h-dvh w-full flex-col border-b border-[var(--cg-border)] bg-white lg:block lg:max-h-none lg:shadow-none ${
        open ? "shadow-sm" : ""
      }`}
    >
      <div className="mx-auto flex h-16 w-full max-w-6xl shrink-0 items-center justify-between gap-3 px-4 md:px-8 lg:grid lg:h-[4.25rem] lg:grid-cols-[auto_minmax(0,1fr)_auto] lg:items-center lg:gap-3">
        <Link
          to="/"
          className={`inline-flex shrink-0 items-center gap-2.5 justify-self-start whitespace-nowrap rounded-lg text-lg font-semibold tracking-tight text-[var(--cg-primary-dark)] no-underline ${focusClass}`}
        >
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--cg-background)]">
            <img src="/favicon.svg" alt="" width={32} height={32} className="h-8 w-8" />
          </span>
          CollabGarden
        </Link>

        <nav
          className="hidden min-w-0 items-center justify-center gap-1 lg:flex"
          aria-label={navLabel}
        >
          <PublicLinks links={links} />
          <CountiesMenu />
        </nav>

        <div className="hidden min-w-0 items-center justify-end gap-2 justify-self-end lg:flex">
          {identity && identityTo && (
            <Link
              to={identityTo}
              className={`${focusClass} flex h-9 min-w-0 max-w-40 items-center gap-2 rounded-lg pr-1 no-underline hover:bg-[var(--cg-background)] min-[1160px]:max-w-[11.5rem]`}
              aria-label={`Account, ${identityLabel}`}
              title={identityLabel}
            >
              <AppAvatar name={identityName || identity} imageUrl={identityImage} size="sm" decorative />
              <div className="min-w-0 leading-tight">
                {identityName && (
                  <div className="truncate text-sm font-semibold text-[var(--cg-text)]">{identityName}</div>
                )}
                <div className="truncate text-xs text-[var(--cg-muted)]">{identity}</div>
              </div>
            </Link>
          )}
          {identity && !identityTo && (
            <div className="hidden min-w-0 max-w-44 truncate text-sm text-[var(--cg-muted)] min-[1160px]:block" title={identity}>
              {identity}
            </div>
          )}
          {account && (
            <NavLink to={account.to} className={({ isActive }) => accountClass(isActive)}>
              {account.label}
            </NavLink>
          )}
          {action && (
            <PublicActionControl
              action={action}
              className="inline-flex h-9 shrink-0 items-center rounded-xl bg-[var(--cg-primary)] px-4 text-sm font-semibold text-white no-underline"
            />
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2 lg:hidden">
          {identity && identityTo && (
            <Link
              to={identityTo}
              className={`${focusClass} flex size-11 items-center justify-center rounded-lg hover:bg-[var(--cg-background)]`}
              aria-label={`Account, ${identityLabel}`}
            >
              <AppAvatar name={identityName || identity} imageUrl={identityImage} size="sm" decorative />
            </Link>
          )}
          <button
            ref={menuButtonRef}
            type="button"
            className={`inline-flex size-11 items-center justify-center rounded-xl border border-[var(--cg-border)] bg-white text-[var(--cg-primary-dark)] ${focusClass}`}
            aria-expanded={open}
            aria-controls={open ? mobileNavId : undefined}
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => setOpen((value) => !value)}
          >
            {open ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
          </button>
        </div>
      </div>

      {open && (
        <nav
          id={mobileNavId}
          className="flex min-h-0 flex-col overflow-y-auto overscroll-contain border-t border-[var(--cg-border)] px-2 py-2 lg:hidden"
          aria-label={navLabel}
        >
          <div className="flex flex-col gap-1">
            <PublicLinks links={links} menu onSelect={closeMenu} />
            <CountiesMenu variant="inline" onNavigate={closeMenu} />
          </div>
          {(identity || account || action) && (
            <div className="mt-2 flex flex-col gap-1 border-t border-[var(--cg-border)] pt-2">
              {identity && identityTo && (
                <Link
                  to={identityTo}
                  onClick={closeMenu}
                  className={`${focusClass} flex min-h-11 min-w-0 items-center gap-3 rounded-lg px-2 no-underline hover:bg-[var(--cg-background)]`}
                  aria-label={`Account, ${identityLabel}`}
                >
                  <AppAvatar name={identityName || identity} imageUrl={identityImage} size="sm" decorative />
                  <div className="min-w-0">
                    {identityName && (
                      <div className="truncate text-sm font-semibold text-[var(--cg-text)]">{identityName}</div>
                    )}
                    <div className="truncate text-xs text-[var(--cg-muted)]" title={identity}>
                      {identity}
                    </div>
                  </div>
                </Link>
              )}
              {identity && !identityTo && (
                <div className="flex min-h-11 min-w-0 items-center px-2" title={identity}>
                  <div className="truncate text-sm text-[var(--cg-muted)]">{identity}</div>
                </div>
              )}
              {account && (
                <NavLink
                  to={account.to}
                  onClick={closeMenu}
                  className={({ isActive }) => accountClass(isActive, true)}
                >
                  {account.label}
                </NavLink>
              )}
              {action && (
                <PublicActionControl
                  action={action}
                  onSelect={closeMenu}
                  className="mt-1 flex min-h-11 items-center justify-center rounded-xl bg-[var(--cg-primary)] px-4 text-sm font-semibold text-white no-underline"
                />
              )}
            </div>
          )}
        </nav>
      )}
    </div>
  );
}

interface DashboardSidebarProps {
  links: NavItem[];
  title?: string;
  expand?: boolean;
}

export function DashboardSidebar({
  links,
  title = "Workspace",
  expand = false,
}: DashboardSidebarProps) {
  const titleId = useId();
  return (
    <nav
      aria-labelledby={titleId}
      className={`flex flex-col gap-1 rounded-xl border border-[var(--cg-border)] bg-white p-3 ${
        expand ? "w-full" : "max-w-60"
      }`}
    >
      <strong id={titleId} className="px-3 py-2 text-sm">{title}</strong>
      {links.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              `${linkClass} rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cg-primary-dark)] ${isActive ? currentClass : idleClass}`
            }
          >
            {Icon && <Icon size={17} aria-hidden="true" />}
            {item.label}
          </NavLink>
        );
      })}
    </nav>
  );
}

export function MobileBottomNav({ links }: { links: NavItem[] }) {
  return (
    <div
      role="navigation"
      aria-label="Mobile navigation preview"
      className="flex justify-around gap-1 rounded-xl border border-[var(--cg-border)] bg-white p-2"
    >
      {links.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              `flex min-w-0 flex-1 flex-col items-center gap-1 rounded-lg px-1 py-2 text-center text-xs no-underline ${
                isActive ? currentClass : idleClass
              }`
            }
          >
            {Icon && <Icon size={20} aria-hidden="true" />}
            <span>{item.label}</span>
          </NavLink>
        );
      })}
    </div>
  );
}
