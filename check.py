#!/usr/bin/env python3
"""Compare the cents with an independent decimal run, then open the page."""
import json, os, socket, subprocess, time, urllib.request
from decimal import Decimal, ROUND_HALF_UP

ROOT = os.path.dirname(os.path.abspath(__file__))
PAGE = "file://" + os.path.join(ROOT, "index.html")
GECKO = "/snap/bin/geckodriver"
FIREFOX = "/snap/firefox/current/usr/lib/firefox/firefox"

def half_up_div(numer, denom):
    numer = Decimal(numer)
    denom = Decimal(denom)
    return int((numer / denom).quantize(Decimal("1"), rounding=ROUND_HALF_UP))

def py_interest(balance, hundredths):
    if hundredths == 0 or balance == 0:
        return 0
    return half_up_div(Decimal(balance) * Decimal(hundredths), 120000)

def py_amortize(principal, hundredths, payment, max_months):
    bal = principal
    interest = 0
    months = 0
    while bal > 0:
        if months >= max_months:
            return None
        due = py_interest(bal, hundredths)
        if payment <= due:
            return None
        owing = bal + due
        pay = payment if payment < owing else owing
        bal = owing - pay
        interest += due
        months += 1
    return months, interest

def py_smallest(principal, hundredths, months):
    hi = principal + py_interest(principal, hundredths)
    if py_amortize(principal, hundredths, hi, months) is None:
        return None
    lo = 1
    best = hi
    while lo <= hi:
        mid = (lo + hi) // 2
        if py_amortize(principal, hundredths, mid, months) is not None:
            best = mid
            hi = mid - 1
        else:
            lo = mid + 1
    return best

def py_quote(principal, hundredths, months, extra):
    instalment = py_smallest(principal, hundredths, months)
    base = py_amortize(principal, hundredths, instalment, months)
    faster = py_amortize(principal, hundredths, instalment + extra, months)
    return {
        "instalmentCents": instalment,
        "baseMonths": base[0],
        "extraMonths": faster[0],
        "baseInterestCents": base[1],
        "extraInterestCents": faster[1],
        "savedCents": base[1] - faster[1],
        "soonerMonths": base[0] - faster[0],
    }

def node_quote(principal, hundredths, months, extra):
    script = (
        "var a=require('./calc.js');"
        "process.stdout.write(JSON.stringify(a.quote({principalCents:%d,hundredths:%d,months:%d,extraCents:%d})));"
        % (principal, hundredths, months, extra)
    )
    out = subprocess.check_output(["node", "-e", script], cwd=ROOT, text=True)
    return json.loads(out)

CASES = [
    (100000, 1200, 3, 20000),
    (10000, 0, 4, 2500),
    (150000000, 1075, 240, 100000),
    (85000000, 975, 186, 250000),
    (1, 1075, 240, 0),
]
for case in CASES:
    js = node_quote(*case)
    py = py_quote(*case)
    for key, value in py.items():
        if js[key] != value:
            raise SystemExit("mismatch %s %s js=%s py=%s" % (case, key, js[key], value))

# Hand schedule, not via the binary search.
assert py_amortize(100000, 1200, 34002, 3) is None
assert py_amortize(100000, 1200, 34003, 3) == (3, 2007)
assert py_interest(50, 1200) == 1

def free_port():
    sock = socket.socket()
    sock.bind(("127.0.0.1", 0))
    port = sock.getsockname()[1]
    sock.close()
    return port

def wait_status(port):
    url = "http://127.0.0.1:%d/status" % port
    last = None
    for _ in range(50):
        try:
            with urllib.request.urlopen(url, timeout=1) as res:
                if res.status == 200:
                    return
        except Exception as exc:
            last = exc
        time.sleep(0.1)
    raise SystemExit("geckodriver did not start: %s" % last)

def request(method, url, payload=None, timeout=30):
    data = None if payload is None else json.dumps(payload).encode()
    req = urllib.request.Request(url, data=data, method=method)
    if data is not None:
        req.add_header("Content-Type", "application/json")
    with urllib.request.urlopen(req, timeout=timeout) as res:
        raw = res.read().decode()
        return json.loads(raw) if raw else {}

