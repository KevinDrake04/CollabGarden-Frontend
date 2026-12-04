import { useEffect, useRef, useState } from "react";
import { AppButton } from "../../components";
import { AuthReturnLink, authCardClass, authHeadingClass, authLeadClass } from "./AuthFrame";
import type { GoogleEntry } from "./googleAuth";
import {
  emptyProfileDraft,
  ProfileCompletionForm,
  useSignupCounties,
  type CompletedProfile,
} from "./ProfileCompletionForm";
import { parseSignupRole, RolePrompt, type SignupRole } from "./RoleSelectModal";

type SubmitGoogleProfile = (role: SignupRole, profile: CompletedProfile) => Promise<void>;

type Submission =
  | { status: "editing"; error?: string }
  | { status: "submitting" };

function SignedInEmail({ email }: { email?: string }) {
  if (!email) return null;
  return <p className={`${authLeadClass} break-all`}>Signed in as {email}</p>;
}

export function GoogleOnboarding({
  returnTo,
  email,
  initialRole = null,
  submitProfile,
}: {
  returnTo: GoogleEntry;
  email?: string;
  initialRole?: SignupRole | null;
  submitProfile: SubmitGoogleProfile;
}) {
  const [role, setRole] = useState<SignupRole | null>(() => parseSignupRole(initialRole));
  const counties = useSignupCounties();
  const [draft, setDraft] = useState(emptyProfileDraft);
  const [submission, setSubmission] = useState<Submission>({ status: "editing" });
  const submitting = submission.status === "submitting";
  const submitLock = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function onSubmit(profile: CompletedProfile) {
    if (!role || submitLock.current) return;
    submitLock.current = true;
    setSubmission({ status: "submitting" });
    try {
      await submitProfile(role, profile);
    } catch (error) {
      submitLock.current = false;
      if (!mounted.current) return;
      const message = error instanceof Error && error.message
        ? error.message
        : "We couldn't submit your profile. Please try again.";
      setSubmission({ status: "editing", error: message });
    }
  }

  if (!role) {
    return (
      <RolePrompt onContinue={setRole} note={<SignedInEmail email={email} />}>
        <AuthReturnLink to={returnTo} />
      </RolePrompt>
    );
  }

  return (
    <div className={authCardClass}>
      <h1 className={authHeadingClass}>
        {role === "business" ? "Complete your business profile" : "Complete your creator profile"}
      </h1>
      <SignedInEmail email={email} />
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
