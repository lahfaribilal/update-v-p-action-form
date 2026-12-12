import {
  $ontologyRid,
  HiddenVehicleManagementDropdownMapping,
  ProjectTechnicalEvent,
  VmVehicleManagementMain,
  vmCreateProjection,
} from "@custom-widget/sdk";
import { ActionValidationError, createClient, type ObjectSet, type Osdk } from "@osdk/client";
import { createFoundryWidgetTokenProvider } from "@osdk/widget.client";
import type { projectType } from "./vehicle-status.config";

export const client = createClient(
  window.location.origin,
  $ontologyRid,
  createFoundryWidgetTokenProvider(),
);

const statusColors = [
  ["Customer Usage", "#238551"],
  ["Functional partial", "#C87619"],
  ["Blocking point", "#CD4246"],
  ["Workshop activities", "#7A542E"],
  ["In transit / Shipment", "#2D72D2"],
  ["Flying Test", "#3FA6DA"],
  ["Update xCU", "#184A90"],
  ["Commissioning Phase 1", "#5C255C"],
  ["Commissioning Phase 2", "#7C327C"],
  ["Commissioning Phase 3", "#9D3F9D"],
  ["Commissioning Phase 4", "#BD6BBD"],
  ["Commissioning Phase 5", "#D69FD6"],
  ["General Assembly", "#5F6B7C"],
  ["Scrapped", "#404854"],
];

const statusPresentation = new Map(
  statusColors.map(([value, color], rank) => [value.toLowerCase(), { color, rank }]),
);

export function getStatusColor(status: string): string | undefined {
  return statusPresentation.get(status.toLowerCase())?.color;
}
export const operationalOptions: readonly string[] = ["25%", "50%", "75%"];

export function requiresOperational(status: string): boolean {
  return status.trim().toLowerCase() === "functional partial";
}

export async function loadStatusOptions(signal: AbortSignal): Promise<string[]> {
  const values = new Set<string>();
  for await (const mapping of client(HiddenVehicleManagementDropdownMapping).asyncIter({
    $select: ["newStatus"],
  })) {
    if (signal.aborted) return [];
    if (mapping.newStatus?.trim()) values.add(mapping.newStatus);
  }
  return [...values].sort((left, right) => {
    const leftRank = statusPresentation.get(left.toLowerCase())?.rank ?? statusColors.length;
    const rightRank = statusPresentation.get(right.toLowerCase())?.rank ?? statusColors.length;
    return leftRank - rightRank || left.localeCompare(right);
  });
}

export async function searchTechnicalEvents(query: string): Promise<string[]> {
  const events = client(ProjectTechnicalEvent);
  const matches = query ? events.where({ title: { $startsWith: query } }) : events;
  const page = await matches.fetchPage({ $pageSize: 25, $select: ["title"] });
  const titles = new Set<string>();
  for (const event of page.data) {
    if (event.title?.trim()) titles.add(event.title);
  }
  return [...titles].sort((left, right) => left.localeCompare(right));
}

export interface StatusFields {
  status: string;
  operational: string;
  historic: string;
  location: string;
  te: string[];
  troubleshooting: string;
}

interface StatusDates {
  startDate: vmCreateProjection.Params["StartDate"];
  endDate: vmCreateProjection.Params["EndDate"];
}

export type StatusUpdateFields = StatusFields & StatusDates;

function optionalText(value: string): string | null {
  return value.trim() ? value : null;
}

export function hasStatusChanges(saved: StatusUpdateFields, draft: StatusUpdateFields): boolean {
  return saved.status !== draft.status
    || (requiresOperational(draft.status) && saved.operational !== draft.operational)
    || saved.startDate !== draft.startDate
    || saved.endDate !== draft.endDate
    || optionalText(saved.historic) !== optionalText(draft.historic)
    || optionalText(saved.location) !== optionalText(draft.location)
    || optionalText(saved.troubleshooting) !== optionalText(draft.troubleshooting)
    || saved.te.length !== draft.te.length
    || draft.te.some((title) => !saved.te.includes(title));
}

const currentStatusDates: StatusDates = {
  startDate: "2026-02-25",
  endDate: "2026-02-27",
};

export function getDateOverride(scope: string | undefined): StatusDates | undefined {
  return !scope?.trim() || scope === "Current status" ? currentStatusDates : undefined;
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
  fields: StatusUpdateFields,
): Promise<string[]> {
  const operational = requiresOperational(fields.status) ? fields.operational : project._Operationnal;
  const parameters = {
    The_Project: project,
    Project_Projection: scope,
    Action_status: fields.status,
    ...(operational?.trim() ? { new_parameter1: operational } : {}),
    StartDate: fields.startDate,
    EndDate: fields.endDate,
    Histoic: optionalText(fields.historic),
    location: optionalText(fields.location),
    TE: fields.te,
    Troubleshooting: optionalText(fields.troubleshooting),
  } satisfies Omit<vmCreateProjection.Params, "new_parameter1">
    & Partial<Pick<vmCreateProjection.Params, "new_parameter1">>;

  try {
    // Foundry can resolve the configured default when the project has no usable value.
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
