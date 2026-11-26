export { createActor, resolveCommand, resolveCornerStep, type Actor, type Movement } from "./model/actor";
export { resolveCornerStep as resolveCornerMove } from "./model/actor";
export { stances } from "./model/stances";
export { keyboardIntent, type KeyboardIntent } from "./lib/input";
export { default as PlayerControls } from "./ui/PlayerControls.vue";
