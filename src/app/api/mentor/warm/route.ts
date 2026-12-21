import {warmLocalMentor} from "@/lib/local-mentor";

export async function POST(request: Request){
  const origin=request.headers.get("origin");
  if(request.headers.get("X-Mentor-Call")!=="1" || (origin && new URL(origin).host!==request.headers.get("host")))
    return new Response(null,{status:403});
  await warmLocalMentor();
  return new Response(null,{status:204});
}
