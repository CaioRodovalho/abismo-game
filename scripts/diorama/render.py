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
poses = [(0,0,0,0,''), (0,0,0,0,''), (0,0,0,1,'')]
poses += [(math.pi / 4 + i * math.pi / 2,1,0,0,'') for i in range(4)]
poses += [(0,.35,.57,0,''), (1.25,.55,.24,0,''), (0,.34,.4,0,'')]
order = [(yaw,*pose) for yaw in (0,1.03,math.pi) for pose in poses]
order += [(0,0,0,0,1,'hurt'), (0,0,0,0,0,'cheer')]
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
            sheet = Image.new('RGBA',(8*128,4*128))
            for i,params in enumerate(order):
                data = page.evaluate('params=>window.actor(...params)', list(params))
                actor = Image.open(io.BytesIO(base64.b64decode(data))).convert('RGBA').resize((118,118),Image.Resampling.LANCZOS)
                if i < 30 and i % 10 == 1:
                    squashed = actor.resize((118,115),Image.Resampling.LANCZOS)
                    actor = Image.new('RGBA',(118,118))
                    actor.alpha_composite(squashed,(0,3))
                sheet.alpha_composite(actor,(i%8*128+5,i//8*128+5))
            browser.close()
            sheet.save(out,quality=89,method=6)
            print(out)
    finally:
        server.shutdown()
        server.server_close()
