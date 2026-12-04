import { useEffect, useState } from "react";
import { AppButton, AppNotice } from "../../../components";
import {
  collaborationErrorMessage,
  listDeliverableFeedback,
  type Deliverable,
  type DeliverableFeedback as Feedback,
} from "../../../api/collaborations";
import { isCurrentSession, type Session } from "../../auth/session";
import { clearSessionIfUnauthorized } from "./useRoleWorkspace";

type History =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; entries: Feedback[] };

function isUnresolvedRevision(entry: Feedback) {
  return entry.feedback_type === "revision_request" && !entry.resolved_at;
}

function FeedbackEntry({ entry, showStatus = true }: { entry: Feedback; showStatus?: boolean }) {
  const revision = entry.feedback_type === "revision_request";
  return (
    <div className={revision
      ? "flex flex-col gap-1.5 rounded-xl border-l-2 border-l-[var(--cg-warning)] bg-[#fffcf5] px-3 py-2.5 text-sm leading-5 text-[var(--cg-text)]"
      : "flex flex-col gap-1.5 rounded-xl border-l-2 border-l-[var(--cg-primary)] bg-[#f3f6f4] px-3 py-2.5 text-sm leading-5 text-[var(--cg-text)]"}>
      {showStatus && (
        <p className="font-semibold leading-5">
          {revision ? "Revision requested" : "Approved"}
          {revision && entry.resolved_at && " (resolved)"}
        </p>
      )}
      {entry.created_at && (
        <time dateTime={entry.created_at} className="text-xs leading-4 text-[#4f625a]">
          {new Date(entry.created_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
        </time>
      )}
      <p className="whitespace-pre-wrap break-words leading-6">{entry.comment || "No comment."}</p>
    </div>
  );
}

export function DeliverableFeedback({ deliverable, session }: { deliverable: Deliverable; session: Session }) {
  const [history, setHistory] = useState<History | null>(null);
  const latest = deliverable.latest_feedback;

  async function loadHistory(isActive: () => boolean = () => true) {
    if (!isCurrentSession(session)) return;
    if (!latest) {
      if (isActive()) setHistory(null);
      return;
    }
    setHistory({ status: "loading" });
    try {
      const entries = await listDeliverableFeedback(deliverable.deliverable_id, session.accessToken);
      if (isActive() && isCurrentSession(session)) setHistory({ status: "ready", entries });
    } catch (error) {
      if (!isActive() || !isCurrentSession(session) || clearSessionIfUnauthorized(error, session)) return;
      setHistory({ status: "error", message: collaborationErrorMessage(error) });
    }
  }

  useEffect(() => {
    let active = true;
    void loadHistory(() => active);
    return () => {
      active = false;
    };
  }, [deliverable.deliverable_id, latest?.feedback_id, latest?.resolved_at, session.accessToken]);

  const entries = history?.status === "ready" ? history.entries : null;
  const currentRevisions = entries
    ? entries.filter(isUnresolvedRevision)
    : latest && isUnresolvedRevision(latest) ? [latest] : [];
  const approvals = entries
    ? entries.filter((entry) => entry.feedback_type === "approval")
    : latest?.feedback_type === "approval" ? [latest] : [];
  const resolved = entries ? entries.filter((entry) => entry.resolved_at) : [];
  const showHistory = resolved.length > 0 || history?.status === "error";

  return (
    <div className="flex flex-col gap-2">
      {currentRevisions.length > 0 && (
        <section className="flex flex-col gap-2">
          <h4 className="text-sm font-semibold leading-5 text-[var(--cg-text)]">Current revision request</h4>
          <ul className="flex flex-col gap-2">
            {currentRevisions.map((entry) => (
              <li key={entry.feedback_id}>
                <FeedbackEntry entry={entry} showStatus={false} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {approvals.length > 0 && (
        <ul className="flex flex-col gap-2">
          {approvals.map((entry) => (
            <li key={entry.feedback_id}>
              <FeedbackEntry entry={entry} />
            </li>
          ))}
        </ul>
      )}
      {showHistory && (
        <details>
          <summary className="min-h-10 w-fit cursor-pointer py-2.5 text-sm font-medium leading-5 text-[var(--cg-primary-dark)] md:min-h-9 md:py-2">
            Feedback history
          </summary>
          <div className="mt-2 flex flex-col items-start gap-2" aria-live="polite">
            {history?.status === "error" && (
              <>
                <AppNotice tone="error" message={history.message} />
                <AppButton variant="secondary" onPress={() => void loadHistory()}>Retry feedback</AppButton>
              </>
            )}
            {resolved.length > 0 && (
              <ul className="flex w-full flex-col gap-2">
                {resolved.map((entry) => (
                  <li key={`${entry.feedback_type}-${entry.feedback_id}`}>
                    <FeedbackEntry entry={entry} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </details>
      )}
    </div>
  );
}
