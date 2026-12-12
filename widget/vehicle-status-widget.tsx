import { useFoundryWidgetContext } from "@osdk/widget.client-react";
import { useEffect, useRef, useState } from "react";
import {
  getDateOverride,
  getStatusColor,
  hasStatusChanges,
  loadProjectSelection,
  loadStatusOptions,
  operationalOptions,
  requiresOperational,
  searchTechnicalEvents,
  submitStatusUpdate,
  type ProjectSelection,
  type StatusFields,
  type StatusUpdateFields,
} from "./vehicle-status";
import config from "./vehicle-status.config";

const useWidgetContext = useFoundryWidgetContext.withTypes<typeof config>();

export function VehicleStatusWidget() {
  const { parameters, emitEvent } = useWidgetContext();
  const projectSet = parameters.values.projectConcerned?.objectSet;
  const statusScope = parameters.values.statusScope;
  const [selection, setSelection] = useState<ProjectSelection>();
  const [statuses, setStatuses] = useState<{ options?: string[]; error?: string }>({});

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void loadStatusOptions(signal).then(
      (options) => {
        if (!signal.aborted) setStatuses({ options });
      },
      () => {
        if (!signal.aborted) setStatuses({ error: "Status options could not be loaded. Reload the widget to retry." });
      },
    );
    return () => controller.abort();
  }, []);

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
  } else if (!statuses.options) {
    blockingMessage = statuses.error ?? "Loading status options…";
  } else if (statuses.options.length === 0) {
    blockingMessage = "The Ontology mapping returned no status options.";
  }

  async function submit(fields: StatusUpdateFields): Promise<string[]> {
    if (blockingMessage || !project || !statusScope) {
      return [blockingMessage ?? "Select a project and check the Workshop status scope."];
    }
    return submitStatusUpdate(project, statusScope, fields);
  }

  const projectLabel = project && (project.$title || String(project.$primaryKey));

  return (
    <StatusForm
      key={JSON.stringify([project?.$primaryKey, statusScope, !selection?.message, Boolean(statuses.options)])}
      projectLabel={projectLabel}
      initialFields={project ? selection?.initialFields : undefined}
      statusOptions={statuses.options ?? []}
      dateOverride={getDateOverride(statusScope)}
      blockingMessage={blockingMessage}
      onSubmit={submit}
      onViewHelp={() => emitEvent("viewHelpStatusInterface", { parameterUpdates: {} })}
      onUpdateSucceeded={() => emitEvent("updateSucceeded", { parameterUpdates: {} })}
      onClose={() => emitEvent("closeForm", { parameterUpdates: {} })}
    />
  );
}

interface StatusFormProps {
  projectLabel: string | undefined;
  initialFields: StatusFields | undefined;
  statusOptions: readonly string[];
  dateOverride: ReturnType<typeof getDateOverride>;
  blockingMessage: string | undefined;
  onSubmit: (fields: StatusUpdateFields) => Promise<string[]>;
  onViewHelp: () => void;
  onUpdateSucceeded: () => void;
  onClose: () => void;
}

type Submission = { type: "saving" | "saved" } | { type: "error"; messages: string[] };

function getInitialChoice(options: readonly string[], initialValue: string): string {
  if (options.includes(initialValue)) return initialValue;
  const matches = options.filter((value) => value.toLowerCase() === initialValue.toLowerCase());
  return matches.length === 1 ? matches[0] : "";
}

function StatusValue({ value }: { value: string }) {
  const color = getStatusColor(value);
  return (
    <>
      {color && <span className="status-swatch" style={{ backgroundColor: color }} aria-hidden="true" />}
      <span>{value}</span>
    </>
  );
}

