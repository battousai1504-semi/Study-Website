import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  icons: { icon: "/favicon.svg", apple: "/brand/apple-touch-icon.png" },
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "https://studyflow.openai-site.example"),
  title: { default: "StudyFlow — Không gian học tập", template: "%s · StudyFlow" },
  description: "Khóa học, tài liệu và quiz trong một không gian học tập tập trung.",
  openGraph: {
    title: "StudyFlow — Học đúng trọng tâm",
    description: "Tài liệu rõ ràng, quiz đúng trọng tâm và một không gian đủ yên để học.",
    locale: "vi_VN",
    type: "website",
    images: [{ url: "/og.png", width: 1200, height: 630, alt: "StudyFlow — Học đúng trọng tâm" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "StudyFlow — Học đúng trọng tâm",
    description: "Tài liệu rõ ràng, quiz đúng trọng tâm và một không gian đủ yên để học.",
    images: ["/og.png"],
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="vi" data-theme="dark" suppressHydrationWarning><body>{children}<script dangerouslySetInnerHTML={{ __html: `try{document.documentElement.dataset.theme=localStorage.getItem('studyflow-theme')||'dark'}catch{}` }} /></body></html>;
}
