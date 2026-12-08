// Public assets only, with bounded streaming and byte ranges for music.
import fs from 'node:fs';
import path from 'node:path';
const MIME = { '.html':'text/html', '.js':'text/javascript', '.mjs':'text/javascript', '.css':'text/css', '.json':'application/json', '.png':'image/png', '.glb':'model/gltf-binary', '.ogg':'audio/ogg', '.mp3':'audio/mpeg', '.wav':'audio/wav' };
export function staticHandler(root) {
  const publicRoot = fs.realpathSync(root);
  return (req, res) => {
    if (!['GET','HEAD'].includes(req.method)) { res.writeHead(405, {Allow:'GET, HEAD'}); res.end(); return; }
    let route;
    try { route = decodeURIComponent(req.url.split('?')[0]); } catch { res.writeHead(400); res.end(); return; }
    if (route === '/') route = '/index.html';
    if (!/^\/(?:index\.html|balance\.js|tools\/seamtest\.html|(?:client|sim|art|audio)\/[^\\\0]+)$/.test(route) || route.split('/').some(s => s === '..' || s.startsWith('.'))) { res.writeHead(404); res.end(); return; }
    const file = path.resolve(publicRoot, '.' + route);
    fs.realpath(file, (err, real) => {
      if (err || !real.startsWith(publicRoot + path.sep) || !/^\/(?:index\.html|balance\.js|tools\/seamtest\.html|(?:client|sim|art|audio)\/)/.test('/' + path.relative(publicRoot, real).split(path.sep).join('/'))) { res.writeHead(404); res.end(); return; }
      fs.stat(real, (err, st) => {
        if (err || !st.isFile()) { res.writeHead(404); res.end(); return; }
        const ext = path.extname(real), media = ['.ogg','.mp3','.wav','.png','.glb'].includes(ext);
        const etag = `"${st.size.toString(16)}-${Math.trunc(st.mtimeMs).toString(16)}"`;
        const headers = {'Content-Type':MIME[ext] ?? 'application/octet-stream', 'X-Content-Type-Options':'nosniff', 'Cache-Control':media ? 'public, max-age=3600, must-revalidate':'no-cache', ETag:etag, 'Accept-Ranges':'bytes'};
        if (req.headers['if-none-match'] === etag && !req.headers.range) { res.writeHead(304,headers); res.end(); return; }
        let start = 0, end = st.size - 1, code = 200;
        if (req.headers.range && (!req.headers['if-range'] || req.headers['if-range'] === etag)) {
          const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
          if (m && (m[1] || m[2])) {
            start = m[1] ? Number(m[1]) : Math.max(0,st.size - Number(m[2]));
            end = m[1] && m[2] ? Math.min(end, Number(m[2])) : end;
          } else start = -1;
          if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start > end) { res.writeHead(416, {...headers, 'Content-Range':`bytes */${st.size}`}); res.end(); return; }
          code = 206; headers['Content-Range'] = `bytes ${start}-${end}/${st.size}`;
        }
        headers['Content-Length'] = Math.max(0,end-start+1);
        res.writeHead(code,headers);
        if (req.method === 'HEAD' || st.size === 0) { res.end(); return; }
        const stream = fs.createReadStream(real,{start,end});
        stream.on('error',() => res.destroy());
        res.on('close',() => stream.destroy());
        stream.pipe(res);
      });
    });
  };
}
