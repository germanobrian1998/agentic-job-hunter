// Cambios de perfil con datos ficticios: preview y rechazo no mutan nada; aplicar exige aprobación por cambio. Sin LinkedIn.
import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { approve, changes, gate, observed, record, verify } from "../src/profile-changes";
import { run } from "../src/profile-cli";

const dir = mkdtempSync(join(tmpdir(), "jobhunter-profile-"));
const saved = { cv: process.env.JOBHUNTER_CV_DIR, state: process.env.JOBHUNTER_STATE_DIR };
beforeAll(() => {
  mkdirSync(join(dir, "cv/base"), { recursive: true });
  cpSync(join(import.meta.dir, "fixtures/candidate/facts.json"), join(dir, "cv/base/facts.json"));
  process.env.JOBHUNTER_CV_DIR = join(dir, "cv");
});
beforeEach(() => {
  process.env.JOBHUNTER_STATE_DIR = join(dir, "state");
  rmSync(join(dir, "state"), { recursive: true, force: true });
  record("headline", "QA en Software Ficticio");
});
afterAll(() => {
  for (const [k, v] of [["JOBHUNTER_CV_DIR", saved.cv], ["JOBHUNTER_STATE_DIR", saved.state]] as const) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  rmSync(dir, { recursive: true, force: true });
});

const draft = () => run(["draft", "headline", "--text", "QA Automation Engineer · Playwright", "--facts", "role-demo,k-playwright"]);

test("preview muestra antes y después y rechazar no cambia lo observado", () => {
  const shown = draft();
  expect(shown).toContain("QA en Software Ficticio");
  expect(shown).toContain("QA Automation Engineer · Playwright");
  const snapshot = readFileSync(join(dir, "state/profile/current.json"), "utf8");
  expect(run(["preview"])).toContain("c1");
  expect(run(["reject", "c1", "--reason", "no me gusta"])).toContain("No se toca LinkedIn");
  expect(readFileSync(join(dir, "state/profile/current.json"), "utf8")).toBe(snapshot);
  expect(() => gate("c1")).toThrow("NO aplicar");
  expect(() => approve("c1", changes()[0].token)).toThrow("rejected");
});

test("sin aprobación, o con el código de otro texto, no se puede aplicar", () => {
  draft();
  expect(() => gate("c1")).toThrow("draft");
  expect(() => run(["approve", "c1", "--token", "00000000"])).toThrow("código");
  expect(() => run(["verify", "c1", "--observed", "x"])).toThrow("solo se verifica un cambio aprobado");
});

test("cada cambio se aprueba por separado y se verifica con lo leído después", () => {
  draft();
  record("about", "");
  run(["draft", "about", "--text", "Automatizo pruebas con Playwright.", "--facts", "k-playwright"]);
  approve("c1", changes()[0].token);
  expect(() => gate("c2")).toThrow("draft");
  expect(gate("c1").after).toBe("QA Automation Engineer · Playwright");
  expect(verify("c1", { text: "otra cosa" }).status).toBe("mismatch");
  expect(verify("c1", { text: "QA Automation Engineer · Playwright" }).status).toBe("verified");
  expect(observed().headline.value).toBe("QA Automation Engineer · Playwright");
  expect(changes()[1].status).toBe("draft");
});

test("si el perfil cambió después de aprobar, la aprobación ya no sirve", () => {
  draft();
  approve("c1", changes()[0].token);
  record("headline", "Otro titular puesto a mano");
  expect(() => gate("c1")).toThrow("cambió desde el borrador");
});

test("un borrador no puede inventar y un draft nuevo reemplaza al anterior", () => {
  expect(() => run(["draft", "headline", "--text", "Líder con Appium", "--facts", "role-demo"])).toThrow("Appium");
  expect(() => run(["draft", "headline", "--text", "QA", "--facts", "a-flaky"])).toThrow("unverified");
  expect(() => run(["draft", "about", "--text", "Hola"])).toThrow("registra");
  record("skills", "Selenium");
  expect(() => run(["draft", "skills", "--text", "Playwright, Kubernetes", "--facts", "k-playwright"])).toThrow('"Kubernetes" no es una aptitud confirmada');
  expect(() => run(["draft", "headline", "--text", "x".repeat(221), "--facts", "role-demo"])).toThrow("220");
  draft();
  approve("c1", changes()[0].token);
  run(["draft", "headline", "--text", "QA Engineer · Playwright", "--facts", "role-demo,k-playwright"]);
  expect(changes().map((c) => c.status)).toEqual(["superseded", "draft"]);
  expect(() => gate("c1")).toThrow("superseded");
});

test("foto y banner: se aprueba un archivo concreto y se verifica a la vista", () => {
  const img = join(dir, "banner.png");
  writeFileSync(img, Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), Buffer.from("uno")]));
  record("banner", "banner anterior (captura)");
  run(["draft", "banner", "--image", img, "--why", "legible en móvil"]);
  approve("c1", changes()[0].token);
  gate("c1");
  writeFileSync(img, Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), Buffer.from("dos")]));
  expect(() => gate("c1")).toThrow("la imagen cambió");
  expect(() => run(["verify", "c1", "--screenshot", img])).toThrow("--owner-confirmed");
  expect(run(["verify", "c1", "--screenshot", img, "--owner-confirmed"])).toContain("verificado");
});
