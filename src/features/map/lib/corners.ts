import {
  addCell,
  cellKey,
  directions,
  isPerpendicular,
  oppositeDirection,
  sameCell,
  type Cell,
  type Direction
} from "@/shared/grid";
import type { Level } from "@/shared/world";
import { isWalkable, terrainAt } from "./layout";

export type CornerKind = "convex" | "pivot";

export interface WallCorner {
  readonly id: string;
  readonly kind: CornerKind;
  /** Reference cell used by commands and map markers. */
  readonly corner: Cell;
  /** Opaque block or representative wall cell. */
  readonly wall: Cell;
  /** Diagonal/outer transition cell beside the meeting edges. */
  readonly transition: Cell;
  /** Cell centre at the end of the first edge. */
  readonly firstCell: Cell;
  /** First cell centre on the second edge. */
  readonly secondCell: Cell;
  /** Direction from firstCell to transition. */
  readonly approach: Direction;
  /** Direction from transition to secondCell. */
  readonly leave: Direction;
}

export interface CornerRoute extends WallCorner {
  readonly origin: Cell;
  /** Cells entered before the first segment is settled at firstCell. */
  readonly firstSteps: readonly Cell[];
  readonly approachDistance: number;
}

function perpendiculars(direction: Direction): Direction[] {
  return (Object.keys(directions) as Direction[]).filter((candidate) => isPerpendicular(direction, candidate));
}

/**
 * External wall corners in the tile grid.
 *
 * Two tile patterns are supported:
 * - convex: one opaque corner block with walkable cells on its two exposed faces;
 * - pivot: a walkable outer transition cell whose two meeting edges are walls.
 */
export function listWallCorners(level: Level): WallCorner[] {
  const corners: WallCorner[] = [];

  // Convex block corners.
  level.tiles.forEach((_, index) => {
    const wall = { x: index % level.columns, y: Math.floor(index / level.columns) };
    if (terrainAt(level, wall) !== "wall") return;

    for (const face of Object.keys(directions) as Direction[]) {
      const firstCell = addCell(wall, directions[face]);
      if (!isWalkable(level, firstCell)) continue;

      for (const approach of perpendiculars(face)) {
        const transition = addCell(firstCell, directions[approach]);
        const secondCell = addCell(wall, directions[approach]);
        if (!isWalkable(level, transition) || !isWalkable(level, secondCell)) continue;

        corners.push({
          id: `convex:${cellKey(wall)}:${face}:${approach}`,
          kind: "convex",
          corner: wall,
          wall,
          transition,
          firstCell,
          secondCell,
          approach,
          leave: oppositeDirection(face)
        });
      }
    }
  });

  // Pivot/transition-cell corners for thick walls and map boundaries.
  level.tiles.forEach((_, index) => {
    const transition = { x: index % level.columns, y: Math.floor(index / level.columns) };
    if (!isWalkable(level, transition)) return;

    for (const approach of Object.keys(directions) as Direction[]) {
      const firstCell = addCell(transition, directions[oppositeDirection(approach)]);
      if (!isWalkable(level, firstCell)) continue;

      for (const leave of perpendiculars(approach)) {
        const secondCell = addCell(transition, directions[leave]);
        if (!isWalkable(level, secondCell)) continue;
        const edgeWallA = addCell(transition, directions[approach]);
        const edgeWallB = addCell(transition, directions[oppositeDirection(leave)]);
        if (!terrainRulesOpaque(level, edgeWallA) || !terrainRulesOpaque(level, edgeWallB)) continue;

        const diagonalWall = addCell(edgeWallA, directions[oppositeDirection(leave)]);
        corners.push({
          id: `pivot:${cellKey(transition)}:${approach}:${leave}`,
          kind: "pivot",
          corner: transition,
          wall: terrainRulesOpaque(level, diagonalWall) ? diagonalWall : edgeWallA,
          transition,
          firstCell,
          secondCell,
          approach,
          leave
        });
      }
    }
  });

  return corners;
}

function terrainRulesOpaque(level: Level, cell: Cell): boolean {
  // terrainAt returns "wall" outside the board.
  return terrainAt(level, cell) === "wall" || terrainAt(level, cell) === "shelf";
}

export interface FindCornerOptions {
  readonly maxApproach?: number;
  readonly cornerId?: string;
  readonly corner?: Cell;
  readonly face?: Direction;
  readonly along?: Direction;
}

export function findCornerRoute(
  level: Level,
  origin: Cell,
  selection: FindCornerOptions,
  options: { maxApproach?: number } = {}
): CornerRoute | null {
  const maxApproach = options.maxApproach ?? 1;
  const all = listWallCorners(level);
  const candidates = all.filter((corner) => {
    if (selection.cornerId && corner.id === selection.cornerId) return true;
    if (selection.cornerId) return false;

    if (selection.corner) {
      const matchesReference = [corner.corner, corner.wall, corner.transition, corner.firstCell, corner.secondCell]
        .some((cell) => sameCell(cell, selection.corner as Cell));
      if (!matchesReference) return false;
    }
    if (selection.face && corner.kind === "convex" && corner.leave !== oppositeDirection(selection.face)) return false;
    if (selection.along && corner.approach !== selection.along) return false;
    return true;
  });

  for (const corner of candidates) {
    for (let distance = 0; distance <= maxApproach; distance++) {
      const expectedOrigin = shiftBack(corner.firstCell, corner.approach, distance);
      if (!sameCell(origin, expectedOrigin)) continue;

      const firstSteps: Cell[] = [];
      let valid = true;
      for (let step = distance; step >= 1; step--) {
        const cell = shiftBack(corner.firstCell, corner.approach, step - 1);
        if (!isWalkable(level, cell)) {
          valid = false;
          break;
        }
        firstSteps.push(cell);
      }
      if (!valid) continue;

      return { ...corner, origin, firstSteps, approachDistance: distance };
    }
  }
  return null;
}

export function cornerRoutesFrom(level: Level, origin: Cell, maxApproach = 1): CornerRoute[] {
  return listWallCorners(level)
    .map((corner) => findCornerRoute(level, origin, { cornerId: corner.id }, { maxApproach }))
    .filter((route): route is CornerRoute => route !== null);
}

export function shiftBack(cell: Cell, direction: Direction, distance: number): Cell {
  const vector = directions[oppositeDirection(direction)];
  return { x: cell.x + vector.x * distance, y: cell.y + vector.y * distance };
}

export function cornerMatchesCell(corner: WallCorner | CornerRoute, cell: Cell): boolean {
  return [corner.corner, corner.wall, corner.transition, corner.firstCell, corner.secondCell]
    .some((candidate) => sameCell(candidate, cell));
}
