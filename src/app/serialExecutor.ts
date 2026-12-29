/** Führt Operationen streng nacheinander aus; eine gescheiterte hält die nächsten nicht auf. */
export class SerialExecutor {
  private tail: Promise<unknown> = Promise.resolve();

  run<T>(op: () => Promise<T>): Promise<T> {
    const result = this.tail.then(op);
    this.tail = result.catch(() => undefined);
    return result;
  }
}
