import { execFileSync, spawnSync } from "node:child_process";
import { createRequire } from "node:module";

// Keep the existing style baseline fixed so committed changes are checked on every CI run.
const baseline = "8eb0eb2065d50475aca0a2a30d815499df10e1b6";
const paths = [
  "src",
  "e2e",
  "scripts",
  "*.html",
  "*.js",
  "*.ts",
  "package.json",
  "tsconfig*.json",
  ".prettierrc.json",
];
const mode = process.argv[2];
if (mode !== "--check" && mode !== "--write") throw new Error("Expected --check or --write.");

function gitFiles(args) {
  return execFileSync("git", [...args, "--", ...paths], { encoding: "utf8" })
    .split("\0")
    .filter(Boolean);
}

const files = [
  ...new Set([
    ...gitFiles(["diff", "--name-only", "-z", "--relative", "--diff-filter=ACMRT", baseline]),
    ...gitFiles(["ls-files", "-z", "--others", "--exclude-standard"]),
  ]),
];

if (files.length === 0) {
  console.log("No frontend source or configuration files changed since the formatting baseline.");
} else {
  const prettier = createRequire(import.meta.url).resolve("prettier/bin/prettier.cjs");
  const result = spawnSync(process.execPath, [prettier, mode, "--ignore-unknown", "--", ...files], {
    stdio: "inherit",
  });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}
