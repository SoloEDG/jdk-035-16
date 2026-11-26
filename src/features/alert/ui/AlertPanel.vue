<script setup lang="ts">
import { AudioLines, Check, Eye, EyeOff, X } from "lucide-vue-next";
import { computed } from "vue";
import { sameCell } from "@/shared/grid";
import type { CornerPreview, CornerReport, GuardPerception } from "@/shared/world";
import { strongestExposure } from "../model/readings";

const props = defineProps<{
  readings: readonly GuardPerception[];
  corner?: CornerReport | null;
  cornerPreview?: CornerPreview | null;
}>();
const exposure = computed(() => strongestExposure(props.readings));
const sight = computed(() => props.readings.some((reading) => reading.sawPlayer));
const sound = computed(() => Math.max(0, ...props.readings.map((reading) => reading.heard)));

const segmentRows = computed(() => {
  if (props.corner) {
    return props.corner.segments.map((segment) => {
      const sight = props.corner?.sight?.find((item) => item.segment === segment.id);
      let status = "未完成";
      if (segment.completed) status = "已完成";
      else if (segment.blockedBy === "guard") {
        status = segment.id === "second"
          ? (segment.blockerCell && props.corner && sameCell(segment.blockerCell, props.corner.transition)
            ? "外侧过渡格被守卫占据 · 留在第一段格心"
            : "第二段被守卫挡住 · 留在第一段格心")
          : "第一段被守卫挡住";
      }
      else if (segment.blockedBy === "wall") status = "墙边阻断";
      return {
        id: segment.id,
        name: segment.id === "first" ? "第一段 · 贴外边" : "第二段 · 转外角",
        status,
        completed: segment.completed,
        blocked: !!segment.blockedBy,
        exposure: sight?.exposure ?? null,
        state: sight?.state ?? null
      };
    });
  }
  return [];
});

const previewRows = computed(() => {
  return (props.cornerPreview?.segments ?? []).map((segment) => ({
    id: segment.segment,
    name: segment.segment === "first" ? "第一段" : segment.segment === "middle" ? "外侧中段" : "第二段",
    exposure: segment.exposure,
    state: segment.state,
    status: segment.state === "visible" ? "会被看见" : segment.state === "partial" ? "仅伸出身体部分可见" : "墙后不可见"
  }));
});
</script>

<template>
  <section class="status-section alert-section" aria-labelledby="alert-heading" data-testid="alert-panel"
    :data-first-completed="segmentRows[0] ? String(segmentRows[0].completed) : undefined"
    :data-second-completed="segmentRows[1] ? String(segmentRows[1].completed) : undefined"
    :data-completed-segments="corner?.completedSegments.join(' ')">
    <div class="section-heading"><h2 id="alert-heading">暴露程度</h2><span class="stat-value" data-exposure>{{ exposure }}<small>%</small></span></div>
    <div class="exposure-track" role="progressbar" aria-label="暴露程度" :aria-valuenow="exposure" :class="{ danger: exposure >= 65 }">
      <div :style="{ width: `${exposure}%` }" />
    </div>
    <div class="sensor-lines">
      <span :class="{ active: sight }"><component :is="sight ? Eye : EyeOff" :size="15" />{{ sight ? '进入视野' : '视线未接触' }}</span>
      <span :class="{ active: sound > 0 }"><AudioLines :size="16" />{{ sound > 0 ? `脚步已被听见 · ${sound}` : '脚步未被听见' }}</span>
    </div>

    <div v-if="segmentRows.length" class="corner-panel" data-testid="corner-segment-panel" aria-label="转角步分段结算">
      <h3>转角步分段</h3>
      <ul>
        <li v-for="row in segmentRows" :key="row.id" :data-corner-segment="row.id" :data-segment="row.id"
          :data-completed="row.completed ? 'true' : 'false'" :data-segment-completed="row.completed ? 'true' : 'false'"
          :data-blocked="row.blocked ? 'true' : 'false'"
          :data-sight-state="row.state ?? undefined">
          <span class="corner-row-icon" :class="{ complete: row.completed, blocked: row.blocked }">
            <Check v-if="row.completed" :size="13" /><X v-else :size="13" />
          </span>
          <span class="corner-row-name">{{ row.name }}</span>
          <span class="corner-row-status">
            {{ row.status }}
            <em v-if="row.exposure !== null" :data-segment-exposure="row.id">{{ Math.round(row.exposure * 100) }}% 可见</em>
          </span>
        </li>
      </ul>
    </div>

    <div v-if="previewRows.length" class="corner-panel preview" data-testid="corner-preview-panel" aria-label="转角可见性预览">
      <h3>转角预览</h3>
      <ul>
        <li v-for="row in previewRows" :key="row.id" :data-corner-preview-segment="row.id" :data-segment="row.id"
          :data-preview-state="row.state">
          <Eye v-if="row.state !== 'hidden'" :size="13" /><EyeOff v-else :size="13" />
          <span class="corner-row-name">{{ row.name }}</span>
          <span class="corner-row-status">{{ row.status }} · {{ Math.round(row.exposure * 100) }}%</span>
        </li>
      </ul>
    </div>
  </section>
</template>
