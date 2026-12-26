/**
 * Which toasts a person closed, by id. Apart from the toast service, so that
 * a toast the queue pushed out does not count as closed.
 *
 * @module services/toastClosed
 */

const closed = new Set<string>();

/** Called by the toast's close button. */
export function noteClosedByPerson(id: string): void {
  closed.add(id);
}

export function closedByPerson(id: string): boolean {
  return closed.has(id);
}

/** For an id that is about to be shown again. */
export function forgetClosed(id: string): void {
  closed.delete(id);
}
