import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { BookOpen, ChevronLeft, ChevronRight, ExternalLink, Maximize2, Minimize2, ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { faNum } from "@/lib/format";

const TOTAL_PAGES = 150;
// Set VITE_QURAN_PDF_URL to the hosted copy of the supplied 150-page PDF.
// The default path becomes active after quran.pdf is added to the public assets.
const PDF_URL = import.meta.env.VITE_QURAN_PDF_URL || "/quran.pdf";
const PDF_READY = Boolean(import.meta.env.VITE_QURAN_PDF_URL);

export const Route = createFileRoute("/quran_/pdf")({
  head: () => ({
    meta: [
      { title: "قرآن کریم | نسخه تصویری مصحف — مسیر نور ثقلین" },
      { name: "description", content: "مطالعه نسخه تصویری ارسالی قرآن در ۱۵۰ صفحه با ورق‌زدن و بزرگ‌نمایی." },
    ],
  }),
  component: QuranPdfPage,
});

function QuranPdfPage() {
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(100);
  const [full, setFull] = useState(false);
  const [pageInput, setPageInput] = useState("1");
  const frameSrc = useMemo(
    () => `${PDF_URL}#page=${page}&zoom=${zoom}&toolbar=0&navpanes=0&view=FitH`,
    [page, zoom],
  );

  useEffect(() => setPageInput(String(page)), [page]);

  const go = (value: number) => {
    const next = Math.max(1, Math.min(TOTAL_PAGES, Math.trunc(value)));
    setPage(next);
  };
  const submitPage = () => {
    const value = Number(pageInput.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))));
    if (Number.isFinite(value)) go(value);
    else setPageInput(String(page));
  };

  return (
    <main dir="rtl" className={full ? "fixed inset-0 z-[80] flex flex-col overflow-hidden bg-[#eee6d4] p-2 sm:p-4" : "mx-auto w-full max-w-5xl space-y-4 px-3 py-5 sm:px-5"}>
      {!full && (
        <header className="rounded-3xl border border-[#c7a45d]/50 bg-gradient-to-l from-[#fffaf0] via-[#f7efdF] to-[#efe2c4] p-4 shadow-sm sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="grid size-12 shrink-0 place-items-center rounded-2xl border border-[#c7a45d]/60 bg-white/70 text-[#8b682b]">
                <BookOpen className="size-6" />
              </div>
              <div>
                <h1 className="text-lg font-extrabold text-[#49391f] sm:text-xl">قرآن کریم</h1>
                <p className="mt-1 text-xs text-[#806b48] sm:text-sm">نسخه تصویری ارسالی · ۱۵۰ صفحه</p>
              </div>
            </div>
            <Link to="/quran/mushaf" className="text-xs font-bold text-[#80612b] underline underline-offset-4">نمایشگر متنی</Link>
          </div>
        </header>
      )}

      <section className="overflow-hidden rounded-[1.7rem] border-2 border-[#c7a45d]/70 bg-[#f7f0df] p-2 shadow-[0_12px_36px_rgba(74,54,24,0.12)] sm:p-3">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#d8c69f] bg-[#fffaf0] p-2">
          <div className="flex items-center gap-1.5">
            <Button variant="outline" size="icon" aria-label="صفحه قبل" disabled={page <= 1} onClick={() => go(page - 1)}><ChevronRight className="size-4" /></Button>
            <Button variant="outline" size="icon" aria-label="صفحه بعد" disabled={page >= TOTAL_PAGES} onClick={() => go(page + 1)}><ChevronLeft className="size-4" /></Button>
            <div className="flex items-center gap-1.5 rounded-xl bg-[#f2e8d2] px-2 py-1">
              <span className="text-xs text-[#705a35]">صفحه</span>
              <Input aria-label="شماره صفحه" inputMode="numeric" value={pageInput} onChange={(e) => setPageInput(e.target.value)} onKeyDown={(e) => e.key === "Enter" && submitPage()} onBlur={submitPage} className="h-8 w-14 border-[#d5c398] bg-white text-center text-sm font-bold" />
              <span className="text-xs text-[#705a35]">از {faNum(TOTAL_PAGES)}</span>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="icon" aria-label="کوچک‌نمایی" disabled={zoom <= 70} onClick={() => setZoom((z) => Math.max(70, z - 10))}><ZoomOut className="size-4" /></Button>
            <span className="min-w-10 text-center text-xs font-bold text-[#705a35]">{faNum(zoom)}٪</span>
            <Button variant="ghost" size="icon" aria-label="بزرگ‌نمایی" disabled={zoom >= 150} onClick={() => setZoom((z) => Math.min(150, z + 10))}><ZoomIn className="size-4" /></Button>
            <Button variant="ghost" size="icon" aria-label={full ? "خروج از تمام صفحه" : "تمام صفحه"} onClick={() => setFull((v) => !v)}>{full ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}</Button>
            <a href={PDF_URL} target="_blank" rel="noreferrer" aria-label="بازکردن فایل PDF" className="grid size-9 place-items-center rounded-lg text-[#80612b] hover:bg-[#f2e8d2]"><ExternalLink className="size-4" /></a>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-[#b99a5c]/70 bg-[#e6dcc8] p-1 sm:p-2">
          {PDF_READY ? (
            <iframe
              key={frameSrc}
              title="صفحات قرآن کریم"
              src={frameSrc}
              className={full ? "h-[calc(100dvh-92px)] w-full rounded-lg bg-white" : "h-[72dvh] min-h-[480px] w-full rounded-lg bg-white sm:h-[78dvh]"}
              loading="eager"
              allow="fullscreen"
            />
          ) : (
            <div className="grid min-h-[480px] place-items-center rounded-lg bg-[#fffaf0] px-5 py-12 text-center sm:min-h-[620px]">
              <div className="max-w-md">
                <BookOpen className="mx-auto mb-4 size-12 text-[#a27a36]" />
                <h2 className="text-lg font-extrabold text-[#49391f]">نمایشگر قرآن آماده است</h2>
                <p className="mt-3 text-sm leading-7 text-[#806b48]">نسخهٔ ارسالی قرآن شامل ۱۵۰ صفحه است. برای نمایش عمومی، باید همین فایل روی فضای میزبانی برنامه قرار بگیرد و نشانی آن در تنظیمات برنامه ثبت شود. برای نمایش عمومی، باید نسخهٔ PDF روی فضای میزبانی برنامه قرار بگیرد و نشانی آن در تنظیمات برنامه ثبت شود.</p>
                <p className="mt-3 text-xs text-[#9a8157]">تا پیش از بارگذاری فایل، صفحهٔ آزمایشی یا متن جایگزین نمایش داده نمی‌شود.</p>
              </div>
            </div>
          )}
        </div>
        <div className="mt-2 flex items-center justify-between px-1 text-xs text-[#806b48]">
          <span>صفحه {faNum(page)} از {faNum(TOTAL_PAGES)}</span>
          <span>متن و صفحه‌بندی اصلی PDF بدون بازنویسی</span>
        </div>
      </section>
      {!full && <p className="px-1 text-center text-xs leading-6 text-muted-foreground">برای نمایش فایل، نسخهٔ PDF باید در نشانی تنظیم‌شدهٔ برنامه بارگذاری شده باشد. این قاب، متن قرآن را تغییر نمی‌دهد.</p>}
    </main>
  );
}
