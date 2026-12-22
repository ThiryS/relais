#!/usr/bin/env python3
"""Vérifie qu'un installeur envoyé sur le Pi a la taille et l'empreinte SHA-512 (base64) annoncées."""
import base64
import hashlib
import os
import sys

path, size, sha512 = sys.argv[1], int(sys.argv[2]), sys.argv[3]
digest = hashlib.sha512()
with open(path, "rb") as f:
    for chunk in iter(lambda: f.read(1 << 20), b""):
        digest.update(chunk)
if os.path.getsize(path) != size or base64.b64encode(digest.digest()).decode() != sha512:
    sys.exit(f"{path} ne correspond pas à l'annonce.")
