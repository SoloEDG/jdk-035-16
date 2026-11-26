import type { CornerReport, GuardPerception, RunEvent } from "@/shared/world";
import type { Objective } from "./objective";

interface Report {
  turn: number;
  before: Objective;
  after: Objective;
  observations: readonly GuardPerception[];
  identified: readonly string[];
  corner?: CornerReport | null;
}

export const initialEvent: RunEvent = { turn: 0, tone: "neutral", text: "已进入静默档案馆" };

export function describeTurn({ turn, before, after, observations, identified, corner }: Report): RunEvent[] {
  const entries: RunEvent[] = [];
  if (before.securedAt === null && after.securedAt !== null) entries.push({ turn, tone: "objective", text: "已取得档案核心" });
  if (after.phase === "caught") entries.push({ turn, tone: "alert", text: "玩家已被截获" });
  if (after.phase === "escaped") entries.push({ turn, tone: "objective", text: "档案核心已撤离" });

  if (corner) {
    const [first, second] = corner.segments;
    if (first?.completed && second?.completed) {
      entries.push({ turn, tone: "neutral", text: "贴墙转角步完成：第一段、第二段均已落脚" });
    } else if (first?.completed && second && !second.completed) {
      const reason = second.blockedBy === "guard" ? "外侧过渡格被守卫占据" : second.blockedBy === "wall" ? "墙边无法通过" : "第二段未完成";
      entries.push({ turn, tone: "alert", text: `贴墙转角步仅完成第一段：${reason}` });
    } else if (first && !first.completed) {
      entries.push({ turn, tone: "alert", text: "贴墙转角步第一段被阻断" });
    }
  }

  for (const observation of observations) {
    if (!identified.includes(observation.id)) continue;
    const detail = observation.sawPlayer ? "观察到移动" : "听见脚步";
    entries.push({ turn, tone: "alert", text: `守卫 ${observation.id} ${detail}，转入调查` });
  }
  return entries;
}
