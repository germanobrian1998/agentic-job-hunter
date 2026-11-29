// Fuente factual -> maestro -> variante, con un candidato ficticio. El PDF necesita Chrome; sin él, esas pruebas se saltan.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { compose, docStrings, matchOffer } from "../src/cv/compose";
import { checkClaim, loadPreset, validateFacts, type Facts, type Master } from "../src/cv/model";
import { findGaps } from "../src/cv/gaps";
import { findChrome, toHtml, verifyPdf } from "../src/cv/render";
import { run } from "../src/cv-cli";

const fx = join(import.meta.dir, "fixtures/candidate");
const read = <T>(f: string): T => JSON.parse(readFileSync(join(fx, f), "utf8"));
const facts = () => read<Facts>("facts.json");
const master = (l: "es" | "en") => read<Master>(`master.${l}.json`);
const preset = loadPreset("agentic-quality-engineer")!;
const dir = mkdtempSync(join(tmpdir(), "jobhunter-cvl-"));
const before = process.env.JOBHUNTER_CV_DIR;
beforeAll(() => {
  mkdirSync(join(dir, "base"), { recursive: true });
  for (const f of ["facts.json", "master.es.json", "master.en.json"]) cpSync(join(fx, f), join(dir, "base", f));
  process.env.JOBHUNTER_CV_DIR = dir;
});
afterAll(() => {
  if (before === undefined) delete process.env.JOBHUNTER_CV_DIR;
  else process.env.JOBHUNTER_CV_DIR = before;
  rmSync(dir, { recursive: true, force: true });
});

test("la fuente de ejemplo es válida y no deja brechas abiertas salvo lo sin confirmar", () => {
  expect(validateFacts(facts())).toEqual([]);
  expect(findGaps(facts(), preset).map((g) => g.ref)).toEqual(["a-flaky"]);
});

test("una fuente vacía pregunta identidad, experiencia y las áreas del preset", () => {
  const empty = JSON.parse(readFileSync(join(import.meta.dir, "..", "cv/base/facts.template.json"), "utf8")) as Facts;
  const gaps = findGaps(empty, preset);
  expect(gaps.slice(0, 3).map((g) => g.type)).toEqual(["identidad", "identidad", "identidad"]);
  expect(gaps.filter((g) => g.type === "área")).toHaveLength(preset.areas.length);
});

test("un hecho confirmado sin fuente y una traducción con otra cifra se rechazan", () => {
  const f = facts();
  const a = f.facts.find((x) => x.id === "a-ui")!;
  a.sources = [];
  a.text = { es: "12 casos", en: "20 cases" };
  expect(validateFacts(f).join("\n")).toContain("necesita al menos una fuente");
  expect(validateFacts(f).join("\n")).toContain("las cifras no coinciden");
});

test("el texto libre no puede agregar cifras, herramientas, años ni hechos sin confirmar", () => {
  const check = (text: string, ids = ["role-demo"]) => checkClaim("x", { text, facts: ids }, facts(), preset, new Date("2026-11-01")).join("\n");
  expect(check("Reduje fallas un 40 %", ["a-flaky"])).toContain("unverified");
  expect(check("Bajé el tiempo a 7 minutos")).toContain("la cifra 7");
  expect(check("10 años en QA")).toContain("la cifra 10");
  expect(check("5 años en QA")).toBe("");
  expect(check("Experta en Appium")).toContain("Appium");
  expect(check("Rendimiento con k6")).toContain("k6"); // existe pero está excluded
  expect(check("QA", [])).toContain("no cita ningún hecho");
  const tagged = facts();
  for (const x of tagged.facts) x.tags = x.id === "a-ui" ? ["api-testing"] : [];
  for (const x of tagged.facts) if (x.kind !== "skill") x.text = { es: "x", en: "x" };
  expect(checkClaim("x", { text: "Pruebas de API", facts: ["a-ui"] }, tagged, preset).join("")).toBe("");
});

