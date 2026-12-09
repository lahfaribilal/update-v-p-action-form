# Update action type

## Parameters

| Display name | API name | Type | Description |
| --- | --- | --- | --- |
| project concerned | `The_Project` | `[VM]Vehicle Management By Project` | No description |
| New parameter | `new_parameter` | `[VM] Vehicle Management Main` | No description |
| Status scope | `Project_Projection` | String | Select whether you want to modify the actual vehicle status, or use a projection to correct a past status or define a planned future status. |
| Status | `Action_status` | String | No description |
| %Operational | `new_parameter1` | String | No description |
| Start Date | `StartDate` | Date | No description |
| End Date | `EndDate` | Date | No description |
| Historic | `Histoic` | String | No description |
| Location | `location` | String | No description |
| TE | `TE` | String List | No description |
| Troubleshooting | `Troubleshooting` | String | No description |
| Project | `project` | `[VOEM]Project Module` | No description |

## Example: apply the action

```typescript
// Edit this import if your client location differs.
import { client } from "./client";
import { vmCreateProjection } from "@custom-widget/sdk";

async function callAction() {
    const result = await client(vmCreateProjection).applyAction(
        {
            "The_Project": "primaryKeyValue" /* or myObjectInstance */,
            "new_parameter": "primaryKeyValue" /* or myObjectInstance */,
            "Project_Projection": "value",
            "Action_status": "value",
            "new_parameter1": "value",
            "StartDate": "2026-12-09",
            "EndDate": "2026-12-09",
            "Histoic": "value",
            "location": "value",
            "TE": ["value"],
            "Troubleshooting": "value",
            "project": "primaryKeyValue" /* or myObjectInstance */,
        },
        {
            $returnEdits: true,
        }
    );

    if (result.type === "edits") {
        // Use the result object to report back on action results.
        const updatedObject = result.editedObjectTypes[0];
        console.log("Updated object", updatedObject);
    }
}
```
