import { row, save } from "./shared.js";
interface Suite {
  testFilePath: string;
  testExecError?: unknown;
  numFailingTests: number;
  testResults: { fullName: string; status: string }[];
}
export default class JestReporter {
  onRunComplete(_contexts: unknown, result: { testResults: Suite[]; wasInterrupted?: boolean }) {
    const tests = result.testResults.flatMap((s) =>
      s.testResults.map((t) => row(s.testFilePath, t.fullName, t.status)),
    );
    save(
      "jest",
      tests,
      !result.wasInterrupted &&
        result.testResults.every(
          (s) =>
            !s.testExecError &&
            (!s.numFailingTests || s.testResults.some((r) => r.status === "failed")),
        ),
    );
  }
}
