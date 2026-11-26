import { sameCell } from "@/shared/grid";
import type { Command, CornerReport, CornerSegmentSight, GuardPerception, RunEvent } from "@/shared/world";
import { archive } from "@/features/map/model/level";
import { createActor, resolveCommand, type Actor } from "@/features/player/model/actor";
import { stances } from "@/features/player/model/stances";
import { advanceGuards, respondToClues } from "@/features/patrol/model/advance";
import { createGuards, type Guard } from "@/features/patrol/model/guards";
import { measure } from "@/features/alert/model/readings";
import { exposureState, measureCornerExposure } from "@/features/alert/lib/bodyVision";
import { describeTurn, initialEvent } from "@/features/mission/model/log";
import { markObjective, type Objective } from "@/features/mission/model/objective";

export interface Session {
  readonly turn: number;
  readonly actor: Actor;
  readonly guards: readonly Guard[];
  readonly readings: readonly GuardPerception[];
  readonly objective: Objective;
  readonly log: readonly RunEvent[];
  readonly corner: CornerReport | null;
}

export function startSession(): Session {
  return {
    turn: 0,
    actor: createActor(archive.start),
    guards: createGuards(archive),
    readings: [],
    objective: { phase: "retrieve", securedAt: null },
    log: [initialEvent],
    corner: null
  };
}

function withAggregatedSight(report: CornerReport, exposures: ReturnType<typeof measureCornerExposure>): CornerReport {
  const ids = ["first", "middle", "second"] as const;
  const sight: CornerSegmentSight[] = ids.map((segment) => {
    const exposure = Math.max(0, ...exposures.flatMap((item) =>
      item.segments.filter((entry) => entry.segment === segment).map((entry) => entry.exposure)));
    return { segment, exposure: Number(exposure.toFixed(3)), state: exposureState(exposure) };
  });
  return { ...report, sight };
}

export function applyCommand(session: Session, command: Command): Session {
  if (session.objective.phase === "escaped" || session.objective.phase === "caught") return session;
  const movement = resolveCommand(archive, session.actor, command, session.guards.map((guard) => guard.cell));
  if (!movement) return session;

  const turn = session.turn + 1;
  const contactBefore = session.guards.some((guard) => sameCell(guard.cell, movement.actor.cell));
  // Corner resolution never advances guards between its two segments: this is the single end-of-action step.
  const moved = contactBefore ? session.guards : advanceGuards(archive, session.guards);
  const sensors = moved.map((guard) => ({ id: guard.route.id, cell: guard.cell, facing: guard.facing }));
  const trace = movement.crossed.length ? movement.crossed : [movement.actor.cell];
  const cornerExposure = movement.cornerRoute
    ? measureCornerExposure(archive, sensors, movement.cornerRoute, movement.corner)
    : [];
  const readings = measure(
    archive,
    sensors,
    trace,
    movement.footsteps,
    session.readings,
    stances[movement.actor.stance].sightGain,
    cornerExposure
  );
  const guards = respondToClues(moved, readings);
  const caught = contactBefore || moved.some((guard) => sameCell(guard.cell, movement.actor.cell))
    || readings.some((reading) => reading.points >= 100);
  // Resolve pickup/extraction from the actually traversed cells first. A blocked second segment
  // or an end-of-action capture must not roll back a core picked up in segment one.
  const traversedObjective = markObjective(archive, session.objective, trace, false, turn);
  const objective = caught ? { ...traversedObjective, phase: "caught" as const } : traversedObjective;
  const corner = movement.corner ? withAggregatedSight(movement.corner, cornerExposure) : null;
  const identified = guards.filter((guard, index) => guard.mode === "investigate" && moved[index].mode !== guard.mode)
    .map((guard) => guard.route.id);
  const log = describeTurn({ turn, before: session.objective, after: objective, observations: readings, identified, corner });
  return { turn, actor: movement.actor, guards, readings, objective, log: [...session.log, ...log].slice(-24), corner };
}
