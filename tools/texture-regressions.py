"""Synthetic seam/detail regressions. No external libraries required."""
import runpy
import sys
from pathlib import Path
sys.argv = ["texqa.py"]
qa = runpy.run_path(str(Path(__file__).with_name("texqa.py")))
w = h = 16
ramp = bytes(v for y in range(h) for x in range(w) for v in [x * 10] * 3)
checker = bytes(v for y in range(h) for x in range(w) for v in [255 if (x+y) % 2 else 0] * 3)
assert qa["detail"](ramp, w, h) < 12
assert qa["detail"](checker, w, h) > 12
assert dict(qa["verdict"](max(0, 30), 100, 0, 0, 13))["SEAM"] == "FAIL"
assert dict(qa["verdict"](0, 100, 0, 0, qa["detail"](ramp, w, h)))["DETAIL"] == "WARN"
print("4 texture QA regressions passed")
