import type { Metadata } from "next";
import { AccessGateScreen } from "@/components/access-gate-screen";

// Search Console: /login?callbackUrl=… son copias de /login; la versión canónica es /login sin parámetros.
export const metadata: Metadata = { alternates: { canonical: "/login" } };

export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string | string[] }> }) {
  const { error } = await searchParams;
  return <AccessGateScreen signInError={error} />;
}
