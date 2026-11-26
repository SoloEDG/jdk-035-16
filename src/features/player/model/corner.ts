export { resolveCornerStep, type Actor, type Movement } from "./actor";
export {
  cornerMatchesCell,
  cornerRoutesFrom,
  findCornerRoute,
  listWallCorners,
  type CornerRoute,
  type WallCorner
} from "@/features/map";
export {
  measureCornerExposure,
  previewCorner,
  previewCorner as cornerVisibility,
  previewCorner as getCornerPreview
} from "@/features/alert/lib/bodyVision";
