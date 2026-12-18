/** Where to send the user after one or more documents have been read. */
export function uploadDestination(businessId: string, mode: "document" | "invoice", documentIds: readonly string[]): string {
  if (documentIds.length === 1) {
    const id = documentIds[0];
    return mode === "invoice"
      ? `/app/b/${businessId}/invoices/new?from=${id}`
      : `/app/b/${businessId}/documents/${id}`;
  }
  return `/app/b/${businessId}/documents?status=needs_review`;
}

export function uploadStatusLabel(step: "preparing" | "uploading" | "reading", index: number, total: number): string {
  const count = total > 1 ? ` (${index} of ${total})` : "";
  if (step === "preparing") return `Preparing photo…${count}`;
  if (step === "uploading") return `Uploading…${count}`;
  return total > 1 ? `Reading the document…${count}` : "Reading the document… this takes a few seconds";
}

/** Keeps a batch useful when a later file is rejected. */
export function withEarlierSaved(message: string, saved: number): string {
  if (saved <= 0) return message;
  const earlier = saved === 1 ? "The earlier file was saved." : "The earlier files were saved.";
  return `${message} ${earlier}`;
}
