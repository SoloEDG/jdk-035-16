import { addCell, cellKey, directions, facingBetween, sameCell, type Cell, type Direction } from "@/shared/grid";
import type { Level, Command, CornerReport, CornerSegmentReport, Footstep, Stance } from "@/shared/world";
import { isWalkable, terrainAt } from "@/features/map/lib/layout";
import { terrainRules } from "@/features/map/model/terrain";
import { cornerRoutesFrom, findCornerRoute, type CornerRoute } from "@/features/map/lib/corners";
import { stances } from "./stances";

export interface Actor {
  readonly cell: Cell;
  readonly facing: Direction;
  readonly stance: Stance;
}

export interface Movement {
  readonly actor: Actor;
  readonly crossed: readonly Cell[];
  readonly footsteps: readonly Footstep[];
  readonly corner?: CornerReport;
  readonly cornerRoute?: CornerRoute;
}

export function createActor(start: Cell): Actor {
  return { cell: start, facing: "east", stance: "crouch" };
}

function addFootstep(level: Level, stance: Stance, cell: Cell, footsteps: Footstep[]) {
  const volume = Math.max(0, stances[stance].volume + terrainRules[terrainAt(level, cell)].noise);
  if (volume > 0) footsteps.push({ cell, volume });
}

function resolveStraight(level: Level, actor: Actor, direction: Direction, occupied: readonly Cell[]): Movement | null {
  const stance = stances[actor.stance];
  const crossed: Cell[] = [];
  const footsteps: Footstep[] = [];
  let cell = actor.cell;
  for (let step = 0; step < stance.stride; step++) {
    const next = addCell(cell, directions[direction]);
    if (!isWalkable(level, next)) break;
    cell = next;
    crossed.push(cell);
    addFootstep(level, actor.stance, cell, footsteps);
    if (occupied.some((position) => sameCell(position, cell))) break;
  }
  if (!crossed.length) return null;
  return { actor: { ...actor, cell, facing: direction }, crossed, footsteps };
}

function explicitCornerRoute(command: Record<string, unknown>, actor: Actor): CornerRoute | null {
  const value = command as Record<string, any>;
  const firstCell: Cell | undefined = value.firstCell ?? value.firstEnd ?? value.segments?.[0]?.to;
  const transition: Cell | undefined = value.transition ?? value.transitionCell ?? value.via ?? value.middle;
  const secondCell: Cell | undefined = value.secondCell ?? value.secondEnd ?? value.to ?? value.destination ?? value.segments?.[1]?.to;
  if (!firstCell || !transition || !secondCell) return null;

  const approach: Direction = value.along ?? value.approach ?? facingBetween(firstCell, transition);
  const leave: Direction = value.leave ?? facingBetween(transition, secondCell);
  const firstSteps: Cell[] = Array.isArray(value.firstSteps)
    ? value.firstSteps
    : Array.isArray(value.firstPath)
      ? value.firstPath
      : sameCell(actor.cell, firstCell) ? [] : [firstCell];
  return {
    id: value.cornerId ?? value.id ?? `explicit:${cellKey(transition)}:${approach}:${leave}`,
    kind: value.kind === "pivot" ? "pivot" : "convex",
    corner: value.corner ?? value.wall ?? transition,
    wall: value.wall ?? value.corner ?? transition,
    transition,
    firstCell,
    secondCell,
    approach,
    leave,
    origin: actor.cell,
    firstSteps,
    approachDistance: firstSteps.length
  };
}

