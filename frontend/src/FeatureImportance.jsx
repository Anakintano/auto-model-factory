import React from "react";
import "./feature-importance.css";

const percent = new Intl.NumberFormat(undefined, { style: "percent", maximumFractionDigits: 2 });

function readImportance(serialized) {
  if (typeof serialized !== "string") return [];
  try {
    const values = JSON.parse(serialized);
    if (!Array.isArray(values)) return [];
    return values.filter((value) => value && typeof value.name === "string" && value.name.trim() &&
      Number.isFinite(value.importance) && value.importance >= 0 && value.importance <= 1).slice(0, 12);
  } catch {
    return [];
  }
}

export default function FeatureImportance({ modelName, serialized }) {
  const rows = readImportance(serialized);
  if (!rows.length) return null;

  return (
    <details className="feature-importance">
      <summary>Feature importance for {modelName}</summary>
      <p>These values are relative within this model and do not show causation. Categories can appear as separate encoded features.</p>
      <table>
        <thead><tr><th scope="col">Encoded feature</th><th scope="col">Importance</th></tr></thead>
        <tbody>{rows.map(({ name, importance }, index) => (
          <tr key={`${index}-${name}`}>
            <th scope="row">{name}</th>
            <td>
              <meter min={0} max={1} value={importance} aria-hidden="true" />
              {importance > 0 && importance < 0.0001 ? `<${percent.format(0.0001)}` : percent.format(importance)}
            </td>
          </tr>
        ))}</tbody>
      </table>
    </details>
  );
}
