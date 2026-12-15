/**
 * Release gate for the public submission. Fails on missing release documents, unresolved
 * placeholders, broken relative links, committed credentials, undisclosed simulation and
 * missing proof of OpenUI use. Usage: pnpm check:release
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const REQUIRED = ["README.md", "HACKATHON.md", "docs/demo.md", "LICENSE", ".env.example"];
const PUBLIC_DOCS = ["README.md", "HACKATHON.md", "docs/demo.md"];
const PLACEHOLDER = /\b(TODO|TBD|FIXME|XXX)\b|lorem ipsum|<(?:placeholder|your[-_ ][a-z-]+|insert[^>]*)>|\[HUMAN\]/i;
const CREDENTIAL = [
  /\bsk-[A-Za-z0-9_-]{16,}/,
  /\bgh[pousr]_[A-Za-z0-9]{20,}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\b(?:THESYS_API_KEY|MODEL_API_KEY|API_KEY|SECRET)[ \t]*=[ \t]*\S+/,
];
const SKIP_DIRS = new Set(["node_modules", ".next", ".git", "coverage", "playwright-report", "test-results", ".data", ".scratch", "build-pack"]);
const TEXT_FILE = /\.(md|ts|tsx|js|mjs|json|ya?ml|css|sql|example|txt)$|^LICENSE$|^\.env\.example$/;
const OPENUI_PACKAGE = "@openuidev/react-lang";
const OPENUI_LIBRARY = "src/ui/library.tsx";

function walk(root: string, dir: string = root): string[] {
  const files: string[] = [];
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) files.push(...walk(root, path));
    else if (TEXT_FILE.test(name)) files.push(path);
  }
  return files;
}

function relativeLinks(markdown: string): string[] {
  const links: string[] = [];
  for (const match of markdown.matchAll(/\]\(([^)\s]+)\)/g)) {
    const target = match[1] ?? "";
    if (/^(?:https?:|mailto:|#)/.test(target)) continue;
    links.push(target.split("#")[0] ?? "");
  }
  return links.filter(Boolean);
}

/** Returns every release problem found under `root`; an empty list means the release may ship. */
export function checkRelease(root: string): string[] {
  const problems: string[] = [];
  const read = (path: string) => readFileSync(join(root, path), "utf8");

  for (const path of REQUIRED) if (!existsSync(join(root, path))) problems.push(`${path} is missing`);

  for (const path of PUBLIC_DOCS) {
    if (!existsSync(join(root, path))) continue;
    const text = read(path);
    const placeholder = text.match(PLACEHOLDER);
    if (placeholder) problems.push(`${path} has an unresolved placeholder: "${placeholder[0]}"`);
    for (const link of relativeLinks(text)) {
      const target = resolve(dirname(join(root, path)), decodeURIComponent(link));
      if (!existsSync(target)) problems.push(`${path} has a broken link: ${link}`);
    }
  }

  for (const file of walk(root)) {
    // The checker and its tests describe the patterns they look for.
    const rel = relative(root, file).split(sep).join("/");
    if (rel === "scripts/check-release.ts" || rel === "tests/release.test.ts") continue;
    const text = readFileSync(file, "utf8");
    if (CREDENTIAL.some((pattern) => pattern.test(text))) problems.push(`${rel} looks like it holds a credential`);
  }

  if (existsSync(join(root, "README.md"))) {
    const readme = read("README.md");
    if (!/synthetic/i.test(readme)) problems.push("README.md does not say the building and residents are synthetic");
    if (!/replay/i.test(readme)) problems.push("README.md does not disclose replay generation");
  }

  const pkg = existsSync(join(root, "package.json")) ? (JSON.parse(read("package.json")) as { dependencies?: Record<string, string> }) : {};
  const usesLibrary = existsSync(join(root, OPENUI_LIBRARY)) && read(OPENUI_LIBRARY).includes(OPENUI_PACKAGE);
  if (!pkg.dependencies?.[OPENUI_PACKAGE] || !usesLibrary) problems.push(`No proof of OpenUI use: ${OPENUI_PACKAGE} must be a dependency and used by ${OPENUI_LIBRARY}`);

  return problems;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const problems = checkRelease(resolve(dirname(fileURLToPath(import.meta.url)), ".."));
  if (problems.length > 0) {
    console.error(`Release check failed:\n- ${problems.join("\n- ")}`);
    process.exit(1);
  }
  console.log("Release check passed.");
}
