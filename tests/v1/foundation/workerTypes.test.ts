/**
 * The Worker's type check (`npx tsc -p worker/tsconfig.json`) compiles src/model, and src/model/store.ts may import
 * the browser stores (stream B reaches history through src/stores/history.ts). So every file under src/stores has to
 * type-check without the DOM types. This is a type check only: the Worker bundle never contains these files
 * (tests/worker/bundle.test.ts).
 */
import { describe, it, expect } from "vitest";
import path from "node:path";
import ts from "typescript";

const ROOT = path.resolve(__dirname, "../../..");

function workerDiagnostics(file: string): string[] {
  const config = path.join(ROOT, "worker/tsconfig.json");
  const parsed = ts.getParsedCommandLineOfConfigFile(config, {}, { ...ts.sys, onUnRecoverableConfigFileDiagnostic: (d) => { throw new Error(ts.flattenDiagnosticMessageText(d.messageText, "\n")); } });
  if (!parsed) throw new Error("worker/tsconfig.json did not parse");
  const program = ts.createProgram({ rootNames: [path.join(ROOT, file)], options: parsed.options });
  return ts.getPreEmitDiagnostics(program).map((d) => {
    const where = d.file ? `${path.relative(ROOT, d.file.fileName)}(${d.file.getLineAndCharacterOfPosition(d.start ?? 0).line + 1})` : "";
    return `${where} ${ts.flattenDiagnosticMessageText(d.messageText, "\n")}`;
  });
}

describe("the Worker's type check and the browser stores", () => {
  it("the Worker settings have no DOM types (or this test proves nothing)", () => {
    const config = ts.readConfigFile(path.join(ROOT, "worker/tsconfig.json"), ts.sys.readFile).config as { compilerOptions: { lib: string[] }; include: string[] };
    expect(config.compilerOptions.lib.map((l) => l.toLowerCase())).not.toContain("dom");
    expect(config.include).toContain("../src/model/**/*.ts");
  });
  it("a file like src/model/store.ts that imports the four browser stores type-checks under the Worker settings", () => {
    expect(workerDiagnostics("tests/v1/_kit/workerProbe.ts")).toEqual([]);
  }, 120_000);
});
