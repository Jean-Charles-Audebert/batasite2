/**
 * Ticket de caisse fictif pour la démo : une image WebP générée à partir d'un SVG (commerçant fictif).
 */
const escape = (text) => String(text).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

const euros = (amount) => `${amount.toFixed(2).replace(".", ",")} €`;

const receiptSvg = ({ shop, label, amount, day }) => `
<svg xmlns="http://www.w3.org/2000/svg" width="480" height="720" viewBox="0 0 480 720">
  <rect width="480" height="720" fill="#fbfaf6"/>
  <g font-family="DejaVu Sans Mono, Courier New, monospace" fill="#222">
    <text x="240" y="80" font-size="30" font-weight="bold" text-anchor="middle">${escape(shop)}</text>
    <text x="240" y="118" font-size="18" text-anchor="middle">12 rue de l'Exemple, Ville-Exemple</text>
    <text x="240" y="150" font-size="18" text-anchor="middle">Le ${escape(day.split("-").reverse().join("/"))}</text>
    <line x1="40" y1="190" x2="440" y2="190" stroke="#222" stroke-dasharray="6 6"/>
    <text x="40" y="250" font-size="20">${escape(label.slice(0, 32))}</text>
    <text x="440" y="300" font-size="20" text-anchor="end">${euros(amount)}</text>
    <line x1="40" y1="350" x2="440" y2="350" stroke="#222" stroke-dasharray="6 6"/>
    <text x="40" y="410" font-size="26" font-weight="bold">TOTAL TTC</text>
    <text x="440" y="410" font-size="26" font-weight="bold" text-anchor="end">${euros(amount)}</text>
    <text x="240" y="560" font-size="18" text-anchor="middle">Merci de votre visite</text>
    <text x="240" y="620" font-size="16" text-anchor="middle" fill="#a33">DOCUMENT FICTIF — DÉMONSTRATION</text>
  </g>
</svg>`;

const receiptImage = async (details) => {
  const sharp = require("sharp");
  return sharp(Buffer.from(receiptSvg(details))).webp({ quality: 80 }).toBuffer();
};

module.exports = { receiptImage };
