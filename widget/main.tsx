import { FoundryWidget } from "@osdk/widget.client-react";
import { createRoot } from "react-dom/client";
import { client } from "./vehicle-status";
import config from "./vehicle-status.config";
import { VehicleStatusWidget } from "./vehicle-status-widget";

createRoot(document.getElementById("root")!).render(
  <FoundryWidget config={config} client={client}>
    <VehicleStatusWidget />
  </FoundryWidget>,
);
