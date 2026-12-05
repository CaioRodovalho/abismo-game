"""Bake the optional diorama sprite sheet. Requires Pillow, Playwright, and Three.js."""
import argparse
import base64
import functools
import io
import math
from pathlib import Path
import tempfile
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from threading import Thread
from PIL import Image
from playwright.sync_api import sync_playwright

here = Path(__file__).resolve().parent
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--three', required=True, type=Path, help='Path to three/build, version 0.183.x or compatible')
parser.add_argument('--chromium', help='Optional path to the Chromium executable')
a = parser.parse_args()
out = here.parent.parent / 'public/assets/ui/diorama/explorador.webp'
# 24 poses per heading. Match the ranges in src/game/dioramaMotion.ts.
# Dig phases are neutral, wind-up, impact, then follow-through and recovery.
poses = [(0, 0, 0, 0, ''), (0, 0, 0, 0, 'breathe'), (0, 0, 0, 1, '')]
poses += [(i * math.tau / 12, 1, 0, 0, '') for i in range(12)]
poses += [
    (0, 0.00, 0.00, 0, 'dig'),
    (0, 0.04, 0.47, 0, 'dig'),
    (0, 0.16, 1.06, 0, 'dig'),
    (.35, .22, -.66, 0, 'dig'),
    (1.10, .44, -.78, 0, 'dig'),
    (1.35, .38, -.37, 0, 'dig'),
    (1.95, .14, -.11, 0, 'dig'),
    (0, 0, 0, 0, ''),
    (0, .22, .59, 0, 'push'),
]
order = [(step * math.tau / 8, *pose) for step in range(8) for pose in poses]
order += [(0, 0, 0, 0, 1, 'hurt'), (0, 0, 0, 0, 0, 'cheer')]
size = 96
cols = 15
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass
with tempfile.TemporaryDirectory() as directory:
    public = Path(directory)
    (public / 'index.html').write_text('<!doctype html><meta charset="utf-8"><script type="module" src="/model.mjs"></script>', encoding='utf-8')
    (public / 'model.mjs').symlink_to(here / 'model.mjs')
    for file in a.three.resolve().glob('*.js'):
        (public / file.name).symlink_to(file)
    server = ThreadingHTTPServer(('127.0.0.1',0), functools.partial(Quiet,directory=public))
    worker = Thread(target=server.serve_forever,daemon=True)
    worker.start()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=a.chromium,args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
            page = browser.new_page()
            page.goto(f'http://127.0.0.1:{server.server_port}/')
            page.wait_for_function('typeof window.actor === "function"',timeout=15000)
            sheet = Image.new('RGBA',(cols * size, math.ceil(len(order) / cols) * size))
            for i,params in enumerate(order):
                data = page.evaluate('params=>window.actor(...params)', list(params))
                actor = Image.open(io.BytesIO(base64.b64decode(data))).convert('RGBA')
                actor = actor.resize((88, 88), Image.Resampling.LANCZOS)
                sheet.alpha_composite(actor, (i % cols * size + 4, i // cols * size + 4))
            browser.close()
            sheet.save(out,quality=85,method=6)
            print(out)
    finally:
        server.shutdown()
        server.server_close()
