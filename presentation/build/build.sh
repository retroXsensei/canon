#!/usr/bin/env bash
# Rebuilds presentation.html and presentation.pptx from make_slides.py. Needs Python with playwright, python-pptx, numpy and Pillow.
set -e
cd "$(dirname "$0")"
export PW_CHROME="${PW_CHROME:-C:/Users/zairk/AppData/Local/ms-playwright/chromium-1255/chrome-win64/chrome.exe}"
python make_slides.py
python make_bg.py
python make_deck.py
python extract.py slides.html slides.json img
python build_pptx.py slides.json ../presentation.pptx
python verify_pptx.py ../presentation.pptx
