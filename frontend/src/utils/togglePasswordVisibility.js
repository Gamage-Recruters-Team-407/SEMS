export function togglePasswordVisibilityPreservingSelection(setVisible, event) {
  const input = event.currentTarget.closest(".auth-control")?.querySelector("input");
  const selectionStart = input?.selectionStart;
  const selectionEnd = input?.selectionEnd;

  setVisible((visible) => !visible);

  if (input && selectionStart !== null && selectionEnd !== null) {
    requestAnimationFrame(() => {
      if (input.isConnected) {
        input.setSelectionRange(selectionStart, selectionEnd);
      }
    });
  }
}
