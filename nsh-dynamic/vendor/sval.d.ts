declare class Sval {
  constructor(options?: { ecmaVer?: number | "latest"; sandBox?: boolean; sourceType?: string });
  import(nameOrMap: string | Record<string, unknown>, value?: unknown): void;
  parse(code: string): unknown;
  run(codeOrAst: string | unknown): void;
  exports: Record<string, unknown>;
}
export default Sval;
