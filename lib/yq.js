// defines a global `yq(args, files)` that runs mikefarah/yq compiled to WASI (yq.wasm next to this file,
// built by .github/workflows/build-yq-wasm.yaml) and resolves to its stdout, or rejects with its stderr.
//   args:  command line arguments, e.g. ['ea', '-M', '.a', '/data/x.yaml']
//   files: { '/data/x.yaml': string | Uint8Array, ... } mounted in an in-memory filesystem at /
// include with <script type="module" src="/lib/yq.js"></script> before any module script that uses it.
import { WASI, File, OpenFile, ConsoleStdout, PreopenDirectory, Directory } from 'https://cdn.jsdelivr.net/npm/@bjorn3/browser_wasi_shim@0.4.2/+esm';

const
module = fetch(new URL('yq.wasm', import.meta.url))
  .then(res => res.ok ? res.arrayBuffer() : Promise.reject(new Error(`yq.wasm: HTTP ${res.status}`)))
  .then(WebAssembly.compile),

// { 'a/b.yaml': data } -> Map { a: Directory { b.yaml: File } }
tree = files => {
  const root = new Map();
  for (const [path, data] of Object.entries(files)) {
    const parts = path.split('/').filter(Boolean), name = parts.pop();
    const dir = parts.reduce((d, p) => d.get(p) || d.set(p, new Map()).get(p), root);
    dir.set(name, new File(typeof data == 'string' ? new TextEncoder().encode(data) : data));
  }
  const wrap = map => new Map([...map].map(([k, v]) => [k, v instanceof Map ? new Directory(wrap(v)) : v]));
  return wrap(root);
},

output = (add, decoder = new TextDecoder()) => new ConsoleStdout(bytes => add(decoder.decode(bytes, { stream: true })));

// a Go wasip1 instance can only run once, so each call instantiates a fresh one from the compiled module
globalThis.yq = async (args, files = {}) => {
  let out = '', err = '';
  const wasi = new WASI(['yq', ...args], ['PWD=/'], [
    new OpenFile(new File([])),
    output(s => out += s),
    output(s => err += s),
    new PreopenDirectory('/', tree(files))
  ]);
  const code = wasi.start(await WebAssembly.instantiate(await module, { wasi_snapshot_preview1: wasi.wasiImport }));
  if (code) throw new Error(err || `yq exited with code ${code}`);
  return out;
};
