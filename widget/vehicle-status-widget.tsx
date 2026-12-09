import { useFoundryWidgetContext } from "@osdk/widget.client-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  loadProjectSelection,
  operationalOptions,
  statusOptions,
  submitStatusUpdate,
  teOptions,
  type Option,
  type ProjectSelection,
  type StatusFields,
} from "./vehicle-status";
import config from "./vehicle-status.config";

const useWidgetContext = useFoundryWidgetContext.withTypes<typeof config>();

export function VehicleStatusWidget() {
  const { parameters } = useWidgetContext();
  const projectSet = parameters.values.projectConcerned?.objectSet;
  const statusScope = parameters.values.statusScope;
  const [selection, setSelection] = useState<ProjectSelection>();

  useEffect(() => {
    if (!projectSet) return;

    const controller = new AbortController();
    const { signal } = controller;
    void loadProjectSelection(projectSet, signal).then((result) => {
      if (!signal.aborted) setSelection(result);
    });
    return () => controller.abort();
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
  } else if (selection?.message) {
    blockingMessage = selection.message;
  } else if (!statusScope?.trim()) {
    blockingMessage = "Workshop has not supplied a status scope.";
  }

  async function submit(fields: StatusFields): Promise<string[]> {
    if (blockingMessage || !project || !statusScope) {
      return [blockingMessage ?? "Select a project and check the Workshop status scope."];
    }
    return submitStatusUpdate(project, statusScope, fields);
  }

  const projectLabel = project && (project.$title || String(project.$primaryKey));

  return (
    <StatusForm
      key={JSON.stringify([project?.$primaryKey, statusScope, selection?.message === undefined])}
      projectLabel={projectLabel}
      initialFields={project ? selection?.initialFields : undefined}
      blockingMessage={blockingMessage}
      onSubmit={submit}
    />
  );
}

interface StatusFormProps {
  projectLabel: string | undefined;
  initialFields: StatusFields | undefined;
  blockingMessage: string | undefined;
  onSubmit: (fields: StatusFields) => Promise<string[]>;
}

type Submission = { type: "saving" | "saved" } | { type: "error"; messages: string[] };

function ChoiceField({ name, label, options, initialValue = "" }: {
  name: string;
  label: string;
  options: readonly Option[];
  initialValue?: string;
}) {
  return (
    <div className="field">
      <label htmlFor={name}>{label}<span className="required" aria-hidden="true"> *</span></label>
      {options.length > 0 ? (
        <select id={name} name={name} defaultValue={initialValue} required>
          <option value="" disabled>Select an option</option>
          {initialValue && !options.some(({ value }) => value === initialValue) && (
            <option value={initialValue}>{initialValue}</option>
          )}
          {options.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
        </select>
      ) : (
        <input id={name} name={name} defaultValue={initialValue} required placeholder="Enter a value" autoComplete="off" />
      )}
    </div>
  );
}

function StatusForm({ projectLabel, initialFields, blockingMessage, onSubmit }: StatusFormProps) {
  const [te, setTe] = useState<string[]>(() => initialFields?.te ?? []);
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
      setTe(fields.te);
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
            <ChoiceField name="status" label="Status" options={statusOptions} initialValue={initialFields?.status} />
            <ChoiceField name="operational" label="%Operational" options={operationalOptions} initialValue={initialFields?.operational} />
          </div>

          <div className="field">
            <label htmlFor="historic">Historic</label>
            <textarea id="historic" name="historic" rows={3} defaultValue={initialFields?.historic ?? ""} />
          </div>

          <div className="field">
            <label htmlFor="location">Location</label>
            <input id="location" name="location" defaultValue={initialFields?.location ?? ""} />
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
            <input id="troubleshooting" name="troubleshooting" defaultValue={initialFields?.troubleshooting ?? ""} />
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
