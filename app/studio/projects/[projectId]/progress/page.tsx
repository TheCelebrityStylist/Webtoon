import { notFound } from "next/navigation";
import { requireUser } from "@/server/session";
import { requireProjectAccess } from "@/server/authorization";
import { loadMomentum } from "@/server/momentum";
import { saveWritingGoal } from "@/app/actions/momentum";
import { MomentumDashboard } from "@/components/momentum/MomentumDashboard";
import { GoalForm } from "@/components/momentum/GoalForm";
import styles from "@/components/momentum/Momentum.module.css";

export const dynamic = "force-dynamic";

export default async function ProgressPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const user = await requireUser();
  try { await requireProjectAccess(user.id, projectId); } catch { notFound(); }
  const view = await loadMomentum(projectId);
  return (
    <main className={`studio-content ${styles.page}`}>
      <MomentumDashboard view={view} />
      <GoalForm action={saveWritingGoal.bind(null, projectId)} goal={view.goal} timezone={view.timezone} />
    </main>
  );
}
