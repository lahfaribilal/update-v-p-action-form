import * as sdk from "@custom-widget/sdk";
import type { ObjectTypeDefinition } from "@osdk/client";
import { defineConfig } from "@osdk/widget.client";

type ProjectObjectType = NonNullable<
  sdk.vmCreateProjection.ParamsDefinition["The_Project"]["type"]["__OsdkTargetType"]
>;

function isObjectType(value: unknown): value is ObjectTypeDefinition {
  return typeof value === "object" && value !== null &&
    "type" in value && value.type === "object" &&
    "apiName" in value && typeof value.apiName === "string";
}

function findProjectType(apiName?: ProjectObjectType["apiName"]): ProjectObjectType {
  const matchingTypes = Object.values(sdk as Record<string, unknown>)
    .filter(isObjectType)
    .filter((type) => {
      if (apiName !== undefined) return type.apiName === apiName;
      const localName = type.apiName.slice(type.apiName.lastIndexOf(".") + 1).toLowerCase();
      return localName === "vmvehiclemanagementbyproject" ||
        localName === "vehiclemanagementbyproject";
    });
  const uniqueTypes = new Map(matchingTypes.map((type) => [type.apiName, type]));
  const [projectType] = uniqueTypes.values();
  if (uniqueTypes.size !== 1) {
    throw new Error(
      "Include [VM] Vehicle Management By Project in the widget SDK and pass its exact API name to findProjectType().",
    );
  }
  return projectType as ProjectObjectType;
}

export const projectType = findProjectType();

export default defineConfig({
  id: "vehicleStatusUpdate",
  name: "Update vehicle status",
  description: "Update the status of the vehicle project selected in Workshop.",
  type: "workshop",
  refreshHostDataOnAction: true,
  parameters: {
    projectConcerned: {
      displayName: "Project concerned",
      type: "objectSet",
      allowedType: projectType,
    },
    statusScope: {
      displayName: "Status scope",
      type: "string",
    },
  },
  events: {},
});
