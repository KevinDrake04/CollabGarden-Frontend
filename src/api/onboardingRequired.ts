const onboardingRequiredMessage = "Onboarding required";

type OnboardingListener = (accessToken: string) => void;

const listeners = new Set<OnboardingListener>();

export function subscribeOnboardingRequired(listener: OnboardingListener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// Exact "Onboarding required" detail only. Other 403s stay permission errors.
// Anonymous and stale tokens are ignored; /auth/me is what decides the role.
export function reportIfOnboardingRequired(
  status: number,
  message: string,
  accessToken?: string | null,
) {
  if (status !== 403 || !accessToken || message.trim() !== onboardingRequiredMessage) return false;
  for (const listener of listeners) listener(accessToken);
  return true;
}
