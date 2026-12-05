import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import {
  BadgeCheck,
  ClipboardList,
  MapPin,
  Megaphone,
  Search,
  Store,
  Users,
  type LucideIcon,
} from "lucide-react";
import { AppAvatar, LoadingSkeleton } from "../../components";
import { NJCountyMap } from "../../components/maps/NJCountyMap";
import { countyDiscoverPath } from "../../components/maps/countyPaths";
import { profileReturnFromLocation } from "../profiles/ProfileChrome";
import {
  isFresh,
  loadDirectory,
  profilePath,
  readDirectory,
  type DirectoryEntry,
} from "../../api/directory";

const column = "mx-auto w-full max-w-6xl px-4 md:px-8";
const sectionClass = `${column} py-10 md:py-14`;
const eyebrowClass = "text-xs font-semibold tracking-[0.16em] text-[var(--cg-primary)] uppercase";
const headingClass = "text-xl font-bold tracking-tight text-[var(--cg-primary-dark)] md:text-2xl";
const audienceHeadingClass = "text-2xl font-bold tracking-tight text-balance text-[var(--cg-primary-dark)] md:text-3xl";
const actionClass =
  "cg-focus inline-flex min-h-12 w-full items-center justify-center rounded-xl px-5 text-sm font-semibold no-underline transition-colors sm:w-auto";

type ValuePoint = {
  icon: LucideIcon;
  title: string;
  body: string;
};

const businessPoints: ValuePoint[] = [
  {
    icon: Search,
    title: "Creators in your county",
    body: "Open the directory and see who is listed nearby.",
  },
  {
    icon: Megaphone,
    title: "A campaign they can find",
    body: "Publish it when you are ready, or keep it as a draft.",
  },
  {
    icon: ClipboardList,
    title: "Work you can review",
    body: "Look through deliverables submitted for your campaign.",
  },
];

const creatorPoints: ValuePoint[] = [
  {
    icon: BadgeCheck,
    title: "A profile businesses can open",
    body: "Add your name and a social link. Approved profiles are listed in the directory.",
  },
  {
    icon: Store,
    title: "Campaigns you can browse",
    body: "See the campaigns businesses have published.",
  },
  {
    icon: Users,
    title: "Apply, then deliver",
    body: "Apply to a campaign and submit deliverables once you join.",
  },
];

function ActionLink({
  to,
  variant = "primary",
  children,
}: {
  to: string;
  variant?: "primary" | "secondary";
  children: string;
}) {
  const className =
    variant === "primary"
      ? `${actionClass} bg-[var(--cg-primary)] text-white hover:bg-[var(--cg-primary-dark)]`
      : `${actionClass} border border-[var(--cg-primary)] bg-white text-[var(--cg-primary-dark)] hover:bg-[var(--cg-background)]`;

  return (
    <Link to={to} className={className}>
      {children}
    </Link>
  );
}

function CreatorPreview({ entry }: { entry: DirectoryEntry }) {
  const location = useLocation();
  const place = entry.county ? `${entry.county} County, NJ` : "New Jersey";

  return (
    <article className="h-full">
      <Link
        to={profilePath(entry)}
        state={profileReturnFromLocation(location)}
        aria-label={`View profile for ${entry.name}`}
        className="cg-focus group flex h-full flex-col overflow-hidden rounded-2xl border border-[var(--cg-border)] bg-white text-[var(--cg-text)] no-underline shadow-sm transition hover:-translate-y-0.5 hover:border-[var(--cg-accent)] hover:shadow-md"
      >
        {entry.imageUrl && (
          <img
            src={entry.imageUrl}
            alt=""
            className="aspect-[3/2] w-full object-cover"
          />
        )}
        <div className="flex flex-1 flex-col gap-3 p-4">
          <div className="flex items-start gap-3">
            <AppAvatar name={entry.name} size="sm" />
            <div className="min-w-0">
              <strong className="block break-words text-[var(--cg-text)]">{entry.name}</strong>
              <p className="mt-1 text-sm text-[var(--cg-muted)]">{entry.category}</p>
            </div>
          </div>
          <p className="flex items-center gap-1.5 text-sm text-[var(--cg-muted)]">
            <MapPin size={14} className="shrink-0 text-[var(--cg-primary)]" aria-hidden="true" />
            {place}
          </p>
          <span className="mt-auto inline-flex min-h-10 items-center justify-center rounded-xl bg-[var(--cg-primary)] px-3 text-sm font-semibold text-white transition-colors group-hover:bg-[var(--cg-primary-dark)]">
            View profile
          </span>
        </div>
      </Link>
    </article>
  );
}

