"""Emit one Light Spec v1 part from Python unittest, with no external Python packages."""

import json
from pathlib import Path
import subprocess
import unittest

from pricing import price

ROOT = Path(__file__).resolve().parent
CLI = ROOT.parents[1] / "dist" / "cli" / "main.js"


def identity(*options):
    command = ["node", str(CLI), "test", "identity", *options]
    return json.loads(subprocess.check_output(command, cwd=ROOT))


class PriceTest(unittest.TestCase):
    def setUp(self):
        self.executions = []

    def test_two_units(self):
        total = price(2)
        self.executions.append({"operation": "Query.price", "status": "ok"})
        self.assertEqual(total, 10)


def main():
    directory = ROOT / ".light-spec" / "results"
    directory.mkdir(parents=True, exist_ok=True)
    pending = directory / "python.json.pending"
    pending.write_text("pending\n", encoding="utf-8")
    before = identity()
    method = "test_two_units"
    case = PriceTest(method)
    result = unittest.TextTestRunner().run(case)
    if before != identity("--run-id", before["runId"]):
        raise SystemExit("Inputs changed during execution")
    status = "passed" if result.wasSuccessful() else "failed"
    if result.skipped:
        status = "skipped"
    report = {
        "version": 1,
        "identity": before,
        "runner": "python-unittest",
        "part": "python",
        "complete": result.testsRun == 1 and not result.errors,
        "tests": [
            {
                "file": Path(__file__).name,
                "title": method,
                "mode": "default",
                "status": status,
                "executions": getattr(case, "executions", []),
            }
        ],
    }
    pending.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    pending.replace(directory / "python.json")
    return 0 if result.wasSuccessful() else 1


if __name__ == "__main__":
    raise SystemExit(main())
