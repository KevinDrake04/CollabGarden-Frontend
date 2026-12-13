import { useRef, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router";
import { Accordion, Chip, Modal } from "@heroui/react";
import { RotateCw, X } from "lucide-react";
import {
  AppButton,
  AppNotice,
  campaignStatusChip,
  DeliverableCard,
  DeliverableForm,
  draftSubmitBlockReason,
  deliverableStatusLabel,
  EmptyState,
  LoadingSkeleton,
  CompensationBadge,
  toDeliverableSummary,
  type DeliverableFormValues,
  type DeliverableInput,
} from "../../../components";
import {
  CollaborationApiError,
  collaborationErrorMessage,
  createDeliverable,
  getDeliverable,
  getCampaignDeliverables,
  incompleteDeliverablesMessage,
  isUncertainDeliverableWrite,
  submitDeliverable,
  updateDeliverable,
  upsertDeliverable,
  type CollaborationWorkspace,
  type Deliverable,
  type DeliverableWrite,
} from "../../../api/collaborations";
import { isCurrentSession, roleHome } from "../../auth/session";
import { dateLabel, requirementsLabel } from "../shared/campaignLabels";
import {
  BusinessMapSearch,
  BusinessProfileLink,
  PrivateContactNote,
  savedTermsNote,
} from "../shared/collaborationGuidance";
import { parsePositiveId, useScrollToId } from "../shared/deepLink";
import { profileReturnFromLocation } from "../../profiles/ProfileChrome";
import { CategoryTabs } from "../shared/CategoryTabs";
import { DeliverableFeedback } from "../shared/DeliverableFeedback";
import { clearSessionIfUnauthorized, useRoleWorkspace } from "../shared/useRoleWorkspace";
import { linkClass, signedInAs, textLinkClass, titleClass } from "../shared/workspaceSession";

type Feedback = { tone: "success" | "error" | "info"; message: string };
type Pending = { action: "save" | "submit"; id?: number } | { action: "check"; id: number };
type Editor = { kind: "new" } | { kind: "edit"; deliverable: Deliverable };
type PendingCreate = { requestId: string; previousIds: number[]; content: DeliverableWrite };

// A POST can still be in flight after leaving and reopening the workspace in this tab.
const activeCreates = new Set<string>();
const pageClass = "flex w-full flex-col gap-6 text-[var(--cg-text)]";
const headingClass = "text-xl font-semibold text-[var(--cg-primary-dark)]";

function readPendingCreates(key: string): Record<number, PendingCreate> {
  try {
    return JSON.parse(sessionStorage.getItem(key) ?? "{}") ?? {};
  } catch {
    return {};
  }
}

function matchesDraft(deliverable: Deliverable, content: DeliverableWrite) {
  return deliverable.title === content.title &&
    (deliverable.description || null) === content.description &&
    deliverable.attachments.length === content.attachments.length &&
    deliverable.attachments.every((attachment, index) => {
      const original = content.attachments[index];
      return attachment.attachment_type === original.attachment_type && attachment.url === original.url;
    });
}

function LoadingBlock({ label }: { label: string }) {
  return (
    <div aria-live="polite" className="flex flex-col gap-3">
      <p className="text-sm text-[var(--cg-muted)]">{label}</p>
      <LoadingSkeleton />
      <LoadingSkeleton />
    </div>
  );
}

export default function CreatorDeliverablesPage() {
  const returnPath = "/dashboard/creator/deliverables";
  const { view, reload, updateAccess } = useRoleWorkspace("creator");

  return (
    <div className={pageClass}>
      <div className="max-w-2xl">
        <Link to="/dashboard/creator" className={textLinkClass}>
          Overview
        </Link>
        <h1 className={`mt-3 ${titleClass}`}>
          Deliverables
        </h1>
        <p className="mt-2 text-sm leading-6 text-[var(--cg-muted)]">
          Create and submit deliverables for your campaigns.
        </p>
      </div>

      {(view.kind === "checking" || view.kind === "loading") && (
        <LoadingBlock label={view.kind === "checking" ? "Checking this account..." : "Loading deliverables."} />
      )}

      {view.kind === "signed-out" && view.expired && (
        <p className="text-sm text-[var(--cg-muted)]">Checking this account...</p>
      )}

      {view.kind === "signed-out" && !view.expired && (
        <div className="flex flex-col items-start gap-3">
          <AppNotice
            tone="info"
            message="Sign in with a creator account to view and submit deliverables."
          />
          <Link to="/login" state={{ from: returnPath }} className={linkClass}>
            Log in
          </Link>
        </div>
      )}

      {view.kind === "wrong-role" && (
        <div className="flex flex-col items-start gap-3">
          <AppNotice
            tone="info"
            message={`This page is for creator accounts. You are signed in as ${signedInAs(view.role)} account.`}
          />
          <Link to={roleHome(view.role)} className={linkClass}>
            {view.role ? "Go to your dashboard" : "Finish setup"}
          </Link>
        </div>
      )}

      {view.kind === "error" && (
        <div role="alert" className="flex flex-col items-start gap-3">
          <AppNotice tone="error" message={view.message} />
          <AppButton variant="secondary" onPress={reload}>
            <RotateCw aria-hidden="true" className="size-4!" />
            Try again
          </AppButton>
        </div>
      )}

      {view.kind === "ready" && (
        <CreatorWorkspace
          key={`${view.workspace.session.userId}:${view.workspace.session.accessToken}`}
          workspace={view.workspace}
          onAccess={updateAccess}
          reload={reload}
        />
      )}
    </div>
  );
}

function CreatorWorkspace({
  workspace,
  onAccess,
  reload,
}: {
  workspace: CollaborationWorkspace;
  onAccess: (
    update: (access: CollaborationWorkspace["access"]) => CollaborationWorkspace["access"],
  ) => void;
  reload: () => void;
}) {
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [formError, setFormError] = useState("");
  const [editor, setEditor] = useState<Editor | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const busy = useRef(false);
  const { session, creatorId } = workspace;
  const createKey = `collabgarden.pendingDeliverables.${session.userId}`;
  const [pendingCreates, setPendingCreates] = useState(() => readPendingCreates(createKey));
  const [retryableCreates, setRetryableCreates] = useState<Partial<Record<number, string>>>({});
  const location = useLocation();
  const profileReturn = profileReturnFromLocation(location);
  const available = workspace.access.filter((entry) => !entry.error);
  const assigned = available.filter((entry) => entry.canCreate);
  const denied = workspace.access.filter((entry) => entry.error);
  const addReason = assigned.length === 0
    ? workspace.incomplete ? "Reload to check for campaigns where you can add a deliverable."
      : "You can add deliverables once you’re assigned to a campaign."
    : "";
  const formPending = pending?.action !== "check" && pending?.id == null ? pending?.action ?? null : null;
  const editing = editor?.kind === "edit" ? editor.deliverable : null;
  const editorTitle = editing ? "Edit deliverable" : "Add deliverable";

  function openEditor(next: Editor) {
    setFormError("");
    setEditor(next);
  }

  function showFeedback(next: Feedback) {
    setFeedback(next);
    requestAnimationFrame(() => {
      document.getElementById("collaboration-feedback")?.scrollIntoView({ block: "nearest" });
    });
  }

  function place(deliverable: Deliverable) {
    onAccess((access) => upsertDeliverable(access, deliverable));
  }

  function confirmOwner(deliverable: Deliverable, campaignId: number) {
    if (deliverable.creator_id !== creatorId || deliverable.campaign_id !== campaignId) {
      throw new CollaborationApiError(200, "The response did not match this creator and campaign.");
    }
  }

  function rememberCreate(campaignId: number, draft: PendingCreate | null, replacingId?: string) {
    // A response can arrive after this page has been reopened and another save has started.
    const next = readPendingCreates(createKey);
    if (next[campaignId]?.requestId !== replacingId) {
      setPendingCreates(next);
      return false;
    }
    if (draft) next[campaignId] = draft;
    else delete next[campaignId];
    sessionStorage.setItem(createKey, JSON.stringify(next));
    setPendingCreates(next);
    return true;
  }

  async function saveDraft(campaignId: number, draft: Omit<PendingCreate, "requestId">, retryOf?: string) {
    // Keep the lock across reloads in case the server saves before the connection drops.
    const attempt = { ...draft, requestId: crypto.randomUUID() };
    if (!rememberCreate(campaignId, attempt, retryOf)) return null;
    activeCreates.add(attempt.requestId);
    try {
      const saved = await createDeliverable(campaignId, attempt.content, session.accessToken);
      confirmOwner(saved, campaignId);
      if (!isCurrentSession(session) || !rememberCreate(campaignId, null, attempt.requestId)) return null;
      return saved;
    } catch (error) {
      if (!isCurrentSession(session)) return null;
      if (isUncertainDeliverableWrite(error)) {
        setEditor(null);
        showFeedback({ tone: "error", message: "Couldn't confirm the draft. Check the campaign before creating it again." });
        return null;
      }
      // A rejected retry leaves the outcome of the original save uncertain.
      if (!retryOf) rememberCreate(campaignId, null, attempt.requestId);
      throw error;
    } finally {
      activeCreates.delete(attempt.requestId);
    }
  }

  async function save(input: DeliverableInput, action: "save" | "submit") {
    if (busy.current || !editor || !isCurrentSession(session)) return;
    const campaign = input.kind === "create"
      ? assigned.find(({ campaign }) => campaign.campaign_id === input.campaignId)
      : null;
    if (input.kind === "create" && (!campaign || readPendingCreates(createKey)[input.campaignId])) {
      setFormError(campaign ? "Check the previous draft before creating another for this campaign." : "Choose an available campaign.");
      return;
    }
    if (input.kind === "edit" && (!editing || draftSubmitBlockReason(editing.status))) return;

    busy.current = true;
    setPending({ action });
    setFormError("");
    setFeedback(null);
    try {
      let saved: Deliverable | null = null;
      if (input.kind === "create" && campaign) {
        saved = await saveDraft(input.campaignId, {
          previousIds: campaign.deliverables.map((item) => item.deliverable_id),
          content: input.content,
        });
        if (!saved) return;
      } else if (input.kind === "edit" && editing && Object.keys(input.changes).length > 0) {
        saved = await updateDeliverable(editing.deliverable_id, input.changes, session.accessToken);
        confirmOwner(saved, editing.campaign_id);
      }

      if (!isCurrentSession(session)) return;
      if (saved) place(saved);

      const target = saved ?? editing;
      if (action === "submit" && target) {
        try {
          await submit(target);
        } catch (error) {
          if (!isCurrentSession(session) || clearSessionIfUnauthorized(error, session)) return;
          if (!saved) {
            setFormError(collaborationErrorMessage(error));
            return;
          }
          showFeedback({
            tone: "error",
            message: `Saved "${saved.title}". Submission failed. ${collaborationErrorMessage(error)}`,
          });
        }
      } else if (saved) {
        showFeedback({
          tone: "success",
          message: `${editing ? "Changes saved" : "Draft saved"} for "${saved.title}". Status is ${deliverableStatusLabel(saved.status)}.`,
        });
      } else {
        showFeedback({ tone: "success", message: "No changes to save." });
      }
      setEditor(null);
    } catch (error) {
      if (!isCurrentSession(session) || clearSessionIfUnauthorized(error, session)) return;
      setFormError(collaborationErrorMessage(error));
    } finally {
      busy.current = false;
      setPending(null);
    }
  }

  async function checkDraft(campaignId: number, retry = false) {
    const entry = available.find(({ campaign }) => campaign.campaign_id === campaignId);
    if (!entry || creatorId == null || (retry && !entry.canCreate) || busy.current || !isCurrentSession(session)) return;
    const stored = readPendingCreates(createKey);
    const draft = stored[campaignId];
    if (!draft) {
      setPendingCreates(stored);
      return;
    }
    if (retry && retryableCreates[campaignId] !== draft.requestId) return;
    busy.current = true;
    setPending({ action: "check", id: campaignId });
    setFeedback(null);
    setRetryableCreates((current) => ({ ...current, [campaignId]: undefined }));
    try {
      const fresh = await getCampaignDeliverables(campaignId, session.accessToken);
      if (!isCurrentSession(session)) return;
      const current = readPendingCreates(createKey);
      if (current[campaignId]?.requestId !== draft.requestId) {
        setPendingCreates(current);
        return;
      }
      const deliverables = fresh.filter((item) => item.creator_id === creatorId);
      onAccess((access) => access.map((item) => item.campaign.campaign_id === campaignId ? { ...item, deliverables } : item));
      const matches = deliverables.filter((item) =>
        !draft.previousIds.includes(item.deliverable_id) && matchesDraft(item, draft.content),
      );
      if (matches.length === 1) {
        rememberCreate(campaignId, null, draft.requestId);
        showFeedback({ tone: "success", message: `Found "${matches[0].title}" in this campaign. Use the existing deliverable below.` });
      } else if (matches.length > 1) {
        showFeedback({ tone: "error", message: "Multiple matching drafts were found. Check the saved drafts below before trying again." });
      } else if (activeCreates.has(draft.requestId)) {
        showFeedback({ tone: "info", message: "The previous save is still in progress. Check again in a moment." });
      } else if (retry) {
        const saved = await saveDraft(campaignId, draft, draft.requestId);
        if (!saved || !isCurrentSession(session)) return;
        place(saved);
        showFeedback({ tone: "success", message: `Draft saved for "${saved.title}". Status is ${deliverableStatusLabel(saved.status)}.` });
      } else if (entry.canCreate) {
        setRetryableCreates((current) => ({ ...current, [campaignId]: draft.requestId }));
        showFeedback({ tone: "info", message: "No matching draft was found. Retry will check again before saving the same details. The original save could still finish." });
      } else {
        showFeedback({ tone: "info", message: "No matching draft was found for this campaign." });
      }
    } catch (error) {
      if (!isCurrentSession(session) || clearSessionIfUnauthorized(error, session)) return;
      showFeedback({ tone: "error", message: collaborationErrorMessage(error) });
    } finally {
      busy.current = false;
      setPending(null);
    }
  }

  async function submit(deliverable: Deliverable) {
    const id = deliverable.deliverable_id;
    let updated: Deliverable;
    try {
      updated = await submitDeliverable(id, session.accessToken);
      confirmOwner(updated, deliverable.campaign_id);
    } catch (error) {
      if (!isUncertainDeliverableWrite(error) || !isCurrentSession(session)) throw error;
      updated = await getDeliverable(id, session.accessToken);
      if (updated.deliverable_id !== id || updated.status !== "submitted") throw error;
      confirmOwner(updated, deliverable.campaign_id);
    }
    if (!isCurrentSession(session)) return;
    place(updated);
    showFeedback({
      tone: "success",
      message: `${deliverable.status === "revision_requested" ? "Resubmitted" : "Submitted"} "${updated.title}".`,
    });
  }

  async function submitExisting(deliverable: Deliverable) {
    if (busy.current || draftSubmitBlockReason(deliverable.status) || !isCurrentSession(session)) return;
    busy.current = true;
    setPending({ action: "submit", id: deliverable.deliverable_id });
    setFeedback(null);
    try {
      await submit(deliverable);
    } catch (error) {
      if (!isCurrentSession(session) || clearSessionIfUnauthorized(error, session)) return;
      showFeedback({ tone: "error", message: collaborationErrorMessage(error) });
    } finally {
      busy.current = false;
      setPending(null);
    }
  }

  const initialValues: DeliverableFormValues = {
    campaignId: String(editing?.campaign_id ?? assigned[0]?.campaign.campaign_id ?? ""),
    title: editing?.title ?? "",
    description: editing?.description ?? "",
    attachments: editing
      ? editing.attachments.map((attachment, index) => ({
          key: `attachment-${index + 1}`,
          type: attachment.attachment_type,
          url: attachment.url,
        }))
      : [{ key: "attachment-1", type: "link", url: "" }],
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-end gap-3">
        <AppButton variant="secondary" isDisabled={pending !== null} onPress={reload}>
          <RotateCw aria-hidden="true" className="size-4!" />
          Reload
        </AppButton>
      </div>

      <div id="collaboration-feedback" aria-live="polite">
        {feedback && (
          <AppNotice tone={feedback.tone} message={feedback.message} onClose={() => setFeedback(null)} />
        )}
      </div>

      {available.filter(({ campaign }) => pendingCreates[campaign.campaign_id]).map(({ campaign, canCreate }) => (
        <div key={campaign.campaign_id} className="flex flex-wrap items-center gap-2">
          <span className="text-sm">Check the previous draft for {campaign.name}.</span>
          <AppButton variant="secondary" isDisabled={pending !== null} onPress={() => checkDraft(campaign.campaign_id)}>
            {pending?.action === "check" && pending.id === campaign.campaign_id ? "Checking..." : "Check saved draft"}
          </AppButton>
          {canCreate && retryableCreates[campaign.campaign_id] === pendingCreates[campaign.campaign_id].requestId && (
            <AppButton variant="secondary" isDisabled={pending !== null} onPress={() => checkDraft(campaign.campaign_id, true)}>
              Retry draft creation
            </AppButton>
          )}
        </div>
      ))}

      {denied.map((entry) => (
        <AppNotice
          key={entry.campaign.campaign_id}
          tone="error"
          message={`${entry.campaign.name}: ${entry.error}`}
        />
      ))}
      {workspace.incomplete && <AppNotice tone="error" message={incompleteDeliverablesMessage} />}

      {available.length === 0 && !workspace.incomplete && (
        <EmptyState
          title="No collaborations yet"
          description="Apply to a campaign. After the business accepts, you can create and submit deliverables here."
          action={<Link to="/dashboard/creator/opportunities" className={linkClass}>Browse opportunities</Link>}
        />
      )}
      {available.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className={headingClass}>Campaigns ({available.length})</h2>
          <ul className="divide-y divide-[var(--cg-border)] overflow-hidden rounded-2xl border border-[var(--cg-border)] bg-white">
            {available.map((entry) => {
              const campaignStatus = campaignStatusChip(entry.campaign.status);
              const campaignName = entry.campaign.name.trim() || `Campaign #${entry.campaign.campaign_id}`;
              return (
                <li key={entry.campaign.campaign_id} className="flex items-start gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <h3 className="wrap-anywhere text-lg leading-snug font-semibold text-[var(--cg-text)]">{campaignName}</h3>
                    {entry.campaign.description && (
                      <p className="mt-1 text-sm leading-6 wrap-anywhere text-[var(--cg-muted)]">{entry.campaign.description}</p>
                    )}
                    {requirementsLabel(entry.campaign.deliverable_requirements) ? (
                      <p className="mt-1 text-sm wrap-anywhere text-[var(--cg-text)]">
                        <span className="font-medium">Needs</span> {requirementsLabel(entry.campaign.deliverable_requirements)}
                      </p>
                    ) : (
                      <p className="mt-1 text-sm leading-6 text-[var(--cg-muted)]">{savedTermsNote(entry.campaign.status)}</p>
                    )}
                    {(entry.campaign.starts_on || entry.campaign.ends_on) && (
                      <p className="mt-1 text-sm text-[var(--cg-muted)]">
                        {dateLabel({ starts_on: entry.campaign.starts_on ?? null, ends_on: entry.campaign.ends_on ?? null })}
                      </p>
                    )}
                    {entry.campaign.offer_type && (
                      <div className="mt-2"><CompensationBadge offer={entry.campaign.offer_type} /></div>
                    )}
                    {entry.campaign.business_id != null && (
                      <div className="mt-2 flex flex-col items-start gap-2">
                        <BusinessProfileLink businessId={entry.campaign.business_id} returnState={profileReturn} />
                        <BusinessMapSearch
                          businessId={entry.campaign.business_id}
                          countyIds={entry.campaign.county_ids}
                        />
                        <PrivateContactNote />
                      </div>
                    )}
                  </div>
                  <Chip size="sm" variant="soft" color={campaignStatus.color} className="shrink-0">
                    {campaignStatus.label}
                  </Chip>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <div className="flex flex-col items-start gap-2">
        <AppButton
          isDisabled={Boolean(addReason) || pending !== null}
          onPress={() => openEditor({ kind: "new" })}
        >
          Add deliverable
        </AppButton>
        {addReason && <p className="text-sm">{addReason}</p>}
      </div>

      {available.some((entry) => entry.deliverables.length > 0) && (
        <StatusGroups
          workspace={workspace}
          pending={pending}
          onEdit={(deliverable) => openEditor({ kind: "edit", deliverable })}
          onSubmit={submitExisting}
        />
      )}

      {editor && (
        <Modal>
          <Modal.Backdrop
            isOpen
            onOpenChange={(isOpen) => {
              if (!isOpen && !pending) setEditor(null);
            }}
          >
            <Modal.Container size="lg" placement="center">
              <Modal.Dialog aria-label={editorTitle}>
                <Modal.Header>
                  <Modal.Heading>{editorTitle}</Modal.Heading>
                  <Modal.CloseTrigger isDisabled={pending !== null}>
                    <X size={18} aria-hidden="true" />
                  </Modal.CloseTrigger>
                </Modal.Header>
                <Modal.Body>
                  <DeliverableForm
                    initialValues={initialValues}
                    campaigns={editing ? undefined : assigned.map((entry) => ({
                      value: String(entry.campaign.campaign_id),
                      label: entry.campaign.name,
                    }))}
                    mode={!editing ? "create" : editing.status === "revision_requested" ? "revise" : "edit"}
                    onSave={(input) => save(input, "save")}
                    onSubmit={(input) => save(input, "submit")}
                    pending={formPending}
                    error={formError}
                  />
                </Modal.Body>
              </Modal.Dialog>
            </Modal.Container>
          </Modal.Backdrop>
        </Modal>
      )}
    </>
  );
}

// "In review" is the submitted status. The API has no separate review status.
const deliverableTabs = [
  { id: "draft", label: "Drafts", empty: "No draft deliverables.", attention: true },
  { id: "submitted", label: "In review", empty: "No deliverables are in review.", attention: false },
  { id: "revision_requested", label: "Revisions requested", empty: "No revision requests.", attention: true },
  { id: "approved", label: "Approved", empty: "No approved deliverables.", attention: false },
] as const;

type DeliverableTab = (typeof deliverableTabs)[number]["id"];

function deliverablesForStatus(workspace: CollaborationWorkspace, status: DeliverableTab) {
  return workspace.access.flatMap((entry) => {
    if (entry.error) return [];
    return entry.deliverables
      .filter((deliverable) => deliverable.status === status)
      .map((deliverable) => ({ deliverable, campaignName: entry.campaign.name }));
  });
}

function groupsForStatus(workspace: CollaborationWorkspace, status: DeliverableTab) {
  return workspace.access.flatMap((entry) => {
    if (entry.error) return [];
    const deliverables = entry.deliverables.filter((deliverable) => deliverable.status === status);
    if (deliverables.length === 0) return [];
    return [{
      id: entry.campaign.campaign_id,
      name: entry.campaign.name.trim() || `Campaign #${entry.campaign.campaign_id}`,
      requirements: requirementsLabel(entry.campaign.deliverable_requirements),
      rows: deliverables.map((deliverable) => ({ deliverable, campaignName: entry.campaign.name })),
    }];
  });
}

function StatusGroups({
  workspace,
  pending,
  onEdit,
  onSubmit,
}: {
  workspace: CollaborationWorkspace;
  pending: Pending | null;
  onEdit: (deliverable: Deliverable) => void;
  onSubmit: (deliverable: Deliverable) => void;
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const requested = searchParams.get("status");
  const requestedStatus = deliverableTabs.some((tab) => tab.id === requested) ? requested as DeliverableTab : null;
  const deliverableId = parsePositiveId(searchParams.get("deliverable"));
  const campaignId = parsePositiveId(searchParams.get("campaign"));
  const matchedStatus = deliverableId == null
    ? null
    : deliverableTabs.find((tab) => deliverablesForStatus(workspace, tab.id)
      .some((row) => row.deliverable.deliverable_id === deliverableId))?.id ?? null;
  const selected: DeliverableTab = matchedStatus
    ?? requestedStatus
    ?? (deliverablesForStatus(workspace, "revision_requested").length > 0 ? "revision_requested" : "draft");
  const targetCampaignId = deliverableId == null
    ? campaignId
    : workspace.access.find((entry) => entry.deliverables.some((item) => item.deliverable_id === deliverableId))
      ?.campaign.campaign_id ?? campaignId;

  function selectStatus(next: DeliverableTab) {
    const params = new URLSearchParams(searchParams);
    params.set("status", next);
    params.delete("deliverable");
    params.delete("campaign");
    setSearchParams(params, { replace: true });
  }
  const current = deliverableTabs.find((tab) => tab.id === selected) ?? deliverableTabs[0];
  const rows = deliverablesForStatus(workspace, current.id);
  const groups = groupsForStatus(workspace, current.id);
  const revisionRows = deliverablesForStatus(workspace, "revision_requested");
  const expandedCampaigns = targetCampaignId != null && groups.some((group) => group.id === targetCampaignId)
    ? groups.filter((group) => group.id === targetCampaignId)
    : groups;
  useScrollToId(
    deliverableId != null
      ? `deliverable-${deliverableId}`
      : targetCampaignId != null ? `campaign-${targetCampaignId}` : null,
    groups.length > 0 || revisionRows.length > 0,
  );

  function renderRow({ deliverable, campaignName }: { deliverable: Deliverable; campaignName: string }, anchor = true) {
    const reason = draftSubmitBlockReason(deliverable.status);
    const submitting = pending?.action === "submit" && pending.id === deliverable.deliverable_id;
    const resubmit = deliverable.status === "revision_requested";
    const targeted = deliverable.deliverable_id === deliverableId;
    return (
      <div
        key={deliverable.deliverable_id}
        id={anchor ? `deliverable-${deliverable.deliverable_id}` : undefined}
        tabIndex={anchor ? -1 : undefined}
        aria-label={anchor ? deliverable.title : undefined}
        className={`scroll-mt-24 rounded-2xl ${targeted ? "ring-2 ring-[var(--cg-primary)] ring-offset-2" : ""}`}
      >
      <DeliverableCard
        deliverable={toDeliverableSummary(
          deliverable,
          campaignName,
          workspace.creatorNames[deliverable.creator_id],
        )}
      >
        {deliverable.status !== "draft" && (
          <DeliverableFeedback deliverable={deliverable} session={workspace.session} />
        )}
        {!reason && (
          <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-[var(--cg-border)] pt-3">
            <AppButton
              variant="secondary"
              isDisabled={pending !== null}
              aria-label={`Edit ${deliverable.title}`}
              onPress={() => onEdit(deliverable)}
            >
              Edit
            </AppButton>
            <AppButton
              isDisabled={pending !== null}
              aria-label={`${resubmit ? "Resubmit" : "Submit"} ${deliverable.title}`}
              onPress={() => onSubmit(deliverable)}
            >
              {submitting ? "Submitting..." : resubmit ? "Resubmit" : "Submit"}
            </AppButton>
          </div>
        )}
      </DeliverableCard>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {workspace.access.some((entry) =>
        !entry.error && entry.deliverables.some((item) => draftSubmitBlockReason(item.status)),
      ) && (
        <p className="text-sm text-[var(--cg-muted)]">
          Submit is available for drafts and revision requests.
        </p>
      )}
      {selected !== "revision_requested" && revisionRows.length > 0 && (
        <div className="flex flex-col gap-3" aria-live="polite">
          {revisionRows.map((row) => renderRow(row, false))}
        </div>
      )}
      <CategoryTabs
        label="Deliverable status"
        categories={deliverableTabs.map((tab) => ({
          id: tab.id,
          label: tab.label,
          count: deliverablesForStatus(workspace, tab.id).length,
          attention: tab.attention,
        }))}
        selected={selected}
        onSelect={selectStatus}
      >
        {current.id === "revision_requested" && rows.length > 0 && (
          <p className="mb-3 text-sm text-[var(--cg-muted)]">
            Review the feedback, make any changes, and resubmit when ready.
          </p>
        )}
        {rows.length === 0 ? (
          <p className="text-sm">{current.empty}</p>
        ) : (
          <Accordion
            key={`${current.id}:${targetCampaignId ?? "all"}`}
            className="cg-campaign-accordion"
            allowsMultipleExpanded
            defaultExpandedKeys={expandedCampaigns.map((group) => String(group.id))}
          >
            {groups.map((group) => (
              <Accordion.Item key={group.id} id={String(group.id)}>
                <Accordion.Heading>
                  <Accordion.Trigger className="min-w-0 items-start gap-3">
                    <span className="min-w-0 flex-1 text-left">
                      <span className="block wrap-anywhere text-base font-semibold text-[var(--cg-text)]">{group.name}</span>
                      <span className="mt-1 block text-sm font-normal text-[var(--cg-muted)]">
                        {`${group.rows.length} ${group.rows.length === 1 ? "deliverable" : "deliverables"}`}
                      </span>
                    </span>
                    <Accordion.Indicator />
                  </Accordion.Trigger>
                </Accordion.Heading>
                <Accordion.Panel id={`campaign-${group.id}`} className="scroll-mt-24">
                  <Accordion.Body>
                    {group.requirements ? (
                      <p className="text-sm text-[var(--cg-text)]">
                        <span className="font-medium">Needs</span> {group.requirements}
                      </p>
                    ) : (
                      <p className="text-sm leading-6 text-[var(--cg-muted)]">{savedTermsNote(workspace.access.find((entry) => entry.campaign.campaign_id === group.id)?.campaign.status)}</p>
                    )}
                    {group.rows.map((row) => renderRow(row))}
                  </Accordion.Body>
                </Accordion.Panel>
              </Accordion.Item>
            ))}
          </Accordion>
        )}
      </CategoryTabs>
    </div>
  );
}
