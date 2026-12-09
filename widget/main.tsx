import type { ObjectSet, Osdk } from "@osdk/client";
import { FoundryWidget, useFoundryWidgetContext } from "@osdk/widget.client-react";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { client } from "./client";
import { StatusForm, type StatusFields } from "./status-form";
import config, { type projectType } from "./vehicle-status.config";
import { applyStatusUpdate, submitErrorMessages } from "./vehicle-status-action";
import "./widget.css";

const useWidgetContext = useFoundryWidgetContext.withTypes<typeof config>();

type Project = Osdk.Instance<typeof projectType>;
type ProjectSet = ObjectSet<typeof projectType>;

interface Selection {
  source: ProjectSet;
  project?: Project;
  message?: string;
}

function VehicleStatusWidget() {
  const { parameters } = useWidgetContext();
  const projectSet = parameters.values.projectConcerned?.objectSet;
  const statusScope = parameters.values.statusScope;
  const [selection, setSelection] = useState<Selection>();

  useEffect(() => {
    if (!projectSet) return;

    let cancelled = false;
    const source = projectSet;

    async function loadSelection() {
      const result: Selection = { source };
      try {
        let pageToken: string | undefined;
        do {
          const page = await source.fetchPage({ $pageSize: 2, $nextPageToken: pageToken });
          if (cancelled) return;
          if (page.data.length + Number(result.project !== undefined) > 1) {
            result.project = undefined;
            result.message = "Select exactly one project in the Workshop table.";
            break;
          }
          result.project ??= page.data[0];
          pageToken = page.nextPageToken;
        } while (pageToken);
        if (!result.project && !result.message) {
          result.message = "Select a project in the Workshop table.";
        }
      } catch {
        result.project = undefined;
        result.message = "The selected project could not be loaded. Select it again to retry.";
      }
      if (!cancelled) setSelection(result);
    }

    void loadSelection();
    return () => { cancelled = true; };
  }, [projectSet]);

  const project = projectSet ? selection?.project : undefined;

  let blockingMessage: string | undefined;
  if (parameters.state === "failed") {
    blockingMessage = "Workshop could not load the project selection or status scope.";
  } else if (parameters.state !== "loaded" || (projectSet && selection?.source !== projectSet)) {
    blockingMessage = "Loading the Workshop selection…";
  } else if (!project) {
    blockingMessage = selection?.source === projectSet && selection?.message
      ? selection.message
      : "Select a project in the Workshop table.";
  } else if (!statusScope?.trim()) {
    blockingMessage = "Workshop has not supplied a status scope.";
  }

  async function submit(fields: StatusFields): Promise<string[]> {
    if (blockingMessage || !project || !statusScope) {
      return [blockingMessage ?? "Select a project and check the Workshop status scope."];
    }
    try {
      await applyStatusUpdate({ ...fields, project, scope: statusScope });
      return [];
    } catch (error) {
      return submitErrorMessages(error);
    }
  }

  const projectLabel = project && (project.$title || String(project.$primaryKey));

  return (
    <StatusForm
      key={JSON.stringify([project?.$primaryKey, statusScope])}
      projectLabel={projectLabel}
      blockingMessage={blockingMessage}
      onSubmit={submit}
    />
  );
}

createRoot(document.getElementById("root")!).render(
  <FoundryWidget config={config} client={client}>
    <VehicleStatusWidget />
  </FoundryWidget>,
);
