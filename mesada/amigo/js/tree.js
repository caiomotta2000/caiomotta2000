/* v2.0.0 — Árvore do dinheiro (SVG inline, sem dependências).
 * moneyTreeSVG({ stage: 0..5, fruits: n, size, mini })
 *  stage: cresce com o saldo do Banco do Papai (ou do pote Guardar no perfil Simples)
 *  fruits: uma moedinha dourada por crédito de juros (limitada pelo tamanho da copa) */
(function (g) {
  'use strict';
  // copas (círculos) por estágio: [cx, cy, r]
  const CANOPY = {
    2: [[150, 150, 34]],
    3: [[150, 118, 44], [118, 140, 30], [182, 140, 30]],
    4: [[150, 92, 50], [108, 120, 38], [192, 120, 38], [128, 76, 32], [174, 76, 32]],
    5: [[150, 70, 56], [100, 104, 44], [200, 104, 44], [118, 56, 38], [184, 56, 38], [70, 132, 30], [230, 132, 30]]
  };
  const TRUNK = { 2: [150, 214, 150, 168, 9], 3: [150, 214, 150, 140, 14], 4: [150, 214, 150, 110, 18], 5: [150, 214, 150, 92, 22] };
  const FRUIT_CAP = { 0: 0, 1: 0, 2: 3, 3: 6, 4: 11, 5: 18 };

  function fruitSpots(stage) {
    const circles = CANOPY[stage] || [];
    const spots = [];
    // espalha pontos dentro de cada círculo (ângulo de ouro), alternando entre as copas
    for (let k = 0; spots.length < FRUIT_CAP[stage] && k < 40; k++) {
      circles.forEach((c, i) => {
        if (spots.length >= FRUIT_CAP[stage]) return;
        const n = k + i * 0.37;
        const a = n * 2.39996;
        const rr = c[2] * (0.35 + 0.45 * ((k % 3) / 2));
        spots.push([c[0] + Math.cos(a) * rr, c[1] + Math.sin(a) * rr * 0.85]);
      });
    }
    return spots;
  }

  function moneyTreeSVG(opts) {
    opts = opts || {};
    const stage = Math.max(0, Math.min(5, opts.stage | 0));
    const fruitsWanted = Math.max(0, opts.fruits | 0);
    const size = opts.size || 260;
    const spots = fruitSpots(stage);
    const nFruits = Math.min(fruitsWanted, spots.length);
    let plant = '';
    if (stage === 0) {
      plant = `<g class="tree-seed"><ellipse cx="150" cy="208" rx="11" ry="8" fill="#8d6e63"/><circle cx="150" cy="200" r="9" fill="#ffca28" stroke="#f57f17" stroke-width="2"/><text x="150" y="204" font-size="10" text-anchor="middle" fill="#8d4b00" font-weight="900">$</text></g>`;
    } else if (stage === 1) {
      plant = `<g class="tree-sway"><path d="M150 214 Q148 196 150 180" stroke="#5d9b3a" stroke-width="5" fill="none" stroke-linecap="round"/>
        <path d="M150 188 Q130 176 124 160 Q144 162 150 186Z" fill="#7cc348"/><path d="M150 184 Q170 170 178 156 Q158 158 150 182Z" fill="#8bd35a"/></g>`;
    } else {
      const t = TRUNK[stage];
      const branches = stage >= 4 ? `<path d="M150 ${t[3] + 40} Q128 ${t[3] + 26} 112 ${t[3] + 22}" stroke="#795548" stroke-width="${t[4] * 0.45}" fill="none" stroke-linecap="round"/><path d="M150 ${t[3] + 34} Q172 ${t[3] + 20} 190 ${t[3] + 18}" stroke="#795548" stroke-width="${t[4] * 0.45}" fill="none" stroke-linecap="round"/>` : '';
      const canopy = (CANOPY[stage] || []).map((c, i) => `<circle cx="${c[0]}" cy="${c[1]}" r="${c[2]}" fill="${i % 2 ? '#66bb6a' : '#4caf50'}"/>`).join('');
      const shine = (CANOPY[stage] || []).slice(0, 3).map(c => `<circle cx="${c[0] - c[2] * 0.35}" cy="${c[1] - c[2] * 0.4}" r="${c[2] * 0.28}" fill="#a5d6a7" opacity=".55"/>`).join('');
      const fruits = spots.slice(0, nFruits).map((p, i) => `<g class="fruit" style="--d:${(i * 0.12).toFixed(2)}s"><circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="9" fill="#ffca28" stroke="#f9a825" stroke-width="2.5"/><text x="${p[0].toFixed(1)}" y="${(p[1] + 3.6).toFixed(1)}" font-size="10" text-anchor="middle" fill="#8d4b00" font-weight="900">$</text></g>`).join('');
      plant = `<path d="M${t[0]} ${t[1]} L${t[2]} ${t[3]}" stroke="#8d6e63" stroke-width="${t[4]}" stroke-linecap="round"/>${branches}
        <g class="tree-sway">${canopy}${shine}${fruits}</g>`;
    }
    const sparkles = stage >= 3 && !opts.mini ? `<g class="sparkles"><text x="44" y="60" font-size="18">✨</text><text x="244" y="44" font-size="14">✨</text></g>` : '';
    const sun = opts.mini ? '' : `<circle class="tree-sun" cx="262" cy="30" r="16" fill="#ffe082"/>`;
    return `<svg class="money-tree stage-${stage} ${opts.mini ? 'mini' : ''}" width="${size}" height="${Math.round(size * 0.8)}" viewBox="0 0 300 240" role="img" aria-label="${opts.label || 'tree'}">
      ${sun}${sparkles}
      <ellipse cx="150" cy="220" rx="${opts.mini ? 90 : 120}" ry="16" fill="#a1887f"/><ellipse cx="150" cy="216" rx="${opts.mini ? 80 : 108}" ry="10" fill="#8bc34a"/>
      ${plant}
    </svg>`;
  }

  g.moneyTreeSVG = moneyTreeSVG;
  g.MoneyTree = { FRUIT_CAP, fruitSpots };
})(typeof window !== 'undefined' ? window : globalThis);
