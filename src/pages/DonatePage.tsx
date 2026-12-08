import React, { useState } from 'react';
import { ArrowLeft, Check, Coffee, Download, Heart, Smartphone } from 'lucide-react';
import { PublicFooter, PublicNavbar } from '../components/PublicNavbar';
import { Button, Card } from '../components/ui/primitives';
import { useRouter } from '../lib/router';

const DONATE_QR_SRC = '/assets/aistudio/qr-code_7ea973d1.png';

interface DonateContentProps {
  embedded?: boolean;
  returnPath?: string;
}

export function DonateContent({ embedded = false, returnPath = '/' }: DonateContentProps) {
  const { navigate } = useRouter();
  const [downloaded, setDownloaded] = useState(false);

  const handleDownloadQr = () => {
    const link = document.createElement('a');
    link.href = DONATE_QR_SRC;
    link.download = 'bookease-donate-qr.png';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setDownloaded(true);
    window.setTimeout(() => setDownloaded(false), 2500);
  };

  return (
    <div className={embedded ? 'max-w-4xl space-y-6' : 'space-y-8'}>
      <Card className="p-6 sm:p-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
          {/* Left column: Voluntary invitation & scan instructions */}
          <div className="lg:col-span-7 space-y-5">
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-400">
              <Coffee className="w-4 h-4" aria-hidden="true" />
              <span>Optional Support</span>
            </div>

            <div className="space-y-3">
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-950 dark:text-white leading-tight">
                You can donate if you want
              </h1>
              <p className="text-sm sm:text-base text-slate-700 dark:text-slate-300 leading-relaxed">
                Donations are completely optional. If BookEase saves you time managing appointments and you feel like buying us a coffee, you can scan the QR code to contribute any amount you like.
              </p>
            </div>

            <div className="border-t border-slate-200 dark:border-slate-700/80 pt-5 space-y-3">
              <div className="flex items-start gap-3">
                <Smartphone
                  className="w-4 h-4 text-indigo-700 dark:text-indigo-400 mt-0.5 shrink-0"
                  aria-hidden="true"
                />
                <div className="text-sm text-slate-700 dark:text-slate-300">
                  <span className="font-semibold text-slate-950 dark:text-white">Scan with your phone:</span>{' '}
                  Open your camera or QR scanner app and point it at the Buy Me a Coffee code.
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Heart
                  className="w-4 h-4 text-rose-600 dark:text-rose-400 mt-0.5 shrink-0"
                  aria-hidden="true"
                />
                <div className="text-sm text-slate-700 dark:text-slate-300">
                  <span className="font-semibold text-slate-950 dark:text-white">Zero obligation:</span>{' '}
                  All booking and dashboard tools work the exact same way whether you donate or not.
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Button type="button" variant="primary" size="md" onClick={handleDownloadQr}>
                {downloaded ? (
                  <>
                    <Check className="w-4 h-4" aria-hidden="true" />
                    <span>QR code saved</span>
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" aria-hidden="true" />
                    <span>Download QR code</span>
                  </>
                )}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="md"
                onClick={() => navigate(returnPath)}
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                <span>{embedded ? 'Back to overview' : 'Back to BookEase'}</span>
              </Button>
            </div>
          </div>

          {/* Right column: High-contrast scannable QR code card (pure white quiet zone in Light & Dark modes) */}
          <div className="lg:col-span-5 flex flex-col items-center">
            <div className="w-full max-w-[304px] rounded-lg bg-slate-100 dark:bg-[#0B1120] border border-slate-300 dark:border-slate-700 p-4 sm:p-5 flex flex-col items-center gap-3.5">
              <div className="w-full bg-white rounded-md border border-slate-300 p-4 shadow-xs flex items-center justify-center">
                <img
                  src={DONATE_QR_SRC}
                  alt="Buy Me a Coffee donation QR code"
                  className="w-56 h-56 sm:w-60 sm:h-60 object-contain block"
                />
              </div>
              <div className="text-center space-y-0.5">
                <div className="text-xs font-bold text-slate-950 dark:text-white">
                  Scan to Buy Me a Coffee
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300">
                  Thank you for supporting independent development
                </div>
              </div>
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}

export function DonatePage() {
  return (
    <div className="min-h-screen flex flex-col bg-[#F1F5F9] dark:bg-[#060A13] text-slate-950 dark:text-slate-100">
      <PublicNavbar />
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-10 sm:py-16">
        <DonateContent returnPath="/" />
      </main>
      <PublicFooter />
    </div>
  );
}
