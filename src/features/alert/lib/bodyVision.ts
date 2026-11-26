import { directions, sameCell, type Cell, type Direction } from "@/shared/grid";
import type { CornerPreview, CornerPreviewSample, CornerReport, CornerSegmentSight, ExposureState, Level } from "@/shared/world";
import { terrainAt } from "@/features/map/lib/layout";
import { terrainRules } from "@/features/map/model/terrain";
import type { CornerRoute } from "@/features/map/lib/corners";

/** CSS units are 63% of a tile; keep the simulation width in sync with SceneMap. */
export const PLAYER_LATERAL_WIDTH = 0.62;
const BODY_SAMPLE_COUNT = 5;
const EPS = 1e-9;

export interface PointInspection {
  readonly visible: boolean;
  readonly inView: boolean;
  readonly occluded: boolean;
  readonly distanceSq: number;
}

function segmentIntersectsOpaqueInterior(level: Level, from: Cell, to: Cell): boolean {
  const minX = Math.floor(Math.min(from.x, to.x)) - 1;
  const maxX = Math.ceil(Math.max(from.x, to.x)) + 1;
  const minY = Math.floor(Math.min(from.y, to.y)) - 1;
  const maxY = Math.ceil(Math.max(from.y, to.y)) + 1;

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const cell = { x, y };
      if (!terrainRules[terrainAt(level, cell)].opaque) continue;

      // Tile (x, y) is the centre of the [x-.5, x+.5] square.
      const bounds = { minX: x - 0.5, maxX: x + 0.5, minY: y - 0.5, maxY: y + 0.5 };
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      let enter = -Infinity;
      let exit = Infinity;
      let intersectsInterior = true;

      const axes = [
        { start: from.x, delta: dx, min: bounds.minX, max: bounds.maxX },
        { start: from.y, delta: dy, min: bounds.minY, max: bounds.maxY }
      ];
      for (const axis of axes) {
        if (Math.abs(axis.delta) < EPS) {
          if (axis.start < axis.min - EPS || axis.start > axis.max + EPS) {
            intersectsInterior = false;
            break;
          }
          // A ray on a wall edge is treated as touching cover; grid LOS also blocks corner ties.
          continue;
        }
        let t1 = (axis.min - axis.start) / axis.delta;
        let t2 = (axis.max - axis.start) / axis.delta;
        if (t1 > t2) [t1, t2] = [t2, t1];
        enter = Math.max(enter, t1);
        exit = Math.min(exit, t2);
      }

      if (!intersectsInterior) continue;
      const lower = Math.max(enter, 0);
      const upper = Math.min(exit, 1);
      if (upper + EPS >= lower) return true;
    }
  }
  return false;
}

export function inspectPoint(level: Level, origin: Cell, facing: Direction, target: Cell): PointInspection {
  const facingVector = directions[facing];
  const dx = target.x - origin.x;
  const dy = target.y - origin.y;
  const forward = dx * facingVector.x + dy * facingVector.y;
  const side = dx * facingVector.y - dy * facingVector.x;
  const distanceSq = dx ** 2 + dy ** 2;
  const inView = forward > EPS && Math.abs(side) <= forward + EPS && distanceSq <= 25 + EPS;
  const occluded = segmentIntersectsOpaqueInterior(level, origin, target);
  return { visible: inView && !occluded, inView, occluded, distanceSq };
}

export function canSeePoint(level: Level, origin: Cell, facing: Direction, target: Cell): boolean {
  return inspectPoint(level, origin, facing, target).visible;
}

export function bodySamples(centre: Cell, tangent: Direction, width = PLAYER_LATERAL_WIDTH): Cell[] {
  const vector = directions[tangent];
  const perpendicular = { x: -vector.y, y: vector.x };
  const half = width / 2;
  return Array.from({ length: BODY_SAMPLE_COUNT }, (_, index) => {
    const offset = -half + (width * index) / (BODY_SAMPLE_COUNT - 1);
    return { x: centre.x + perpendicular.x * offset, y: centre.y + perpendicular.y * offset };
  });
}

interface SensorLike {
  readonly id: string;
  readonly cell: Cell;
  readonly facing: Direction;
}

interface StationExposure {
  readonly exposure: number;
  readonly witness: Cell;
  readonly blocked: boolean;
}

function exposureAtStation(level: Level, sensor: SensorLike, centre: Cell, tangent: Direction): StationExposure {
  const samples = bodySamples(centre, tangent);
  let visibleCount = 0;
  let blockedCount = 0;
  for (const sample of samples) {
    const inspection = inspectPoint(level, sensor.cell, sensor.facing, sample);
    if (inspection.visible) visibleCount++;
    else if (inspection.occluded) blockedCount++;
  }
  return {
    exposure: visibleCount / samples.length,
    witness: { x: Math.round(centre.x), y: Math.round(centre.y) },
    blocked: blockedCount > 0 && visibleCount === 0
  };
}

function lineStations(from: Cell, to: Cell, spacing = 0.2): Cell[] {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  if (length < EPS) return [from];
  const steps = Math.max(1, Math.ceil(length / spacing));
  return Array.from({ length: steps + 1 }, (_, index) => {
    const t = index / steps;
    return { x: from.x + dx * t, y: from.y + dy * t };
  });
}

function groupExposure(level: Level, sensor: SensorLike, points: readonly Cell[], tangent: Direction) {
  const expanded: Cell[] = [];
  for (let i = 0; i < points.length; i++) {
    if (i === 0) expanded.push(...lineStations(points[i], points[i]));
    else expanded.push(...lineStations(points[i - 1], points[i]));
  }
  let best: StationExposure = { exposure: 0, witness: points[points.length - 1] ?? sensor.cell, blocked: false };
  for (const station of expanded) {
    const result = exposureAtStation(level, sensor, station, tangent);
    if (result.exposure > best.exposure) best = result;
  }
  return best;
}

