#!/usr/bin/env python3
"""Embeds a photo into photo.js as a base64 data URL (so index.html works by double-click).
Usage: python3 make-photo.py [photo.jpg]   (no argument = first image in this folder)
The name is NOT embedded anymore: the user types it in the page."""
import base64, glob, mimetypes, os, sys
here = os.path.dirname(os.path.abspath(__file__))
path = sys.argv[1] if len(sys.argv) > 1 else next(iter(sorted(
    p for e in ("jpg","jpeg","png","webp","gif") for p in glob.glob(os.path.join(here, "*."+e)))), None)
if not path:
    open(os.path.join(here, "photo.js"), "w").write('window.PHOTO_SRC = "";\n'); print("No photo found: welcome screen will show."); sys.exit()
mime = mimetypes.guess_type(path)[0] or "image/jpeg"
data = base64.b64encode(open(path, "rb").read()).decode()
open(os.path.join(here, "photo.js"), "w").write('window.PHOTO_SRC = "data:%s;base64,%s";\n' % (mime, data))
print("Embedded", path)
