import { useRef, useState } from "react";
import { AppButton } from "../../components";
import { AuthReturnLink, authCardClass } from "./AuthFrame";
import type { GoogleEntry } from "./googleAuth";
import {
  emptyProfileDraft,
  ProfileCompletionForm,
  useSignupCounties,
  type CompletedProfile,
} from "./ProfileCompletionForm";
import { RolePrompt, type SignupRole } from "./RoleSelectModal";

type SubmitGoogleProfile = (role: SignupRole, profile: CompletedProfile) => Promise<{ status: "pending" }>;

type Submission =
  | { status: "editing"; error?: string }
  | { status: "submitting" }
  | { status: "pending" };

export function GoogleOnboarding({
  returnTo,
  submitProfile,
}: {
  returnTo: GoogleEntry;
  submitProfile: SubmitGoogleProfile;
}) {
  const [role, setRole] = useState<SignupRole | null>(null);
  const counties = useSignupCounties();
  const [draft, setDraft] = useState(emptyProfileDraft);
  const [submission, setSubmission] = useState<Submission>({ status: "editing" });
  const submitting = submission.status === "submitting";
  const submitLock = useRef(false);

  if (submission.status === "pending") {
    return (
      <div className={authCardClass}>
        <h1 className="font-bold text-[var(--cg-primary-dark)]">Pending approval</h1>
        <p role="status" className="mt-2 text-sm">Your profile was submitted for review.</p>
        <AuthReturnLink to="/login" />
      </div>
    );
  }

  if (!role) {
    return (
      <RolePrompt onContinue={setRole}>
        <AuthReturnLink to={returnTo} />
      </RolePrompt>
    );
  }

  async function onSubmit(profile: CompletedProfile) {
    if (!role || submitLock.current) return;
    submitLock.current = true;
    setSubmission({ status: "submitting" });
    try {
      const result = await submitProfile(role, profile);
      if (result.status !== "pending") throw new Error();
      setSubmission({ status: "pending" });
    } catch {
      setSubmission({ status: "editing", error: "We couldn't submit your profile. Please try again." });
    } finally {
      submitLock.current = false;
    }
  }

  return (
    <div className={authCardClass}>
      <h1 className="font-bold text-[var(--cg-primary-dark)]">
        {role === "business" ? "Complete your business profile" : "Complete your creator profile"}
      </h1>
      <ProfileCompletionForm
        role={role}
        counties={counties}
        draft={draft}
        onDraftChange={setDraft}
        submitting={submitting}
        errorMessage={submission.status === "editing" ? submission.error : undefined}
        onSubmit={onSubmit}
      >
        <div className="flex gap-3">
          <AppButton
            type="button"
            variant="secondary"
            isDisabled={submitting}
            onPress={() => {
              setSubmission({ status: "editing" });
              setDraft(emptyProfileDraft);
              setRole(null);
            }}
          >
            Back
          </AppButton>
          <AppButton type="submit" className="flex-1" isDisabled={submitting}>
            {submitting ? "Submitting profile..." : "Submit profile"}
          </AppButton>
        </div>
      </ProfileCompletionForm>
    </div>
  );
}
