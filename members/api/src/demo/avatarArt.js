/**
 * Avatars illustrés de démonstration (dessins simples générés, jamais de vraies photos).
 */
const SKIN = ["#f6d2b8", "#eab38f", "#d39a6a", "#a86b45", "#7a4a2b", "#5a3520"];
const HAIR = ["#1f1a17", "#4a2f1f", "#8a5a2b", "#c99a52", "#d9d4cf", "#b8432e"];
const BG = ["#c8282d", "#f2b544", "#2f7d6d", "#3b5ba5", "#8e44ad", "#e06c3c", "#4c9a2a", "#d14d72"];
const SHIRT = ["#111111", "#c8282d", "#ffffff"];

const svgAvatar = (rand) => {
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const skin = pick(SKIN);
  const hair = pick(HAIR);
  const bg = pick(BG);
  const shirt = pick(SHIRT);
  const hairStyle = Math.floor(rand() * 4);
  const glasses = rand() < 0.25;
  const smile = 8 + Math.floor(rand() * 10);

  const hairShapes = [
    `<path d="M156 210 Q160 120 256 112 Q352 120 356 210 Q330 160 256 158 Q182 160 156 210Z" fill="${hair}"/>`,
    `<path d="M150 250 Q140 110 256 104 Q372 110 362 250 L362 330 Q340 300 342 220 Q300 170 256 170 Q212 170 170 220 Q172 300 150 330Z" fill="${hair}"/>`,
    `<circle cx="256" cy="150" r="70" fill="${hair}"/><path d="M160 215 Q170 140 256 132 Q342 140 352 215 Q320 175 256 172 Q192 175 160 215Z" fill="${hair}"/>`,
    `<path d="M170 190 Q200 130 256 128 Q312 130 342 190 Q300 168 256 166 Q212 168 170 190Z" fill="${hair}"/>`,
  ];

  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="${bg}"/>
  <path d="M96 512 Q110 380 256 372 Q402 380 416 512Z" fill="${shirt}"/>
  <path d="M206 372 L256 430 L306 372Z" fill="${skin}"/>
  <rect x="226" y="320" width="60" height="70" rx="20" fill="${skin}"/>
  <ellipse cx="256" cy="240" rx="100" ry="112" fill="${skin}"/>
  ${hairShapes[hairStyle]}
  <circle cx="220" cy="246" r="9" fill="#2b2b2b"/>
  <circle cx="292" cy="246" r="9" fill="#2b2b2b"/>
  ${glasses ? `<g fill="none" stroke="#2b2b2b" stroke-width="6"><circle cx="220" cy="246" r="26"/><circle cx="292" cy="246" r="26"/><path d="M246 246 H266"/></g>` : ""}
  <path d="M222 ${296} Q256 ${296 + smile * 2} 290 ${296}" fill="none" stroke="#7a2e22" stroke-width="7" stroke-linecap="round"/>
</svg>`;
};

module.exports = { svgAvatar };
