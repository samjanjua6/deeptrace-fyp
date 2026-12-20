import { Masthead } from "@/components/editorial/Masthead";

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen app-canvas text-ink-900 flex flex-col font-sans">
      <Masthead />
      <main className="flex-1 w-full">{children}</main>
    </div>
  );
}
