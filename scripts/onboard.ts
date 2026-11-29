// Entrada única para un clon nuevo. Idempotente: prepara lo local, no usa la red ni abre el navegador.
// El agente la ejecuta, resuelve el primer paso pendiente con el dueño y vuelve a ejecutarla.
import { $ } from "bun";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { stateDir } from "../src/db";
import { init } from "../src/cv-cli";
import { cvDir, isLang, loadFacts, loadPreset, masterPath, LANGS } from "../src/cv/model";
import { findGaps } from "../src/cv/gaps";
import { findChrome } from "../src/cv/render";

export interface Step {
  id: string;
  done: boolean;
  required: boolean;
  detail: string;
  next?: string;
}

const root = join(import.meta.dir, "..");

export function steps(): Step[] {
  const out: Step[] = [];
  const add = (id: string, done: boolean, detail: string, next?: string, required = true) => out.push({ id, done, required, detail, next: done ? undefined : next });

  const chrome = findChrome();
  add("chrome", Boolean(chrome), chrome ? "navegador para generar PDF" : "no encuentro Chrome, Chromium ni Edge", "Instala Google Chrome o define JOBHUNTER_CHROME.");
  const prefs = existsSync(join(root, "config/preferences.json"));
  add("preferencias", prefs, prefs ? "config/preferences.json" : "sin preferencias",
    "Pregunta en un solo bloque: autonomía (por defecto pedir aprobación), modalidad, países, moneda y salario mínimo, stack imprescindible y que evita. Luego: bun run setup --yes --autonomy ask_before_send --modality remote ... (ver bun run setup --help).");

  const facts = loadFacts();
  const gaps = findGaps(facts, loadPreset(facts.preset));
  const confirmed = facts.facts.filter((f) => f.status === "confirmed").length;
  const hasRole = facts.facts.some((f) => f.kind === "role" && f.status === "confirmed");
  const blocking = gaps.filter((g) => g.type === "inválido" || g.type === "identidad");
  add("entrevista", hasRole && !blocking.length, `hechos confirmados: ${confirmed}, brechas abiertas: ${gaps.length}`, "Carga la skill candidate-interview. Empieza con: bun run cv gaps");
  const lang = facts.language;
  const out_ = join(cvDir(), "base/out");
  const built = existsSync(masterPath(lang)) && existsSync(out_) && readdirSync(out_).some((f) => f.endsWith(`-CV-${lang}.pdf`));
  add("cv-maestro", built, built ? `PDF en ${out_}` : "sin CV maestro", `bun run cv master --lang ${lang}, escribe titular y resumen con sus hechos y ejecuta bun run cv build --lang ${lang}.`);

  const cli = Boolean(Bun.which("playwright-cli"));
  add("playwright-cli", cli, cli ? "instalado" : "no instalado", "Solo para LinkedIn: npm install -g @playwright/cli@latest", false);
  const jq = Boolean(Bun.which("jq"));
  add("jq", jq, jq ? "instalado" : "no instalado", "Solo para el vigilante de la bandeja: instala jq.", false);
  const browser = process.env.JOBHUNTER_PROFILE_DIR ?? join(stateDir(), "playwright-profiles", "linkedin");
  const profile = existsSync(browser);
  add("linkedin", profile, profile ? "hay un perfil de navegador propio (el login se comprueba al abrirlo)" : "sin perfil de navegador",
    "Cuando el dueño quiera usar LinkedIn: scripts/browser.sh login (ver docs/browser-profile.md).", false);
  const apps = join(cvDir(), "applications");
  const variant = existsSync(apps) && readdirSync(apps).some((d) => existsSync(join(apps, d, "build.json")));
  add("variante", variant, variant ? "hay al menos una variante" : "sin variantes", "Con una vacante concreta: carga cv-tuning.", false);
  return out;
}

if (import.meta.main) {
  const { values: f } = parseArgs({ args: Bun.argv.slice(2), options: { json: { type: "boolean" }, preset: { type: "string" }, lang: { type: "string" } } });
  try {
    await $`bun ${root}/scripts/agent-compat.ts`.quiet();
    mkdirSync(join(stateDir(), "inbox"), { recursive: true });
    const lang = f.lang ?? "es";
    if (!isLang(lang)) throw new Error(`idioma no soportado: ${lang}. Disponibles: ${LANGS.join(", ")}`);
    const created = init(f.preset ?? "agentic-quality-engineer", lang);
    const list = steps();
    const next = list.find((s) => s.required && !s.done);
    if (f.json) console.log(JSON.stringify({ created_facts: created.created, steps: list, next: next ?? null }, null, 2));
    else {
      console.log("Job Hunter: primer uso\n");
      if (created.created) console.log(`Creado cv/base/facts.json (privado, ignorado por git).\n`);
      for (const s of list) console.log(`  ${s.done ? "listo    " : s.required ? "pendiente" : "opcional "} ${s.id.padEnd(15)} ${s.detail}`);
      console.log(next ? `\nSiguiente (${next.id}): ${next.next}` : "\nLo necesario está listo. Pide una variante para una vacante o configura LinkedIn.");
    }
  } catch (e) {
    console.error(`error: ${(e as Error).message}`);
    process.exit(1);
  }
}
