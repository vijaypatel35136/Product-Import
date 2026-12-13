import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Presswyn Shopify Product Importer",
  description:
    "Fetch products from Presswyn API, calculate live quotes, and import products with full details to Shopify Admin.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
