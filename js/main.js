import { loadProgress } from "./utils/storage.js";
import { initAudioToggle, initBacksound } from "./utils/audio.js";
import { initNavigation } from "./modules/navigation.js";
import { initMateriTabs, renderPanduan, renderLevelCards } from "./modules/renderPages.js";
import { initMatchToy, initSiluetParallax } from "./modules/matchToy.js";

document.addEventListener("DOMContentLoaded", () => {
  loadProgress();
  initAudioToggle();
  initBacksound();
  initNavigation();
  initMatchToy();
  initSiluetParallax();
  initMateriTabs();
  renderPanduan();
  renderLevelCards();
});