import { useLayoutEffect, useRef } from "react";

export default function EmployeeDialog({ management = true, title, busy, onClose, children }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, [management]);

  if (!management) return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: "rgba(0,0,0,0.5)", backdropFilter: "blur(4px)" }}
      onClick={event => event.target === event.currentTarget && onClose()}>
      {children}
    </div>
  );

  return (
    <dialog className="wf-dialog" ref={ref} aria-label={title}
      onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}
      onClick={event => { if (!busy && event.target === event.currentTarget) onClose(); }}>
      {children}
    </dialog>
  );
}
