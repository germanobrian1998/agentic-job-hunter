// Entrada de primer uso sobre una copia limpia del repo, con HOME temporal.
import { afterAll, expect, test } from "bun:test";
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const dir = mkdtempSync(join(tmpdir(), "jobhunter-onboard-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const repo = join(dir, "repo");
mkdirSync(join(dir, "home"));
// Solo lo versionado: así la copia no arrastra preferencias ni datos de quien ejecuta las pruebas.
for (const f of Bun.spawnSync(["git", "ls-files", "-co", "--exclude-standard"], { cwd: root }).stdout.toString().split("\n").filter(Boolean))
  cpSync(join(root, f), join(repo, f), { recursive: true });

function sh(cmd: string[], extra: Record<string, string> = {}) {
  const env: Record<string, string | undefined> = { ...process.env, HOME: join(dir, "home"), ...extra };
  for (const k of ["JOBHUNTER_STATE_DIR", "JOBHUNTER_CV_DIR", "JOBHUNTER_PROFILE_DIR"]) if (!(k in extra)) delete env[k];
  const p = Bun.spawnSync(cmd, { cwd: repo, env, stdin: "ignore" });
  return { code: p.exitCode, out: p.stdout.toString(), err: p.stderr.toString() };
}
const onboard = () => JSON.parse(sh(["bun", "scripts/onboard.ts", "--json"]).out);

test("un clon sin configuración queda preparado y dice cuál es el siguiente paso", () => {
  const first = onboard();
  expect(first.created_facts).toBe(true);
  expect(first.next.id === "preferencias" || first.next.id === "chrome").toBe(true);
  expect(lstatSync(join(repo, ".claude/skills")).isSymbolicLink()).toBe(true);
  expect(existsSync(join(repo, "config/preferences.json"))).toBe(false); // no se inventan preferencias
  const facts = JSON.parse(readFileSync(join(repo, "cv/base/facts.json"), "utf8"));
  expect(facts).toMatchObject({ preset: "agentic-quality-engineer", facts: [], identity: { name: "" } });
});

test("es idempotente: no pisa los datos y avanza al paso siguiente", () => {
  const path = join(repo, "cv/base/facts.json");
  const facts = JSON.parse(readFileSync(path, "utf8"));
  facts.identity.name = "Persona Ficticia";
  writeFileSync(path, JSON.stringify(facts));
  expect(sh(["bun", "scripts/setup.ts", "--yes", "--notify", "none"]).code).toBe(0);
  const again = onboard();
  expect(again.created_facts).toBe(false);
  expect(JSON.parse(readFileSync(path, "utf8")).identity.name).toBe("Persona Ficticia");
  expect(again.steps.find((s: { id: string }) => s.id === "preferencias").done).toBe(true);
});

test("el navegador propio rechaza el Chrome personal y URLs fuera de LinkedIn", () => {
  const dry = { JOBHUNTER_DRY_RUN: "1" };
  const login = sh(["bash", "scripts/browser.sh", "login"], dry);
  expect(login.out).toContain(`--profile=${join(dir, "home")}/.agentic-job-hunter/playwright-profiles/linkedin`);
  const personal = sh(["bash", "scripts/browser.sh", "login"], { ...dry, JOBHUNTER_PROFILE_DIR: "/Users/x/Library/Application Support/Google/Chrome" });
  expect(personal.code).toBe(1);
  expect(sh(["bash", "scripts/browser.sh", "open", "https://example.com"], dry).code).toBe(1);
});

test("los datos del candidato quedan ignorados por git", () => {
  for (const f of ["cv/base/facts.json", "cv/base/master.es.json", "cv/base/out/x.pdf", "cv/base/profile.json", "cv/applications/x/variant.json", ".playwright-cli/page.yml"])
    expect(Bun.spawnSync(["git", "check-ignore", "-q", f], { cwd: root }).exitCode).toBe(0);
  expect(Bun.spawnSync(["git", "check-ignore", "-q", "cv/base/facts.template.json"], { cwd: root }).exitCode).toBe(1);
});

test("LinkedIn va por CLI en instrucciones, docs y setup: ningún texto pide un MCP de navegador", () => {
  const texts = ["AGENTS.md", "README.md", "docs/mcp.md", "scripts/setup.ts"].map((f) => readFileSync(join(root, f), "utf8")).join("\n");
  expect(texts).not.toContain("Playwright (imprescindible)");
  expect(texts).not.toMatch(/\| Playwright[^\n]*\| Sí \|/);
  expect(readFileSync(join(root, "AGENTS.md"), "utf8")).toContain("ni siquiera el MCP de Playwright");
});
