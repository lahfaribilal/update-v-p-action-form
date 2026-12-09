import { VehicleManagementByProjectTable1 } from "@custom-widget/sdk";
import { defineConfig } from "@osdk/widget.client";

export const projectType = VehicleManagementByProjectTable1;

export default defineConfig({
  id: "vehicleStatusUpdate",
  name: "Update vehicle status",
  description: "Update the status of the vehicle project selected in Workshop.",
  type: "workshop",
  permissions: ["allow-forms"],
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
  events: {
    viewHelpStatusInterface: {
      displayName: "View help status interface",
      parameterUpdateIds: [],
    },
    updateSucceeded: {
      displayName: "Update succeeded",
      parameterUpdateIds: [],
    },
    closeForm: {
      displayName: "Close form",
      parameterUpdateIds: [],
    },
  },
});
