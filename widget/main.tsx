import { $ontologyRid, vmCreateProjection } from "@custom-widget/sdk";
import { ActionValidationError, createClient, type ObjectSet, type Osdk } from "@osdk/client";
import { createFoundryWidgetTokenProvider } from "@osdk/widget.client";
import { FoundryWidget, useFoundryWidgetContext } from "@osdk/widget.client-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import config, {
  operationalOptions,
  statusOptions,
  teOptions,
  type Option,
  type projectType,
} from "./vehicle-status.config";
import "./widget.css";

const client = createClient(
  window.location.origin,
  $ontologyRid,
  createFoundryWidgetTokenProvider(),
);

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
      await applyStatusUpdate(project, statusScope, fields);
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

async function applyStatusUpdate(project: Project, scope: string, fields: StatusFields): Promise<void> {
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

  // The generated signature can be stricter than the active form. Foundry validates
  // omitted inputs and evaluates any submission criteria for this scope.
  await client(vmCreateProjection).applyAction(parameters as vmCreateProjection.Params, { $returnEdits: true });
}

function submitErrorMessages(error: unknown): string[] {
  if (!(error instanceof ActionValidationError)) {
    return ["Foundry did not confirm the fields. Check the record before trying again."];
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
  return criteria.length > 0 ? [...new Set(criteria)] : ["Foundry rejected the fields."];
}

interface StatusFields {
  status: string;
  operational: string;
  historic: string;
  location: string;
  te: string[];
  troubleshooting: string;
}

interface StatusFormProps {
  projectLabel: string | undefined;
  blockingMessage: string | undefined;
  onSubmit: (fields: StatusFields) => Promise<string[]>;
}

type Submission = { type: "saving" | "saved" } | { type: "error"; messages: string[] };

function ChoiceField({ name, label, options }: {
  name: string;
  label: string;
  options: readonly Option[];
}) {
  return (
    <div className="field">
      <label htmlFor={name}>{label}<span className="required" aria-hidden="true"> *</span></label>
      {options.length > 0 ? (
        <select id={name} name={name} defaultValue="" required>
          <option value="" disabled>Select an option</option>
          {options.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
        </select>
      ) : (
        <input id={name} name={name} required placeholder="Enter a value" autoComplete="off" />
      )}
    </div>
  );
}

function StatusForm({ projectLabel, blockingMessage, onSubmit }: StatusFormProps) {
  const [te, setTe] = useState<string[]>([]);
  const [teInput, setTeInput] = useState("");
  const [submission, setSubmission] = useState<Submission>();
  const inFlight = useRef(false);
  const saving = submission?.type === "saving";
  const disabled = saving || blockingMessage !== undefined;

  function addTe(value: string) {
    const entry = teOptions.length > 0 ? value : value.trim();
    if (entry && !te.includes(entry)) setTe([...te, entry]);
    setTeInput("");
    setSubmission(undefined);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled || inFlight.current) return;

    const form = event.currentTarget;
    const data = new FormData(form);
    const status = String(data.get("status") ?? "");
    const operational = String(data.get("operational") ?? "");
    if (!status.trim() || !operational.trim()) {
      setSubmission({ type: "error", messages: ["Enter a status and an operational percentage."] });
      return;
    }

    const pendingTe = teInput.trim();
    const fields: StatusFields = {
      status: statusOptions.length > 0 ? status : status.trim(),
      operational: operationalOptions.length > 0 ? operational : operational.trim(),
      historic: String(data.get("historic") ?? ""),
      location: String(data.get("location") ?? ""),
      te: pendingTe && !te.includes(pendingTe) ? [...te, pendingTe] : te,
      troubleshooting: String(data.get("troubleshooting") ?? ""),
    };

    inFlight.current = true;
    setSubmission({ type: "saving" });
    try {
      const messages = await onSubmit(fields);
      if (messages.length > 0) {
        setSubmission({ type: "error", messages });
        return;
      }
      form.reset();
      setTe([]);
      setTeInput("");
      setSubmission({ type: "saved" });
    } catch {
      setSubmission({
        type: "error",
        messages: ["The update could not be confirmed. Check the record before trying again."],
      });
    } finally {
      inFlight.current = false;
    }
  }

  return (
    <main className="widget" aria-labelledby="widget-title">
      <header className="widget-header">
        <h1 id="widget-title">Update vehicle status</h1>
      </header>

      <form onSubmit={submit} onChange={() => !saving && setSubmission(undefined)} aria-busy={saving}>
        <div className="project">
          <span id="project-label">Project concerned</span>
          <output aria-labelledby="project-label">{projectLabel ?? "No project selected"}</output>
        </div>

        <fieldset disabled={disabled} aria-label="Vehicle status details">
          <div className="field-pair">
            <ChoiceField name="status" label="Status" options={statusOptions} />
            <ChoiceField name="operational" label="%Operational" options={operationalOptions} />
          </div>

          <div className="field">
            <label htmlFor="historic">Historic</label>
            <textarea id="historic" name="historic" rows={3} />
          </div>

          <div className="field">
            <label htmlFor="location">Location</label>
            <input id="location" name="location" />
          </div>

          <div className="field">
            <label htmlFor="te">TE</label>
            {teOptions.length > 0 ? (
              <select id="te" value="" onChange={(event) => addTe(event.target.value)}>
                <option value="" disabled>Select a TE</option>
                {teOptions.filter(({ value }) => !te.includes(value)).map(({ value, label }) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            ) : (
              <div className="te-entry">
                <input id="te" placeholder="Enter a TE" value={teInput}
                  onChange={(event) => setTeInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                      event.preventDefault();
                      addTe(teInput);
                    }
                  }}
                />
                <button type="button" className="secondary" disabled={!teInput.trim()}
                  onClick={() => addTe(teInput)}>Add</button>
              </div>
            )}
            {te.length > 0 && (
              <ul className="te-list" aria-label="Selected TE values">
                {te.map((value) => {
                  const label = teOptions.find((option) => option.value === value)?.label ?? value;
                  return (
                    <li key={value}>
                      <span>{label}</span>
                      <button type="button" aria-label={`Remove ${label}`} onClick={() => {
                        setTe(te.filter((entry) => entry !== value));
                        setSubmission(undefined);
                      }}>×</button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="field">
            <label htmlFor="troubleshooting">Troubleshooting</label>
            <input id="troubleshooting" name="troubleshooting" />
          </div>
        </fieldset>

        {blockingMessage && <p className="notice" role="status">{blockingMessage}</p>}
        {submission?.type === "error" && (
          <div className="notice error" role="alert">
            {submission.messages.map((message) => <p key={message}>{message}</p>)}
          </div>
        )}
        {submission?.type === "saved" && <p className="notice success" role="status">Update submitted.</p>}

        <footer className="widget-footer">
          <button className="primary" type="submit" disabled={disabled}>
            {saving ? "Submitting…" : "Submit update"}
          </button>
        </footer>
      </form>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <FoundryWidget config={config} client={client}>
    <VehicleStatusWidget />
  </FoundryWidget>,
);
