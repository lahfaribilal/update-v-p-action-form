import { vmCreateProjection } from "@custom-widget/sdk";
import { ActionValidationError } from "@osdk/client";
import { client } from "./client";

const action = client(vmCreateProjection);

export interface StatusUpdate {
  project: vmCreateProjection.Params["The_Project"];
  scope: string;
  status: string;
  operational: string;
  historic: string;
  location: string;
  te: string[];
  troubleshooting: string;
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

export async function applyStatusUpdate(update: StatusUpdate): Promise<void> {
  const parameters = {
    The_Project: update.project,
    Project_Projection: update.scope,
    Action_status: update.status,
    new_parameter1: update.operational,
    ...(update.historic.trim() && { Histoic: update.historic }),
    ...(update.location.trim() && { location: update.location }),
    ...(update.te.length > 0 && { TE: update.te }),
    ...(update.troubleshooting.trim() && { Troubleshooting: update.troubleshooting }),
  } satisfies Partial<vmCreateProjection.Params>;

  // The generated signature can be stricter than the active form. Foundry validates
  // omitted inputs and evaluates any submission criteria for this scope.
  await action.applyAction(parameters as vmCreateProjection.Params, { $returnEdits: true });
}

export function submitErrorMessages(error: unknown): string[] {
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
