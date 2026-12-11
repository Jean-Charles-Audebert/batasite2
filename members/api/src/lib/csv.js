/**
 * CSV au format des tableurs français : séparateur « ; », guillemets si besoin, BOM UTF-8 pour Excel.
 * La lecture accepte aussi « , » et les tabulations (devinés sur la première ligne).
 */
const quote = (value) => {
  const text = value === null || value === undefined ? "" : String(value);
  return /[";\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

/** Lignes (tableaux de valeurs) -> texte CSV. */
const toCsv = (rows) => `﻿${rows.map((row) => row.map(quote).join(";")).join("\r\n")}\r\n`;

/** Texte CSV -> lignes (tableaux de chaînes), lignes vides ignorées. */
const parseCsv = (text) => {
  const source = text.replace(/^﻿/, "");
  const firstLine = source.split(/\r?\n/, 1)[0];
  const separator = [";", ",", "\t"].sort((a, b) => firstLine.split(b).length - firstLine.split(a).length)[0];
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < source.length; i += 1) {
    const c = source[i];
    if (quoted) {
      if (c === '"' && source[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === separator) {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && source[i + 1] === "\n") i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field || row.length) rows.push([...row, field]);
  return rows.filter((r) => r.some((v) => v.trim()));
};

module.exports = { toCsv, parseCsv };
