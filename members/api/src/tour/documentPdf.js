/**
 * Devis, factures et avoirs au format PDF (A4) : en-tête de l'association, client, objet, lignes et total, conditions,
 * mentions légales en pied de page. Le devis ajoute un cadre « Bon pour accord » ; un brouillon de devis ou une
 * facture annulée porte un filigrane.
 */
const PDFDocument = require("pdfkit");

const MARGIN = 50;
const GREY = "#666666";
const LINE = "#dddddd";
// Les polices standard du PDF ne connaissent pas l'espace fine insécable des nombres français
const plain = (text) => String(text ?? "").replace(/[  ]/g, " ");
const EURO = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });
const euros = (n) => plain(EURO.format(n));
const quantity = (n) => plain(new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(n));
const longDay = (iso) =>
  iso &&
  new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${iso}T00:00:00Z`),
  );
const lines = (...parts) => parts.filter(Boolean).join("\n");
const cityLine = (who) => [who.postalCode, who.city].filter(Boolean).join(" ");

// Colonnes du tableau : désignation, quantité, prix unitaire, montant
const columns = (doc) => {
  const right = doc.page.width - MARGIN;
  return { label: [MARGIN, 265], qty: [MARGIN + 270, 50], unit: [MARGIN + 325, 80], amount: [right - 90, 90] };
};

const header = (doc, org, heading, meta) => {
  const top = MARGIN;
  doc.font("Helvetica-Bold").fontSize(15).fillColor("black").text(plain(org.name), MARGIN, top, { width: 280 });
  doc
    .font("Helvetica")
    .fontSize(9)
    .fillColor(GREY)
    .text(
      plain(
        lines(
          org.address,
          cityLine(org),
          [org.phone, org.email].filter(Boolean).join(" · "),
          org.website,
          org.siret && `SIRET ${org.siret}`,
          org.rna && `RNA ${org.rna}`,
        ),
      ),
      { width: 280 },
    );
  const leftBottom = doc.y;

  const x = doc.page.width - MARGIN - 200;
  doc.font("Helvetica-Bold").fontSize(20).fillColor("black").text(heading, x, top, { width: 200, align: "right" });
  doc
    .font("Helvetica")
    .fontSize(10)
    .text(plain(lines(...meta)), x, doc.y + 2, { width: 200, align: "right" });
  return Math.max(leftBottom, doc.y);
};

const clientBox = (doc, client, contact, y) => {
  const x = doc.page.width - MARGIN - 230;
  const text = plain(
    lines(
      contact && `À l'attention de ${contact.name}${contact.role ? ` (${contact.role})` : ""}`,
      client.address,
      cityLine(client),
      client.siret && `SIRET ${client.siret}`,
    ),
  );
  doc.font("Helvetica-Bold").fontSize(11);
  const height =
    doc.heightOfString(plain(client.name), { width: 210 }) +
    doc.font("Helvetica").fontSize(9).heightOfString(text, { width: 210 }) +
    20;
  doc.roundedRect(x, y, 230, height, 4).strokeColor(LINE).stroke();
  doc
    .font("Helvetica-Bold")
    .fontSize(11)
    .fillColor("black")
    .text(plain(client.name), x + 10, y + 10, { width: 210 });
  doc.font("Helvetica").fontSize(9).fillColor(GREY).text(text, { width: 210 });
  return y + height;
};

const subject = (doc, data, whenLabel, y) => {
  doc
    .font("Helvetica-Bold")
    .fontSize(11)
    .fillColor("black")
    .text(plain(`Objet : ${data.title}`), MARGIN, y);
  const when = [data.eventDay && `${whenLabel} ${longDay(data.eventDay)}`, data.place].filter(Boolean).join(" · ");
  if (when) doc.font("Helvetica").fontSize(10).fillColor(GREY).text(plain(when));
  return doc.y + 14;
};

const row = (doc, y, cells, { bold = false } = {}) => {
  const c = columns(doc);
  doc
    .font(bold ? "Helvetica-Bold" : "Helvetica")
    .fontSize(10)
    .fillColor("black");
  const height = Math.max(...Object.entries(cells).map(([key, text]) => doc.heightOfString(text, { width: c[key][1] })));
  for (const [key, text] of Object.entries(cells)) {
    doc.text(text, c[key][0], y, { width: c[key][1], align: key === "label" ? "left" : "right" });
  }
  return y + height + 8;
};

const rule = (doc, y) =>
  doc
    .moveTo(MARGIN, y - 4)
    .lineTo(doc.page.width - MARGIN, y - 4)
    .strokeColor(LINE)
    .stroke();

const table = (doc, data, y) => {
  y = row(doc, y, { label: "Désignation", qty: "Qté", unit: "Prix unitaire", amount: "Montant" }, { bold: true });
  for (const l of data.lines) {
    if (y > doc.page.height - 200) {
      doc.addPage();
      y = MARGIN;
    }
    rule(doc, y);
    y = row(doc, y, { label: plain(l.label), qty: quantity(l.quantity), unit: euros(l.unitPrice), amount: euros(l.amount) });
  }
  rule(doc, y);
  return row(doc, y + 4, { unit: "Total", amount: euros(data.total) }, { bold: true }) + 10;
};

