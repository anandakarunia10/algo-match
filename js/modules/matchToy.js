import { FLOWCHART_DATA } from "../data/flowchartData.js";
import { playClick, playCorrect } from "../utils/audio.js";

const SYMBOLS = ["decision", "io", "connector", "process", "terminator"].map((id) =>
  FLOWCHART_DATA.find((item) => item.id === id)
);

function spawnBurst(toy) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const burst = document.createElement("span");
  burst.className = "match-burst";
  burst.setAttribute("aria-hidden", "true");
  burst.innerHTML = [...SYMBOLS, ...SYMBOLS].map((item) => item.svg).join("");
  toy.append(burst);

  [...burst.children].forEach((svg, i) => {
    const angle = (i / burst.children.length) * Math.PI * 2;
    const distance = i % 2 ? 64 : 92;
    const x = Math.cos(angle) * distance;
    const y = Math.sin(angle) * distance;
    svg.animate(
      [
        { transform: "scale(0.3)", opacity: 1 },
        { transform: `translate(${x}px, ${y}px) scale(0.8) rotate(${i % 2 ? 120 : -120}deg)`, opacity: 1, offset: 0.6 },
        { transform: `translate(${x * 1.15}px, ${y * 1.15 + 26}px) scale(0.5) rotate(${i % 2 ? 200 : -200}deg)`, opacity: 0 },
      ],
      { duration: 900, easing: "ease-out", fill: "forwards" }
    );
  });
  setTimeout(() => burst.remove(), 900);
}

export function initSiluetParallax() {
  const page = document.getElementById("page-portal");
  if (!page || !window.matchMedia("(hover: hover) and (prefers-reduced-motion: no-preference)").matches) return;
  page.addEventListener("pointermove", (e) => {
    page.style.setProperty("--mx", (e.clientX / window.innerWidth - 0.5).toFixed(2));
    page.style.setProperty("--my", (e.clientY / window.innerHeight - 0.5).toFixed(2));
  });
}

export function initMatchToy() {
  const toy = document.getElementById("match-toy");
  if (!toy) return;

  const btn = toy.querySelector(".match-btn");
  const piece = toy.querySelector(".match-piece");
  const slot = toy.querySelector(".match-slot");
  const label = toy.querySelector(".match-label");
  let index = 0;
  let timer = null;

  const showSymbol = () => {
    piece.innerHTML = SYMBOLS[index].svg;
    slot.innerHTML = SYMBOLS[index].svg;
    toy.dataset.slot = toy.dataset.piece === "left" ? "right" : "left";
    toy.dataset.state = "loose";
  };

  const nextSymbol = () => {
    clearTimeout(timer);
    index = (index + 1) % SYMBOLS.length;
    label.textContent = "";
    showSymbol();
  };

  const land = () => {
    toy.dataset.state = "matched";
    label.textContent = SYMBOLS[index].name;
    playCorrect();
    spawnBurst(toy);
    timer = setTimeout(nextSymbol, 1600);
  };

  btn.addEventListener("click", () => {
    if (toy.dataset.state === "moving") return;
    if (toy.dataset.state === "matched") nextSymbol();
    playClick();
    label.textContent = "";
    toy.dataset.state = "moving";
    toy.dataset.piece = toy.dataset.slot;
    timer = setTimeout(land, 750);
  });

  showSymbol();
}
