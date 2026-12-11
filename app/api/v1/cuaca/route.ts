import { ambilCuaca } from "@/lib/eksternal/cuaca";
import { problem } from "@/lib/api/problem";

export async function GET() {
  const weather = await ambilCuaca();

  if (!weather) {
    return problem(
      503,
      "The weather service is currently unreachable. Please try again later.",
      { title: "Service Unavailable" }
    );
  }

  return Response.json(weather, {
    headers: {
      "Cache-Control": "no-store",
    },
  });
}
