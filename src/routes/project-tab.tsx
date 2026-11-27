import { ProjectPanel } from "#/components/features/projects/project-panel/project-panel";
import { useActiveConversation } from "#/hooks/query/use-active-conversation";
import { useConversationProjectId } from "#/hooks/query/use-conversation-project";

/** The files, pull requests, and analysis of the conversation's project. */
function ProjectTab() {
  const projectId = useConversationProjectId();
  const { data: conversation } = useActiveConversation();
  if (!projectId) return null;
  return (
    <ProjectPanel
      projectId={projectId}
      workingDir={conversation?.workspace?.working_dir?.trim()}
    />
  );
}

export default ProjectTab;
