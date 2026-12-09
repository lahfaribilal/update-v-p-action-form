import { $ontologyRid, VmVehicleManagementMain, vmCreateProjection } from "@custom-widget/sdk";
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
  initialFields?: StatusFields;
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

  if (!project) return { source, message: "Select a project in the Workshop table." };

  const initialFields: StatusFields = {
    status: project.status ?? "",
    operational: project._Operationnal ?? "",
    historic: "",
    location: "",
    te: [],
    troubleshooting: "",
  };
  const selection = { source, project, initialFields };
  if (!project.pkLink?.trim()) {
    return { ...selection, message: "The selected project has no main vehicle reference." };
  }

  try {
    const matches = client(VmVehicleManagementMain).where({ title: project.pkLink });
    let vehicleFields: Pick<StatusFields, "historic" | "location" | "te" | "troubleshooting"> | undefined;
    for await (const vehicle of matches.asyncIter({
      $select: ["historic", "location", "technicalEvents", "troubleshooting"],
    })) {
      if (signal.aborted) return { source };
      if (vehicleFields) return { ...selection, message: "Multiple main vehicles match the selected project." };
      vehicleFields = {
        historic: vehicle.historic ?? "",
        location: vehicle.location ?? "",
        te: [...new Set<string>(vehicle.technicalEvents ?? [])],
        troubleshooting: vehicle.troubleshooting ?? "",
      };
    }
    return vehicleFields
      ? { ...selection, initialFields: { ...initialFields, ...vehicleFields } }
      : { ...selection, message: "No main vehicle matches the selected project." };
  } catch {
    return { ...selection, message: "Could not load the main vehicle. Select the project again to retry." };
  }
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