port = free_port()
log = open(os.path.join(ROOT, ".geckodriver.log"), "w")
gecko = subprocess.Popen(
    [GECKO, "--host", "127.0.0.1", "--port", str(port)],
    stdout=log, stderr=log
)
try:
    wait_status(port)
    base = "http://127.0.0.1:%d" % port
    created = request("POST", base + "/session", {
        "capabilities": {
            "alwaysMatch": {
                "browserName": "firefox",
                "moz:firefoxOptions": {
                    "binary": FIREFOX,
                    "args": ["-headless"]
                }
            }
        }
    }, timeout=60)
    session = created["value"]["sessionId"]
    sid = base + "/session/" + session
    try:
        request("POST", sid + "/url", {"url": PAGE}, timeout=30)
        script = """
          var out = document.getElementById('out');
          var inputs = Array.prototype.slice.call(document.querySelectorAll('input'));
          return {
            title: document.title,
            ok: out.dataset.ok || '',
            saved: out.dataset.saved || '',
            sooner: out.dataset.sooner || '',
            instalment: out.dataset.instalment || '',
            hero: (document.querySelector('.hero b') || {}).textContent || '',
            overflow: document.documentElement.scrollWidth > window.innerWidth + 1 ? 'yes' : 'no',
            fs: inputs.map(function (el) { return getComputedStyle(el).fontSize; }),
            ih: inputs.map(function (el) { return String(Math.round(el.getBoundingClientRect().height)); }),
            pair: getComputedStyle(document.querySelector('.pair')).gridTemplateColumns
          };
        """
        home = node_quote(150000000, 1075, 240, 100000)
        for width in (320, 360, 390):
            request("POST", sid + "/window/rect", {"width": width, "height": 900, "x": 0, "y": 0})
            time.sleep(0.2)
            got = request("POST", sid + "/execute/sync", {"script": script, "args": []})["value"]
            if got["title"] != "Bond extra":
                raise SystemExit("title %s" % got)
            if got["ok"] != "yes":
                raise SystemExit("not ok %s" % got)
            if int(got["saved"]) != home["savedCents"]:
                raise SystemExit("saved %s != %s" % (got["saved"], home["savedCents"]))
            if int(got["sooner"]) != home["soonerMonths"]:
                raise SystemExit("sooner %s" % got)
            if int(got["instalment"]) != home["instalmentCents"]:
                raise SystemExit("instalment %s" % got)
            if "less interest" not in got["hero"]:
                raise SystemExit("hero %s" % got["hero"])
            if got["overflow"] != "no":
                raise SystemExit("overflow at %s" % width)
            if any(size != "16px" for size in got["fs"]):
                raise SystemExit("font %s" % got["fs"])
            if any(int(h) < 44 for h in got["ih"]):
                raise SystemExit("height %s" % got["ih"])
            cols = [part for part in got["pair"].split(" ") if part and part != "0px"]
            if len(cols) != 2:
                raise SystemExit("pair columns %s" % got["pair"])

        zero_script = """
          document.getElementById('extra').value = '0';
          document.getElementById('extra').dispatchEvent(new Event('input', { bubbles: true }));
          var out = document.getElementById('out');
          return { ok: out.dataset.ok, saved: out.dataset.saved, sooner: out.dataset.sooner,
                   hero: document.querySelector('.hero b').textContent };
        """
        zero = request("POST", sid + "/execute/sync", {"script": zero_script, "args": []})["value"]
        if zero["saved"] != "0" or zero["sooner"] != "0" or "No extra" not in zero["hero"]:
            raise SystemExit("zero extra %s" % zero)

        bad_script = """
          document.getElementById('rate').value = '80';
          document.getElementById('rate').dispatchEvent(new Event('input', { bubbles: true }));
          return document.getElementById('out').dataset.ok + ' ' + document.querySelector('.err').textContent;
        """
        bad = request("POST", sid + "/execute/sync", {"script": bad_script, "args": []})["value"]
        if not bad.startswith("no "):
            raise SystemExit("bad rate %s" % bad)
    finally:
        try:
            request("DELETE", sid)
        except Exception:
            pass
finally:
    gecko.terminate()
    try:
        gecko.wait(timeout=5)
    except subprocess.TimeoutExpired:
        gecko.kill()
    log.close()
    try:
        os.remove(os.path.join(ROOT, ".geckodriver.log"))
    except OSError:
        pass

print("page ok")
