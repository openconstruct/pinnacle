// client/net/adapter.js — the ONE seam the client builds against (guide §3.1).
// Swap MockSim → real LocalSim → RemoteSim by changing ONE import line in main.js.
// All three implement: command(cmd), onSnapshot(cb), onEvent(cb), localId, save().

export { createLocalAdapter } from "./localadapter.js";
export { createMockAdapter } from "./mocksim.js";
export { createRemoteAdapter } from "./remoteadapter.js";

// Default for solo slice: the REAL in-browser sim (guide §3.1 amendment).
// Pass ?mock=1 in the URL for the MockSim dev stand-in.
export async function createAdapter(spec, saveState = null) {
  if (spec?.remote) {
    const { createRemoteAdapter } = await import("./remoteadapter.js");
    return createRemoteAdapter({ ...spec, ...spec.remote });
  }
  const params = new URLSearchParams(location.search);
  if (params.get("mock") === "1") {
    const { createMockAdapter } = await import("./mocksim.js");
    return createMockAdapter(spec, saveState);
  }
  const { createLocalAdapter } = await import("./localadapter.js");
  return createLocalAdapter(spec, saveState);
}

export default createAdapter;
