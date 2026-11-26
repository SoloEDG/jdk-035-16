export { archive } from "./model/level";
export { terrainRules } from "./model/terrain";
export { isWalkable, neighbors, terrainAt } from "./lib/layout";
export {
  cornerMatchesCell,
  cornerRoutesFrom,
  findCornerRoute,
  listWallCorners,
  shiftBack,
  type CornerRoute,
  type CornerKind,
  type FindCornerOptions,
  type WallCorner
} from "./lib/corners";
export { listWallCorners as getWallCorners } from "./lib/corners";
export { cornerRoutesFrom as getCornerRoutes } from "./lib/corners";
export { findCornerRoute as planCornerStep } from "./lib/corners";
export { default as SceneMap } from "./ui/SceneMap.vue";
export { default as MapLegend } from "./ui/MapLegend.vue";
