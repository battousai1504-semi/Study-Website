import type { Metadata } from "next";
import { getChatGPTUser } from "./chatgpt-auth";
import StudyFlowApp from "./studyflow-app";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "StudyFlow — Học đúng trọng tâm",
  description:
    "Nền tảng học, ghi nhớ, luyện tập và theo dõi tiến độ ôn thi trong một lộ trình thống nhất.",
};

export default async function Home() {
  const user = await getChatGPTUser();
  return <StudyFlowApp initialIdentity={user ? { displayName: user.displayName, email: user.email } : null} allowDemo={process.env.NODE_ENV !== "production"} />;
}
