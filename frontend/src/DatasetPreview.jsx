import React, { useEffect, useRef, useState } from "react";
import "./dataset-preview.css";

const count = (n) => Number.isSafeInteger(n) && n >= 0 ? n.toLocaleString() : "Unavailable";

export default function DatasetPreview({ id, onClose, onRename }) {
  const dialog = useRef(null);
  const [dataset, setDataset] = useState(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [draftName, setDraftName] = useState(null);
  const [savingName, setSavingName] = useState(false);
  const [renameError, setRenameError] = useState("");
  const [renameNotice, setRenameNotice] = useState("");
  const nameRequest = useRef(false);

  useEffect(() => {
    if (!dialog.current.open) dialog.current.showModal();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        if (!Number.isSafeInteger(id) || id <= 0) throw new Error();
        const response = await fetch(`/api/datasets/${id}`, { signal: controller.signal });
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (data?.id !== id) throw new Error();
        if (!controller.signal.aborted) setDataset(data);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }
    load();
    return () => controller.abort();
  }, [id, attempt]);

  const candidateName = draftName?.trim();
  const canSaveName = Boolean(candidateName && candidateName !== dataset?.name);

  async function saveDatasetName(event) {
    event.preventDefault();
    if (!canSaveName || nameRequest.current) return;

    nameRequest.current = true;
    setSavingName(true);
    setRenameError("");
    setRenameNotice("");
    try {
      const response = await fetch(`/api/datasets/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: candidateName }),
      });
      if (response.status === 405 || response.status === 501) {
        setRenameError("This server version cannot rename datasets.");
        return;
      }
      if (response.status === 404) {
        setRenameError("This dataset is no longer available to rename.");
        return;
      }
      if (!response.ok) throw new Error();
      const renamed = await response.json();
      if (renamed?.id !== id || typeof renamed.name !== "string" || !renamed.name.trim()) throw new Error();

      setDataset((current) => ({ ...current, name: renamed.name }));
      onRename(id, renamed.name);
      setDraftName(null);
      setRenameNotice("Dataset name updated.");
    } catch {
      setRenameError("Could not confirm the new name. Check your connection or try again.");
    } finally {
      nameRequest.current = false;
      setSavingName(false);
    }
  }

  return (
    <dialog ref={dialog} className="dataset-preview" aria-labelledby="dataset-preview-title" onClose={onClose}>
      <header className="modal-head">
        <div><span>DATASET PROFILE</span><h2 id="dataset-preview-title">{dataset?.name || "Dataset details"}</h2></div>
        <button type="button" aria-label="Close dataset details" onClick={() => dialog.current.close()}>×</button>
      </header>
      {!dataset && !failed && <p role="status">Loading the dataset profile…</p>}
      {failed && (
        <div role="alert">
          Could not load the dataset profile.{" "}
          <button type="button" className="text-button" onClick={() => {
            setFailed(false);
            setAttempt((previous) => previous + 1);
          }}>Retry</button>
        </div>
      )}
      {dataset && <>
        <p>{count(dataset.rows)} rows · {count(dataset.columns)} columns</p>
        {draftName === null ? (
          <button type="button" className="secondary" onClick={() => {
            setDraftName(dataset.name);
            setRenameNotice("");
          }}>Rename dataset</button>
        ) : (
          <form className="dataset-rename" onSubmit={saveDatasetName}>
            <label>Dataset name
              <input autoFocus required value={draftName} disabled={savingName} onChange={(event) => {
                setDraftName(event.currentTarget.value);
                setRenameError("");
              }} />
            </label>
            <button type="submit" className="primary" disabled={!canSaveName || savingName}>{savingName ? "Saving…" : "Save name"}</button>
            <button type="button" className="secondary" disabled={savingName} onClick={() => {
              setDraftName(null);
              setRenameError("");
            }}>Cancel rename</button>
          </form>
        )}
        {savingName && <p role="status">Saving the dataset name…</p>}
        {renameError && <p role="alert">{renameError}</p>}
        {renameNotice && <p role="status">{renameNotice}</p>}
        {Array.isArray(dataset.profile) && dataset.profile.length ? (
          <div className="dataset-preview-table" tabIndex={0} role="region" aria-label="Column summary">
            <table>
              <thead>
                <tr>
                  <th scope="col">Column</th><th scope="col">Kind</th><th scope="col">Data type</th>
                  <th scope="col">Missing</th><th scope="col">Distinct (non-missing)</th>
                </tr>
              </thead>
              <tbody>
                {dataset.profile.map((column) => (
                  <tr key={column.name}>
                    <th scope="row">{column.name}</th>
                    <td>{column.kind || "Unavailable"}</td><td>{column.dtype || "Unavailable"}</td>
                    <td>{count(column.missing)}</td><td>{count(column.unique)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p>No column details were recorded.</p>}
      </>}
    </dialog>
  );
}
