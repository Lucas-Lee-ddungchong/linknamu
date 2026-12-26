import type { NextRequest } from "next/server";
import { profile } from "@/data/profile";
import { recordClick } from "@/lib/clicks";

export const dynamic = "force-dynamic";

type Context = { params: { id: string } };

function redirectTo(id: string) {
  const link = profile.links.find((item) => item.id === id);
  if (!link) return new Response("링크를 찾을 수 없습니다.", { status: 404 });
  return new Response(null, {
    status: 302,
    headers: { Location: link.url, "Cache-Control": "no-store" },
  });
}

export async function GET(request: NextRequest, { params }: Context) {
  const response = redirectTo(params.id);
  // 브라우저의 미리 불러오기는 실제 클릭이 아니므로 세지 않는다
  const purpose = request.headers.get("sec-purpose") ?? request.headers.get("purpose") ?? "";
  if (response.status === 302 && !purpose.includes("prefetch")) {
    try {
      await recordClick(params.id);
    } catch (error) {
      // 기록에 실패해도 방문자는 링크로 이동해야 한다
      console.error("클릭 수 기록 실패:", error);
    }
  }
  return response;
}

export function HEAD(_request: NextRequest, { params }: Context) {
  return redirectTo(params.id);
}
