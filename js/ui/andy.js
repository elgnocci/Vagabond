// Andy, opción B (ilustración simple). Un SVG fijo; cada estado prende o apaga grupos.
const SVG_NS = 'http://www.w3.org/2000/svg';

const MARKUP = `
<g fill="#E6CFA6" class="ear-l"><ellipse cx="50" cy="112" rx="26" ry="54"/><circle cx="40" cy="160" r="14"/><circle cx="58" cy="150" r="12"/></g>
<g fill="#E6CFA6" class="ear-r"><ellipse cx="150" cy="112" rx="26" ry="54"/><circle cx="160" cy="160" r="14"/><circle cx="142" cy="150" r="12"/></g>
<g fill="#F4E5C8"><circle cx="100" cy="94" r="58"/><circle cx="70" cy="48" r="18"/><circle cx="96" cy="38" r="20"/><circle cx="124" cy="44" r="18"/><circle cx="142" cy="62" r="14"/><circle cx="58" cy="66" r="14"/></g>
<ellipse cx="100" cy="126" rx="34" ry="26" fill="#FCF3E2"/>
<g fill="#FCF3E2"><circle cx="84" cy="146" r="8"/><circle cx="100" cy="151" r="9"/><circle cx="116" cy="146" r="8"/></g>
<g fill="#C48D63" opacity=".55"><ellipse cx="78" cy="106" rx="5" ry="11"/><ellipse cx="122" cy="106" rx="5" ry="11"/></g>
<g data-s="open" class="eyes"><circle cx="80" cy="94" r="7.5" fill="#3A2618"/><circle cx="120" cy="94" r="7.5" fill="#3A2618"/><circle cx="82.5" cy="91.5" r="2.2" fill="#fff"/><circle cx="122.5" cy="91.5" r="2.2" fill="#fff"/></g>
<g data-s="sleep" fill="none" stroke="#3A2618" stroke-width="3" stroke-linecap="round"><path d="M72 96 q8 6 16 0"/><path d="M112 96 q8 6 16 0"/></g>
<g data-s="worry" fill="none" stroke="#7A5A40" stroke-width="3" stroke-linecap="round"><path d="M70 84 L88 78"/><path d="M130 84 L112 78"/></g>
<ellipse cx="100" cy="114" rx="12" ry="9" fill="#4A3024"/>
<g data-s="happy"><path d="M88 128 q12 10 24 0" fill="none" stroke="#4A3024" stroke-width="3" stroke-linecap="round"/><path d="M94 132 q6 20 12 0 z" fill="#E57F8C"/></g>
<path data-s="worry" d="M90 135 q10 -7 20 0" fill="none" stroke="#4A3024" stroke-width="3" stroke-linecap="round"/>
<path data-s="sleep" d="M94 131 q6 4 12 0" fill="none" stroke="#4A3024" stroke-width="3" stroke-linecap="round"/>
<g data-s="sleep" class="zz" fill="#8C7BC9" font-family="Roboto Flex, sans-serif" font-weight="700"><text x="150" y="40" font-size="22">z</text><text x="166" y="22" font-size="16">z</text></g>
<path data-s="heart" class="heart" d="M168 40 c-6 -10 -22 -6 -18 6 c2 6 10 10 18 16 c8 -6 16 -10 18 -16 c4 -12 -12 -16 -18 -6 z" fill="#E57F8C"/>`;

const STATES = {
  contento: { open: 1, happy: 1, label: 'Andy, contento' },
  durmiendo: { sleep: 1, label: 'Andy, durmiendo' },
  preocupado: { open: 1, worry: 1, label: 'Andy, algo preocupado' },
  feliz_de_verte: { open: 1, happy: 1, heart: 1, label: 'Andy, feliz de verle' },
};

// El marcado es fijo y propio (no viene de datos), por eso se puede usar como plantilla.
let template = null;
function build() {
  if (!template) {
    template = document.createElementNS(SVG_NS, 'svg');
    template.setAttribute('viewBox', '0 0 200 200');
    template.setAttribute('role', 'img');
    template.innerHTML = MARKUP;
  }
  return template.cloneNode(true);
}

export function renderAndy(el, mood) {
  const state = STATES[mood] ?? STATES.contento;
  let svg = el.querySelector('svg');
  if (!svg) {
    svg = build();
    el.append(svg);
  }
  svg.setAttribute('aria-label', state.label);
  svg.dataset.mood = mood;
  for (const g of svg.querySelectorAll('[data-s]')) g.style.opacity = state[g.dataset.s] ? '1' : '0';
}

// Andy mueve las orejas: «guardado».
export function wagAndy(el) {
  const svg = el.querySelector('svg');
  if (!svg) return;
  svg.classList.remove('wag');
  void svg.getBoundingClientRect(); // reinicia la animación
  svg.classList.add('wag');
  setTimeout(() => svg.classList.remove('wag'), 1000);
}
