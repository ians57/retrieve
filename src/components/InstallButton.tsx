import { useEffect, useRef, useState } from 'react';
import { Download, X } from 'lucide-react';

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

type HelpPlatform = 'ios' | 'android';

function isInstalled(): boolean {
  if (typeof window === 'undefined') return false;
  const standaloneMedia = window.matchMedia?.('(display-mode: standalone)').matches ?? false;
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return standaloneMedia || iosStandalone;
}

function isIos(): boolean {
  if (typeof navigator === 'undefined') return false;
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

function isAndroid(): boolean {
  return typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);
}

/**
 * Shows an Install button when the browser offers its own install prompt,
 * or when the visitor is on iOS or Android and needs the menu steps.
 */
export function InstallButton() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(isInstalled);
  const [helpPlatform, setHelpPlatform] = useState<HelpPlatform | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setDeferredPrompt(null);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);

    const media = window.matchMedia?.('(display-mode: standalone)');
    const onDisplayModeChange = () => setInstalled(isInstalled());
    media?.addEventListener?.('change', onDisplayModeChange);

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
      media?.removeEventListener?.('change', onDisplayModeChange);
    };
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (helpPlatform && !dialog.open) dialog.showModal();
    if (!helpPlatform && dialog.open) dialog.close();
  }, [helpPlatform]);

  const fallbackPlatform: HelpPlatform | null = isIos() ? 'ios' : isAndroid() ? 'android' : null;
  const canShow = !installed && (deferredPrompt !== null || fallbackPlatform !== null);

  if (!canShow) return null;

  const handleClick = async () => {
    if (!deferredPrompt) {
      setHelpPlatform(fallbackPlatform);
      return;
    }

    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      setDeferredPrompt(null);
      if (choice.outcome === 'accepted') setInstalled(true);
    } catch {
      setDeferredPrompt(null);
      if (fallbackPlatform) setHelpPlatform(fallbackPlatform);
    }
  };

  return (
    <>
      <button type="button" className="install-button" onClick={handleClick}>
        <Download size={14} strokeWidth={2.4} aria-hidden="true" />
        <span>Install</span>
      </button>

      {helpPlatform ? (
        <dialog
          ref={dialogRef}
          className="about-dialog install-dialog"
          aria-labelledby="install-title"
          onClose={() => setHelpPlatform(null)}
          onClick={(event) => {
            if (event.target === dialogRef.current) setHelpPlatform(null);
          }}
        >
          <div className="about-card">
            <div className="about-head">
              <div>
                <p className="about-kicker">Install</p>
                <h2 id="install-title">Add Retrieve to your home screen</h2>
              </div>
              <button type="button" className="icon-button" onClick={() => setHelpPlatform(null)} aria-label="Close">
                <X size={20} aria-hidden="true" />
              </button>
            </div>

            <div className="about-body">
              <p>Retrieve can open like an app, with its own icon. Your saved car stays on this device.</p>

              {helpPlatform === 'ios' ? (
                <ol className="install-steps">
                  <li>
                    <span className="install-step-num" aria-hidden="true">1</span>
                    <span className="install-step-copy">
                      <strong>Tap Share.</strong> It is in the browser toolbar: a square with an arrow pointing up.
                    </span>
                  </li>
                  <li>
                    <span className="install-step-num" aria-hidden="true">2</span>
                    <span className="install-step-copy">
                      <strong>Tap Add to Home Screen.</strong> Scroll down the share sheet if you do not see it.
                    </span>
                  </li>
                  <li>
                    <span className="install-step-num" aria-hidden="true">3</span>
                    <span className="install-step-copy">
                      <strong>Tap Add.</strong> Retrieve is now on your home screen.
                    </span>
                  </li>
                </ol>
              ) : (
                <ol className="install-steps">
                  <li>
                    <span className="install-step-num" aria-hidden="true">1</span>
                    <span className="install-step-copy">
                      <strong>Open your browser menu.</strong> Tap the three dots in the corner.
                    </span>
                  </li>
                  <li>
                    <span className="install-step-num" aria-hidden="true">2</span>
                    <span className="install-step-copy">
                      <strong>Tap Install app or Add to Home screen.</strong> If you do not see it, tap Share
                      first.
                    </span>
                  </li>
                  <li>
                    <span className="install-step-num" aria-hidden="true">3</span>
                    <span className="install-step-copy">
                      <strong>Confirm.</strong> Retrieve is now on your home screen.
                    </span>
                  </li>
                </ol>
              )}

              <p className="install-note">
                The app then opens without browser controls and with its own icon. Planning a journey still
                needs a network connection.
              </p>
            </div>
          </div>
        </dialog>
      ) : null}
    </>
  );
}
