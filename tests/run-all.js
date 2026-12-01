// Runs every *.test.js file in this folder and reports a summary. Exit code 1 if anything failed.
const { execFileSync } = require("child_process");
const fs = require("fs"), path = require("path");
const files = fs.readdirSync(__dirname).filter(f => f.endsWith(".test.js")).sort();
let failed = [];
for (const f of files) {
  try { process.stdout.write(execFileSync(process.execPath, [path.join(__dirname, f)], { encoding: "utf8", env: process.env })); }
  catch (e) { process.stdout.write(e.stdout || ""); process.stderr.write(e.stderr || ""); failed.push(f); }
  console.log("");
}
console.log(failed.length ? `FAILED: ${failed.join(", ")}` : `All ${files.length} test files passed.`);
process.exitCode = failed.length ? 1 : 0;
