import { $ontologyRid, vmCreateProjection } from "@custom-widget/sdk";
import { ActionValidationError, createClient, type ObjectSet, type Osdk } from "@osdk/client";
import { createFoundryWidgetTokenProvider } from "@osdk/widget.client";
import type { projectType } from "./vehicle-status.config";

export const client = createClient(
  window.location.origin,
  $ontologyRid,
  createFoundryWidgetTokenProvider(),
);

export interface Option {
  value: string;
  label: string;
}

export const statusOptions: readonly Option[] = [];
export const operationalOptions: readonly Option[] = [];
export const teOptions: readonly Option[] = [];

export interface StatusFields {
  status: string;
  operational: string;
  historic: string;
  location: string;
  te: string[];
  troubleshooting: string;
}

type Project = Osdk.Instance<typeof projectType>;
type ProjectSet = ObjectSet<typeof projectType>;

export interface ProjectSelection {
  source: ProjectSet;
  project?: Project;
  message?: string;
}

export async function loadProjectSelection(
  source: ProjectSet,
  signal: AbortSignal,
): Promise<ProjectSelection> {
  let project: Project | undefined;
  let pageToken: string | undefined;
  try {
    do {
      const page = await source.fetchPage({ $pageSize: 2, $nextPageToken: pageToken });
      if (signal.aborted) return { source };
      if (page.data.length + Number(project !== undefined) > 1) {
        return { source, message: "Select exactly one project in the Workshop table." };
      }
      project ??= page.data[0];
      pageToken = page.nextPageToken;
    } while (pageToken);
  } catch {
    return { source, message: "The selected project could not be loaded. Select it again to retry." };
  }

  return project
    ? { source, project }
    : { source, message: "Select a project in the Workshop table." };
}

const fieldLabels: Record<string, string> = {
  The_Project: "Project concerned",
  new_parameter: "Vehicle management record",
  Project_Projection: "Status scope",
  Action_status: "Status",
  new_parameter1: "%Operational",
  StartDate: "Start date",
  EndDate: "End date",
  Histoic: "Historic",
  location: "Location",
  TE: "TE",
  Troubleshooting: "Troubleshooting",
  project: "Project",
};

export async function submitStatusUpdate(
  project: Project,
  scope: string,
  fields: StatusFields,
): Promise<string[]> {
  const parameters: Partial<vmCreateProjection.Params> = {
    The_Project: project,
    Project_Projection: scope,
    Action_status: fields.status,
    new_parameter1: fields.operational,
    ...(fields.historic.trim() && { Histoic: fields.historic }),
    ...(fields.location.trim() && { location: fields.location }),
    ...(fields.te.length > 0 && { TE: fields.te }),
    ...(fields.troubleshooting.trim() && { Troubleshooting: fields.troubleshooting }),
  };

  try {
    // Foundry evaluates omitted inputs and submission criteria for this scope.
    await client(vmCreateProjection).applyAction(parameters as vmCreateProjection.Params, {
      $returnEdits: true,
    });
    return [];
  } catch (error) {
    return submitErrorMessages(error);
  }
}

function submitErrorMessages(error: unknown): string[] {
  if (!(error instanceof ActionValidationError)) {
    return ["Foundry did not confirm the update. Check the record before trying again."];
  }

  const criteria = error.validation.submissionCriteria.flatMap((criterion) =>
    criterion.result === "INVALID" && criterion.configuredFailureMessage
      ? [criterion.configuredFailureMessage]
      : [],
  );
  const invalidFields = Object.entries(error.validation.parameters)
    .filter(([, parameter]) => parameter.result === "INVALID")
    .map(([id]) => fieldLabels[id] ?? id);
  if (invalidFields.length > 0) {
    criteria.push(`Check these fields: ${invalidFields.join(", ")}.`);
  }
  return criteria.length > 0 ? [...new Set(criteria)] : ["Foundry rejected the update."];
}
