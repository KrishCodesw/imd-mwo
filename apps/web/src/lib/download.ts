/**
 * Browser file download helper.
 *
 * Kept separate from the API clients so tests can assert that a download was
 * requested without touching the DOM: the export functions return the filename
 * they saved.
 */

/** Saves a Blob under `filename` using a temporary object URL. */
export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  // Revoking synchronously can cancel the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
