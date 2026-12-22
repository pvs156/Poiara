/** Saves a file from the page. */
export function downloadBlob(data: BlobPart, name: string, type = "application/octet-stream") {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** A stored time, as people read it. */
export function when(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "an unknown time" : d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
