"""Public front door for the hosted farm.

Sits in front of MuJoCo Studio's web viewer (which listens on loopback only) and
  * gzips the big scene download once per 64 MiB chunk and lets browsers cache it,
  * refuses model uploads (/drop), so visitors can't swap the farm for everyone,
  * passes everything else (page, /ui and /state websockets) straight through.
"""
import asyncio
import gzip
import os
import urllib.parse

import aiohttp
from yarl import URL
from aiohttp import web

UP = os.environ.get("STUDIO_UPSTREAM", "http://127.0.0.1:8001")
HOP = {"connection", "keep-alive", "transfer-encoding", "upgrade", "content-length", "content-encoding", "host"}
_gz_cache: dict[str, bytes] = {}
_gz_locks: dict[str, asyncio.Lock] = {}


_ready = False


async def _upstream_ready() -> bool:
  global _ready
  if _ready:
    return True
  try:
    async with aiohttp.ClientSession() as s, s.get(UP + "/model?total_bytes", timeout=aiohttp.ClientTimeout(total=5)) as r:
      _ready = r.status == 200
      return _ready
  except Exception:
    return False


async def handle_ws(request: web.Request) -> web.StreamResponse:
  if request.path == "/drop":
    return web.Response(status=403, text="uploads are off on the public farm\n")
  ws = web.WebSocketResponse(max_msg_size=0, compress=False)
  await ws.prepare(request)
  url = UP.replace("http", "ws", 1) + _upstream_path(request)
  async with aiohttp.ClientSession() as s:
    async with s.ws_connect(URL(url, encoded=True), max_msg_size=0, compress=0) as up:
      async def pump(src, dst):
        async for msg in src:
          if msg.type == aiohttp.WSMsgType.TEXT:
            await dst.send_str(msg.data)
          elif msg.type == aiohttp.WSMsgType.BINARY:
            await dst.send_bytes(msg.data)
          else:
            break
        await dst.close(code=src.close_code or 1000)
      await asyncio.gather(pump(ws, up), pump(up, ws), return_exceptions=True)
  return ws


def _upstream_path(request: web.Request) -> str:
  """Studio's server matches file names literally, so send `[` not `%5B` (browsers and proxies differ)."""
  raw = request.raw_path
  path, sep, query = raw.partition("?")
  return urllib.parse.unquote(path).replace(" ", "%20") + sep + query


def _is_phone(ua: str) -> bool:
  return "iPhone" in ua or ("Android" in ua and "Mobile" in ua)


WAKING = """<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="3">
<title>RoboFarm One is waking up</title>
<style>html,body{height:100%;margin:0;background:#0d1512;color:#e8efe9;font:16px/1.5 system-ui,sans-serif}
main{height:100%;display:grid;place-content:center;text-align:center;padding:24px}
p{opacity:.7;margin:.4em 0 0}</style></head>
<body><main><h1 style="font-weight:600;margin:0">The farm is waking up</h1>
<p>Starting the robots. This takes about a minute the first time.</p></main></body></html>"""


async def handle_http(request: web.Request) -> web.StreamResponse:
  if request.headers.get("Upgrade", "").lower() == "websocket":
    return await handle_ws(request)
  phone_url = os.environ.get("PHONE_URL")
  if phone_url and request.path == "/" and _is_phone(request.headers.get("User-Agent", "")):
    raise web.HTTPFound(phone_url)        # phones get the lighter farm
  ready = await _upstream_ready()
  if request.path == "/healthz":
    return web.Response(text="ok" if ready else "starting", status=200 if ready else 503)
  if not ready:
    if request.path in ("/", "/index.html"):
      return web.Response(text=WAKING, content_type="text/html", headers={"Cache-Control": "no-store"})
    return web.Response(status=503, text="starting\n")
  q = request.query
  chunk = request.path == "/model" and "offset_bytes" in q and "size_bytes" in q
  if chunk and "gzip" in request.headers.get("Accept-Encoding", ""):
    key = request.query_string
    lock = _gz_locks.setdefault(key, asyncio.Lock())
    async with lock:
      body = _gz_cache.get(key)
      hdrs = None
      if body is None:
        async with aiohttp.ClientSession(auto_decompress=False) as s, s.get(URL(UP + _upstream_path(request), encoded=True)) as r:
          raw = await r.read()
          if r.status != 200:
            return web.Response(status=r.status, body=raw)
        body = await asyncio.to_thread(gzip.compress, raw, 3)
        if "crc32" in q:            # content-addressed: never changes
          _gz_cache[key] = body
    resp = web.Response(body=body, content_type="application/octet-stream")
    resp.headers["Content-Encoding"] = "gzip"
    resp.headers["Cross-Origin-Opener-Policy"] = "same-origin"
    resp.headers["Cross-Origin-Embedder-Policy"] = "require-corp"
    resp.headers["Cross-Origin-Resource-Policy"] = "cross-origin"
    resp.headers["Access-Control-Allow-Origin"] = "*"
    resp.headers["Cache-Control"] = "public, max-age=31536000, immutable" if "crc32" in q else "no-store"
    return resp
  async with aiohttp.ClientSession(auto_decompress=False) as s:
    async with s.request(request.method, URL(UP + _upstream_path(request), encoded=True), data=await request.read() if request.can_read_body else None) as r:
      raw = await r.read()
      resp = web.Response(status=r.status, body=raw)
      for k, v in r.headers.items():
        if k.lower() not in HOP:
          resp.headers.add(k, v)
      if r.headers.get("Content-Encoding"):
        resp.headers["Content-Encoding"] = r.headers["Content-Encoding"]
      return resp


def make_app() -> web.Application:
  app = web.Application(client_max_size=1 << 20)
  app.router.add_route("*", "/{tail:.*}", handle_http)
  return app


if __name__ == "__main__":
  web.run_app(make_app(), host="0.0.0.0", port=int(os.environ.get("PORT", "8000")))
