import type { Metadata } from "next";
import { Geist } from "next/font/google";
import "./globals.css";

const geist = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });

export const metadata: Metadata = {
  metadataBase: new URL("https://studyflow.example"),
  title: { default: "StudyFlow — Học đúng trọng tâm", template: "%s · StudyFlow" },
  description: "Học kiến thức, ghi nhớ bằng flashcard, luyện quiz và theo dõi tiến độ ôn thi trong một lộ trình thống nhất.",
  openGraph: {
    title: "StudyFlow — Học đúng trọng tâm",
    description: "Một lộ trình. Mỗi ngày một bước tiến bộ.",
    locale: "vi_VN",
    type: "website",
    images: [{ url: "/og.png", width: 1680, height: 936, alt: "StudyFlow — Học đúng trọng tâm" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "StudyFlow — Học đúng trọng tâm",
    description: "Một lộ trình. Mỗi ngày một bước tiến bộ.",
    images: ["/og.png"],
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="vi"><body className={geist.variable}>{children}</body></html>;
}
