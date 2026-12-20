import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Activity,
  ArrowUpRight,
  Boxes,
  ChevronDown,
  Database,
  Download,
  Layers3,
  Plus,
  Search,
  Sparkles,
  Upload,
  Zap,
} from "lucide-react";
import "./styles.css";

const api = "";

function App() {
  const [dashboard, setDashboard] = useState({
    datasets: [],
    experiments: [],
    modelCount: 0,
    completedExperiments: 0,
  });
  const [selected, setSelected] = useState(null);
  const [tab, setTab] = useState("overview");
  const [modal, setModal] = useState(null);
  const modalForm = useRef(null);
  const modalOpener = useRef(null);
  const [toast, setToast] = useState("");
  const [busy, setBusy] = useState(false);

  async function refresh() {
    const response = await fetch(`${api}/api/dashboard`);
    if (response.ok) setDashboard(await response.json());
  }

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 3000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 3000);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (modal) {
      modalForm.current?.elements.namedItem("name")?.focus();
    } else {
      const opener = modalOpener.current;
      modalOpener.current = null;
      if (opener?.isConnected) opener.focus();
    }
  }, [modal]);

  function openFormModal(nextModal, opener) {
    modalOpener.current = opener;
    setModal(nextModal);
  }

  function closeOnEscape(event) {
    if (event.key === "Escape" && !event.defaultPrevented && !event.isComposing) {
      event.preventDefault();
      setModal(null);
    }
  }

  const activeExperiment = useMemo(
    () => dashboard.experiments.find((item) => item.id === selected) || dashboard.experiments[0],
    [dashboard.experiments, selected]
  );

  async function openExperiment(id) {
    setSelected(id);
    setTab("overview");
    const response = await fetch(`${api}/api/experiments/${id}`);
    if (response.ok) await response.json();
  }

  async function uploadDataset(event) {
    event.preventEvent?.();
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    const response = await fetch(`${api}/api/datasets`, {
      method: "POST",
      body: data,
    });
    setBusy(false);
    if (!response.ok) {
      setToast(await response.text());
      return;
    }
    await refresh();
    setModal(null);
    form.reset();
    setToast("Dataset uploaded successfully");
  }

  async function launchExperiment(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    const response = await fetch(`${api}/api/experiments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: form.get("name"),
        dataset_id: Number(form.get("dataset_id")),
        target_column: form.get("target_column"),
        task_type: form.get("task_type"),
        test_size: Number(form.get("test_size")),
      }),
    });
    setBusy(false);
    if (!response.ok) {
      setToast(await response.text());
      return;
    }
    await refresh();
    setModal(null);
    setToast("Training started");
  }

  return (
    <div className="app-shell">
      <aside className="sidebar" inert={Boolean(modal)}>
        <div className="brand">
          <div className="brand-mark"><Sparkles size={18} /></div>
          <span>Model Factory</span>
        </div>

        <nav>
          <button className="nav-item active"><Boxes size={18} /><span>Workspace</span></button>
          <button className="nav-item" onClick={(event) => openFormModal("dataset", event.currentTarget)}><Database size={18} /><span>Datasets</span><b>{dashboard.datasets.length}</b></button>
          <button className="nav-item" onClick={() => setTab("runs")}><Activity size={18} /><span>Experiments</span></button>
          <button className="nav-item"><Layers3 size={18} /><span>Models</span></button>
        </nav>

        <div className="sidebar-bottom">
          <div className="usage-card">
            <div className="usage-head"><span>Compute</span><strong>Local</strong></div>
            <div className="usage-track"><div /></div>
            <small>{dashboard.modelCount} trained models</small>
          </div>
          <div className="profile">
            <div className="avatar">AM</div>
            <div><strong>Personal workspace</strong><small>Local instance</small></div>
          </div>
        </div>
      </aside>

      <main inert={Boolean(modal)}>
        <header className="topbar">
          <div>
            <div className="breadcrumb">Workspace <span>/</span> Overview</div>
            <h1>Good morning</h1>
          </div>
          <div className="header-actions">
            <button className="icon-button" aria-label="Search"><Search size={18} /></button>
            <button className="primary" onClick={(event) => openFormModal("experiment", event.currentTarget)}><Plus size={17} /> New experiment</button>
          </div>
        </header>

        <div className="content">
          <section className="stats-grid">
            <StatCard label="Datasets" value={dashboard.datasets.length} icon={<Database />} tone="blue" />
            <StatCard label="Experiments" value={dashboard.experiments.length} icon={<Activity />} tone="violet" />
            <StatCard label="Models trained" value={dashboard.modelCount} icon={<Boxes />} tone="emerald" />
            <StatCard label="Completed" value={dashboard.completedExperiments} icon={<Zap />} tone="amber" />
          </section>

          <section className="panel hero-panel">
            <div className="hero-copy">
              <div className="eyebrow"><span /> AUTO MODEL FACTORY</div>
              <h2>Turn data into <em>production-ready</em> models.</h2>
              <p>Configure an experiment, train a benchmark suite, and export the best performing model.</p>
              <div className="hero-actions">
                <button className="primary" onClick={(event) => openFormModal("dataset", event.currentTarget)}><Upload size={17} /> Upload dataset</button>
                <button className="secondary" onClick={(event) => openFormModal("experiment", event.currentTarget)}>Launch experiment <ArrowUpRight size={16} /></button>
              </div>
            </div>
            <div className="visual">
              <div className="orb orb-one" />
              <div className="orb orb-two" />
              <div className="pipeline-card">
                <div className="pipeline-head"><span>Training pipeline</span><b>Live</b></div>
                {[["Data", "CSV"], ["Prep", "Auto"], ["Train", "3 models"]].map(([title, detail], index) => (
                  <div className="pipeline-row" key={title}>
                    <div className={`pipeline-icon step-${index}`}>{index + 1}</div>
                    <div><strong>{title}</strong><small>{detail}</small></div>
                    {index < 2 && <ChevronDown size={15} />}
                  </div>
                ))}
              </div>
            </div>
          </section>

          <section className="lower-grid">
            <div className="panel experiments-panel">
              <div className="panel-head">
                <div><h3>Recent experiments</h3><p>Latest training runs</p></div>
                <button className="text-button" onClick={() => setTab("runs")}>View all <ArrowUpRight size={14} /></button>
              </div>
              <ExperimentTable experiments={dashboard.experiments} onSelect={openExperiment} />
            </div>

            <div className="panel dataset-panel">
              <div className="panel-head">
                <div><h3>Datasets</h3><p>Your uploaded data</p></div>
                <button className="icon-button small" onClick={(event) => openFormModal("dataset", event.currentTarget)}><Plus size={16} /></button>
              </div>
              <DatasetList datasets={dashboard.datasets} />
            </div>
          </section>
        </div>
      </main>

      {modal === "dataset" && (
        <div className="modal-backdrop" role="dialog" onKeyDown={closeOnEscape} aria-labelledby="upload-dataset-title" onMouseDown={(event) => event.target === event.currentTarget && setModal(null)}>
          <form ref={modalForm} className="modal" onSubmit={uploadDataset}>
            <div className="modal-head"><div><span>DATA SOURCE</span><h2 id="upload-dataset-title">Upload a dataset</h2></div><button type="button" aria-label="Close upload dialog" onClick={() => setModal(null)}>×</button></div>
            <label>Dataset name<input name="name" placeholder="Customer churn" /></label>
            <label>CSV file<input name="file" type="file" accept=".csv" required /></label>
            <button className="primary wide" disabled={busy}>{busy ? "Uploading..." : "Upload dataset"}</button>
          </form>
        </div>
      )}

      {modal === "experiment" && (
        <div className="modal-backdrop" role="dialog" onKeyDown={closeOnEscape} aria-labelledby="create-experiment-title" onMouseDown={(event) => event.target === event.currentTarget && setModal(null)}>
          <form ref={modalForm} className="modal" onSubmit={launchExperiment}>
            <div className="modal-head"><div><span>NEW TRAINING RUN</span><h2 id="create-experiment-title">Create experiment</h2></div><button type="button" aria-label="Close experiment dialog" onClick={() => setModal(null)}>×</button></div>
            <label>Experiment name<input name="name" placeholder="Churn benchmark" required /></label>
            <label>Dataset<select name="dataset_id" required><option value="">Select dataset</option>{dashboard.datasets.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
            <label>Target column<input name="target_column" placeholder="Exact CSV column name" required /></label>
            <div className="field-row">
              <label>Task<select name="task_type"><option value="classification">Classification</option><option value="regression">Regression</option></select></label>
              <label>Test size<select name="test_size"><option value="0.2">20%</option><option value="0.25">25%</option><option value="0.3">30%</option></select></label>
            </div>
            <button className="primary wide" disabled={busy || !dashboard.datasets.length}>{busy ? "Starting..." : "Start training"}</button>
          </form>
        </div>
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

function StatCard({ label, value, icon, tone }) {
  return (
    <div className="stat-card">
      <div className={`stat-icon ${tone}`}>{icon}</div>
      <div><strong>{value}</strong><span>{label}</span></div>
    </div>
  );
}

function ExperimentTable({ experiments, onSelect }) {
  if (!experiments.length) {
    return <div className="empty-state"><Activity size={24} /><strong>No experiments yet</strong><span>Launch your first training run.</span></div>;
  }
  return (
    <div className="experiment-table">
      <div className="table-head"><span>Experiment</span><span>Status</span><span>Progress</span><span /></div>
      {experiments.slice(0, 5).map((experiment) => (
        <button className="table-row" key={experiment.id} onClick={() => onSelect(experiment.id)}>
          <div className="experiment-name"><div className="experiment-icon"><Zap size={15} /></div><div><strong>{experiment.name}</strong><small>{experiment.task_type}</small></div></div>
          <StatusBadge status={experiment.status} />
          <div className="progress"><div><i style={{ width: `${experiment.progress}%` }} /></div><span>{experiment.progress}%</span></div>
          <ArrowUpRight size={15} />
        </button>
      ))}
    </div>
  );
}

function StatusBadge({ status }) {
  return <span className={`status ${status}`}><i />{status}</span>;
}

function DatasetList({ datasets }) {
  if (!datasets.length) {
    return <div className="empty-state compact"><Database size={22} /><strong>No datasets</strong><span>Upload a CSV to begin.</span></div>;
  }
  return (
    <div className="dataset-list">
      {datasets.slice(0, 5).map((dataset) => (
        <button key={dataset.id}>
          <div className="file-icon">CSV</div>
          <div><strong>{dataset.name}</strong><small>{dataset.rows.toLocaleString()} rows · {dataset.columns} columns</small></div>
          <ArrowUpRight size={14} />
        </button>
      ))}
    </div>
  );
}

createRoot(document.getElementById("root")).render(<App />);
