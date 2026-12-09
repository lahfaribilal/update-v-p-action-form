# Update vehicle status widget

## Foundry setup

Copy the `widget/` folder into the root of the Foundry widget set that provides `@custom-widget/sdk`. The widget set needs Ontology APIs enabled and the generated SDK needs `vmCreateProjection` and `[VM] Vehicle Management By Project`. Keep the widget set’s generated `foundry.config.json` and SDK registry settings.

Add `./widget/index.html` to `build.rollupOptions.input` in the production `vite.config.ts`, alongside any existing HTML entries. The HTML loads `main.tsx` from the same folder. If the production `tsconfig.json` limits source paths, include `widget/` there as well.

The widget config resolves the project object from the generated SDK when its unqualified API name is `VehicleManagementByProject` or `VmVehicleManagementByProject`. If it uses a different API name or the match is ambiguous, pass the exact API name to `findProjectType` in `widget/vehicle-status.config.ts`. Its argument is typed against the generated `The_Project` parameter. Confirm the resulting widget parameter uses the same object type as the table output before binding it.

Run `npm run build` in the configured widget set to check types, bundle the widget, and generate the manifest. See Palantir’s [OSDK widget setup](https://www.palantir.com/docs/foundry/custom-widgets/use-osdk) and [widget preview documentation](https://www.palantir.com/docs/foundry/custom-widgets/development).

## Workshop bindings

| Widget input | Workshop variable | Action parameter |
| --- | --- | --- |
| Project concerned (`projectConcerned`) | `Object table 3 Selected objects` | `The_Project` |
| Status scope (`statusScope`) | `var29` | `Project_Projection` |

The widget displays the project as read-only, passes the Workshop status scope as supplied, and enables editing after exactly one project and a nonblank scope are available. The Workshop object set refreshes after the action through `refreshHostDataOnAction`.

## Form configuration

Add the confirmed Status, %Operational, and TE label/value pairs in `widget/form-options.ts`. Empty option lists use manual value entry. Status and %Operational are initially required, matching the supplied Workshop example. The widget sends the exact stored values for configured options.

This first pass covers the fields shown in the Workshop current-status form. `StartDate`, `EndDate`, `new_parameter`, and `project` await the date rules and object bindings. The widget omits these inputs and blank optional fields from the request. Confirm the action’s behavior for omitted values before rolling it out, since the action can resolve them to defaults or empty values depending on the configuration. The generated contract is in [Update action type](update-action-type.md).

To verify on Foundry, bind both inputs in the widget preview, confirm the displayed project and selection handling, and submit against a designated test record. Check the action result and the updated data in Workshop.
