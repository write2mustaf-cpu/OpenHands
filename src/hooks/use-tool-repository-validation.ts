import React from "react";
import GitService from "#/api/git-service/git-service.api";
import type { Provider } from "#/types/settings";
import type {
  ToolRepositoryErrorCode,
  ToolRepositorySpec,
} from "#/types/tool-repositories";
import { toolRepositoryLocalPath } from "#/utils/tool-repositories";
import { useUserProviders } from "#/hooks/use-user-providers";

const BRANCH_LOOKUP_LIMIT = 100;
const VALIDATION_DELAY_MS = 450;

function classifyError(error: unknown): ToolRepositoryErrorCode {
  const status =
    (error as { status?: number; response?: { status?: number } })?.response
      ?.status ?? (error as { status?: number })?.status;
  if (status === 404) return "not_found";
  if (status === 401) return "private";
  if (status === 403) return "no_access";
  return "network";
}

function validationSignature(repository: ToolRepositorySpec): string {
  return `${repository.provider ?? ""}:${repository.fullName.toLowerCase()}:${repository.ref}`;
}

/**
 * Validate a tool repository against the active git provider. The project
 * repository is validated by the existing picker; this hook only runs for
 * the additional read-only repositories.
 */
export function useToolRepositoryValidation(
  repositories: ToolRepositorySpec[],
  enabled: boolean,
  onValidated: (
    id: string,
    patch: Partial<
      Pick<
        ToolRepositorySpec,
        | "validation"
        | "validationError"
        | "validationDetail"
        | "ref"
        | "refType"
        | "localPath"
      >
    >,
  ) => void,
) {
  const { providers } = useUserProviders();
  const providersRef = React.useRef(providers);
  providersRef.current = providers;
  const callbackRef = React.useRef(onValidated);
  callbackRef.current = onValidated;
  const signaturesRef = React.useRef(new Map<string, string>());
  const timersRef = React.useRef(new Set<ReturnType<typeof setTimeout>>());
  const repositoriesRef = React.useRef(repositories);
  repositoriesRef.current = repositories;

  const isCurrent = (id: string, signature: string) => {
    const current = repositoriesRef.current.find((entry) => entry.id === id);
    return (
      current !== undefined &&
      current.validation !== "error" &&
      validationSignature(current) === signature
    );
  };

  React.useEffect(
    () => () => {
      timersRef.current.forEach(clearTimeout);
      timersRef.current.clear();
    },
    [],
  );

  React.useEffect(() => {
    const ids = new Set(repositories.map((repository) => repository.id));
    signaturesRef.current.forEach((_signature, id) => {
      if (!ids.has(id)) signaturesRef.current.delete(id);
    });
  }, [repositories]);

  React.useEffect(() => {
    if (!enabled) return;

    repositories.forEach((repository) => {
      if (repository.validation === "error") {
        signaturesRef.current.delete(repository.id);
        return;
      }
      if (repository.validation === "ready" || !repository.fullName) return;
      const signature = validationSignature(repository);
      if (signaturesRef.current.get(repository.id) === signature) return;
      signaturesRef.current.set(repository.id, signature);
      callbackRef.current(repository.id, { validation: "checking" });

      const timer = setTimeout(async () => {
        timersRef.current.delete(timer);
        if (!isCurrent(repository.id, signature)) return;
        const provider = repository.provider;
        if (!provider) {
          callbackRef.current(repository.id, {
            validation: "error",
            validationError: "unsupported_host",
          });
          return;
        }
        const connected = providersRef.current.includes(provider as Provider);
        try {
          const page = await GitService.searchGitRepositories(
            repository.fullName,
            provider,
            10,
          );
          if (!isCurrent(repository.id, signature)) return;
          const match = page.items.find(
            (item) =>
              item.full_name.toLowerCase() ===
              repository.fullName.toLowerCase(),
          );
          if (!match) {
            callbackRef.current(repository.id, {
              validation: "error",
              validationError: connected ? "not_found" : "no_access",
            });
            return;
          }

          if (repository.ref) {
            const branches = await GitService.searchRepositoryBranches(
              repository.fullName,
              provider,
              repository.ref,
              undefined,
              BRANCH_LOOKUP_LIMIT,
            );
            if (!isCurrent(repository.id, signature)) return;
            // Local agent-servers do not expose a branch search endpoint.
            // An empty page therefore means "not verifiable here", not
            // "branch missing"; clone-time validation reports the latter.
            if (
              branches.items.length > 0 &&
              branches.items.length < BRANCH_LOOKUP_LIMIT &&
              !branches.items.some(
                (branch) => branch.name === repository.ref,
              ) &&
              repository.refType === "branch"
            ) {
              callbackRef.current(repository.id, {
                validation: "error",
                validationError: "branch_not_found",
              });
              return;
            }
          }

          const defaultBranch =
            !repository.ref && match.main_branch ? match.main_branch : "";
          callbackRef.current(repository.id, {
            validation: "ready",
            validationError: undefined,
            validationDetail: match.main_branch ?? undefined,
            ...(defaultBranch
              ? {
                  ref: defaultBranch,
                  refType: "branch" as const,
                  localPath: toolRepositoryLocalPath(
                    repository.fullName,
                    defaultBranch,
                  ),
                }
              : {}),
          });
        } catch (error) {
          if (!isCurrent(repository.id, signature)) return;
          callbackRef.current(repository.id, {
            validation: "error",
            validationError: classifyError(error),
          });
        }
      }, VALIDATION_DELAY_MS);
      timersRef.current.add(timer);
    });
  }, [repositories, enabled]);
}
