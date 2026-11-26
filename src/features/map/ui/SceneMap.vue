<script setup lang="ts">
import { computed } from "vue";
import { ChevronUp, CornerDownRight, Cpu, Flag, Radio, ScanLine } from "lucide-vue-next";
import { cellKey, sameCell, type Cell, type Direction } from "@/shared/grid";
import type { CornerPreview, CornerReport, GuardMode, Level } from "@/shared/world";
import type { CornerRoute, WallCorner } from "../lib/corners";

const props = defineProps<{
  level: Level;
  player: { cell: Cell; facing: Direction };
  guards: readonly { id: string; cell: Cell; facing: Direction; mode: GuardMode; target: Cell | null }[];
  visibility: Set<string>;
  secured: boolean;
  cornerOptions?: readonly CornerRoute[] | null;
  cornerMarkers?: readonly WallCorner[] | null;
  cornerPreview?: CornerPreview | null;
  cornerResult?: CornerReport | null;
  cornerArmed?: boolean;
  selectedCornerId?: string | null;
}>();

const emit = defineEmits<{
  selectCell: [cell: Cell];
  selectCorner: [cornerId: string];
  hoverCell: [cell: Cell];
  hoverCorner: [cornerId: string | null];
}>();

const facingAngle: Record<Direction, number> = { north: 0, east: 90, south: 180, west: 270 };

interface TileCornerState {
  option: CornerRoute | null;
  marker: WallCorner | null;
  selected: boolean;
  preview: CornerPreview["cells"][number] | null;
  result: { segment: "first" | "second"; completed: boolean; blocked: boolean; label: "1" | "2" } | null;
  transition: boolean;
}

const previewByCell = computed(() => new Map((props.cornerPreview?.cells ?? []).map((item) => [cellKey(item.cell), item])));

const optionAtCell = computed(() => {
  const map = new Map<string, CornerRoute>();
  for (const option of props.cornerOptions ?? []) {
    for (const cell of [option.corner, option.transition, option.firstCell, option.secondCell]) {
      const key = cellKey(cell);
      if (!map.has(key)) map.set(key, option);
    }
  }
  return map;
});

const markerAtAnchor = computed(() => {
  const map = new Map<string, WallCorner>();
  for (const option of props.cornerMarkers ?? props.cornerOptions ?? []) {
    const key = cellKey(option.corner);
    if (!map.has(key)) map.set(key, option);
  }
  return map;
});

const resultByCell = computed(() => {
  const map = new Map<string, TileCornerState["result"]>();
  const report = props.cornerResult;
  if (!report) return map;
  const [first, second] = report.segments;
  if (first) {
    map.set(cellKey(report.firstCell), {
      segment: "first", completed: first.completed, blocked: !!first.blockerCell && sameCell(first.blockerCell, report.firstCell), label: "1"
    });
    for (const cell of first.cells) {
      const key = cellKey(cell);
      if (!map.has(key)) map.set(key, { segment: "first", completed: true, blocked: false, label: "1" });
    }
    if (first.blockerCell) {
      const key = cellKey(first.blockerCell);
      if (!map.has(key)) map.set(key, { segment: "first", completed: false, blocked: true, label: "1" });
    }
  }
  if (second) {
    map.set(cellKey(report.secondCell), {
      segment: "second", completed: second.completed,
      blocked: !!second.blockerCell && sameCell(second.blockerCell, report.secondCell), label: "2"
    });
    for (const cell of second.cells) {
      const key = cellKey(cell);
      const isDestination = sameCell(cell, report.secondCell);
      map.set(key, { segment: "second", completed: isDestination ? second.completed : true, blocked: false, label: "2" });
    }
    if (second.blockerCell) {
      const key = cellKey(second.blockerCell);
      if (!map.has(key)) map.set(key, { segment: "second", completed: false, blocked: true, label: "2" });
    }
  }
  return map;
});

const cells = computed(() => props.level.tiles.map((tile, i) => {
  const cell = { x: i % props.level.columns, y: Math.floor(i / props.level.columns) };
  const key = cellKey(cell);
  const option = optionAtCell.value.get(key) ?? null;
  const marker = markerAtAnchor.value.get(key) ?? null;
  const selectedId = props.selectedCornerId;
  return {
    x: cell.x,
    y: cell.y,
    key,
    tile,
    guard: props.guards.find((guard) => sameCell(guard.cell, cell)),
    signal: props.guards.some((guard) => guard.target && sameCell(guard.target, cell)),
    visible: props.visibility.has(key),
    player: sameCell(props.player.cell, cell),
    objective: !props.secured && sameCell(props.level.objective, cell),
    exit: sameCell(props.level.exit, cell),
    corner: {
      option,
      marker,
      selected: !!selectedId && (option?.id === selectedId || marker?.id === selectedId),
      preview: previewByCell.value.get(key) ?? null,
      result: resultByCell.value.get(key) ?? null,
      transition: !!props.cornerResult && sameCell(cell, props.cornerResult.transition)
    } satisfies TileCornerState
  };
}));

function onTileClick(cell: Cell) {
  emit("selectCell", cell);
}
</script>

