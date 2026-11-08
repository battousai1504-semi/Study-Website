import type { Metadata } from "next";
import { Geist } from "next/font/google";
import "./globals.css";

const geist = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "https://studyflow.openai-site.example"),
  title: { default: "StudyFlow — Không gian học tập", template: "%s · StudyFlow" },
  description: "Khóa học, tài liệu và quiz trong một không gian học tập tập trung.",
  openGraph: {
    title: "StudyFlow — Học đúng trọng tâm",
    description: "Tài liệu rõ ràng, quiz đúng trọng tâm và một không gian đủ yên để học.",
    locale: "vi_VN",
    type: "website",
    images: [{ url: "/og.png", width: 1680, height: 936, alt: "StudyFlow — Học đúng trọng tâm" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "StudyFlow — Học đúng trọng tâm",
    description: "Tài liệu rõ ràng, quiz đúng trọng tâm và một không gian đủ yên để học.",
    images: ["/og.png"],
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="vi" data-theme="dark" suppressHydrationWarning><body className={geist.variable}>{children}<script dangerouslySetInnerHTML={{ __html: `try{document.documentElement.dataset.theme=localStorage.getItem('studyflow-theme')||'dark'}catch{}` }} /></body></html>;
}
