import Link from "next/link";
import { requireUser } from "@/server/session";
import { signOutAction } from "@/app/actions/auth";
import { prisma } from "@/lib/prisma";
import { dictionaries, resolveLocale } from "@/lib/i18n";
import { LocaleSwitcher } from "@/components/LocaleSwitcher";
import { brand } from "@/lib/site";
import { isPreviewDemoUser } from "@/lib/runtime-config";
import { logServerError } from "@/lib/server-log";

export default async function StudioLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const preview = isPreviewDemoUser(user.id);
  let locale = resolveLocale(undefined);
  let name = "";
  if (!preview) {
    try {
      const profile = await prisma.profile.findUnique({ where: { userId: user.id } });
      locale = resolveLocale(profile?.interfaceLocale);
      name = profile?.displayName ?? "";
    } catch (error) { logServerError("studio.profile.database_unavailable", error, { userId: user.id }); }
  }
  const t = dictionaries[locale];
  const home = preview ? "/studio/demo" : "/studio/projects";
  const initial = (name || user.email || "?").trim().charAt(0).toUpperCase();
  return (
    <div className="studio-shell studio-shell--top">
      <header className="studio-topbar">
        <Link className="studio-wordmark" href={home} aria-label={`${brand.name} home`}><i>{brand.marks.symbol}</i>{brand.marks.wordmark}</Link>
        {preview && <span className="studio-preview-badge">Preview · sample data</span>}
        <nav aria-label="Studio">
          <Link href={home}>{t.projects}</Link>
          <Link href="/manuscript-report">Manuscript Report</Link>
        </nav>
        <div className="studio-account">
          {!preview && <LocaleSwitcher locale={locale} path="/studio" label={t.language} />}
          <details className="studio-user">
            <summary aria-label="Account"><span>{initial}</span></summary>
            <div>
              <strong>{name || "Your account"}</strong>
              <small>{preview ? "Temporary session" : user.email}</small>
              {!preview && <Link href="/studio/settings/integrations">Connected apps</Link>}
              <form action={signOutAction}><button>{t.signOut}</button></form>
            </div>
          </details>
        </div>
      </header>
      <div className="studio-main">{children}</div>
    </div>
  );
}