<template>
  <div class="map-frame">
    <div class="map-ruler map-ruler-x" aria-hidden="true">
      <span v-for="column in level.columns" :key="column">{{ String(column).padStart(2, '0') }}</span>
    </div>
    <div class="map-ruler map-ruler-y" aria-hidden="true">
      <span v-for="row in level.rows" :key="row">{{ String.fromCharCode(64 + row) }}</span>
    </div>
    <div class="map-grid" :style="{ '--columns': level.columns }" role="img"
      @mouseleave="emit('hoverCorner', null)"
      :aria-label="`行动地图，玩家位于 ${String.fromCharCode(65 + player.cell.y)}${player.cell.x + 1}`"
      :data-corner-armed="cornerArmed ? 'true' : undefined"
      :data-corner-selected="selectedCornerId || undefined"
      :data-corner-completed-segments="cornerResult?.completedSegments.join(' ') || undefined"
      :data-completed-segments="cornerResult?.completedSegments.join(' ') || undefined">
      <div v-for="cell in cells" :key="cell.key" class="tile"
        :class="[cell.tile, {
          'in-sight': cell.visible,
          'corner-selectable': !!cell.corner.option,
          'corner-selected': cell.corner.selected,
          'corner-preview-tile': !!cell.corner.preview,
          [`corner-preview-${cell.corner.preview?.state}`]: !!cell.corner.preview,
          'corner-result': !!cell.corner.result,
          'corner-transition-cell': cell.corner.transition,
          [`corner-result-${cell.corner.result?.segment}`]: !!cell.corner.result,
          'segment-complete': cell.corner.result?.completed,
          'segment-blocked': cell.corner.result?.blocked
        }]"
        :data-cell="cell.key" :data-terrain="cell.tile" :data-visible="cell.visible || undefined"
        :data-corner-option="cell.corner.option ? 'true' : undefined"
        :data-corner-id="cell.corner.option?.id"
        :data-corner-preview-state="cell.corner.preview?.state"
        :data-preview-state="cell.corner.preview?.state"
        :data-corner-segment="cell.corner.result?.segment"
        :data-segment="cell.corner.result?.segment"
        :data-segment-completed="cell.corner.result ? String(cell.corner.result.completed) : undefined"
        :data-completed="cell.corner.result ? String(cell.corner.result.completed) : undefined"
        :data-corner-blocked="cell.corner.result?.blocked ? (cell.corner.result.segment ?? 'true') : undefined"
        :data-blocked="cell.corner.result?.blocked ? 'true' : undefined"
        :data-corner-transition="cell.corner.transition ? 'true' : undefined"
        @click="onTileClick(cell)"
        @mouseenter="emit('hoverCell', { x: cell.x, y: cell.y })">
        <i v-if="cell.tile === 'shelf'" class="shelf-lines" aria-hidden="true" />
        <ScanLine v-if="cell.exit" class="tile-icon exit-marker" :class="{ ready: secured }" />
        <Flag v-if="cell.exit" class="tile-icon exit-flag" :class="{ ready: secured }" />
        <Cpu v-if="cell.objective" class="tile-icon objective-marker" />
        <Radio v-if="cell.signal" class="tile-icon clue-marker" />
        <span v-if="cell.corner.preview" class="corner-preview-badge" aria-hidden="true">
          {{ cell.corner.preview.state === "blocked" ? "墙" : Math.round(cell.corner.preview.exposure * 100) }}
        </span>
        <span v-if="cell.corner.result?.label" class="corner-segment-tag"
          :data-segment-tag="cell.corner.result.label"
          :data-complete="cell.corner.result.completed || undefined"
          :data-blocked="cell.corner.result.blocked || undefined">
          {{ cell.corner.result.blocked ? '×' : cell.corner.result.label }}
        </span>
        <button v-if="cell.corner.marker" type="button" class="corner-marker" data-testid="corner-option"
          :data-corner-id="cell.corner.marker.id" :data-corner-kind="cell.corner.marker.kind"
          :data-corner-executable="cornerOptions?.some((option) => option.id === cell.corner.marker?.id) ? 'true' : 'false'"
          :aria-label="`选择贴墙转角 ${cell.key}`"
          :title="cell.corner.selected ? '已选择转角' : '选择外墙角并预览'"
          :aria-pressed="cell.corner.selected"
          @click.stop="emit('selectCorner', cell.corner.marker.id)"
          @mouseenter.stop="emit('hoverCorner', cell.corner.marker.id)"
          @mouseleave.stop="emit('hoverCorner', null)"
          @focus="emit('hoverCorner', cell.corner.marker.id)"
          @blur="emit('hoverCorner', null)">
          <CornerDownRight :size="13" />
        </button>
        <div v-if="cell.guard" class="unit guard" :class="cell.guard.mode" :data-guard="cell.guard.id"
          :style="{ '--facing': `${facingAngle[cell.guard.facing]}deg` }">
          <ChevronUp class="indicator" aria-hidden="true" /><span>{{ cell.guard.id }}</span>
        </div>
        <div v-if="cell.player" class="unit player" :style="{ '--facing': `${facingAngle[player.facing]}deg` }" data-player>
          <ChevronUp class="indicator" aria-hidden="true" /><span />
        </div>
      </div>
      <template v-if="cornerPreview?.samples">
        <span v-for="(sample, sampleIndex) in cornerPreview.samples" :key="`body-sample-${sampleIndex}`"
          class="body-sample" :class="{ seen: sample.visible }" :data-body-sample="sample.segment"
          :data-visible="sample.visible ? 'true' : 'false'"
          :style="{
            left: `${((sample.x + 0.5) / level.columns) * 100}%`,
            top: `${((sample.y + 0.5) / level.rows) * 100}%`
          }" />
      </template>
    </div>
  </div>
</template>