function StatusField({ options, value, initialValue = "", onSelect }: {
  options: readonly string[];
  value: string;
  initialValue?: string;
  onSelect: (status: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  function openMenu(index: number) {
    setActiveIndex(index);
    setOpen(true);
  }

  function select(status: string) {
    setOpen(false);
    onSelect(status);
  }

  useEffect(() => {
    if (open) document.getElementById(`status-option-${activeIndex}`)?.scrollIntoView({ block: "nearest" });
  }, [open, activeIndex]);

  return (
    <div className="field">
      <label id="status-label" htmlFor="status">Status<span className="required" aria-hidden="true"> *</span></label>
      <button id="status" type="button" className="status-trigger" role="combobox"
        aria-labelledby="status-label status-value" aria-required="true" aria-expanded={open}
        aria-controls={open ? "status-options" : undefined}
        aria-activedescendant={open && options[activeIndex] ? `status-option-${activeIndex}` : undefined}
        onClick={() => open ? setOpen(false) : openMenu(Math.max(0, options.indexOf(value)))}
        onBlur={() => setOpen(false)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            if (!open) {
              const index = options.indexOf(value);
              openMenu(index >= 0 ? index : event.key === "ArrowUp" ? options.length - 1 : 0);
            } else {
              const step = event.key === "ArrowDown" ? 1 : -1;
              setActiveIndex(Math.max(0, Math.min(options.length - 1, activeIndex + step)));
            }
          } else if (open && event.key === "Escape") {
            event.preventDefault();
            setOpen(false);
          } else if (open && (event.key === "Enter" || event.key === " ") && options[activeIndex]) {
            event.preventDefault();
            select(options[activeIndex]);
          }
        }}
      >
        <span id="status-value" className="status-value">
          {value ? <StatusValue value={value} /> : initialValue ? `Select an option (stored: ${initialValue})` : "Select an option"}
        </span>
      </button>
      {open && (
        <ul id="status-options" className="picker-options" role="listbox" aria-labelledby="status-label">
          {options.map((status, index) => (
            <li key={status} role="presentation">
              <button type="button" role="option" tabIndex={-1} id={`status-option-${index}`}
                className="status-value" aria-selected={status === value} data-active={index === activeIndex}
                onPointerDown={(event) => event.preventDefault()} onClick={() => select(status)}
              ><StatusValue value={status} /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ChoiceField({ name, label, options, value, initialValue = "", onChange }: {
  name: string;
  label: string;
  options: readonly string[];
  value: string;
  initialValue?: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="field">
      <label htmlFor={name}>{label}<span className="required" aria-hidden="true"> *</span></label>
      <select id={name} name={name} value={value} onChange={(event) => onChange(event.target.value)} required>
        <option value="" disabled>{initialValue && !getInitialChoice(options, initialValue) ? `Stored: ${initialValue}` : "Select"}</option>
        {options.map((value) => <option key={value} value={value}>{value}</option>)}
      </select>
    </div>
  );
}

function StatusForm({
  projectLabel, initialFields, statusOptions, dateOverride, blockingMessage,
  onSubmit, onViewHelp, onUpdateSucceeded, onClose,
}: StatusFormProps) {
  const [baseline, setBaseline] = useState<StatusUpdateFields>(() => ({
    status: getInitialChoice(statusOptions, initialFields?.status ?? ""),
    operational: getInitialChoice(operationalOptions, initialFields?.operational ?? ""),
    startDate: dateOverride?.startDate ?? "",
    endDate: dateOverride?.endDate ?? "",
    historic: (initialFields?.historic ?? "").replace(/\r\n?/g, "\n"),
    location: (initialFields?.location ?? "").replace(/[\r\n]/g, ""),
    te: initialFields?.te ?? [],
    troubleshooting: (initialFields?.troubleshooting ?? "").replace(/[\r\n]/g, ""),
  }));
  const [draft, setDraft] = useState(baseline);
  const { status, operational, startDate, endDate, te } = draft;
  const showOperational = requiresOperational(status);
  const [teInput, setTeInput] = useState("");
  const [teSearch, setTeSearch] = useState<{ query: string; options?: string[] }>();
  const [teOpen, setTeOpen] = useState(false);
  const [activeTeIndex, setActiveTeIndex] = useState(-1);
  const [submission, setSubmission] = useState<Submission>();
  const inFlight = useRef(false);
  const feedback = useRef<HTMLDivElement>(null);
  const saving = submission?.type === "saving";
  const disabled = saving || blockingMessage !== undefined;
  const changed = hasStatusChanges(baseline, draft);
  const query = teInput.trim();
  const teMatches = teSearch?.query === query ? teSearch.options : undefined;
  const teChoices = teMatches?.filter((value) => !te.includes(value)) ?? [];
  const showTeSuggestions = teOpen && !disabled;
  const showTeList = showTeSuggestions && teChoices.length > 0;
  const activeTeId = showTeList && teChoices[activeTeIndex] ? `te-option-${activeTeIndex}` : undefined;

  useEffect(() => {
    if (activeTeId) document.getElementById(activeTeId)?.scrollIntoView({ block: "nearest" });
  }, [activeTeId]);

  useEffect(() => {
    feedback.current?.scrollIntoView({ block: "nearest" });
  }, [submission]);

  function updateField<Field extends keyof StatusUpdateFields>(field: Field, value: StatusUpdateFields[Field]) {
    setDraft((current) => ({ ...current, [field]: value }));
    setSubmission(undefined);
  }

  function addTechnicalEvent(title: string) {
    if (!te.includes(title)) updateField("te", [...te, title]);
    setTeInput("");
    setTeOpen(false);
    setActiveTeIndex(-1);
  }

  useEffect(() => {
    if (!showTeSuggestions) return;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      void searchTechnicalEvents(query).then(
        (options) => { if (!cancelled) setTeSearch({ query, options }); },
        () => { if (!cancelled) setTeSearch({ query }); },
      );
    }, query ? 250 : 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, showTeSuggestions]);

  async function submit() {
    if (!changed || disabled || inFlight.current) return;

    const messages: string[] = [];
    if (!statusOptions.includes(status)) messages.push("Select a status.");
    if (showOperational && !operationalOptions.includes(operational)) messages.push("Select an operational percentage.");
    if (!startDate) messages.push("Enter a start date.");
    if (!endDate) messages.push("Enter an end date.");
    if (messages.length > 0) {
      setSubmission({ type: "error", messages });
      return;
    }

    inFlight.current = true;
    setSubmission({ type: "saving" });
    try {
      const messages = await onSubmit(draft);
      if (messages.length > 0) {
        setSubmission({ type: "error", messages });
        return;
      }
    } catch {
      setSubmission({
        type: "error",
        messages: ["The update could not be confirmed. Check the record before trying again."],
      });
      return;
    } finally {
      inFlight.current = false;
    }
    setTeInput("");
    setBaseline(draft);
    setSubmission({ type: "saved" });
    onUpdateSucceeded();
  }

  return (
    <main className="widget" aria-labelledby="widget-title">
      <header className="widget-header">
        <h1 id="widget-title">Update vehicle status</h1>
        <button className="help-trigger" type="button" onClick={onViewHelp}
          aria-label="View help status interface" title="View help status interface">Status help</button>
      </header>

      <form onSubmit={(event) => event.preventDefault()}>
        <div className="project">
          <span id="project-label">Project concerned</span>
          <output aria-labelledby="project-label">
            {projectLabel && <span className="project-icon" aria-hidden="true">◆</span>}
            <span>{projectLabel ?? "No project selected"}</span>
          </output>
        </div>

        <div className="widget-fields" role="region" aria-label="Update fields" tabIndex={0}>
          {blockingMessage && <p className="notice" role="status">{blockingMessage}</p>}

          <fieldset disabled={disabled} aria-label="Vehicle status details">
            <div className={showOperational ? "field-pair status-fields" : undefined}>
              <StatusField options={statusOptions} value={status} initialValue={initialFields?.status} onSelect={(value) => updateField("status", value)} />
              {showOperational && (
                <ChoiceField name="operational" label="%Operational" options={operationalOptions} value={operational}
                  initialValue={initialFields?.operational} onChange={(value) => updateField("operational", value)} />
              )}
            </div>

            {!dateOverride && (
              <div className="field-pair date-fields">
                <div className="field">
                  <label htmlFor="startDate">Start Date<span className="required" aria-hidden="true"> *</span></label>
                  <input id="startDate" name="startDate" type="date" value={startDate}
                    onChange={(event) => updateField("startDate", event.target.value)} required />
                </div>
                <div className="field">
                  <label htmlFor="endDate">End Date<span className="required" aria-hidden="true"> *</span></label>
                  <input id="endDate" name="endDate" type="date" value={endDate}
                    onChange={(event) => updateField("endDate", event.target.value)} required />
                </div>
              </div>
            )}

            <div className="field">
              <label htmlFor="historic">Historic</label>
              <textarea id="historic" name="historic" rows={2} value={draft.historic}
                onChange={(event) => updateField("historic", event.target.value)} />
            </div>

            <div className="field">
              <label htmlFor="te-search">Technical events</label>
              <input id="te-search" type="search" placeholder="Search technical events" value={teInput}
                role="combobox" aria-autocomplete="list" aria-expanded={showTeList}
                aria-controls={showTeList ? "te-suggestions" : undefined}
                aria-activedescendant={activeTeId} autoComplete="off"
                onFocus={() => setTeOpen(true)}
                onClick={() => setTeOpen(true)}
                onBlur={() => {
                  setTeOpen(false);
                  setActiveTeIndex(-1);
                }}
                onChange={(event) => {
                  const value = event.target.value;
                  if (value.trim() !== query) setTeSearch(undefined);
                  setTeInput(value);
                  setTeOpen(true);
                  setActiveTeIndex(-1);
                }}
                onKeyDown={(event) => {
                  if (event.nativeEvent.isComposing) return;
                  if (event.key === "Escape" && showTeSuggestions) {
                    event.preventDefault();
                    setTeOpen(false);
                    setActiveTeIndex(-1);
                  } else if (event.key === "Enter") {
                    event.preventDefault();
                    if (showTeList && teChoices[activeTeIndex]) addTechnicalEvent(teChoices[activeTeIndex]);
                  } else if (teChoices.length > 0 && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
                    event.preventDefault();
                    setTeOpen(true);
                    const nextIndex = event.key === "ArrowDown"
                      ? Math.min(activeTeIndex + 1, teChoices.length - 1)
                      : activeTeIndex < 0 ? teChoices.length - 1 : Math.max(activeTeIndex - 1, 0);
                    setActiveTeIndex(nextIndex);
                  }
                }}
              />
              {showTeList && (
                <ul id="te-suggestions" className="picker-options" role="listbox" aria-label="Technical event suggestions">
                  {teChoices.map((title, index) => (
                    <li key={title} role="presentation">
                      <button type="button" role="option" tabIndex={-1} id={`te-option-${index}`}
                        aria-selected={index === activeTeIndex}
                        onPointerDown={(event) => event.preventDefault()}
                        onClick={() => addTechnicalEvent(title)}
                      >{title}</button>
                    </li>
                  ))}
                </ul>
              )}
              {showTeSuggestions && !showTeList && (
                <p className="te-search-feedback" role="status">{teSearch?.query !== query
                  ? (query ? "Searching…" : "Loading technical events…")
                  : !teMatches ? "Search failed. Edit the search to retry."
                    : "No available technical events match."}</p>
              )}
              {te.length > 0 && (
                <ul className="te-list" aria-label="Selected TE values">
                  {te.map((value) => {
                    const label = value;
                    return (
                      <li key={value}>
                        <span>{label}</span>
                        <button type="button" aria-label={`Remove ${label}`}
                          onClick={() => updateField("te", te.filter((entry) => entry !== value))}>×</button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div className="field">
              <label htmlFor="location">Location</label>
              <input id="location" name="location" value={draft.location}
                onChange={(event) => updateField("location", event.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="troubleshooting">Troubleshooting</label>
              <input id="troubleshooting" name="troubleshooting" value={draft.troubleshooting}
                onChange={(event) => updateField("troubleshooting", event.target.value)} />
            </div>
          </fieldset>
          {submission?.type === "error" && (
            <div className="notice error" role="alert" ref={feedback}>
              {submission.messages.map((message) => <p key={message}>{message}</p>)}
            </div>
          )}
          {submission?.type === "saved" && <div className="notice success" role="status" ref={feedback}>Update submitted.</div>}
        </div>

        <footer className="widget-footer">
          <div className="widget-footer-actions">
            <button className="secondary" type="button" onClick={onClose} disabled={saving}>Close</button>
            <button className="primary" type="button" onClick={submit} disabled={disabled || !changed} aria-live="polite">
              {saving ? "Submitting…" : "Submit update"}
            </button>
          </div>
        </footer>
      </form>
    </main>
  );
}
