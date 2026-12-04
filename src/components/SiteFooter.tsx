import { Link } from "react-router";

const footerGroups = [
  {
    title: "Explore",
    links: [
      { label: "Discover", to: "/discover" },
      { label: "Creators", to: "/discover?type=creator" },
    ],
  },
  {
    title: "Counties",
    links: [
      { label: "Essex", to: "/discover?type=creator&county=Essex" },
      { label: "Hudson", to: "/discover?type=creator&county=Hudson" },
    ],
  },
  {
    title: "Account",
    links: [
      { label: "Login", to: "/login" },
      { label: "Sign up", to: "/signup" },
    ],
  },
  {
    title: "Legal",
    links: [
      { label: "Terms of Use", to: "/terms" },
      { label: "Privacy Policy", to: "/privacy" },
    ],
  },
];

const utilityLinkClass = "text-xs text-[var(--cg-muted)] no-underline hover:text-[var(--cg-primary-dark)]";

export function SiteFooter() {
  return (
    <footer className="bg-white">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 md:grid-cols-[minmax(0,1.4fr)_repeat(4,minmax(0,1fr))] md:px-8">
        <div>
          <p className="font-semibold text-[var(--cg-primary-dark)]">CollabGarden</p>
          <p className="mt-2 max-w-xs text-sm text-[var(--cg-muted)]">
            A directory for local New Jersey businesses and content creators.
          </p>
        </div>
        {footerGroups.map((group) => (
          <div key={group.title}>
            <p className="text-sm font-semibold text-[var(--cg-text)]">{group.title}</p>
            <ul className="mt-3 space-y-2">
              {group.links.map((item) => (
                <li key={item.label}>
                  <Link
                    to={item.to}
                    className="text-sm text-[var(--cg-muted)] no-underline hover:text-[var(--cg-primary-dark)]"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 border-t border-[var(--cg-border)] px-4 py-4 md:px-8">
        <p className="text-xs text-[var(--cg-muted)]">© 2026 CollabGarden</p>
        <nav aria-label="Footer">
          <ul className="flex flex-wrap gap-x-4 gap-y-1">
            <li>
              <Link to="/" className={utilityLinkClass}>
                Home
              </Link>
            </li>
            <li>
              <Link to="/discover" className={utilityLinkClass}>
                Discover
              </Link>
            </li>
            <li>
              <Link to="/terms" className={utilityLinkClass}>
                Terms of Use
              </Link>
            </li>
            <li>
              <Link to="/privacy" className={utilityLinkClass}>
                Privacy Policy
              </Link>
            </li>
          </ul>
        </nav>
      </div>
    </footer>
  );
}