test("la variante prioriza lo que pide la oferta y separa lo que no consta", () => {
  const offer = read<{ role: string; language: "en"; text: string }>("offer.en.json");
  const m = matchOffer(offer, facts(), preset);
  expect(m.found).toContain("API testing");
  expect(m.missing).toEqual(expect.arrayContaining(["k6", "Appium"]));
  const doc = compose(facts(), master("en"), { offer, preset });
  expect(doc.sections.map((s) => s.title)).toEqual(["Summary", "Core skills", "Experience", "Earlier experience", "Languages"]);
  const first = doc.sections[2].entries![0];
  expect(first.bullets[0]).toStartWith("Wired the API test suite");
  expect(first.meta).toContain("Apr 2023 – Present");
  expect(first.blocks).toEqual([{ title: "Work with agents", bullets: [expect.stringContaining("AI agent proposes test cases")] }]);
  const text = docStrings(doc).join("\n");
  expect(text).not.toContain("k6");
  expect(text).not.toContain("Appium");
  expect(text).not.toContain("40%"); // sin confirmar
});

test("el orden cuenta temas de la oferta por área, y a igualdad respeta el maestro", () => {
  const f = facts();
  // Sin la palabra "API testing" en la viñeta: basta su etiqueta de área para que cuente como el tema.
  f.facts.find((x) => x.id === "a-ui")!.tags = ["ui-automation"];
  f.facts.find((x) => x.id === "a-pipeline")!.tags = ["api-testing"];
  f.facts.find((x) => x.id === "a-pipeline")!.text = { es: "Armé la colección.", en: "Built the collection." };
  const m = master("en");
  m.experience = [{ role: "role-demo", bullets: ["a-ui", "a-pipeline"] }];
  const offer = { role: "QA", language: "en" as const, text: "API testing" };
  expect(compose(f, m, { offer, preset }).sections[2].entries![0].bullets[0]).toBe("Built the collection.");
});

test("cambiar de idioma exige texto en ese idioma, sin reutilizar el titular del maestro", () => {
  expect(() => compose(facts(), master("es"), { variant: { lang: "en", base: "es", offer: "o.json" }, preset })).toThrow('falta el titular en "en"');
});

test("never_include detiene el CV y el HTML escapa el contenido", () => {
  const f = facts();
  f.facts.find((x) => x.id === "a-sql")!.text = { es: "Trabajé para Cliente Secreto con SQL.", en: "x" };
  expect(() => compose(f, master("es"), { preset })).toThrow("never_include");
  const g = facts();
  g.identity.name = "Ana <script>";
  expect(toHtml(compose(g, master("es"), { preset }))).not.toContain("<script>");
});

const pdf = test.skipIf(!findChrome());

pdf("genera PDF A4 del maestro y de la variante, y el texto coincide con la fuente", async () => {
  const base = await run(["build", "--lang", "es"]);
  expect(base).toContain("A4");
  if (Bun.which("pdftoppm")) expect(existsSync(join(dir, "base/out/source/Lucia-Ejemplar-CV-es-1.png"))).toBe(true);
  const made = await run(["variant", "--offer", join(fx, "offer.en.json")]);
  expect(made).toContain("NO consta");
  await expect(run(["variant", "--offer", join(fx, "offer.en.json")])).rejects.toThrow("ya existe");
  await run(["build", "--variant", "example-labs-agentic-quality-engineer"]);
  const out = join(dir, "applications/example-labs-agentic-quality-engineer/Lucia-Ejemplar-CV-Agentic-Quality-Engineer.pdf");
  expect(existsSync(out)).toBe(true);
  const report = verifyPdf(out, undefined, ["Cliente Secreto"]);
  expect(report).toMatchObject({ a4: true, problems: [] });
  expect(report.pages).toBeLessThanOrEqual(2);
  expect(existsSync(join(dir, "base/out/Lucia-Ejemplar-CV-es.pdf"))).toBe(true);
  expect(await run(["status"])).toContain("al día");
  const changed = facts();
  changed.identity.phone = "000";
  writeFileSync(join(dir, "base/facts.json"), JSON.stringify(changed));
  expect(await run(["status"])).toContain("DESACTUALIZADA");
}, 120_000);
