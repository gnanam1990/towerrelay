import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { checkRelease } from "../scripts/check-release";

const ROOT = join(__dirname, "..");

/** A minimal release tree that passes every check; each test breaks one thing. */
function fixture(overrides: Record<string, string> = {}): string {
  const dir = mkdtempSync(join(tmpdir(), "tr-release-"));
  const files: Record<string, string> = {
    "README.md": "# TowerRelay\nSynthetic property. Replay layout over live data. Uses @openuidev/react-lang 1.3.0. See [demo](docs/demo.md).\n",
    "HACKATHON.md": "# Hackathon\nSynthetic data, replay generation disclosed.\n",
    "docs/demo.md": "# Demo\nBack to [README](../README.md).\n",
    "LICENSE": "MIT License\n",
    ".env.example": "THESYS_API_KEY=\n",
    "package.json": JSON.stringify({ dependencies: { "@openuidev/react-lang": "1.3.0" } }),
    "src/ui/library.tsx": "import { defineComponent } from '@openuidev/react-lang';\n",
    ...overrides,
  };
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(dir, path, ".."), { recursive: true });
    writeFileSync(join(dir, path), content);
  }
  return dir;
}

const made: string[] = [];
const build = (overrides: Record<string, string> = {}) => {
  const dir = fixture(overrides);
  made.push(dir);
  return dir;
};

afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("release check", () => {
  it("passes the repository as committed", () => {
    expect(checkRelease(ROOT)).toEqual([]);
  });

  it("passes a clean fixture", () => {
    expect(checkRelease(build())).toEqual([]);
  });

  it("fails on a missing release document", () => {
    const dir = build();
    rmSync(join(dir, "HACKATHON.md"));
    expect(checkRelease(dir)).toContainEqual(expect.stringMatching(/HACKATHON\.md.*missing/));
  });

  it("fails on an unresolved public placeholder", () => {
    expect(checkRelease(build({ "README.md": "# TowerRelay\nSynthetic. Replay. @openuidev/react-lang. Video: TODO\n" }))).toContainEqual(
      expect.stringMatching(/placeholder/),
    );
  });

  it("fails on a broken relative link", () => {
    expect(checkRelease(build({ "docs/demo.md": "See [setup](../SETUP.md).\n" }))).toContainEqual(expect.stringMatching(/broken link.*SETUP\.md/));
  });

  it("fails on a committed credential", () => {
    const leaked = build({ ".env.example": "THESYS_API_KEY=sk-live-0123456789abcdef0123\n" });
    expect(checkRelease(leaked)).toContainEqual(expect.stringMatching(/credential/));
  });

  it("fails when the simulation is not disclosed", () => {
    expect(checkRelease(build({ "README.md": "# TowerRelay\nUses @openuidev/react-lang.\n" }))).toContainEqual(expect.stringMatching(/synthetic/i));
  });

  it("fails without proof of OpenUI use", () => {
    expect(checkRelease(build({ "src/ui/library.tsx": "export const x = 1;\n" }))).toContainEqual(expect.stringMatching(/OpenUI/));
  });
});
