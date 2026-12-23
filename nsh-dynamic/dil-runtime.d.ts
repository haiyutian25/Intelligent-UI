export interface DilRuntime {
  renderProgram(blockId: string, program: string): unknown;
  setTheme(dark: boolean): void;
}

export function createDilRuntime(env: Record<string, unknown>, Sval: unknown): DilRuntime;
