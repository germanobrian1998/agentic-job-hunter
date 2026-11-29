// CLI de las capas del CV. `bun run cv help`.
import { parseArgs } from "node:util";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import {
  type Facts, type Lang, type Master, type Preset, type Variant,
  CvError, LANGS, cvDir, factsPath, isLang, listPresets, loadFacts, loadPreset, masterPath, readJson, root, validateFacts, variantDir,
} from "./cv/model";
import { type Offer, compose, draftMaster, matchOffer } from "./cv/compose";
import { previewPng, toPdf, verifyPdf, writeHtml } from "./cv/render";
import { findGaps } from "./cv/gaps";

const USAGE = `Uso: bun run cv <comando>
  init [--preset <id>] [--lang es|en]      crea cv/base/facts.json (no pisa uno existente)
  gaps [--json]                            qué falta preguntar o comprobar
  check                                    valida la fuente factual y los maestros
  master [--lang es|en]                    borrador de cv/base/master.<idioma>.json (no pisa)
  build [--lang es|en] [--docx]            PDF del CV maestro en cv/base/out/
  variant --offer <oferta.json> [--lang es|en] [--slug s]   carpeta de la vacante y tabla de encaje
  build --variant <slug> [--docx]          PDF de la variante
  verify <cv.pdf>                          páginas, A4, texto y never_include
  status                                   variantes desactualizadas respecto a la fuente
Presets: ${listPresets().join(", ")}`;