function ValueList({
  points,
  cardClass,
  iconClass,
}: {
  points: ValuePoint[];
  cardClass: string;
  iconClass: string;
}) {
  return (
    <ul className="flex flex-col gap-3">
      {points.map((point) => {
        const Icon = point.icon;
        return (
          <li
            key={point.title}
            className={`flex items-start gap-3 rounded-2xl border border-[var(--cg-border)] p-4 ${cardClass}`}
          >
            <span className={`inline-flex size-11 shrink-0 items-center justify-center rounded-xl ${iconClass}`}>
              <Icon size={20} aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <h3 className="font-semibold text-[var(--cg-primary-dark)]">{point.title}</h3>
              <p className="mt-1 text-sm leading-6 text-[var(--cg-muted)]">{point.body}</p>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function AudienceSection({
  id,
  eyebrow,
  title,
  body,
  action,
  points,
  tone,
}: {
  id: string;
  eyebrow: string;
  title: string;
  body: string;
  action: { to: string; label: string };
  points: ValuePoint[];
  tone: "mint" | "white";
}) {
  const intro = (
    <div className={tone === "white" ? "md:order-2" : undefined}>
      <p className={eyebrowClass}>{eyebrow}</p>
      <h2 id={id} className={`mt-2 ${audienceHeadingClass}`}>
        {title}
      </h2>
      <p className="mt-3 max-w-md text-sm leading-6 text-[var(--cg-muted)] md:text-base">{body}</p>
      <div className="mt-6">
        <ActionLink to={action.to} variant="secondary">
          {action.label}
        </ActionLink>
      </div>
    </div>
  );

  return (
    <section className={tone === "mint" ? "bg-[var(--cg-background)]" : "bg-white"} aria-labelledby={id}>
      <div className={`${sectionClass} grid items-center gap-8 md:grid-cols-2 md:gap-12 lg:gap-16`}>
        {intro}
        <div className={tone === "white" ? "md:order-1" : undefined}>
          <ValueList
            points={points}
            cardClass={tone === "mint" ? "bg-white" : "bg-[var(--cg-background)]"}
            iconClass={
              tone === "mint"
                ? "bg-[var(--cg-background)] text-[var(--cg-primary)]"
                : "bg-white text-[var(--cg-primary)]"
            }
          />
        </div>
      </div>
    </section>
  );
}

function featuredCreators(entries: DirectoryEntry[]) {
  return entries.filter((entry) => entry.name.trim()).slice(0, 4);
}

export default function LandingPage() {
  const navigate = useNavigate();
  const savedCreators = readDirectory("creator", [], "");
  const [creators, setCreators] = useState<DirectoryEntry[]>(() =>
    savedCreators ? featuredCreators(savedCreators.entries) : [],
  );
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    savedCreators ? "ready" : "loading",
  );
  const [refreshNote, setRefreshNote] = useState("");

  useEffect(() => {
    const saved = readDirectory("creator", [], "");
    if (saved && isFresh(saved.savedAt)) return;

    let active = true;
    loadDirectory("creator", [])
      .then((entries) => {
        if (!active) return;
        setCreators(featuredCreators(entries));
        setStatus("ready");
        setRefreshNote("");
      })
      .catch((error: Error) => {
        if (!active || error.name === "AbortError") return;
        if (readDirectory("creator", [], "")) {
          setStatus("ready");
          setRefreshNote("Couldn't refresh featured creators.");
        } else {
          setStatus("error");
        }
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="text-[var(--cg-text)]">
      <section className={`${column} grid items-center gap-8 py-8 md:grid-cols-2 md:gap-12 md:py-14 lg:gap-16`}>
        <div>
          <p className={eyebrowClass}>New Jersey</p>
          <h1 className="mt-3 text-4xl leading-[1.1] font-bold tracking-tight text-[var(--cg-primary-dark)] md:text-5xl">
            Grow Local.
            <br />
            Collaborate Local.
          </h1>
          <p className="mt-4 max-w-md text-base leading-7 text-[var(--cg-muted)]">
            CollabGarden connects local New Jersey businesses with content creators.
          </p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <ActionLink to="/discover?type=creator">Find Creators</ActionLink>
            <ActionLink to="/signup?role=business" variant="secondary">
              Join as Business
            </ActionLink>
            <ActionLink to="/signup?role=creator" variant="secondary">
              Join as Creator
            </ActionLink>
          </div>
        </div>
        <img
          src="/images/cafe-collab.jpg"
          alt="People meeting over coffee and a laptop in a cafe"
          className="aspect-[3/2] w-full rounded-2xl object-cover md:aspect-[4/3]"
        />
      </section>

      <section className="bg-white" aria-labelledby="counties-heading">
        <div className={`${column} py-8 md:py-10`}>
          <div className="flex w-full flex-col gap-6 md:mx-auto md:w-fit md:flex-row md:items-center md:gap-12 lg:gap-16">
            <div className="w-full md:w-80 lg:w-96">
              <p className={eyebrowClass}>21 counties</p>
              <h2 id="counties-heading" className={`mt-2 ${headingClass}`}>
                Find people in your county
              </h2>
              <p className="mt-3 text-sm leading-6 text-[var(--cg-muted)] md:text-base">
                Tap a county on the map, or select one from the Counties menu. Every New Jersey county is included.
              </p>
              <div className="mt-5">
                <ActionLink to="/discover">Explore all counties</ActionLink>
              </div>
            </div>
            <div className="mx-auto w-full max-w-xs shrink-0 sm:w-[250px] sm:max-w-none md:mx-0">
              <NJCountyMap
                selected={[]}
                onSelect={(name) => navigate(countyDiscoverPath(name), { state: { focusDirectoryHeading: true } })}
              />
            </div>
          </div>
        </div>
      </section>

      <AudienceSection
        id="business-heading"
        eyebrow="For businesses"
        title="Find creators near your business"
        body="Search the New Jersey directory, post a campaign, and review the work that comes back."
        action={{ to: "/signup?role=business", label: "Join as Business" }}
        points={businessPoints}
        tone="mint"
      />

      <AudienceSection
        id="creator-heading"
        eyebrow="For creators"
        title="Get found by businesses nearby"
        body="A listed profile puts you in front of local businesses. Browse open campaigns, apply, and submit the work."
        action={{ to: "/signup?role=creator", label: "Join as Creator" }}
        points={creatorPoints}
        tone="white"
      />

      <section className={sectionClass} aria-labelledby="creators-heading">
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
          <div>
            <h2 id="creators-heading" className={headingClass}>
              Featured Creators
            </h2>
            <p className="mt-2 max-w-xl text-sm text-[var(--cg-muted)]">
              Creators currently listed in the directory.
            </p>
          </div>
          <Link
            to="/discover?type=creator"
            className="cg-focus inline-flex min-h-10 items-center justify-center rounded-xl border border-[var(--cg-border)] bg-white px-4 text-sm font-semibold text-[var(--cg-primary-dark)] no-underline transition-colors hover:border-[var(--cg-primary)] hover:bg-[var(--cg-background)]"
          >
            View all
          </Link>
        </div>

        {refreshNote && status === "ready" && (
          <div className="mt-4 text-sm text-[var(--cg-error)]" role="status">
            {refreshNote}
          </div>
        )}
        {status === "loading" ? (
          <div className="mt-6">
            <p className="text-sm text-[var(--cg-muted)]" role="status">Loading creators</p>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {Array.from({ length: 4 }, (_, index) => (
                <LoadingSkeleton key={index} variant="card" decorative />
              ))}
            </div>
          </div>
        ) : status === "error" ? (
          <p className="mt-6 text-sm text-[var(--cg-muted)]">
            Creators are unavailable right now.{" "}
            <Link to="/discover?type=creator" className="font-semibold text-[var(--cg-primary-dark)]">
              Browse the directory
            </Link>
          </p>
        ) : creators.length === 0 ? (
          <p className="mt-6 text-sm text-[var(--cg-muted)]">
            No creators to show yet.{" "}
            <Link to="/discover?type=creator" className="font-semibold text-[var(--cg-primary-dark)]">
              Browse the directory
            </Link>
          </p>
        ) : (
          <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {creators.map((entry) => (
              <CreatorPreview key={entry.id} entry={entry} />
            ))}
          </div>
        )}
      </section>

      <section className="bg-[var(--cg-background)]" aria-labelledby="invite-heading">
        <div className="mx-auto flex max-w-6xl flex-col gap-5 px-4 py-8 md:flex-row md:items-center md:justify-between md:gap-8 md:px-8 md:py-10">
          <div>
            <h2 id="invite-heading" className={headingClass}>
              Join the community.
            </h2>
            <p className="mt-2 max-w-md text-sm leading-6 text-[var(--cg-muted)]">
              Businesses and creators in New Jersey can join CollabGarden.
            </p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <ActionLink to="/discover?type=creator">Find Creators</ActionLink>
            <ActionLink to="/signup?role=business" variant="secondary">
              Join as Business
            </ActionLink>
            <ActionLink to="/signup?role=creator" variant="secondary">
              Join as Creator
            </ActionLink>
          </div>
        </div>
      </section>
    </div>
  );
}