export function exposureState(exposure: number): ExposureState {
  if (exposure <= 0.001) return "hidden";
  if (exposure >= 0.999) return "visible";
  return "partial";
}

export interface GuardCornerExposure {
  readonly id: string;
  readonly exposure: number;
  readonly segments: readonly CornerSegmentSight[];
  readonly witness: Cell | null;
}

export function measureCornerExposure(
  level: Level,
  sensors: readonly SensorLike[],
  route: CornerRoute,
  actual?: CornerReport | null
): GuardCornerExposure[] {
  return sensors.map((sensor) => {
    const firstReport = actual?.segments.find((segment) => segment.id === "first");
    const secondReport = actual?.segments.find((segment) => segment.id === "second");
    const firstEnd = actual ? (firstReport?.cells.at(-1) ?? route.origin) : route.firstCell;
    const enteredTransition = !actual
      || secondReport?.completed
      || !!secondReport?.cells.some((cell) => sameCell(cell, route.transition));
    const secondEnd = !actual
      ? route.secondCell
      : (secondReport?.cells.at(-1) ?? route.transition);

    const first = groupExposure(level, sensor, [route.origin, firstEnd], route.approach);
    const empty: StationExposure = { exposure: 0, witness: route.origin, blocked: false };
    const middle = enteredTransition
      ? groupExposure(level, sensor, [route.firstCell, route.transition], route.approach)
      : empty;
    const second = enteredTransition
      ? groupExposure(level, sensor, [route.transition, secondEnd], route.leave)
      : empty;
    const raw = [
      { segment: "first" as const, result: first },
      { segment: "middle" as const, result: middle },
      { segment: "second" as const, result: second }
    ];
    const segments = raw.map(({ segment, result }) => ({
      segment,
      exposure: Number(result.exposure.toFixed(3)),
      state: exposureState(result.exposure)
    }));
    const strongest = raw.reduce((best, current) => current.result.exposure > best.result.exposure ? current : best, raw[0]);
    return {
      id: sensor.id,
      exposure: Number(strongest.result.exposure.toFixed(3)),
      segments,
      witness: strongest.result.exposure > 0 ? strongest.result.witness : null
    };
  });
}

function maxSegmentSight(reports: readonly GuardCornerExposure[]): CornerSegmentSight[] {
  const ids = ["first", "middle", "second"] as const;
  return ids.map((segment) => {
    const exposure = Math.max(0, ...reports.flatMap((report) =>
      report.segments.filter((item) => item.segment === segment).map((item) => item.exposure)));
    return { segment, exposure: Number(exposure.toFixed(3)), state: exposureState(exposure) };
  });
}

function keyCellPreview(level: Level, sensors: readonly SensorLike[], cell: Cell, tangent: Direction,
  role: CornerPreview["cells"][number]["role"], segment: CornerSegmentSight["segment"]): CornerPreview["cells"][number] {
  let exposure = 0;
  let wallBlocked = false;
  for (const sensor of sensors) {
    const station = exposureAtStation(level, sensor, cell, tangent);
    exposure = Math.max(exposure, station.exposure);
    const inspection = inspectPoint(level, sensor.cell, sensor.facing, cell);
    if (inspection.occluded) wallBlocked = true;
  }
  return {
    cell,
    role,
    segment,
    exposure: Number(exposure.toFixed(3)),
    state: exposure > 0.001 ? exposureState(exposure) : wallBlocked ? "blocked" : "hidden"
  };
}

export function previewCorner(level: Level, sensors: readonly SensorLike[], route: CornerRoute): CornerPreview {
  const reports = measureCornerExposure(level, sensors, route);
  const keyStations = [
    { cell: route.origin, tangent: route.approach, role: "origin" as const, segment: "first" as const },
    { cell: route.firstCell, tangent: route.approach, role: "first" as const, segment: "first" as const },
    { cell: route.transition, tangent: route.approach, role: "middle" as const, segment: "middle" as const },
    { cell: route.transition, tangent: route.leave, role: "middle" as const, segment: "middle" as const },
    { cell: route.secondCell, tangent: route.leave, role: "second" as const, segment: "second" as const }
  ];
  const cells = keyStations.map((station) =>
    keyCellPreview(level, sensors, station.cell, station.tangent, station.role, station.segment));

  const sampleKeys = new Set<string>();
  const samples: CornerPreviewSample[] = [];
  for (const station of keyStations) {
    for (const point of bodySamples(station.cell, station.tangent)) {
      const visible = sensors.some((sensor) => canSeePoint(level, sensor.cell, sensor.facing, point));
      const x = Number(point.x.toFixed(3));
      const y = Number(point.y.toFixed(3));
      const key = `${x}:${y}:${station.segment}`;
      if (sampleKeys.has(key)) continue;
      sampleKeys.add(key);
      samples.push({ x, y, visible, segment: station.segment });
    }
  }

  // Merge duplicate transition entries by retaining the more visible/blocked state.
  const merged = new Map<string, CornerPreview["cells"][number]>();
  const rank = { visible: 3, partial: 2, blocked: 1, hidden: 0 } as const;
  for (const item of cells) {
    const key = `${item.cell.x},${item.cell.y}`;
    const existing = merged.get(key);
    if (!existing || rank[item.state] > rank[existing.state] || item.exposure > existing.exposure) merged.set(key, item);
  }
  return { id: route.id, cells: [...merged.values()], segments: maxSegmentSight(reports), samples };
}
