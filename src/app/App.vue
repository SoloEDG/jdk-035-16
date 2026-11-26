<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef } from "vue";
import { Aperture, RotateCcw } from "lucide-vue-next";
import { archive, cornerMatchesCell, cornerRoutesFrom, listWallCorners, MapLegend, SceneMap } from "@/features/map";
import type { WallCorner } from "@/features/map";
import { keyboardIntent, PlayerControls } from "@/features/player";
import { PatrolPanel } from "@/features/patrol";
import { AlertPanel, previewCorner, visibleCells } from "@/features/alert";
import { EventLog, MissionPanel, phaseLabels } from "@/features/mission";
import type { Cell } from "@/shared/grid";
import type { Command, Stance } from "@/shared/world";
import { applyCommand, startSession } from "./session";

const session = shallowRef(startSession());
const cornerArmed = ref(false);
const selectedCornerId = ref<string | null>(null);
const hoveredCornerId = ref<string | null>(null);

const finished = computed(() => session.value.objective.phase === "escaped" || session.value.objective.phase === "caught");
const mapGuards = computed(() => session.value.guards.map((guard) => ({
  id: guard.route.id, cell: guard.cell, facing: guard.facing, mode: guard.mode, target: guard.target
})));
const visibility = computed(() => visibleCells(archive, mapGuards.value));
const wallCorners = computed<readonly WallCorner[]>(() => listWallCorners(archive));
const cornerOptions = computed(() =>
  finished.value || session.value.actor.stance !== "crouch"
    ? []
    : cornerRoutesFrom(archive, session.value.actor.cell, 1)
);
const selectedAction = computed(() => cornerOptions.value.find((corner) => corner.id === selectedCornerId.value) ?? null);
function asPreviewRoute(cornerId: string | null) {
  if (!cornerId) return null;
  const actionable = cornerOptions.value.find((corner) => corner.id === cornerId);
  if (actionable) return actionable;
  const wallCorner = wallCorners.value.find((corner) => corner.id === cornerId);
  // Preview a geometric corner even when the actor is not currently aligned with its first edge.
  return wallCorner ? { ...wallCorner, origin: wallCorner.firstCell, firstSteps: [], approachDistance: 0 } : null;
}
const selectedCorner = computed(() => asPreviewRoute(selectedCornerId.value));
const previewCornerRoute = computed(() => asPreviewRoute(selectedCornerId.value ?? hoveredCornerId.value));
const cornerMarkers = computed<readonly WallCorner[]>(() => cornerArmed.value ? wallCorners.value : cornerOptions.value);
const cornerPreview = computed(() =>
  previewCornerRoute.value ? previewCorner(archive, mapGuards.value, previewCornerRoute.value) : null
);
const cornerReady = computed(() =>
  !finished.value && session.value.actor.stance === "crouch" && selectedAction.value !== null
);
const cornerLabel = computed(() => {
  if (!cornerArmed.value) return null;
  if (!selectedCorner.value) return "点击地图上的 ⌐ 标记，或点击任意外角格";
  if (!selectedAction.value) return "已预览外角；请从与第一条边对齐的相邻格发起，或改选高亮转角";
  const preview = cornerPreview.value;
  const middle = preview?.segments.find((segment) => segment.segment === "middle");
  if (middle?.state === "visible") return "预览：中段会被看见，起终点按墙后遮挡显示";
  if (middle?.state === "partial") return "预览：守卫只能看见伸出角外的身体部分";
  return "预览：该外角当前未暴露";
});

function send(command: Command) {
  session.value = applyCommand(session.value, command);
}

function resetSession() {
  session.value = startSession();
  cornerArmed.value = false;
  selectedCornerId.value = null;
  hoveredCornerId.value = null;
}

function setStance(stance: Stance) {
  if (finished.value) return;
  session.value = { ...session.value, actor: { ...session.value.actor, stance } };
  if (stance !== "crouch") {
    cornerArmed.value = false;
    selectedCornerId.value = null;
  }
}

function toggleCornerMode() {
  if (finished.value) return;
  if (!cornerArmed.value) {
    if (session.value.actor.stance !== "crouch") {
      session.value = { ...session.value, actor: { ...session.value.actor, stance: "crouch" } };
    }
    cornerArmed.value = true;
    return;
  }
  cornerArmed.value = false;
  selectedCornerId.value = null;
}

function cornerHotkey() {
  if (finished.value) return;
  if (!cornerArmed.value) {
    toggleCornerMode();
    if (cornerOptions.value.length === 1) selectedCornerId.value = cornerOptions.value[0].id;
    return;
  }
  if (cornerReady.value) {
    executeCorner();
    return;
  }
  if (cornerOptions.value.length === 1) {
    selectedCornerId.value = cornerOptions.value[0].id;
    return;
  }
  toggleCornerMode();
}

