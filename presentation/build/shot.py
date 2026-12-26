import sys
from playwright.sync_api import sync_playwright
out=sys.argv[1]; which=[int(x) for x in sys.argv[2:]]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='C:/Users/zairk/AppData/Local/ms-playwright/chromium-1255/chrome-win64/chrome.exe'); pg=b.new_page(viewport={'width':1280,'height':720*14+20})
    pg.goto('file:///D:/Workspace/web-project/presentation/build/slides.html'); pg.wait_for_timeout(700)
    for i,s in enumerate(pg.query_selector_all('.slide'),1):
        if not which or i in which: s.screenshot(path=f'{out}/h{i:02d}.png')
    b.close()
