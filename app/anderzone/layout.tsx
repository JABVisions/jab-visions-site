import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "ANDERZONE™ | Board",
  description: "A pixel world for Board. Make your Ander, build your Home Pod and adopt a Dooboo.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
  themeColor: "#120b2e",
};

export default function AnderzoneLayout({ children }: { children: React.ReactNode }) {
  return children;
}
