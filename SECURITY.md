# Security

## Request a confidential channel

Email [hello@zaytra.com](mailto:hello@zaytra.com) with the subject `Light Spec security contact`. This is the organization's general contact address. Ask the maintainers for a confidential reporting channel. Include only the project name, the affected version or commit and a way to reach you.

Wait for a private channel before sharing reproduction steps. Keep vulnerability details out of public issues and pull requests. Never send live credentials, private test reports or customer data.

## Running checks

Treat source trees, configuration, executable test commands and CI workflows as code. Run tests only for projects you intend to execute. The scanner reads source without evaluating it. The CLI command after `test run --` runs with the caller's permissions.

Keep reports and provider bundles inside their intended trust boundaries. A local digest or matching commit is a consistency check. It cannot prove who produced a file or that a test made meaningful assertions. Do not grant a privileged job credentials while executing code from an untrusted pull request. Pin dependencies, actions and provider versions. Review generated diffs before merge.