function selectCorner(cornerId: string) {
  if (finished.value) return;
  cornerArmed.value = true;
  selectedCornerId.value = cornerId;
}

function hoverCorner(cornerId: string | null) {
  hoveredCornerId.value = cornerId;
}

function hoverCell(cell: Cell) {
  if (finished.value) return;
  const actionable = cornerOptions.value.find((corner) => cornerMatchesCell(corner, cell));
  if (actionable) {
    hoveredCornerId.value = actionable.id;
    return;
  }
  if (!cornerArmed.value) return;
  const geometric = wallCorners.value.find((corner) => cornerMatchesCell(corner, cell));
  hoveredCornerId.value = geometric?.id ?? null;
}

function selectCell(cell: Cell) {
  if (finished.value) return;
  const matches = cornerOptions.value.filter((corner) => cornerMatchesCell(corner, cell));
  if (matches.length) {
    cornerArmed.value = true;
    const currentIndex = matches.findIndex((corner) => corner.id === selectedCornerId.value);
    const next = matches[(currentIndex + 1) % matches.length] ?? matches[0];
    selectedCornerId.value = next.id;
    return;
  }

  const geometricMatches = wallCorners.value.filter((corner) => cornerMatchesCell(corner, cell));
  if (geometricMatches.length) {
    cornerArmed.value = true;
    const currentIndex = geometricMatches.findIndex((corner) => corner.id === selectedCornerId.value);
    const next = geometricMatches[(currentIndex + 1) % geometricMatches.length] ?? geometricMatches[0];
    selectedCornerId.value = next.id;
    return;
  }

  if (cornerArmed.value) selectedCornerId.value = null;
}

function executeCorner() {
  const route = selectedAction.value;
  if (!route || !cornerReady.value) return;
  send({ type: "corner-step", corner: route.corner, cornerId: route.id, along: route.approach });
  cornerArmed.value = false;
  selectedCornerId.value = null;
  hoveredCornerId.value = null;
}

function onKeydown(event: KeyboardEvent) {
  const intent = keyboardIntent(event);
  if (!intent?.command && !intent?.stance && !intent?.corner) return;
  event.preventDefault();
  if (intent.command) send(intent.command);
  if (intent.stance) setStance(intent.stance);
  if (intent.corner === "toggle") cornerHotkey();
  if (intent.corner === "cancel") {
    cornerArmed.value = false;
    selectedCornerId.value = null;
    hoveredCornerId.value = null;
  }
}

onMounted(() => window.addEventListener("keydown", onKeydown));
onUnmounted(() => window.removeEventListener("keydown", onKeydown));
</script>

<template>
  <header class="masthead">
    <div class="masthead-inner">
      <div class="wordmark"><Aperture :size="23" /><span>NIGHT CIRCUIT</span><small>午夜回路</small></div>
      <button class="reset" type="button" @click="resetSession"><RotateCcw :size="15" />重开</button>
    </div>
  </header>
  <main class="workspace">
    <div class="heading">
      <h1>{{ archive.name }}</h1>
      <span class="turn" data-turn>回合 <b>{{ String(session.turn).padStart(2, '0') }}</b></span>
    </div>
    <div class="workspace-columns">
      <section class="board" aria-label="行动区">
        <SceneMap :level="archive" :player="session.actor" :guards="mapGuards" :visibility="visibility"
          :secured="session.objective.securedAt !== null" :corner-options="cornerOptions"
          :corner-markers="cornerMarkers"
          :corner-preview="cornerPreview" :corner-result="session.corner" :corner-armed="cornerArmed"
          :selected-corner-id="selectedCornerId" @select-cell="selectCell" @select-corner="selectCorner"
          @hover-cell="hoverCell" @hover-corner="hoverCorner" />
        <MapLegend />
        <PlayerControls :actor="session.actor" :finished="finished" :corner-armed="cornerArmed"
          :corner-ready="cornerReady" :corner-label="cornerLabel" @command="send" @stance="setStance"
          @toggle-corner="toggleCornerMode" @execute-corner="executeCorner" />
        <p v-if="finished" class="outcome" :class="session.objective.phase" role="status">{{ phaseLabels[session.objective.phase] }}</p>
      </section>
      <aside class="telemetry" aria-label="任务情报">
        <MissionPanel :objective="session.objective" />
        <AlertPanel :readings="session.readings" :corner="session.corner" :corner-preview="cornerPreview" />
        <PatrolPanel :guards="session.guards" />
        <EventLog :events="session.log" />
      </aside>
    </div>
  </main>
</template>