const write = (path: string, data: unknown) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, typeof data === "string" ? data : JSON.stringify(data, null, 2) + "\n");
};
const show = (p: string) => relative(process.cwd(), p) || p;
const hash = (...paths: string[]) => {
  const h = createHash("sha256");
  for (const p of paths) if (existsSync(p)) h.update(readFileSync(p));
  return h.digest("hex").slice(0, 16);
};
const slugify = (s: string, keepCase = false) => {
  const v = s.normalize("NFD").replace(/\p{M}/gu, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return keepCase ? v : v.toLowerCase();
};
const lang = (v: string | undefined, fallback: Lang): Lang => {
  if (v === undefined) return fallback;
  if (!isLang(v)) throw new CvError([`idioma no soportado: ${v}. Disponibles: ${LANGS.join(", ")}`]);
  return v;
};

export function init(presetId?: string, language: Lang = "es"): { path: string; created: boolean } {
  const path = factsPath();
  if (existsSync(path)) return { path, created: false };
  const preset = loadPreset(presetId);
  const facts = readJson<Facts>(join(root, "cv/base/facts.template.json"));
  facts.language = language;
  if (preset) {
    facts.preset = preset.id;
    facts.skill_groups = preset.skill_groups;
    facts.areas = Object.fromEntries(preset.areas.map((a) => [a.id, { answer: "pending" as const }]));
  }
  write(path, facts);
  return { path, created: true };
}

interface Built {
  pdf: string;
  html: string;
  docx?: string;
  report: ReturnType<typeof verifyPdf>;
  previews: string[];
}

async function render(facts: Facts, opts: { master: Master; variant?: Variant; offer?: Offer; preset?: Preset; dir: string; stem: string; docx?: boolean }): Promise<Built> {
  const doc = compose(facts, opts.master, opts);
  mkdirSync(join(opts.dir, "source"), { recursive: true });
  const html = join(opts.dir, "source", `${opts.stem}.html`);
  const json = join(opts.dir, "source", `${opts.stem}.json`);
  const pdf = join(opts.dir, `${opts.stem}.pdf`);
  write(json, doc);
  writeHtml(doc, html);
  await toPdf(html, pdf);
  const report = verifyPdf(pdf, doc, facts.never_include);
  let docx: string | undefined;
  if (opts.docx) {
    const py = join(root, ".venv/bin/python");
    if (!existsSync(py)) throw new CvError(["para --docx crea el venv: python3 -m venv .venv && .venv/bin/pip install -r .agents/skills/cv-tuning/scripts/requirements.txt"]);
    const p = Bun.spawnSync([py, join(root, ".agents/skills/cv-tuning/scripts/build_cv.py"), "--doc", json, "--out", join(opts.dir, opts.stem)]);
    if (p.exitCode !== 0) throw new CvError([p.stderr.toString().trim()]);
    docx = join(opts.dir, `${opts.stem}.docx`);
  }
  const previews = previewPng(pdf, join(opts.dir, "source"), opts.stem, report.pages);
  return { pdf, html, docx, report, previews };
}

const summary = (b: Built) =>
  [
    `PDF: ${show(b.pdf)} (${b.report.pages} pág., ${b.report.a4 ? "A4" : "NO A4"})`,
    b.docx ? `DOCX: ${show(b.docx)}` : "",
    b.report.textChecked ? "Texto del PDF comprobado contra la fuente." : "Texto del PDF sin comprobar: falta pdftotext (poppler).",
    b.previews.length ? `Vista previa para revisar: ${b.previews.map(show).join(" ")}` : "Sin vista previa PNG (falta pdftoppm): abre el PDF para revisarlo.",
    "Míralo antes de enviarlo. No se envió nada.",
  ].filter(Boolean).join("\n");

function failOn(report: Built["report"]) {
  if (report.problems.length) throw new CvError(report.problems);
}

export async function run(argv: string[]): Promise<string> {
  const [cmd, ...rest] = argv;
  const { values: f, positionals } = parseArgs({
    args: rest,
    allowPositionals: true,
    options: {
      preset: { type: "string" }, lang: { type: "string" }, json: { type: "boolean" }, offer: { type: "string" },
      slug: { type: "string" }, variant: { type: "string" }, docx: { type: "boolean" },
    },
  });

  if (cmd === "init") {
    const r = init(f.preset, lang(f.lang, "es"));
    return r.created ? `Creado ${show(r.path)}. Siguiente: entrevista (bun run cv gaps).` : `${show(r.path)} ya existe; no lo toco.`;
  }
  if (cmd === "verify") {
    if (!positionals[0]) throw new CvError(["falta la ruta del PDF"]);
    const never = existsSync(factsPath()) ? loadFacts().never_include : [];
    const source = join(dirname(resolve(positionals[0])), "source", basename(positionals[0]).replace(/\.pdf$/i, ".json"));
    const r = verifyPdf(positionals[0], existsSync(source) ? readJson(source) : undefined, never);
    if (r.problems.length) throw new CvError(r.problems);
    return JSON.stringify(r, null, 2);
  }
  if (!["gaps", "check", "master", "build", "variant", "status"].includes(cmd ?? "")) return USAGE;

  const facts = loadFacts();
  const preset = loadPreset(facts.preset);

  if (cmd === "gaps") {
    const gaps = findGaps(facts, preset);
    if (f.json) return JSON.stringify(gaps, null, 2);
    if (!gaps.length) return "Sin brechas abiertas.";
    return [`Brechas abiertas: ${gaps.length}. Pregunta de a un bloque; empieza por estas:`, ...gaps.slice(0, 3).map((g, i) => `${i + 1}. [${g.type}] ${g.ask}`)].join("\n");
  }
  if (cmd === "check") {
    const problems = validateFacts(facts);
    if (problems.length) throw new CvError(problems);
    const checked: string[] = [];
    for (const l of LANGS) {
      if (!existsSync(masterPath(l))) continue;
      compose(facts, readJson<Master>(masterPath(l)), { preset });
      checked.push(`master.${l}`);
    }
    return `Fuente válida: ${facts.facts.length} hechos. Maestros válidos: ${checked.join(", ") || "ninguno todavía"}.`;
  }
  if (cmd === "master") {
    const l = lang(f.lang, facts.language);
    if (existsSync(masterPath(l))) return `${show(masterPath(l))} ya existe; edítalo.`;
    const problems = validateFacts(facts);
    if (problems.length) throw new CvError(problems);
    write(masterPath(l), draftMaster(facts, l));
    return `Borrador en ${show(masterPath(l))}. Escribe headline y summary citando ids de hechos, revisa la selección y ejecuta: bun run cv build --lang ${l}`;
  }
  if (cmd === "status") {
    const apps = join(cvDir(), "applications");
    const rows = (existsSync(apps) ? readdirSync(apps) : []).flatMap((slug) => {
      const meta = join(apps, slug, "build.json");
      if (!existsSync(meta)) return [];
      const b = readJson<{ source_hash: string; base: Lang; built_at: string }>(meta);
      const now = hash(factsPath(), masterPath(b.base), join(apps, slug, "variant.json"));
      return [`${slug}\t${now === b.source_hash ? "al día" : "DESACTUALIZADA: reconstruye"}\t${b.built_at}`];
    });
    return rows.join("\n") || "No hay variantes construidas.";
  }
  if (cmd === "variant") {
    if (!f.offer) throw new CvError(["falta --offer <oferta.json> con { company, role, language, text }"]);
    const offer = readJson<Offer>(f.offer);
    if (!offer.role?.trim() || !offer.text?.trim()) throw new CvError(["la oferta necesita role y text"]);
    const l = lang(f.lang ?? offer.language, facts.language);
    const slug = slugify(f.slug ?? `${offer.company ?? ""} ${offer.role}`);
    if (!slug) throw new CvError(["no puedo derivar un nombre de carpeta; usa --slug"]);
    const dir = variantDir(slug);
    const base = existsSync(masterPath(l)) ? l : facts.language;
    if (!existsSync(masterPath(base))) throw new CvError([`primero crea el CV maestro: bun run cv master --lang ${base}`]);
    const file = join(dir, "variant.json");
    // Una variante existente no se pisa: puede tener ajustes que el dueño ya aprobó.
    if (existsSync(file)) throw new CvError([`${show(dir)} ya existe. Edita su variant.json y offer.json, o usa otro --slug`]);
    mkdirSync(dir, { recursive: true });
    if (resolve(f.offer) !== resolve(dir, "offer.json")) copyFileSync(f.offer, join(dir, "offer.json"));
    write(file, { lang: l, base, offer: "offer.json", max_bullets: 4 } satisfies Variant);
    const m = matchOffer({ ...offer, language: l }, facts, preset);
    return [
      `Variante: ${show(dir)} (idioma ${l}, maestro ${base})`,
      `La oferta nombra y hay evidencia: ${m.found.join(", ") || "nada reconocido"}`,
      `La oferta nombra y NO consta (no se agrega; pregunta al dueño): ${m.missing.join(", ") || "nada reconocido"}`,
      "La tabla solo cubre el vocabulario conocido: lee la oferta completa.",
      base === l ? "" : `No hay master.${l}.json: añade headline y summary en "${l}" a variant.json.`,
      `Siguiente: bun run cv build --variant ${slug}`,
    ].filter(Boolean).join("\n");
  }
  // build
  if (f.variant) {
    const dir = variantDir(slugify(f.variant));
    const variant = readJson<Variant>(join(dir, "variant.json"));
    const offer = readJson<Offer>(join(dir, variant.offer));
    const master = readJson<Master>(masterPath(variant.base));
    const stem = `${slugify(facts.identity.name, true)}-CV-${slugify(offer.role, true)}`;
    const built = await render(facts, { master, variant, offer, preset, dir, stem, docx: f.docx });
    failOn(built.report);
    write(join(dir, "build.json"), { built_at: new Date().toISOString(), base: variant.base, lang: variant.lang, source_hash: hash(factsPath(), masterPath(variant.base), join(dir, "variant.json")), pdf: basename(built.pdf) });
    return summary(built);
  }
  const l = lang(f.lang, facts.language);
  const master = readJson<Master>(masterPath(l));
  const built = await render(facts, { master, preset, dir: join(cvDir(), "base/out"), stem: `${slugify(facts.identity.name, true)}-CV-${l}`, docx: f.docx });
  failOn(built.report);
  return summary(built);
}

if (import.meta.main) {
  try {
    console.log(await run(process.argv.slice(2)));
  } catch (e) {
    console.error(`error:\n${(e as Error).message}`);
    process.exit(1);
  }
}
