"""Browser regression: PCP defaults and clear filters follow D-1 in Sao Paulo."""
import functools
import json
import re
import threading
from datetime import datetime
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright
from test_pcp_productivity_browser import SCRIPT

ROOT = Path(__file__).resolve().parents[1]

class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass

def main():
    source = (ROOT / 'tools/test_pcp_productivity_browser.py').read_text(encoding='utf-8')
    template = re.search(r"    page = '''(.*?)'''", source, re.S).group(1)
    fixture = json.loads((ROOT / 'tools/fixtures/produtividade-novembro-2026.json').read_text(encoding='utf-8'))
    markup = template.replace('__SCRIPT__', SCRIPT.replace('__FIXTURE__', json.dumps(fixture))).replace('__TEST__', '')
    server = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(QuietHandler, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel='msedge', headless=True)
            for instant, year, month in [('2026-12-01T12:00:00+00:00', '2026', '11'),
                                         ('2026-01-01T12:00:00+00:00', '2025', '12'),
                                         ('2026-12-02T02:30:00+00:00', '2026', '11'),
                                         ('2026-12-02T12:00:00+00:00', '2026', '12')]:
                page = browser.new_page()
                page.clock.install(time=datetime.fromisoformat(instant))
                page.route('**/period-test.html*', lambda route: route.fulfill(body=markup, content_type='text/html'))
                page.goto(f'http://127.0.0.1:{server.server_port}/period-test.html?relatorio=g8')
                page.wait_for_function("document.getElementById('cgDiario')?.querySelector('table')")
                values = page.evaluate("[document.getElementById('cgAno').value,document.getElementById('cgMes').value]")
                assert values == [year, month], (instant, values)
                page.evaluate("document.getElementById('cgMes').value='10';document.getElementById('cgMes').dispatchEvent(new Event('change'))")
                assert page.locator('#cgMes').input_value() == '10'
                page.locator('#cgLimpar').click()
                page.wait_for_function("([y,m])=>document.getElementById('cgAno').value===y&&document.getElementById('cgMes').value===m", arg=[year, month])
                assert not page.evaluate('errors'), page.evaluate('errors')
                print(instant, 'OK', year, month, 'initial + manual + clear')
                page.close()
            browser.close()
    finally:
        server.shutdown()

if __name__ == '__main__':
    main()
