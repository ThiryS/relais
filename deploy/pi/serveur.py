#!/usr/bin/env python3
"""Site de téléchargement de Relais, sur le Raspberry Pi.

Sert seulement les fichiers de ~/relais/public (page, annonce de mise à jour, installeurs), sans
liste de dossier. Écoute en local : l'accès depuis internet passe par le tunnel Cloudflare (HTTPS).
Rien que la bibliothèque standard de Python.
"""
import argparse
import os
from functools import partial
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

PUBLIC = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public")


class Handler(SimpleHTTPRequestHandler):
    def version_string(self):
        return "Relais"

    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".exe": "application/vnd.microsoft.portable-executable",
        ".AppImage": "application/vnd.appimage",
        ".json": "application/json; charset=utf-8",
        ".html": "text/html; charset=utf-8",
        ".txt": "text/plain; charset=utf-8",
    }

    def do_GET(self):
        if self.path.split("?", 1)[0] == "/health":
            body = b"ok"
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", "text/plain")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        super().do_GET()

    def send_head(self):
        path = self.translate_path(self.path)
        # Ni dossier listé, ni fichier caché (envoi en cours, sauvegarde).
        name = os.path.basename(path)
        if os.path.isdir(path) and not os.path.isfile(os.path.join(path, "index.html")):
            self.send_error(HTTPStatus.NOT_FOUND)
            return None
        if name.startswith(".") or name.endswith(".partiel"):
            self.send_error(HTTPStatus.NOT_FOUND)
            return None
        return super().send_head()

    def list_directory(self, path):
        self.send_error(HTTPStatus.NOT_FOUND)
        return None

    def end_headers(self):
        path = self.path.split("?", 1)[0]
        if path.endswith((".exe", ".AppImage")):
            # Chaque installeur porte sa version dans son nom : il ne change jamais.
            self.send_header("Cache-Control", "public, max-age=31536000, immutable")
            self.send_header("Content-Disposition", f'attachment; filename="{os.path.basename(path)}"')
        else:
            self.send_header("Cache-Control", "no-cache")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Robots-Tag", "noindex")
        self.send_header("Referrer-Policy", "no-referrer")
        super().end_headers()

    def log_message(self, format, *args):
        # Pas d'adresse IP dans le journal : seulement la requête et son statut.
        if args and str(args[0]).startswith("GET /health"):
            return
        print(f"{self.log_date_time_string()} {format % args}", flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8500)
    args = parser.parse_args()
    handler = partial(Handler, directory=os.path.abspath(PUBLIC))
    with ThreadingHTTPServer(("127.0.0.1", args.port), handler) as server:
        server.serve_forever()


if __name__ == "__main__":
    main()
