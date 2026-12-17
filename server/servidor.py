#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Nova IA — servidor local
========================
Sirve la aplicación y expone una API para leer/escribir archivos del proyecto
en tu propio computador. Sin dependencias: solo la biblioteca estándar de Python.

Uso:
    python servidor.py                 # http://127.0.0.1:8000
    python servidor.py --port 9000     # otro puerto
    python servidor.py --lan           # accesible desde el móvil (misma Wi-Fi)
    python servidor.py --no-browser    # no abrir el navegador automáticamente

El espacio de trabajo (donde se guardan los archivos que pides a la IA) es la
carpeta "sitios/" junto a esta aplicación. Cambia con --dir RUTA.
"""

import argparse
import base64
import io
import json
import mimetypes
import os
import socket
import sys
import threading
import time
import webbrowser
import zipfile
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlparse, parse_qs, unquote

APP_ROOT = Path(__file__).resolve().parent.parent
VERSION = "1.0"

# La consola de Windows puede ser cp1252: forzamos UTF-8 para poder imprimir
# caracteres especiales (cajas, emojis) sin que la aplicación se caiga.
if hasattr(sys.stdout, "reconfigure"):
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

TEXT_EXT = {
    ".html", ".htm", ".css", ".js", ".mjs", ".cjs", ".json", ".md", ".txt", ".svg",
    ".xml", ".csv", ".webmanifest", ".map", ".ts", ".tsx", ".jsx", ".vue", ".svelte",
    ".astro", ".scss", ".sass", ".less", ".php", ".py", ".rb", ".sh", ".bat", ".yml",
    ".yaml", ".toml", ".ini", ".env", ".gitignore", ".htaccess",
}
SKIP_DIRS = {"node_modules", ".git", "__pycache__", ".venv", "venv", ".idea", ".vscode"}

mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("text/javascript", ".mjs")
mimetypes.add_type("text/css", ".css")
mimetypes.add_type("image/svg+xml", ".svg")
mimetypes.add_type("application/manifest+json", ".webmanifest")
mimetypes.add_type("application/wasm", ".wasm")


# ---------------------------------------------------------------- utilidades
def workspace() -> Path:
    global WORKSPACE
    WORKSPACE.mkdir(parents=True, exist_ok=True)
    return WORKSPACE


def safe_path(rel: str) -> Path:
    """Devuelve la ruta dentro del espacio de trabajo; lanza ValueError si sale."""
    rel = unquote(rel or "").replace("\\", "/").strip("/")
    if not rel:
        raise ValueError("ruta vacía")
    parts = [p for p in rel.split("/") if p not in ("", ".")]
    if any(p == ".." for p in parts):
        raise ValueError("ruta no permitida")
    target = workspace().joinpath(*parts)
    root = workspace().resolve()
    try:
        target.resolve().relative_to(root)
    except Exception:
        raise ValueError("ruta fuera del espacio de trabajo")
    return target


def is_text_file(path: Path) -> bool:
    return path.suffix.lower() in TEXT_EXT or path.name in (".gitignore", "Makefile")


def iter_files(base: Path, prefix: str = ""):
    try:
        entries = sorted(base.iterdir(), key=lambda p: (p.is_file(), p.name.lower()))
    except PermissionError:
        return
    for entry in entries:
        if entry.name.startswith("."):
            continue
        if entry.is_dir():
            if entry.name in SKIP_DIRS:
                continue
            yield from iter_files(entry, prefix + entry.name + "/")
        elif entry.is_file():
            yield entry, prefix + entry.name


def local_ip() -> str:
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"


# ---------------------------------------------------------------- handler
class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "NovaIA/" + VERSION

    # ---- utilidades de respuesta ----
    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")

    def send_json(self, obj, status=200):
        data = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self._cors()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def send_bytes(self, data: bytes, ctype: str, status=200, filename=None):
        self.send_response(status)
        self._cors()
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        if filename:
            self.send_header("Content-Disposition", "attachment; filename=\"" + filename + "\"")
        self.end_headers()
        self.wfile.write(data)

    def send_error_msg(self, msg, status=400):
        self.send_json({"ok": False, "error": msg}, status)

    def read_body(self):
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0:
            return b""
        if length > 200 * 1024 * 1024:
            raise ValueError("archivo demasiado grande")
        return self.rfile.read(length)

    def log_message(self, fmt, *args):
        primero = str(args[0]) if args else ""
        if "/api/" in primero:
            return  # silencio para la API
        try:
            sys.stdout.write("[web] " + (fmt % args) + "\n")
        except Exception:
            pass  # un error de formato no debe tumbar la petición

    # ---- CORS ----
    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.send_header("Content-Length", "0")
        self.end_headers()

    # ---- GET ----
    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path
        qs = parse_qs(parsed.query)

        try:
            if path == "/api/ping":
                files = sum(1 for _ in iter_files(workspace()))
                return self.send_json({
                    "ok": True, "app": "nova-ia", "version": VERSION,
                    "workspace": workspace().name + "/", "fileCount": files,
                })

            if path == "/api/tree":
                out = []
                for f, rel in iter_files(workspace()):
                    try:
                        st = f.stat()
                    except OSError:
                        continue
                    out.append({"path": rel, "size": st.st_size, "mtime": int(st.st_mtime)})
                return self.send_json({"files": out, "workspace": workspace().name + "/"})

            if path == "/api/file":
                rel = (qs.get("path") or [""])[0]
                target = safe_path(rel)
                if not target.exists() or not target.is_file():
                    return self.send_error_msg("archivo no encontrado", 404)
                raw = target.read_bytes()
                if is_text_file(target):
                    try:
                        text = raw.decode("utf-8")
                    except UnicodeDecodeError:
                        text = raw.decode("utf-8", errors="replace")
                    return self.send_json({"path": rel, "content": text, "size": len(raw),
                                           "mtime": int(target.stat().st_mtime)})
                return self.send_json({
                    "path": rel, "encoding": "base64",
                    "content": base64.b64encode(raw).decode("ascii"),
                    "mime": mimetypes.guess_type(target.name)[0] or "application/octet-stream",
                    "size": len(raw), "mtime": int(target.stat().st_mtime),
                })

            if path == "/api/zip":
                buf = io.BytesIO()
                count = 0
                with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
                    for f, rel in iter_files(workspace()):
                        try:
                            zf.write(f, rel)
                            count += 1
                        except OSError:
                            continue
                if count == 0:
                    return self.send_error_msg("no hay archivos para comprimir", 404)
                name = workspace().name + ".zip"
                return self.send_bytes(buf.getvalue(), "application/zip", filename=name)

            # ---- estáticos ----
            return self.serve_static(path)
        except ValueError as e:
            return self.send_error_msg(str(e), 400)
        except Exception as e:  # noqa: BLE001
            return self.send_error_msg("error interno: " + str(e), 500)

    # ---- POST ----
    def do_POST(self):
        parsed = urlparse(self.path)
        if parsed.path != "/api/file":
            return self.send_error_msg("no encontrado", 404)
        try:
            body = self.read_body()
            if not body:
                return self.send_error_msg("cuerpo vacío")
            data = json.loads(body.decode("utf-8"))
            rel = str(data.get("path") or "").strip()
            content = data.get("content")
            if content is None:
                return self.send_error_msg("falta content")
            target = safe_path(rel)
            target.parent.mkdir(parents=True, exist_ok=True)
            if data.get("encoding") == "base64":
                target.write_bytes(base64.b64decode(content))
            else:
                target.write_text(str(content), encoding="utf-8", newline="")
            return self.send_json({"ok": True, "path": rel, "size": target.stat().st_size})
        except ValueError as e:
            return self.send_error_msg(str(e), 400)
        except json.JSONDecodeError:
            return self.send_error_msg("JSON inválido")
        except Exception as e:  # noqa: BLE001
            return self.send_error_msg("error al guardar: " + str(e), 500)

    # ---- DELETE ----
    def do_DELETE(self):
        parsed = urlparse(self.path)
        if parsed.path != "/api/file":
            return self.send_error_msg("no encontrado", 404)
        qs = parse_qs(parsed.query)
        try:
            rel = (qs.get("path") or [""])[0]
            target = safe_path(rel)
            if target.exists():
                if target.is_dir():
                    import shutil
                    shutil.rmtree(target)
                else:
                    target.unlink()
            return self.send_json({"ok": True, "path": rel})
        except ValueError as e:
            return self.send_error_msg(str(e), 400)
        except Exception as e:  # noqa: BLE001
            return self.send_error_msg("error al eliminar: " + str(e), 500)

    # ---- archivos estáticos de la app ----
    def serve_static(self, url_path):
        rel = unquote(url_path).replace("\\", "/")
        if rel in ("", "/"):
            rel = "/index.html"
        parts = [p for p in rel.split("/") if p not in ("", ".")]
        if any(p == ".." for p in parts):
            return self.send_error_msg("ruta no permitida", 403)
        target = APP_ROOT.joinpath(*parts) if parts else APP_ROOT / "index.html"
        if target.is_dir():
            target = target / "index.html"
        if not target.exists():
            # sin extensión → SPA fallback
            if "." not in parts[-1] if parts else True:
                target = APP_ROOT / "index.html"
            if not target.exists():
                return self.send_error_msg("no encontrado", 404)
        try:
            raw = target.read_bytes()
        except OSError:
            return self.send_error_msg("no se pudo leer", 500)
        ctype = mimetypes.guess_type(target.name)[0] or "application/octet-stream"
        if ctype.startswith("text/") or ctype in ("application/javascript", "application/json"):
            ctype += "; charset=utf-8"
        self.send_bytes(raw, ctype)


# ---------------------------------------------------------------- main
def main():
    global WORKSPACE
    ap = argparse.ArgumentParser(description="Nova IA — servidor local")
    ap.add_argument("--port", type=int, default=8000, help="puerto (defecto 8000)")
    ap.add_argument("--host", default="127.0.0.1", help="dirección de escucha")
    ap.add_argument("--lan", action="store_true", help="escuchar en toda la red (para el móvil)")
    ap.add_argument("--dir", default=None, help="carpeta del espacio de trabajo")
    ap.add_argument("--no-browser", action="store_true", help="no abrir el navegador")
    args = ap.parse_args()

    WORKSPACE = Path(args.dir).expanduser().resolve() if args.dir else APP_ROOT / "sitios"
    workspace()

    host = "0.0.0.0" if args.lan else args.host
    try:
        httpd = ThreadingHTTPServer((host, args.port), Handler)
    except OSError as e:
        print("\n  ✗ No se pudo abrir el puerto %d (%s)." % (args.port, e))
        print("    Prueba con otro puerto:  python servidor.py --port 8080\n")
        sys.exit(1)

    shown_host = local_ip() if args.lan else "127.0.0.1"
    url = "http://%s:%d/" % (shown_host, args.port)

    print("")
    print("  ╔══════════════════════════════════════════════╗")
    print("  ║   🚀  Nova IA — servidor local activo        ║")
    print("  ╠══════════════════════════════════════════════╣")
    print("  ║  Aplicación : %s" % url.ljust(30) + "║")
    print("  ║  Archivos   : %s" % (str(WORKSPACE) + "/").ljust(30)[:30] + "║")
    if args.lan:
        print("  ║  Móvil      : conectado a la misma Wi-Fi     ║")
    print("  ╠══════════════════════════════════════════════╣")
    print("  ║  Cierra esta ventana para detener el         ║")
    print("  ║  servidor.                                  ║")
    print("  ╚══════════════════════════════════════════════╝")
    print("")

    if not args.no_browser:
        threading.Timer(0.9, lambda: webbrowser.open(url)).start()

    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\n  Servidor detenido. 👋")
    finally:
        httpd.server_close()


WORKSPACE = APP_ROOT / "sitios"

if __name__ == "__main__":
    main()
