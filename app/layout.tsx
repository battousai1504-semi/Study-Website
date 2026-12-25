import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "https://studyflow.battousai1504.workers.dev"),
  title: { default: "StudyFlow — Không gian học tập", template: "%s · StudyFlow" },
  description: "Khóa học, tài liệu và quiz trong một không gian học tập tập trung.",
  openGraph: {
    title: "StudyFlow — Học đúng trọng tâm",
    description: "Tài liệu rõ ràng, quiz đúng trọng tâm và một không gian đủ yên để học.",
    locale: "vi_VN",
    type: "website",
    images: [{ url: "/og.png", width: 1200, height: 630, alt: "StudyFlow: tải tài liệu lên, tạo quiz và ôn tập" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "StudyFlow — Học đúng trọng tâm",
    description: "Tài liệu rõ ràng, quiz đúng trọng tâm và một không gian đủ yên để học.",
    images: ["/og.png"],
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // Keep browser icons relative to the current host. Metadata URL resolution
  // previously sent them to a placeholder domain, leaving a generic tab icon.
  return <html lang="vi" data-theme="dark" suppressHydrationWarning><head>
    <script dangerouslySetInnerHTML={{ __html: `try{document.documentElement.dataset.theme=localStorage.getItem('studyflow-theme')||'dark'}catch{}` }} />
    <link rel="icon" href="/favicon.ico?v=3" sizes="16x16 32x32 48x48" />
    <link rel="icon" href="/favicon-32.png?v=3" type="image/png" sizes="32x32" />
    <link rel="icon" href="/favicon.svg?v=3" type="image/svg+xml" sizes="any" />
    <link rel="apple-touch-icon" href="/brand/apple-touch-icon.png?v=3" sizes="180x180" />
  </head><body>{children}</body></html>;
}