const paragraph = (doc, title, text, y) => {
  if (!text) return y;
  doc.font("Helvetica-Bold").fontSize(10).fillColor("black").text(title, MARGIN, y);
  doc
    .font("Helvetica")
    .fontSize(9)
    .fillColor(GREY)
    .text(plain(text), { width: doc.page.width - 2 * MARGIN });
  return doc.y + 12;
};

const signature = (doc, y) => {
  if (y > doc.page.height - 190) {
    doc.addPage();
    y = MARGIN;
  }
  const x = doc.page.width - MARGIN - 230;
  doc.roundedRect(x, y, 230, 90, 4).strokeColor(LINE).stroke();
  doc
    .font("Helvetica")
    .fontSize(9)
    .fillColor(GREY)
    .text("Bon pour accord\nDate, nom, signature et cachet du client", x + 10, y + 8, { width: 210 });
};

const footer = (doc, org) => {
  const text = plain(
    lines(org.legalNotes, [org.name, org.siret && `SIRET ${org.siret}`, org.rna && `RNA ${org.rna}`].filter(Boolean).join(" · ")),
  );
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    const bottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0; // écrire dans la marge sans créer de page
    doc
      .font("Helvetica")
      .fontSize(8)
      .fillColor(GREY)
      .text(text, MARGIN, doc.page.height - 45, { width: doc.page.width - 2 * MARGIN, align: "center" });
    doc.page.margins.bottom = bottom;
  }
};

const watermark = (doc, text) => {
  doc.save();
  doc.rotate(-35, { origin: [doc.page.width / 2, doc.page.height / 2] });
  doc
    .font("Helvetica-Bold")
    .fontSize(90)
    .fillColor("#cc0000")
    .fillOpacity(0.08)
    .text(text, 0, doc.page.height / 2 - 45, { width: doc.page.width, align: "center" });
  doc.restore();
};

/**
 * Document PDF à envoyer dans un flux (doc.pipe(res)) ; il est déjà terminé (doc.end()).
 * spec : heading, meta (lignes sous le titre), data (title, eventDay, place, contact, lines, total), whenLabel,
 * paragraphs ([titre, texte]), signature, watermark.
 */
const documentPdf = (spec, client, org) => {
  const doc = new PDFDocument({
    size: "A4",
    margin: MARGIN,
    bufferPages: true,
    info: { Title: plain(`${spec.heading} ${spec.data.number} — ${spec.data.title}`), Author: plain(org.name) },
  });
  if (spec.watermark) watermark(doc, spec.watermark);
  let y = header(doc, org, spec.heading, spec.meta) + 20;
  y = clientBox(doc, client, spec.data.contact, y) + 24;
  y = subject(doc, spec.data, spec.whenLabel, y);
  y = table(doc, spec.data, y);
  for (const [title, text] of spec.paragraphs) y = paragraph(doc, title, text, y);
  if (spec.signature) signature(doc, y + 6);
  footer(doc, org);
  doc.end();
  return doc;
};

const quotePdf = (quote, client, org) =>
  documentPdf(
    {
      heading: "DEVIS",
      meta: [
        `N° ${quote.number}`,
        quote.issuedOn ? `Date : ${longDay(quote.issuedOn)}` : "Brouillon, non envoyé",
        quote.validUntil && `Valable jusqu'au ${longDay(quote.validUntil)}`,
      ],
      data: quote,
      whenLabel: "Prestation prévue le",
      paragraphs: [
        ["Précisions", quote.notes],
        ["Conditions", org.quoteTerms],
      ],
      signature: true,
      watermark: quote.status === "brouillon" && "BROUILLON",
    },
    client,
    org,
  );

const invoicePdf = (invoice, client, org) =>
  documentPdf(
    {
      heading: "FACTURE",
      meta: [
        `N° ${invoice.number}`,
        `Date : ${longDay(invoice.issuedOn)}`,
        `Échéance : ${longDay(invoice.dueOn)}`,
        invoice.quote && `Devis n° ${invoice.quote.number}`,
      ],
      data: invoice,
      whenLabel: "Prestation du",
      paragraphs: [
        ["Précisions", invoice.notes],
        ["Règlement", org.invoiceTerms],
      ],
      watermark: invoice.status === "annulee" && "ANNULÉE",
    },
    client,
    org,
  );

// Avoir d'une facture annulée : il en reprend les lignes en négatif, pour son montant total
const negative = (n) => (n ? -n : 0);
const creditNotePdf = (invoice, client, org) =>
  documentPdf(
    {
      heading: "AVOIR",
      meta: [
        `N° ${invoice.creditNote.number}`,
        `Date : ${longDay(invoice.creditNote.issuedOn)}`,
        `Annule la facture n° ${invoice.number}`,
        `du ${longDay(invoice.issuedOn)}`,
      ],
      data: {
        ...invoice,
        number: invoice.creditNote.number,
        lines: invoice.lines.map((l) => ({ ...l, unitPrice: negative(l.unitPrice), amount: negative(l.amount) })),
        total: negative(invoice.total),
      },
      whenLabel: "Prestation du",
      paragraphs: [["Motif", invoice.cancelReason]],
    },
    client,
    org,
  );

module.exports = { quotePdf, invoicePdf, creditNotePdf };
