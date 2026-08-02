import type { Metadata } from "next";
import StudyFlowApp from "./studyflow-app";

export const metadata: Metadata = {
  title: "StudyFlow — Học đúng trọng tâm",
  description:
    "Nền tảng học, ghi nhớ, luyện tập và theo dõi tiến độ ôn thi trong một lộ trình thống nhất.",
};

export default function Home() {
  return <StudyFlowApp />;
}
