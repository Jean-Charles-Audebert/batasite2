#!/usr/bin/env node
/**
 * Contrôle d'isolation entre le site vitrine et l'application membres (lancé en CI).
 *  1. members/ n'importe jamais back/ ni front/
 *  2. back/ et front/ n'importent jamais members/
 *  3. shared/ n'utilise que des modules intégrés à Node (aucune dépendance npm, aucune donnée métier)
 */
const fs = require("fs");
const path = require("path");
const { builtinModules } = require("module");

const ROOT = path.resolve(__dirname, "..");
const IMPORT_RE = /(?:require\(\s*|from\s+|import\(\s*)["']([^"']+)["']/g;

const listFiles = (dir) => {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (["node_modules", "dist", "dev-dist", "uploads"].includes(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(full));
    else if (/\.(c?js|jsx|mjs)$/.test(entry.name)) out.push(full);
  }
  return out;
};

const imports = (file) => [...fs.readFileSync(file, "utf8").matchAll(IMPORT_RE)].map((m) => m[1]);
const resolvesInto = (file, spec, area) =>
  spec.startsWith(".") && path.resolve(path.dirname(file), spec).startsWith(path.join(ROOT, area) + path.sep);

const errors = [];
const rel = (f) => path.relative(ROOT, f);

for (const file of listFiles(path.join(ROOT, "members"))) {
  for (const spec of imports(file)) {
    if (resolvesInto(file, spec, "back") || resolvesInto(file, spec, "front")) {
      errors.push(`${rel(file)} importe le site vitrine : ${spec}`);
    }
  }
}
for (const area of ["back", "front"]) {
  for (const file of listFiles(path.join(ROOT, area))) {
    for (const spec of imports(file)) {
      if (resolvesInto(file, spec, "members")) errors.push(`${rel(file)} importe l'appli membres : ${spec}`);
    }
  }
}
const builtins = new Set(builtinModules.flatMap((m) => [m, `node:${m}`]));
for (const file of listFiles(path.join(ROOT, "shared"))) {
  for (const spec of imports(file)) {
    if (spec.startsWith(".")) {
      if (!path.resolve(path.dirname(file), spec).startsWith(path.join(ROOT, "shared"))) {
        errors.push(`${rel(file)} sort de shared/ : ${spec}`);
      }
    } else if (!builtins.has(spec)) {
      errors.push(`${rel(file)} utilise une dépendance npm interdite dans shared/ : ${spec}`);
    }
  }
}

if (errors.length) {
  console.error("✗ Isolation non respectée :\n  " + errors.join("\n  "));
  process.exit(1);
}
console.log("✓ Isolation site vitrine / appli membres respectée");
