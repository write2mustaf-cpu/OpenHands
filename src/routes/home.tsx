import { useEffect, useState } from "react";
import { PrefetchPageLinks, useLocation } from "react-router";
import { FeedbackButton } from "#/components/features/feedback/feedback-button";
import { HomeChatLauncher } from "#/components/features/home/home-chat-launcher";
import { LlmNotConfiguredBanner } from "#/components/features/home/llm-not-configured-banner";
import {
  isOnboardingPreviewActive,
  OnboardingHost,
} from "#/components/features/onboarding";

/**
 * Prefetching the conversation route at module load competes with the home
 * paint. Wait for an interaction or an idle moment instead.
 */
function DeferredConversationPrefetch() {
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    const enable = () => setEnabled(true);
    const timer = window.setTimeout(enable, 2500);
    window.addEventListener("pointerdown", enable, {
      once: true,
      passive: true,
    });
    window.addEventListener("keydown", enable, { once: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pointerdown", enable);
      window.removeEventListener("keydown", enable);
    };
  }, []);

  return enabled ? (
    <PrefetchPageLinks page="/conversations/:conversationId" />
  ) : null;
}

function HomeScreen() {
  const location = useLocation();
  const isPreview = isOnboardingPreviewActive(location.search);

  return (
    <div
      data-testid="home-screen"
      className="custom-scrollbar-always h-full overflow-y-auto rounded-xl bg-transparent px-4 md:px-0 lg:px-10.5"
    >
      <DeferredConversationPrefetch />
      <div className="hidden justify-end pt-3 md:flex">
        <FeedbackButton />
      </div>
      <div className="md:px-4 lg:px-0">
        <LlmNotConfiguredBanner />
      </div>

      <HomeChatLauncher />

      {!isPreview ? <OnboardingHost /> : null}
    </div>
  );
}

export default HomeScreen;