export function resolveCornerStep(level: Level, actor: Actor, command: Extract<Command, { type: "corner-step" }> | Record<string, unknown>,
  occupied: readonly Cell[]): Movement | null {
  // Wall corner work is the crouch technique. Keep the door open for plain JS callers.
  if (actor.stance !== "crouch" && (command as { force?: boolean }).force !== true) return null;

  const selection = {
    cornerId: (command as { cornerId?: string; id?: string }).cornerId ?? (command as { id?: string }).id,
    corner: (command as { corner?: Cell; at?: Cell; anchor?: Cell; target?: Cell }).corner
      ?? (command as { at?: Cell }).at
      ?? (command as { anchor?: Cell }).anchor
      ?? (command as { target?: Cell }).target,
    face: (command as { face?: Direction }).face,
    along: (command as { along?: Direction; direction?: Direction }).along
      ?? (command as { direction?: Direction }).direction
  };
  let route: CornerRoute | null = explicitCornerRoute(command as Record<string, unknown>, actor);
  if (!route && (selection.corner || selection.cornerId)) {
    route = findCornerRoute(level, actor.cell, selection, { maxApproach: 2 });
  }
  if (!route) {
    const nearby = cornerRoutesFrom(level, actor.cell, 2);
    const requestedDirection = selection.along;
    route = (requestedDirection
      ? nearby.find((candidate) => candidate.approach === requestedDirection || candidate.leave === requestedDirection) ?? null
      : nearby[0] ?? null);
  }
  if (!route) return null;

  const crossed: Cell[] = [];
  const footsteps: Footstep[] = [];
  const isOccupied = (cell: Cell) => occupied.some((position) => sameCell(position, cell));
  let cell = actor.cell;

  // Segment one: finish along the first outer edge at firstCell.
  let firstBlocker: Cell | null = null;
  let enteredFirst = 0;
  for (const next of route.firstSteps) {
    if (isOccupied(next)) {
      firstBlocker = next;
      break;
    }
    cell = next;
    enteredFirst++;
    crossed.push(cell);
    addFootstep(level, actor.stance, cell, footsteps);
  }

  const firstCompleted = !firstBlocker;
  const firstSegment: CornerSegmentReport = {
    id: "first",
    label: "第一段贴墙边",
    from: actor.cell,
    to: route.firstCell,
    cells: route.firstSteps.slice(0, enteredFirst),
    completed: firstCompleted,
    blockedBy: firstBlocker ? "guard" : null,
    blockerCell: firstBlocker
  };

  if (firstBlocker) {
    const secondSegment: CornerSegmentReport = {
      id: "second",
      label: "第二段转外角",
      from: route.firstCell,
      to: route.secondCell,
      cells: [],
      completed: false,
      blockedBy: null,
      blockerCell: null
    };
    return cornerMovement(actor, cell, route, crossed, footsteps, [firstSegment, secondSegment], route.approach);
  }

  // Segment two rounds the outer transition space and leaves along the other edge.
  const intendedSecond = [route.transition, route.secondCell];
  const enteredSecond: Cell[] = [];
  let secondBlocker: Cell | null = null;
  for (const next of intendedSecond) {
    if (!isWalkable(level, next)) {
      secondBlocker = next;
      break;
    }
    if (isOccupied(next)) {
      secondBlocker = next;
      break;
    }
    cell = next;
    enteredSecond.push(cell);
    crossed.push(cell);
    addFootstep(level, actor.stance, cell, footsteps);
  }

  const secondCompleted = !secondBlocker && sameCell(cell, route.secondCell);
  const secondSegment: CornerSegmentReport = {
    id: "second",
    label: "第二段转外角",
    from: route.firstCell,
    to: route.secondCell,
    cells: enteredSecond,
    completed: secondCompleted,
    blockedBy: secondBlocker ? (isOccupied(secondBlocker) ? "guard" : "wall") : null,
    blockerCell: secondBlocker
  };
  const facing = enteredSecond.length > 0 ? route.leave : route.approach;
  return cornerMovement(actor, cell, route, crossed, footsteps, [firstSegment, secondSegment], facing);
}

function cornerMovement(actor: Actor, cell: Cell, route: CornerRoute, crossed: Cell[], footsteps: Footstep[],
  segments: readonly CornerSegmentReport[], facing: Direction): Movement {
  const completedSegments = segments.filter((segment) => segment.completed).map((segment) => segment.id);
  const corner: CornerReport = {
    id: route.id,
    kind: route.kind,
    corner: route.corner,
    transition: route.transition,
    firstCell: route.firstCell,
    secondCell: route.secondCell,
    segments,
    completedSegments
  };
  return { actor: { ...actor, cell, facing }, crossed, footsteps, corner, cornerRoute: route };
}

export function resolveCommand(level: Level, actor: Actor, command: Command | Record<string, unknown>,
  occupied: readonly Cell[]): Movement | null {
  const type = (command as { type?: string }).type;
  if (type === "wait") return { actor, crossed: [], footsteps: [] };
  if (type === "corner-step" || type === "corner" || type === "wall-corner" || type === "corner-move") {
    return resolveCornerStep(level, actor, command as Extract<Command, { type: "corner-step" }>, occupied);
  }
  if (type === "move") {
    return resolveStraight(level, actor, (command as Extract<Command, { type: "move" }>).direction, occupied);
  }
  return null;
}
