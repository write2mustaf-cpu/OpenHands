import { MousePointerClick } from "lucide-react";
import { useTranslation } from "react-i18next";
import { I18nKey } from "#/i18n/declaration";
import { WorkspaceAreas } from "./workspace-areas";

interface NoFileSelectedMessageProps {
  paths: string[];
  onSelectFile: (path: string) => void;
  onRevealArea: (areaKey: string) => void;
}

export function NoFileSelectedMessage({
  paths,
  onSelectFile,
  onRevealArea,
}: NoFileSelectedMessageProps) {
  const { t } = useTranslation("openhands");

  return (
    <div className="flex h-full w-full overflow-y-auto p-4 sm:p-6">
      <div className="my-auto flex w-full flex-col items-center gap-4 text-center">
        <div
          className="shrink-0 text-muted [&_svg]:size-10 [&_svg]:max-h-10 [&_svg]:max-w-10 [&_svg]:shrink-0"
          aria-hidden
        >
          <MousePointerClick strokeWidth={2} className="size-full" />
        </div>
        <p className="max-w-sm text-sm font-normal leading-5 text-muted">
          {t(I18nKey.FILES$NO_FILE_SELECTED)}
        </p>
        <WorkspaceAreas
          paths={paths}
          onSelectFile={onSelectFile}
          onRevealArea={onRevealArea}
          className="max-w-3xl"
        />
      </div>
    </div>
  );
}
