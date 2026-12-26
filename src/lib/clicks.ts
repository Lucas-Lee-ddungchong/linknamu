import { MongoClient } from "mongodb";

type ClickDoc = { _id: string; clicks: number; lastClickedAt: Date };

// 개발 중 코드가 다시 로드돼도 연결을 재사용한다
const cache = globalThis as unknown as { mongoClient?: MongoClient };

export async function recordClick(linkId: string) {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.warn("MONGODB_URI가 없어 클릭 수를 기록하지 않았습니다.");
    return;
  }
  cache.mongoClient ??= new MongoClient(uri, { serverSelectionTimeoutMS: 3000 });
  await cache.mongoClient
    .db(process.env.MONGODB_DB || "linknamu")
    .collection<ClickDoc>("clicks")
    .updateOne(
      { _id: linkId },
      { $inc: { clicks: 1 }, $set: { lastClickedAt: new Date() } },
      { upsert: true },
    );
}
