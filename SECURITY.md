# Security

Use a private reporting channel with the project maintainer for security concerns. If the repository host offers private vulnerability reporting, use its Security tab. Please avoid public reports containing secrets, test reports from private projects or details of unpatched issues.

Treat source trees, configuration, executable test commands and CI workflows as code. Run tests only for projects you intend to execute. The scanner reads source without evaluating it. The CLI command after `test run --` runs with the caller's permissions.

Keep reports and provider bundles inside their intended trust boundaries. A local digest or matching commit is a consistency check. It cannot prove who produced a file or that a test made meaningful assertions. Do not grant a privileged job credentials while executing code from an untrusted pull request. Pin dependencies, actions and provider versions. Review generated diffs before merge.
