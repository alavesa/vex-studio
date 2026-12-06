export type Severity = 'error' | 'warning' | 'info';

export interface Diagnostic {
  severity: Severity;
  message: string;
  blockId?: string;
  blockType?: string;
  /** Short block label for display in the problems list. */
  blockLabel?: string;
}

export class DiagnosticSink {
  readonly items: Diagnostic[] = [];
  report(d: Diagnostic): void {
    // De-duplicate identical messages on the same block.
    if (this.items.some((x) => x.blockId === d.blockId && x.message === d.message)) return;
    this.items.push(d);
  }
  get errors(): Diagnostic[] {
    return this.items.filter((d) => d.severity === 'error');
  }
  get warnings(): Diagnostic[] {
    return this.items.filter((d) => d.severity === 'warning');
  }
  get hasErrors(): boolean {
    return this.items.some((d) => d.severity === 'error');
  }
}
