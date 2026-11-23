// A non-render request coordinator: late responses cannot reopen a screen after navigation.
export class RequestSequence {
  #current = 0;
  next() { return ++this.#current; }
  cancel() { this.#current++; }
  isCurrent(value: number) { return value === this.#current; }
}
