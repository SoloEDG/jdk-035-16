import type { Cell, Direction } from "./grid";

export type Terrain = "floor" | "wall" | "shelf" | "metal" | "mat";

export interface GuardRoute {
  readonly id: string;
  readonly label: string;
  readonly facing: Direction;
  readonly points: readonly Cell[];
}

export interface Level {
  readonly name: string;
  readonly columns: number;
  readonly rows: number;
  readonly tiles: readonly Terrain[];
  readonly start: Cell;
  readonly objective: Cell;
  readonly exit: Cell;
  readonly routes: readonly GuardRoute[];
}

export type Stance = "crouch" | "walk" | "dash";
export interface MoveCommand { type: "move"; direction: Direction }
export interface WaitCommand { type: "wait" }
export interface CornerStepCommand {
  type: "corner-step";
  /** Opaque corner block, transition cell, or another cell belonging to the corner. */
  corner: Cell;
  /** Stable geometry id produced by listWallCorners/findCornerRoute. */
  cornerId?: string;
  face?: Direction;
  along?: Direction;
}

export interface LooseCornerCommand {
  type: "corner" | "wall-corner" | "corner-move";
  corner?: Cell;
  cornerId?: string;
  id?: string;
  at?: Cell;
  anchor?: Cell;
  target?: Cell;
  wall?: Cell;
  transition?: Cell;
  via?: Cell;
  firstCell?: Cell;
  secondCell?: Cell;
  to?: Cell;
  face?: Direction;
  along?: Direction;
  direction?: Direction;
  force?: boolean;
  [key: string]: unknown;
}
export type Command = MoveCommand | WaitCommand | CornerStepCommand | LooseCornerCommand;
export type GuardMode = "patrol" | "investigate" | "search" | "return";

export type CornerSegmentId = "first" | "second";
export type CornerSightSegmentId = CornerSegmentId | "middle";
export type ExposureState = "hidden" | "partial" | "visible";

export interface CornerSegmentReport {
  readonly id: CornerSegmentId;
  readonly label: string;
  readonly from: Cell;
  readonly to: Cell;
  /** Cells actually entered while resolving this segment. */
  readonly cells: readonly Cell[];
  readonly completed: boolean;
  readonly blockedBy: "guard" | "wall" | null;
  readonly blockerCell?: Cell | null;
}

export interface CornerSegmentSight {
  readonly segment: CornerSightSegmentId;
  readonly exposure: number;
  readonly state: ExposureState;
}

export interface CornerReport {
  readonly id: string;
  readonly kind: "convex" | "pivot";
  /** Clickable/reference corner anchor: wall block for convex corners, transition cell for pivot corners. */
  readonly corner: Cell;
  readonly transition: Cell;
  readonly firstCell: Cell;
  readonly secondCell: Cell;
  readonly segments: readonly CornerSegmentReport[];
  readonly completedSegments: readonly CornerSegmentId[];
  readonly sight?: readonly CornerSegmentSight[];
}

export interface CornerCellPreview {
  readonly cell: Cell;
  readonly role: "origin" | "first" | "middle" | "second" | "blocker";
  readonly segment: CornerSightSegmentId;
  readonly exposure: number;
  readonly state: ExposureState | "blocked";
}

export interface CornerPreviewSample extends Cell {
  readonly visible: boolean;
  readonly segment: CornerSightSegmentId;
}

export interface CornerPreview {
  readonly id: string;
  readonly cells: readonly CornerCellPreview[];
  readonly segments: readonly CornerSegmentSight[];
  readonly samples?: readonly CornerPreviewSample[];
}

export type CornerStep = CornerStepCommand;
export type WallCornerCommand = CornerStepCommand;
export type SegmentCompletion = CornerSegmentReport;

export interface Clue {
  readonly cell: Cell;
  readonly source: "sight" | "sound";
}

export interface Footstep {
  readonly cell: Cell;
  readonly volume: number;
}

export interface GuardPerception {
  readonly id: string;
  readonly points: number;
  readonly sawPlayer: boolean;
  readonly heard: number;
  readonly clue: Clue | null;
  readonly corner?: readonly CornerSegmentSight[];
}

export type MissionPhase = "retrieve" | "extract" | "escaped" | "caught";

export interface RunEvent {
  readonly turn: number;
  readonly tone: "neutral" | "alert" | "objective";
  readonly text: string;
}
