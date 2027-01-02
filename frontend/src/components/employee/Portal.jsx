import "./Portal.css";

export function Stats({ items }) {
  return <dl className="ep-stats">
    {items.map(([Icon, label, value]) => (
      <div key={label} className="ep-panel">
        <dt><Icon size={18} />{label}</dt>
        <dd>{value}</dd>
      </div>
    ))}
  </dl>;
}

export function Badge({ status }) {
  return <span className="ep-badge" data-status={status}>{status || "Not marked"}</span>;
}

export function Empty({ icon: Icon, children }) {
  return <div className="ep-empty"><Icon size={28} />{children}</div>;
}
