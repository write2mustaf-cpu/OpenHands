import {
  ExtensionsNavigation,
  ExtensionsCompactNavigation,
} from "#/components/features/skills/extensions-navigation";
import { PluginsPanel } from "#/components/features/plugins/plugins-panel";
import { settingsLikeMainScrollClassName } from "#/utils/settings-like-page-layout-classes";
import { cn } from "#/utils/utils";

export default function SkillsPluginsScreen() {
  return (
    <div
      data-testid="skills-plugins-screen"
      className="flex h-full gap-4 lg:gap-10 lg:ps-10"
    >
      <ExtensionsNavigation />
      <main className={cn(settingsLikeMainScrollClassName, "h-full")}>
        <div className="mx-auto flex w-full min-w-0 max-w-200 flex-col gap-6">
          <ExtensionsCompactNavigation />
          <PluginsPanel />
        </div>
      </main>
    </div>
  );
}
