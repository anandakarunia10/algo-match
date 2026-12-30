import { FLOWCHART_DATA } from "../data/flowchartData.js";
import { playClick, playCorrect } from "../utils/audio.js";

const SYMBOLS = ["decision", "io", "connector", "process", "terminator"].map((id) =>
  FLOWCHART_DATA.find((item) => item.id === id)
);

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
