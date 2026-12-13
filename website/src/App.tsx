import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import {
  Aperture,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  Download,
  Gauge,
  GraduationCap,
  History,
  Languages,
  Layers3,
  Menu,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import screenshot from "@/assets/rawer-light-dark.jpg";
import wordmark from "@/assets/rawer-wordmark.svg";
import { content, rawFamilies } from "@/content";
import type { Language } from "@/content";
import { formatDownloadSize } from "@/lib/downloads";
import type { DownloadKey, DownloadOption } from "@/lib/downloads";
import { useDownloads } from "@/lib/useDownloads";

const githubUrl = "https://github.com/pkc918/Rawer";
const releasesUrl = `${githubUrl}/releases/latest`;
const discordUrl = "https://discord.gg/TZfgwNsu2";

const iconMap = {
  aperture: Aperture,
  gauge: Gauge,
  shield: ShieldCheck,
  sparkles: Sparkles,
  graduation: GraduationCap,
  layers: Layers3,
  history: History,
  sliders: SlidersHorizontal,
} satisfies Record<string, LucideIcon>;

type Copy = (typeof content)[Language];

function GithubMark({ className = "size-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M12 .3a12 12 0 0 0-3.8 23.38c.6.12.82-.26.82-.58v-2.03c-3.34.72-4.04-1.61-4.04-1.61-.55-1.39-1.34-1.76-1.34-1.76-1.08-.74.09-.73.09-.73 1.2.09 1.84 1.24 1.84 1.24 1.07 1.83 2.8 1.3 3.49 1 .1-.78.42-1.31.76-1.61-2.67-.3-5.47-1.33-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.14-.3-.54-1.52.1-3.18 0 0 1.01-.32 3.3 1.23a11.5 11.5 0 0 1 6.01 0c2.29-1.55 3.3-1.23 3.3-1.23.65 1.66.25 2.88.12 3.18a4.63 4.63 0 0 1 1.24 3.22c0 4.61-2.81 5.63-5.48 5.92.42.36.81 1.1.81 2.22v3.29c0 .32.21.7.82.58A12 12 0 0 0 12 .3Z" />
    </svg>
  );
}

function DiscordMark({ className = "size-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M20.32 4.37a19.8 19.8 0 0 0-4.89-1.52.08.08 0 0 0-.08.04c-.21.38-.44.87-.61 1.25a18.3 18.3 0 0 0-5.48 0c-.17-.39-.41-.87-.62-1.25a.08.08 0 0 0-.08-.04 19.74 19.74 0 0 0-4.89 1.52.07.07 0 0 0-.03.03C.53 9.05-.32 13.58.1 18.06a.08.08 0 0 0 .03.05 19.9 19.9 0 0 0 5.99 3.03.08.08 0 0 0 .08-.03c.46-.63.88-1.29 1.23-1.99a.08.08 0 0 0-.04-.11c-.65-.25-1.28-.55-1.87-.89a.08.08 0 0 1-.01-.13c.13-.09.25-.19.37-.29a.07.07 0 0 1 .08-.01 14.2 14.2 0 0 0 12.06 0 .07.07 0 0 1 .08.01c.12.1.25.2.37.29a.08.08 0 0 1-.01.13c-.6.35-1.22.64-1.87.89a.08.08 0 0 0-.04.11c.36.7.77 1.37 1.22 1.99a.08.08 0 0 0 .08.03 19.84 19.84 0 0 0 6-3.03.08.08 0 0 0 .03-.06c.5-5.17-.84-9.67-3.55-13.66a.06.06 0 0 0-.03-.03ZM8.02 15.33c-1.18 0-2.16-1.09-2.16-2.42s.96-2.42 2.16-2.42c1.21 0 2.18 1.1 2.16 2.42 0 1.33-.96 2.42-2.16 2.42Zm7.98 0c-1.19 0-2.16-1.09-2.16-2.42s.95-2.42 2.16-2.42c1.21 0 2.18 1.1 2.16 2.42 0 1.33-.95 2.42-2.16 2.42Z" />
    </svg>
  );
}

function SocialIconLink({
  href,
  label,
  className,
  children,
}: {
  href: string;
  label: string;
  className: string;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      aria-label={label}
      title={label}
      className={`inline-flex shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.02] text-paper/50 transition duration-300 hover:border-white/25 hover:bg-white/[0.06] hover:text-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${className}`}
    >
      {children}
    </a>
  );
}

function SectionEyebrow({
  children,
  tone = "dark",
}: {
  children: ReactNode;
  tone?: "dark" | "light";
}) {
  return (
    <p
      className={`flex items-center gap-3 text-[11px] font-medium uppercase tracking-[0.24em] ${
        tone === "light" ? "text-ink/50" : "text-paper/45"
      }`}
    >
      <span className="inline-block h-px w-7 shrink-0 bg-accent/60" aria-hidden="true" />
      {children}
    </p>
  );
}

function LinkButton({
  href,
  children,
  variant = "primary",
  external = false,
}: {
  href: string;
  children: ReactNode;
  variant?: "primary" | "secondary";
  external?: boolean;
}) {
  const styles =
    variant === "primary"
      ? "bg-paper text-ink hover:bg-white"
      : "border border-white/15 bg-white/[0.03] text-paper hover:border-white/30 hover:bg-white/[0.07]";

  return (
    <a
      href={href}
      target={external ? "_blank" : undefined}
      rel={external ? "noreferrer" : undefined}
      className={`group inline-flex items-center justify-center gap-2 rounded-full px-6 py-3.5 text-sm font-semibold transition duration-300 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent ${styles}`}
    >
      {children}
      <ArrowRight
        className="size-4 transition-transform duration-300 group-hover:translate-x-0.5"
        aria-hidden="true"
      />
    </a>
  );
}

function DownloadMenu({
  copy,
  options,
  currentKey,
  loading,
}: {
  copy: Copy;
  options: DownloadOption[];
  currentKey?: DownloadKey;
  loading: boolean;
}) {
  return (
    <details className="group relative">
      <summary className="inline-flex cursor-pointer list-none items-center justify-center gap-2 rounded-full border border-white/15 bg-white/[0.03] px-5 py-3.5 text-sm font-semibold text-paper transition hover:border-white/30 hover:bg-white/[0.07] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent [&::-webkit-details-marker]:hidden">
        {copy.download.other}
        <ChevronDown
          className="size-4 transition-transform duration-300 group-open:rotate-180"
          aria-hidden="true"
        />
      </summary>
      <div className="absolute left-0 top-full z-50 mt-3 w-[min(21rem,calc(100vw-2.5rem))] rounded-2xl border border-white/12 bg-[#12110f] p-2 shadow-[0_24px_80px_-24px_rgba(0,0,0,0.95)]">
        {loading ? (
          <p className="px-3 py-2.5 text-xs text-paper/35">{copy.download.loading}</p>
        ) : null}
        {options.map((option) => (
          <a
            key={option.key}
            href={option.url}
            target="_blank"
            rel="noreferrer"
            aria-label={copy.download.options[option.key]}
            onClick={(event) => event.currentTarget.closest("details")?.removeAttribute("open")}
            className="flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-sm text-paper/58 transition hover:bg-white/[0.05] hover:text-paper"
          >
            <span>{copy.download.options[option.key]}</span>
            {option.key === currentKey ? (
              <Check className="size-4 shrink-0 text-accent" aria-hidden="true" />
            ) : (
              <span className="shrink-0 text-[10px] text-paper/28">
                {formatDownloadSize(option.size)}
              </span>
            )}
          </a>
        ))}
        <div className="my-1 h-px bg-white/[0.07]" />
        <a
          href={releasesUrl}
          target="_blank"
          rel="noreferrer"
          onClick={(event) => event.currentTarget.closest("details")?.removeAttribute("open")}
          className="flex items-center justify-between rounded-xl px-3 py-2.5 text-sm text-paper/58 transition hover:bg-white/[0.05] hover:text-paper"
        >
          {copy.download.allReleases}
          <ArrowUpRight className="size-4 text-paper/35" aria-hidden="true" />
        </a>
      </div>
    </details>
  );
}

function primaryDownloadLabel(copy: Copy, key: DownloadKey | undefined, loading: boolean): string {
  if (key === "macosArm64" || key === "macosX64") {
    return copy.download.forMac;
  }
  if (key === "windowsExe" || key === "windowsMsi") {
    return copy.download.forWindows;
  }
  if (key === "linuxAppImage" || key === "linuxDeb" || key === "linuxRpm") {
    return copy.download.forLinux;
  }
  return loading ? copy.hero.primaryCta : copy.download.viewRelease;
}

function SiteHeader({
  copy,
  language,
  onToggleLanguage,
  downloadHref,
}: {
  copy: Copy;
  language: Language;
  onToggleLanguage: () => void;
  downloadHref: string;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const links = [
    { href: "#features", label: copy.nav.features },
    { href: "#agent", label: copy.nav.agent },
    { href: "#formats", label: copy.nav.formats },
  ];

  return (
    <header className="fixed inset-x-0 top-0 z-50 border-b border-white/[0.07] bg-ink/75 backdrop-blur-2xl">
      <div className="mx-auto flex h-[4.5rem] max-w-[1400px] items-center justify-between px-5 sm:px-8 lg:px-12">
        <a href="#top" className="flex shrink-0 items-center" aria-label="Rawer home">
          <img src={wordmark} alt="Rawer" className="h-8 w-auto sm:h-9" />
        </a>

        <nav className="hidden items-center gap-8 md:flex" aria-label="Main navigation">
          {links.map((link) => (
            <a
              key={link.label}
              href={link.href}
              className="text-sm text-paper/60 transition hover:text-paper"
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-2 sm:gap-3">
          <div className="hidden items-center gap-1 md:flex">
            <SocialIconLink href={discordUrl} label={copy.nav.discord} className="size-9">
              <DiscordMark className="size-4" />
            </SocialIconLink>
            <SocialIconLink href={githubUrl} label={copy.nav.github} className="size-9">
              <GithubMark className="size-4" />
            </SocialIconLink>
          </div>
          <button
            type="button"
            onClick={onToggleLanguage}
            className="inline-flex h-10 items-center gap-2 rounded-full border border-white/10 px-3.5 text-xs font-medium text-paper/70 transition hover:border-white/25 hover:text-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            aria-label={language === "en" ? "Switch to Chinese" : "Switch to English"}
          >
            <Languages className="size-4" aria-hidden="true" />
            {copy.nav.language}
          </button>
          <a
            href={downloadHref}
            target="_blank"
            rel="noreferrer"
            className="hidden h-10 items-center gap-2 rounded-full bg-paper px-4 text-xs font-semibold text-ink transition hover:bg-white sm:inline-flex"
          >
            <Download className="size-4" aria-hidden="true" />
            {copy.nav.download}
          </a>
          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            className="inline-flex size-10 items-center justify-center rounded-full border border-white/10 text-paper md:hidden"
            aria-expanded={menuOpen}
            aria-label={menuOpen ? copy.nav.closeMenu : copy.nav.menu}
          >
            {menuOpen ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
      </div>

      {menuOpen ? (
        <div className="border-t border-white/[0.07] bg-ink/95 px-5 py-5 backdrop-blur-2xl md:hidden">
          <nav
            className="mx-auto flex max-w-[1400px] flex-col gap-1"
            aria-label="Mobile navigation"
          >
            {links.map((link) => (
              <a
                key={link.label}
                href={link.href}
                onClick={() => setMenuOpen(false)}
                className="flex items-center justify-between rounded-2xl px-4 py-3.5 text-base text-paper/70 transition hover:bg-white/[0.05] hover:text-paper"
              >
                {link.label}
                <ArrowUpRight className="size-4" aria-hidden="true" />
              </a>
            ))}
            <a
              href={downloadHref}
              target="_blank"
              rel="noreferrer"
              className="mt-3 inline-flex items-center justify-center gap-2 rounded-full bg-paper px-5 py-3.5 text-sm font-semibold text-ink"
            >
              <Download className="size-4" aria-hidden="true" />
              {copy.nav.download}
            </a>
            <div className="mt-4 flex items-center gap-2 border-t border-white/[0.07] pt-4">
              <SocialIconLink href={discordUrl} label={copy.nav.discord} className="size-10">
                <DiscordMark className="size-4" />
              </SocialIconLink>
              <SocialIconLink href={githubUrl} label={copy.nav.github} className="size-10">
                <GithubMark className="size-4" />
              </SocialIconLink>
            </div>
          </nav>
        </div>
      ) : null}
    </header>
  );
}

function Hero({
  copy,
  downloadHref,
  downloadLabel,
  downloadOptions,
  currentDownloadKey,
  downloadsLoading,
}: {
  copy: Copy;
  downloadHref: string;
  downloadLabel: string;
  downloadOptions: DownloadOption[];
  currentDownloadKey?: DownloadKey;
  downloadsLoading: boolean;
}) {
  return (
    <section id="top" className="relative isolate overflow-hidden pt-[4.5rem]">
      <div
        className="pointer-events-none absolute inset-0 -z-20 overflow-hidden"
        aria-hidden="true"
      >
        <div className="absolute inset-0 opacity-60 [background-image:linear-gradient(to_right,rgba(255,255,255,0.038)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.038)_1px,transparent_1px)] [background-size:72px_72px] [mask-image:radial-gradient(ellipse_78%_68%_at_58%_34%,#000_12%,transparent_78%)]" />
        <div className="absolute right-[-20rem] top-[-8rem] size-[46rem] rounded-full bg-accent/[0.045] blur-[180px]" />
        <div className="absolute inset-x-0 bottom-0 h-56 bg-gradient-to-t from-ink to-transparent" />
      </div>

      <div className="mx-auto max-w-[1400px] px-5 pb-20 pt-16 sm:px-8 sm:pb-28 sm:pt-24 lg:px-12 lg:pb-32">
        <div className="relative z-10 max-w-6xl">
          <h1 className="max-w-5xl font-serif text-[clamp(3.3rem,5.4vw,5.4rem)] leading-[0.96] tracking-[-0.055em] text-paper">
            <span>
              {copy.hero.titleLeadLines.map((line, index) => (
                <span key={line}>
                  {line}
                  {index < copy.hero.titleLeadLines.length - 1 ? <br /> : null}
                </span>
              ))}
            </span>
            <br />
            <span className="text-accent">
              {copy.hero.titleAccentLines.map((line, index) => (
                <span key={line}>
                  {line}
                  {index < copy.hero.titleAccentLines.length - 1 ? <br /> : null}
                </span>
              ))}
            </span>
          </h1>

          <p className="mt-7 max-w-2xl text-[15px] leading-7 text-paper/58 sm:text-base sm:leading-8">
            {copy.hero.description}
          </p>

          <div className="mt-9 flex flex-wrap items-center gap-3">
            <LinkButton href={downloadHref} external>
              <Download className="size-4" aria-hidden="true" />
              {downloadLabel}
            </LinkButton>
            <DownloadMenu
              copy={copy}
              options={downloadOptions}
              currentKey={currentDownloadKey}
              loading={downloadsLoading}
            />
          </div>

          <a
            href="#agent"
            className="group mt-5 inline-flex items-center gap-2 text-sm font-medium text-paper/55 transition hover:text-paper"
          >
            {copy.hero.secondaryCta}
            <ArrowRight
              className="size-4 transition-transform duration-300 group-hover:translate-x-0.5"
              aria-hidden="true"
            />
          </a>

          <div className="mt-8 flex flex-col gap-2 text-xs text-paper/40 sm:flex-row sm:items-center sm:gap-4">
            <span className="flex items-center gap-2">
              <span className="size-1 rounded-full bg-paper/25" aria-hidden="true" />
              {copy.hero.footnote}
            </span>
            <span className="hidden h-3 w-px bg-white/10 sm:block" aria-hidden="true" />
            <span>{copy.hero.secondaryFootnote}</span>
          </div>
        </div>

        <div className="relative mt-14 w-full sm:mt-16 lg:mt-20">
          <div className="relative overflow-hidden rounded-[1.75rem] border border-white/12 bg-white/[0.045] p-1.5 shadow-[0_40px_120px_-32px_rgba(0,0,0,0.9)]">
            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/20 to-transparent" />
            <img
              src={screenshot}
              alt={copy.hero.imageAlt}
              className="block w-full rounded-[1.4rem]"
              width="2000"
              height="1250"
            />
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-[1400px] px-5 sm:px-8 lg:px-12">
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.07] md:grid-cols-4">
          {copy.trust.map((item) => {
            const Icon = iconMap[item.icon];

            return (
              <div key={item.label} className="flex items-center gap-3 bg-ink px-5 py-5">
                <Icon className="size-4 shrink-0 text-paper/40" aria-hidden="true" />
                <span className="text-xs text-paper/58 sm:text-sm">{item.label}</span>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function Features({ copy }: { copy: Copy }) {
  return (
    <section id="features" className="scroll-mt-24 py-24 sm:py-32">
      <div className="mx-auto max-w-[1400px] px-5 sm:px-8 lg:px-12">
        <div className="grid gap-8 lg:grid-cols-[0.9fr_1.1fr] lg:items-end">
          <div>
            <SectionEyebrow>{copy.features.eyebrow}</SectionEyebrow>
            <h2 className="mt-5 max-w-2xl font-serif text-4xl leading-[1.02] tracking-[-0.035em] text-balance text-paper sm:text-5xl lg:text-6xl">
              {copy.features.title}
            </h2>
          </div>
          <p className="max-w-xl text-sm leading-7 text-paper/48 lg:justify-self-end lg:text-base">
            {copy.features.description}
          </p>
        </div>

        <div className="mt-14 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {copy.features.items.map((feature) => {
            const Icon = iconMap[feature.icon];

            return (
              <article
                key={feature.title}
                className="group relative overflow-hidden rounded-3xl border border-white/[0.08] bg-white/[0.022] p-6 transition duration-300 hover:-translate-y-0.5 hover:border-white/18 hover:bg-white/[0.038] sm:p-7"
              >
                <div className="inline-flex size-11 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.045] text-accent">
                  <Icon className="size-5" strokeWidth={1.8} aria-hidden="true" />
                </div>
                <h3 className="mt-7 text-lg font-semibold tracking-[-0.015em] text-paper">
                  {feature.title}
                </h3>
                <p className="mt-3 text-sm leading-6 text-paper/46">{feature.description}</p>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function AgentSection({ copy }: { copy: Copy }) {
  return (
    <section
      id="agent"
      className="relative scroll-mt-24 overflow-hidden bg-paper py-24 text-ink sm:py-32"
    >
      <div
        className="pointer-events-none absolute inset-0 opacity-25 [background-image:radial-gradient(rgba(12,11,15,0.1)_1px,transparent_1px)] [background-size:24px_24px] [mask-image:radial-gradient(ellipse_at_center,black,transparent_75%)]"
        aria-hidden="true"
      />

      <div className="relative mx-auto grid max-w-[1400px] gap-14 px-5 sm:px-8 lg:grid-cols-[0.82fr_1.18fr] lg:items-center lg:gap-20 lg:px-12">
        <div>
          <SectionEyebrow tone="light">{copy.agent.eyebrow}</SectionEyebrow>
          <h2 className="mt-5 max-w-xl font-serif text-4xl leading-[1.02] tracking-[-0.04em] text-balance sm:text-5xl lg:text-6xl">
            {copy.agent.title}
          </h2>
          <p className="mt-6 max-w-xl text-sm leading-7 text-ink/58 sm:text-base sm:leading-8">
            {copy.agent.description}
          </p>
          <div className="mt-8 flex items-center gap-3 text-xs font-medium text-ink/50">
            <span className="flex size-6 items-center justify-center rounded-full bg-ink text-paper">
              <Check className="size-3.5" strokeWidth={2.5} aria-hidden="true" />
            </span>
            {copy.agent.note}
          </div>
        </div>

        <div className="relative">
          <div className="relative overflow-hidden rounded-[1.8rem] border border-ink/10 bg-[#11100e] p-4 text-paper shadow-[0_32px_90px_-32px_rgba(0,0,0,0.65)] sm:p-6">
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-4">
              <div className="flex items-center gap-3">
                <span className="flex size-9 items-center justify-center rounded-xl border border-white/10 bg-white/[0.05] text-accent">
                  <Sparkles className="size-4" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-semibold">Rawer Agent</p>
                  <p className="mt-0.5 text-[10px] uppercase tracking-[0.18em] text-paper/32">
                    Local session
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 text-[10px] text-paper/35">
                <span className="size-1.5 rounded-full bg-accent" aria-hidden="true" />
                Ready
              </div>
            </div>

            <div className="mt-6 space-y-4">
              <div className="flex justify-end">
                <div className="max-w-[88%]">
                  <p className="mb-2 text-right text-[9px] font-medium uppercase tracking-[0.2em] text-paper/28">
                    {copy.agent.promptLabel}
                  </p>
                  <div className="rounded-[1.4rem] rounded-br-md border border-white/10 bg-white/[0.07] px-5 py-4 text-sm leading-6 text-paper/80">
                    {copy.agent.prompt}
                  </div>
                </div>
              </div>

              <div className="flex gap-3">
                <span className="mt-1 flex size-8 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.04]">
                  <Sparkles className="size-3.5 text-accent" aria-hidden="true" />
                </span>
                <div className="max-w-[88%]">
                  <div className="rounded-[1.4rem] rounded-tl-md border border-white/[0.08] bg-white/[0.035] px-5 py-4 text-sm leading-6 text-paper/66">
                    {copy.agent.response}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {copy.agent.adjustments.map((adjustment) => (
                      <span
                        key={adjustment}
                        className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 font-mono text-[10px] text-paper/46"
                      >
                        {adjustment}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-6 rounded-2xl border border-white/[0.08] bg-white/[0.035] p-4">
              <div className="flex items-center gap-2 text-[9px] font-medium uppercase tracking-[0.2em] text-accent">
                <GraduationCap className="size-3.5" aria-hidden="true" />
                {copy.agent.teachingLabel}
              </div>
              <p className="mt-2.5 text-xs leading-6 text-paper/52">{copy.agent.teaching}</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function WorkflowSection({ copy }: { copy: Copy }) {
  return (
    <section className="relative py-24 sm:py-32">
      <div className="mx-auto max-w-[1400px] px-5 sm:px-8 lg:px-12">
        <div className="max-w-3xl">
          <SectionEyebrow>{copy.workflow.eyebrow}</SectionEyebrow>
          <h2 className="mt-5 font-serif text-4xl leading-[1.03] tracking-[-0.04em] text-balance text-paper sm:text-5xl lg:text-6xl">
            {copy.workflow.title}
          </h2>
          <p className="mt-6 max-w-2xl text-sm leading-7 text-paper/48 sm:text-base sm:leading-8">
            {copy.workflow.description}
          </p>
        </div>

        <div className="relative mt-16 grid gap-10 md:grid-cols-3 md:gap-6">
          <div
            className="absolute left-[7%] right-[7%] top-7 hidden h-px bg-gradient-to-r from-transparent via-white/15 to-transparent md:block"
            aria-hidden="true"
          />
          {copy.workflow.steps.map((step) => (
            <article key={step.number} className="relative">
              <div className="relative z-10 inline-flex size-14 items-center justify-center rounded-full border border-white/12 bg-ink font-mono text-sm text-paper/45">
                {step.number}
              </div>
              <h3 className="mt-6 text-xl font-semibold tracking-[-0.02em] text-paper">
                {step.title}
              </h3>
              <p className="mt-3 max-w-sm text-sm leading-6 text-paper/46">{step.description}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

function FormatsSection({ copy }: { copy: Copy }) {
  return (
    <section
      id="formats"
      className="scroll-mt-24 border-y border-white/[0.07] bg-white/[0.015] py-24 sm:py-32"
    >
      <div className="mx-auto grid max-w-[1400px] gap-14 px-5 sm:px-8 lg:grid-cols-[0.78fr_1.22fr] lg:items-start lg:gap-20 lg:px-12">
        <div className="lg:sticky lg:top-32">
          <SectionEyebrow>{copy.formats.eyebrow}</SectionEyebrow>
          <h2 className="mt-5 font-serif text-4xl leading-[1.03] tracking-[-0.04em] text-balance text-paper sm:text-5xl">
            {copy.formats.title}
          </h2>
          <p className="mt-6 max-w-lg text-sm leading-7 text-paper/48 sm:text-base sm:leading-8">
            {copy.formats.description}
          </p>
          <div className="mt-7 flex items-start gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.025] p-4">
            <Check className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden="true" />
            <p className="text-xs leading-6 text-paper/45">{copy.formats.note}</p>
          </div>
        </div>

        <div className="overflow-hidden rounded-3xl border border-white/[0.09] bg-ink">
          {rawFamilies.map((family, index) => (
            <div
              key={family.brand}
              className={`group flex flex-col gap-3 px-5 py-5 transition hover:bg-white/[0.035] sm:flex-row sm:items-center sm:justify-between sm:px-7 ${
                index !== rawFamilies.length - 1 ? "border-b border-white/[0.07]" : ""
              }`}
            >
              <span className="text-sm font-medium text-paper/72 transition group-hover:text-paper">
                {family.brand}
              </span>
              <div className="flex flex-wrap gap-2">
                {family.formats.map((format) => (
                  <code
                    key={format}
                    className="rounded-md border border-white/[0.08] bg-white/[0.035] px-2.5 py-1 font-mono text-[11px] text-paper/45"
                  >
                    {format}
                  </code>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function FinalCta({ copy, downloadHref }: { copy: Copy; downloadHref: string }) {
  return (
    <section className="relative overflow-hidden px-5 py-24 sm:px-8 sm:py-32 lg:px-12">
      <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden="true">
        <div className="absolute left-1/2 top-1/2 size-[36rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent/[0.05] blur-[150px]" />
      </div>

      <div className="mx-auto max-w-[1400px] overflow-hidden rounded-[2rem] border border-white/12 bg-white/[0.035] px-6 py-16 text-center shadow-[0_40px_120px_-48px_rgba(0,0,0,0.9)] sm:px-12 sm:py-20">
        <div className="mx-auto flex max-w-3xl flex-col items-center">
          <SectionEyebrow>{copy.cta.eyebrow}</SectionEyebrow>
          <h2 className="mt-6 font-serif text-4xl leading-[1.02] tracking-[-0.045em] text-balance text-paper sm:text-6xl lg:text-7xl">
            {copy.cta.title}
          </h2>
          <p className="mt-6 max-w-xl text-sm leading-7 text-paper/48 sm:text-base">
            {copy.cta.description}
          </p>
          <div className="mt-9 flex flex-wrap justify-center gap-3">
            <LinkButton href={downloadHref} external>
              <Download className="size-4" aria-hidden="true" />
              {copy.cta.primary}
            </LinkButton>
            <LinkButton href={githubUrl} variant="secondary" external>
              <GithubMark className="size-4" />
              {copy.cta.secondary}
            </LinkButton>
          </div>
        </div>
      </div>
    </section>
  );
}

function SiteFooter({ copy, downloadHref }: { copy: Copy; downloadHref: string }) {
  const year = new Date().getFullYear();
  const productLinks = [
    { label: copy.footer.download, href: downloadHref },
    { label: copy.footer.releases, href: `${githubUrl}/releases` },
    { label: copy.footer.issues, href: `${githubUrl}/issues` },
  ];
  const resourceLinks = [
    { label: copy.footer.readme, href: `${githubUrl}#readme` },
    { label: copy.footer.contributing, href: `${githubUrl}/blob/main/CONTRIBUTING.md` },
    { label: copy.footer.license, href: `${githubUrl}/blob/main/LICENSE` },
    { label: copy.footer.acknowledgements, href: `${githubUrl}#acknowledgements` },
  ];

  return (
    <footer className="border-t border-white/[0.08]">
      <div className="mx-auto grid max-w-[1400px] gap-12 px-5 py-14 sm:px-8 md:grid-cols-[1.4fr_0.6fr_0.6fr] lg:px-12">
        <div>
          <a href="#top" className="inline-flex" aria-label="Rawer home">
            <img src={wordmark} alt="Rawer" className="h-8 w-auto" />
          </a>
          <p className="mt-5 max-w-xs text-sm leading-6 text-paper/44">{copy.footer.tagline}</p>
          <div className="mt-6 flex items-center gap-2">
            <SocialIconLink href={discordUrl} label={copy.nav.discord} className="size-10">
              <DiscordMark className="size-4" />
            </SocialIconLink>
            <SocialIconLink href={githubUrl} label={copy.nav.github} className="size-10">
              <GithubMark className="size-4" />
            </SocialIconLink>
          </div>
        </div>

        <div>
          <h2 className="text-[10px] font-medium uppercase tracking-[0.22em] text-paper/30">
            {copy.footer.product}
          </h2>
          <ul className="mt-5 space-y-3">
            {productLinks.map((link) => (
              <li key={link.label}>
                <a
                  href={link.href}
                  target="_blank"
                  rel="noreferrer"
                  className="text-sm text-paper/50 transition hover:text-paper"
                >
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h2 className="text-[10px] font-medium uppercase tracking-[0.22em] text-paper/30">
            {copy.footer.resources}
          </h2>
          <ul className="mt-5 space-y-3">
            {resourceLinks.map((link) => (
              <li key={link.label}>
                <a
                  href={link.href}
                  target="_blank"
                  rel="noreferrer"
                  className="text-sm text-paper/50 transition hover:text-paper"
                >
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="border-t border-white/[0.06]">
        <div className="mx-auto flex max-w-[1400px] flex-col gap-2 px-5 py-6 text-[11px] text-paper/26 sm:flex-row sm:items-center sm:justify-between sm:px-8 lg:px-12">
          <p>© {year} Rawer</p>
          <p>{copy.footer.note}</p>
        </div>
      </div>
    </footer>
  );
}

function App() {
  const [language, setLanguage] = useState<Language>(() => {
    const stored = window.localStorage.getItem("rawer-language");
    if (stored === "en" || stored === "zh") {
      return stored;
    }
    return navigator.language.toLowerCase().startsWith("zh") ? "zh" : "en";
  });

  useEffect(() => {
    document.documentElement.lang = language === "zh" ? "zh-CN" : "en";
    window.localStorage.setItem("rawer-language", language);
  }, [language]);

  const copy = content[language];
  const downloads = useDownloads();
  const downloadHref = downloads.primary?.url ?? downloads.release?.releaseUrl ?? releasesUrl;
  const downloadLabel = primaryDownloadLabel(copy, downloads.primary?.key, downloads.loading);

  return (
    <div className="min-h-screen overflow-x-clip bg-ink text-paper antialiased motion-reduce:[&_*]:animate-none motion-reduce:[&_*]:scroll-auto motion-reduce:[&_*]:transition-none">
      <SiteHeader
        copy={copy}
        language={language}
        onToggleLanguage={() => setLanguage((current) => (current === "en" ? "zh" : "en"))}
        downloadHref={downloadHref}
      />
      <main>
        <Hero
          copy={copy}
          downloadHref={downloadHref}
          downloadLabel={downloadLabel}
          downloadOptions={downloads.release?.options ?? []}
          currentDownloadKey={downloads.primary?.key}
          downloadsLoading={downloads.loading}
        />
        <Features copy={copy} />
        <AgentSection copy={copy} />
        <WorkflowSection copy={copy} />
        <FormatsSection copy={copy} />
        <FinalCta copy={copy} downloadHref={downloadHref} />
      </main>
      <SiteFooter copy={copy} downloadHref={downloadHref} />
    </div>
  );
}

export default App;
