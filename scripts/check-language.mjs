#!/usr/bin/env node
import { checkLanguage } from "../packages/language/index.js";

const args = process.argv.slice(2);
if (args.length && (args.length !== 2 || args[0] !== "--messages" || !args[1])) {
  console.error("Usage: node scripts/check-language.mjs [--messages <git range>]");
  process.exitCode = 2;
} else {
  try {
    const result = checkLanguage(process.cwd(), args[1]);
    if (result.passed) console.log(result.message);
    else {
      console.error(result.message);
      process.exitCode = 1;
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
