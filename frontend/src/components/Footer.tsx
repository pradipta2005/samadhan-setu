import { Globe } from "lucide-react";

export function Footer() {
  return (
    <footer className="mt-14 border-t border-[#E2E8F0] bg-white py-6 transition-colors duration-300 dark:border-[#1E293B] dark:bg-[#111827]">
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 text-xs text-slate-500 dark:text-slate-400 sm:flex-row sm:px-6">
        <div className="flex flex-wrap items-center justify-center gap-3 sm:justify-start">
          <div className="inline-flex items-center rounded-lg transition-colors duration-300 dark:bg-white/95 dark:px-2.5 dark:py-1">
            <img
              src="/Samadhan_Setu_logo.png"
              alt="Samadhan Setu"
              className="h-9 w-auto object-contain"
            />
          </div>
          <span className="hidden h-4 w-px bg-[#E2E8F0] dark:bg-[#1E293B] sm:inline-block" />
          <p className="text-center font-medium text-slate-600 dark:text-slate-300 sm:text-left">
            Built by{" "}
            <a
              href="https://pradipta2005.github.io/"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-[#163C7A] underline-offset-2 hover:text-[#F97316] hover:underline dark:text-[#60A5FA] dark:hover:text-[#F97316]"
            >
              Pradipta Khan
            </a>{" "}
            · Samadhan Setu | Powered exclusively by BharatGen Param 2 Embedding
          </p>
        </div>

        <div className="flex items-center gap-3">
          <a
            href="https://www.linkedin.com/in/pradipta-khan/"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="LinkedIn — Pradipta Khan"
            title="LinkedIn"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5 font-medium text-slate-600 transition hover:border-[#163C7A] hover:text-[#163C7A] dark:border-[#1E293B] dark:bg-[#0B1120] dark:text-slate-300 dark:hover:border-[#3B82F6] dark:hover:text-white"
          >
            <svg
              className="h-3.5 w-3.5 fill-current"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z" />
            </svg>
            <span>LinkedIn</span>
          </a>

          <a
            href="https://github.com/pradipta2005"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="GitHub — pradipta2005"
            title="GitHub"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5 font-medium text-slate-600 transition hover:border-[#163C7A] hover:text-[#163C7A] dark:border-[#1E293B] dark:bg-[#0B1120] dark:text-slate-300 dark:hover:border-[#3B82F6] dark:hover:text-white"
          >
            <svg
              className="h-3.5 w-3.5 fill-current"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path d="M12 2A10 10 0 0 0 2 12c0 4.42 2.87 8.17 6.84 9.5.5.08.66-.23.66-.5v-1.69c-2.77.6-3.36-1.34-3.36-1.34-.46-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.6.07-.6 1 .07 1.53 1.03 1.53 1.03.87 1.52 2.34 1.07 2.91.83.09-.65.35-1.09.63-1.34-2.22-.25-4.55-1.11-4.55-4.92 0-1.11.38-2 1.03-2.71-.1-.25-.45-1.29.1-2.64 0 0 .84-.27 2.75 1.02.79-.22 1.65-.33 2.5-.33.85 0 1.71.11 2.5.33 1.91-1.29 2.75-1.02 2.75-1.02.55 1.35.2 2.39.1 2.64.65.71 1.03 1.6 1.03 2.71 0 3.82-2.34 4.66-4.57 4.91.36.31.69.92.69 1.85V21c0 .27.16.59.67.5C19.14 20.16 22 16.42 22 12A10 10 0 0 0 12 2z" />
            </svg>
            <span>GitHub</span>
          </a>

          <a
            href="https://pradipta2005.github.io/"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Portfolio — Pradipta Khan"
            title="Portfolio"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5 font-medium text-slate-600 transition hover:border-[#163C7A] hover:text-[#163C7A] dark:border-[#1E293B] dark:bg-[#0B1120] dark:text-slate-300 dark:hover:border-[#3B82F6] dark:hover:text-white"
          >
            <Globe strokeWidth={1.75} className="h-3.5 w-3.5" />
            <span>Portfolio</span>
          </a>
        </div>
      </div>
    </footer>
  );
}
