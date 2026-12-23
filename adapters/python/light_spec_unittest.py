"""Export a catalog without importing tests or run ordinary unittest.TestCase modules."""

import argparse
import ast
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import sys
import unittest


def declarations(path, source):
    tree = ast.parse(source, filename=path)
    for cls in tree.body:
        if not isinstance(cls, ast.ClassDef):
            continue
        if not any(ast.unparse(b) in {"TestCase", "unittest.TestCase"} for b in cls.bases):
            continue
        for method in cls.body:
            if not isinstance(method, ast.FunctionDef) or not method.name.startswith("test"):
                continue
            decorators = cls.decorator_list + method.decorator_list
            if any(isinstance(d, ast.Call) and ast.unparse(d.func) in {"skip", "unittest.skip"}
                   for d in decorators):
                continue
            if decorators:
                raise ValueError(f"{path}:{method.lineno}: unsupported dynamic test decorator")
            doc = ast.get_docstring(method) or ""
            body = method.body[1:] if ast.get_docstring(method) is not None else method.body
            empty = all(isinstance(s, ast.Pass) or
                        (isinstance(s, ast.Expr) and isinstance(s.value, ast.Constant))
                        for s in body)
            yield {
                "file": path, "title": method.name, "suites": [cls.name],
                "scenarios": sorted(set(re.findall(r"(?<![\w:-])SC-[a-z0-9]{4}\b", doc))),
                "layer": "unit", "surfaces": re.findall(r"(?:^|\s)surface:(\S+)", doc),
                "ui": [], "aspects": re.findall(r"(?:^|\s)aspect:(\S+)", doc),
                "browser": False, "empty": empty,
            }


def catalog(paths):
    tests, sources = [], {}
    for path in paths:
        data = Path(path).read_bytes()
        sources[path] = hashlib.sha256(data).hexdigest()
        tests.extend(declarations(path, data))
    return {"version": 1, "sources": sources, "tests": tests}


class Observations(unittest.TextTestResult):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.rows = []

    def startTest(self, test):
        super().startTest(test)
        self.outcome = "failed"

    def addSuccess(self, test):
        self.outcome = "passed"
        super().addSuccess(test)

    def addSkip(self, test, reason):
        self.outcome = "skipped"
        super().addSkip(test, reason)

    def addExpectedFailure(self, test, err):
        self.outcome = "skipped"
        super().addExpectedFailure(test, err)

    def stopTest(self, test):
        cls = type(test)
        path = Path(sys.modules[cls.__module__].__file__).resolve().relative_to(Path.cwd())
        self.rows.append({
            "file": path.as_posix(), "suites": [cls.__name__], "title": test._testMethodName,
            "status": self.outcome, "mode": os.environ.get("LIGHT_SPEC_MODE", "default"),
            "executions": getattr(test, "executions", []),
        })
        super().stopTest(test)


def run(paths):
    if not os.environ.get("LIGHT_SPEC_IDENTITY"):
        raise SystemExit("Use light-spec test run --runner external to collect a report")
    suite = unittest.TestSuite()
    sys.path.insert(0, str(Path.cwd()))
    for index, path in enumerate(paths):
        spec = importlib.util.spec_from_file_location(f"light_spec_test_{index}", path)
        module = importlib.util.module_from_spec(spec)
        sys.modules[spec.name] = module
        spec.loader.exec_module(module)
        suite.addTests(unittest.defaultTestLoader.loadTestsFromModule(module))
    count = suite.countTestCases()
    result = unittest.TextTestRunner(resultclass=Observations).run(suite)
    report = {
        "version": 1, "identity": json.loads(os.environ["LIGHT_SPEC_IDENTITY"]),
        "runner": "python-unittest", "part": os.environ["LIGHT_SPEC_PART"],
        "complete": count > 0 and result.testsRun == count and not result.errors,
        "tests": result.rows,
    }
    destination = Path(os.environ["LIGHT_SPEC_RESULTS"]) / "unittest.json"
    destination.write_text(json.dumps(report) + "\n", encoding="utf-8")
    return 0 if count and result.wasSuccessful() else 1


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["catalog", "run"])
    parser.add_argument("files", nargs="+", type=Path)
    parser.add_argument("--check", type=Path, help="Compare the catalog to a JSON file")
    args = parser.parse_args()
    paths = sorted({p.resolve(strict=True).relative_to(Path.cwd()).as_posix() for p in args.files})
    if args.action == "run":
        if args.check:
            parser.error("--check applies to catalog only")
        return run(paths)
    data = catalog(paths)
    if args.check:
        if json.loads(args.check.read_text(encoding="utf-8")) != data:
            raise SystemExit(f"Regenerate {args.check} from the current test sources")
    else:
        print(json.dumps(data, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
