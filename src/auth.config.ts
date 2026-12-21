import type { NextAuthConfig } from "next-auth";

/**
 * This config is intentionally free of anything that touches the database.
 * Database access stays in server-side actions/components.
 * It's used directly by middleware.ts for route protection, and spread
 * into the full config in src/lib/auth.ts which adds the Credentials
 * provider for actual sign-in.
 */
export const authConfig: NextAuthConfig = {
  pages: {
    signIn: "/login",
  },
  useSecureCookies: process.env.NODE_ENV === "production",
  session: {
    strategy: "jwt",
    maxAge: 6 * 60 * 60, // 6 jam
    updateAge: 15 * 60, // Rotasi token otomatis setiap 15 menit
  },
  providers: [],
  callbacks: {
    authorized({ auth, request: { nextUrl } }) {
      const isLoggedIn = !!auth?.user;
      const role = auth?.user?.role;

      const isRootRoute = nextUrl.pathname === "/";
      const isKelolaAkunRoute = nextUrl.pathname.startsWith("/kelola-akun");
      const isBerandaRoute = nextUrl.pathname.startsWith("/beranda");
      const isPengaturanRoute = nextUrl.pathname.startsWith("/pengaturan");
      const isDailyActivityRoute = nextUrl.pathname.startsWith("/daily-activity");
      const isTrackRecordRoute = nextUrl.pathname.startsWith("/track-record");
      const isAbsenSholatRoute = nextUrl.pathname.startsWith("/absen-sholat");

      // Jika pengguna sudah login, membuka halaman awal (/)
      // akan langsung dialihkan ke dashboard sesuai role
      if (isLoggedIn && isRootRoute) {
        if (role === "PENGURUS") {
          return Response.redirect(new URL("/kelola-akun", nextUrl));
        }
        return Response.redirect(new URL("/beranda", nextUrl));
      }

      if (isKelolaAkunRoute || isTrackRecordRoute) {
        if (!isLoggedIn) return false;
        if (role !== "PENGURUS") {
          return Response.redirect(new URL("/beranda", nextUrl));
        }
        return true;
      }

      if (isBerandaRoute || isPengaturanRoute || isDailyActivityRoute || isAbsenSholatRoute) {
        return isLoggedIn;
      }

      return true;
    },
    jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = user.role;
        token.kamar = user.kamar ?? null;
      }
      return token;
    },
    session({ session, token }) {
      if (session.user) {
        session.user.id = token.id as string;
        session.user.role = token.role as "SANTRI" | "PENGURUS";
        session.user.kamar = (token.kamar as string | null) ?? null;
      }
      return session;
    },
  },
};
