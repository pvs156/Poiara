/// <reference lib="webworker" />
import opencascade from "replicad-opencascadejs";
import { initCad } from "./build";
import { createServer, type CadRequest } from "./serve";

const serve = createServer();

self.onmessage = async (e: MessageEvent<CadRequest>) => {
  const { id } = e.data;
  try {
    await initCad(opencascade as never, "/replicad_single.wasm");
    const { result, transfer } = await serve(e.data);
    (self as unknown as Worker).postMessage({ id, ok: true, ...result }, transfer as Transferable[]);
  } catch (err) {
    (self as unknown as Worker).postMessage({ id, ok: false, error: err instanceof Error ? err.message : String(err) });
  }
};
