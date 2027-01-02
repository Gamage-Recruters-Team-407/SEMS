import { useEffect, useRef, useState } from "react";

export function DeleteDialog({ title, children, onClose, onConfirm }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function remove() {
    setBusy(true);
    setError("");
    try {
      await onConfirm();
      onClose();
    } catch (err) {
      setError(err.response?.data?.message || "Deletion failed. Please try again.");
      setBusy(false);
    }
  }
  return (
    <ManagementDialog title={title} busy={busy} onClose={onClose}>
      <p className="break-words text-sm text-gray-700">{children} This cannot be undone.</p>
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
      <div className="am-actions">
        <button disabled={busy} onClick={onClose}>Cancel</button>
        <button disabled={busy} className="bg-red-700 text-white" onClick={remove}>
          {busy ? "Deleting…" : "Delete"}
        </button>
      </div>
    </ManagementDialog>
  );
}

export default function ManagementDialog({ title, busy, onClose, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog ref={ref} aria-label={title} className="am-dialog"
      onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
      <h2 className="text-lg font-semibold mb-4">{title}</h2>
      {children}
    </dialog>
  );
}
