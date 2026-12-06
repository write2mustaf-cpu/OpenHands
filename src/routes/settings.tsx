import { Navigate, useLocation } from "react-router";

import SupportLinksScreen from "#/components/features/support/support-links-screen";

/**
 * Settings have no screen: the engine is driven by the agent and by
 * `/settings` text commands. This route is the single visible section, the
 * Support & links hub, and every legacy settings URL lands here.
 */
export default function SettingsRoute() {
  const { pathname } = useLocation();
  if (pathname !== "/settings") {
    return <Navigate to="/settings" replace />;
  }
  return (
    <div
      data-testid="support-links-page"
      className="mx-auto w-full max-w-3xl px-4 py-6"
    >
      <SupportLinksScreen />
    </div>
  );
}
