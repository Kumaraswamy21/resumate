import { getJob } from "@/lib/analysis/jobs";
import { analysisJson } from "@/lib/http/analysis-response";

export const runtime = "nodejs";

export async function GET(_request: Request, { params }: { params: { id: string } }): Promise<Response> {
  const job = getJob(params.id);
  if (!job) return analysisJson({ error: "Analysis expired. Please run it again." }, 404);
  return analysisJson({ status: job.status, result: job.result, error: job.error });
}
