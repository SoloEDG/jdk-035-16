<script setup lang="ts">
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, CornerDownRight, Footprints, Timer, Zap } from "lucide-vue-next";
import type { Command, Stance } from "@/shared/world";
import type { Actor } from "../model/actor";
import { stances } from "../model/stances";

defineProps<{
  actor: Actor;
  finished: boolean;
  cornerArmed?: boolean;
  cornerReady?: boolean;
  cornerLabel?: string | null;
}>();
const emit = defineEmits<{
  command: [Command];
  stance: [Stance];
  toggleCorner: [];
  executeCorner: [];
}>();
const options = [
  { id: "crouch", icon: Footprints, key: "1" },
  { id: "walk", icon: Footprints, key: "2" },
  { id: "dash", icon: Zap, key: "3" }
] as const;
const moves = [
  { direction: "west", icon: ArrowLeft, label: "向西移动" },
  { direction: "north", icon: ArrowUp, label: "向北移动" },
  { direction: "south", icon: ArrowDown, label: "向南移动" },
  { direction: "east", icon: ArrowRight, label: "向东移动" }
] as const;
</script>

<template>
  <div class="controls">
    <fieldset class="stance-group" :disabled="finished">
      <legend class="sr-only">角色姿态</legend>
      <button v-for="mode in options" :key="mode.id" type="button" :aria-pressed="actor.stance === mode.id"
        :title="`${stances[mode.id].label} (${mode.key})`" @click="emit('stance', mode.id)">
        <component :is="mode.icon" :size="14" />{{ stances[mode.id].label }}
      </button>
    </fieldset>

    <div class="corner-controls">
      <button type="button" class="corner-toggle" data-testid="corner-step-toggle"
        :aria-pressed="cornerArmed === true" :disabled="finished"
        :title="actor.stance === 'crouch' ? '选择有两条垂直边的外墙角并预览 (Q)' : '贴墙转角步仅可在潜行姿态使用，点击会切换到潜行'"
        @click="emit('toggleCorner')">
        <CornerDownRight :size="15" />贴墙转角步
      </button>
      <button v-if="cornerArmed" type="button" class="corner-execute" data-testid="corner-step-execute"
        :disabled="finished || !cornerReady" :aria-disabled="!cornerReady"
        :title="cornerReady ? '按两段路线执行，守卫在结束后走一步' : '先点击地图上的外角标记'"
        @click="emit('executeCorner')">
        执行两段转角
      </button>
      <span v-if="cornerArmed" class="corner-hint" data-corner-hint>
        {{ cornerLabel ?? "点击地图上的 ⌐ 外角标记；红/黄为可见，蓝格为墙后。Q 可快速选择并执行唯一转角" }}
      </span>
    </div>

    <fieldset class="movement-group" :disabled="finished">
      <legend class="sr-only">角色行动</legend>
      <button v-for="move in moves" :key="move.direction" type="button" :title="move.label" :aria-label="move.label"
        @click="emit('command', { type: 'move', direction: move.direction })">
        <component :is="move.icon" :size="17" />
      </button>
      <button type="button" class="wait-button" @click="emit('command', { type: 'wait' })" title="等待一回合 (.)">
        <Timer :size="16" />等待
      </button>
    </fieldset>
  </div>
</template>
