import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Providers } from "@/components/Providers";
import "./globals.css";

const geistSans = Geist({
    subsets: ["latin"],
    variable: "--font-geist-sans",
});

const geistMono = Geist_Mono({
    subsets: ["latin"],
    variable: "--font-geist-mono",
});

export const metadata: Metadata = {
    title: "GrowQR Admin Dashboard",
    description: "User Admin Hub",
    icons: {
        icon: [
            { url: "/favicon.ico?v=20260402" },
            { url: "/favicon.png?v=20260402", type: "image/png" },
        ],
        shortcut: "/favicon.ico?v=20260402",
        apple: "/favicon.png?v=20260402",
    },
};

export default function RootLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    return (
        <html lang="en" suppressHydrationWarning>
            <body className={`${geistSans.variable} ${geistMono.variable} font-sans`}>
                <Providers>{children}</Providers>
            </body>
        </html>
    );
}
