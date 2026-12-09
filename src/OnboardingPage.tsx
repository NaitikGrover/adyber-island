import { useEffect, useState } from 'react';
import type { IslandSettings } from './types';

export default function OnboardingPage() {
  const [step, setStep] = useState(0);
  const [settings, setSettings] = useState<IslandSettings | null>(null);

  useEffect(() => {
    window.islandAPI?.getSettings?.().then((s) => setSettings(s));
    const unsub = window.islandAPI?.onSettingsUpdated?.((s) => setSettings(s));
    return () => unsub?.();
  }, []);

  if (!settings) {
    return <div className="onboard-shell loading">Loading...</div>;
  }

  const patch = async (partial: Partial<IslandSettings>) => {
    const next = await window.islandAPI?.saveSettings?.(partial);
    if (next) setSettings(next);
  };

  const finishOnboarding = async () => {
    await patch({ onboardingCompleted: true });
    window.islandAPI?.closeOnboarding?.();
  };

  const steps = ['Welcome', 'Shape', 'Theme', 'Permissions'];
  const isNotch = settings.islandShape !== 'pill';

  return (
    <div className="onboard-shell">
      <div className="onboard-top">
        <div className="onboard-brand">
          <svg width="24" height="24" viewBox="0 0 256 256" aria-hidden="true">
            <rect x="6" y="6" width="244" height="244" rx="54" fill="#121218" stroke="rgba(255,255,255,0.16)" strokeWidth="10" />
            <rect x="64" y="84" width="48" height="88" rx="24" fill="#f8f8fa" />
            <rect x="144" y="84" width="48" height="88" rx="24" fill="#f8f8fa" />
          </svg>
          <span>Adyber Island</span>
        </div>
        <div className="onboard-dots">
          {steps.map((label, idx) => (
            <button
              key={label}
              type="button"
              className={`onboard-dot ${idx === step ? 'active' : idx < step ? 'done' : ''}`}
              onClick={() => setStep(idx)}
              title={label}
            />
          ))}
        </div>
      </div>

      <div className="onboard-body">
        {step === 0 && (
          <div className="onboard-stage">
            <div className="onboard-hero-logo" aria-hidden="true">
              <svg width="74" height="74" viewBox="0 0 256 256">
                <rect x="6" y="6" width="244" height="244" rx="54" fill="#14141c" stroke="rgba(255,255,255,0.18)" strokeWidth="8" />
                <rect x="64" y="84" width="48" height="88" rx="24" fill="#f8f8fa" />
                <rect x="144" y="84" width="48" height="88" rx="24" fill="#f8f8fa" />
              </svg>
            </div>
            <h1 className="onboard-h1">Welcome to Adyber Island</h1>
            <p className="onboard-sub">
              Your Dynamic Island control center for Windows. Let&apos;s set up your notch in a few quick steps.
            </p>
          </div>
        )}

        {step === 1 && (
          <div className="onboard-stage">
            <h1 className="onboard-h1">Choose your Island Shape</h1>
            <p className="onboard-sub">Pick whether your island attaches to the top edge or floats as a pill.</p>
            <div className="onboard-cards two">
              {(
                [
                  { id: 'notch', name: 'Notch', desc: 'Flush with the top edge of your screen' },
                  { id: 'pill', name: 'Pill', desc: 'Floating capsule just below the top edge' },
                ] as const
              ).map((sh) => (
                <button
                  key={sh.id}
                  type="button"
                  className={`onboard-pick-card ${settings.islandShape === sh.id ? 'active' : ''}`}
                  onClick={() => void patch({ islandShape: sh.id })}
                >
                  <div className="onboard-shape-preview">
                    <span className={`onboard-mini-island shape-${sh.id} theme-dark`}>
                      {sh.id === 'notch' && (
                        <>
                          <svg className="onboard-ear left" viewBox="0 0 10 9" aria-hidden="true">
                            <path d="M 10 0 L 0 0 A 9 9 0 0 1 9 9 L 10 9 Z" />
                          </svg>
                          <svg className="onboard-ear right" viewBox="0 0 10 9" aria-hidden="true">
                            <path d="M 0 0 L 10 0 A 9 9 0 0 0 1 9 L 0 9 Z" />
                          </svg>
                        </>
                      )}
                      <span className="onboard-mini-eyes"><span /><span /></span>
                      <span>12:00</span>
                    </span>
                  </div>
                  <div className="onboard-pick-title">{sh.name}</div>
                  <div className="onboard-pick-sub">{sh.desc}</div>
                </button>
              ))}
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="onboard-stage">
            <h1 className="onboard-h1">Choose your Theme</h1>
            <p className="onboard-sub">
              Previewed in your {isNotch ? 'Notch' : 'Pill'} shape. You can customize colors anytime in Settings.
            </p>
            <div className="onboard-cards three">
              {(
                [
                  { id: 'glass', name: 'Glass UI', desc: 'Apple Liquid Glass translucency', previewClass: 'is-glass' },
                  { id: 'dark', name: 'Dark', desc: 'Deep obsidian black finish', previewClass: 'is-dark' },
                  { id: 'light', name: 'White', desc: 'Clean bright surface', previewClass: 'is-light' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={`onboard-pick-card ${settings.themeMode === t.id ? 'active' : ''}`}
                  onClick={() => void patch({ themeMode: t.id, islandColor: '' })}
                >
                  <div className={`onboard-theme-preview ${t.previewClass}`}>
                    <span className={`onboard-mini-island shape-${settings.islandShape} theme-${t.id}`}>
                      {isNotch && (
                        <>
                          <svg className="onboard-ear left" viewBox="0 0 10 9" aria-hidden="true">
                            <path d="M 10 0 L 0 0 A 9 9 0 0 1 9 9 L 10 9 Z" />
                          </svg>
                          <svg className="onboard-ear right" viewBox="0 0 10 9" aria-hidden="true">
                            <path d="M 0 0 L 10 0 A 9 9 0 0 0 1 9 L 0 9 Z" />
                          </svg>
                        </>
                      )}
                      <span className="onboard-mini-eyes"><span /><span /></span>
                      <span>12:00</span>
                    </span>
                  </div>
                  <div className="onboard-pick-title">{t.name}</div>
                  <div className="onboard-pick-sub">{t.desc}</div>
                </button>
              ))}
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="onboard-stage">
            <h1 className="onboard-h1">Permissions &amp; Setup</h1>
            <p className="onboard-sub">Control what Adyber Island can access on your PC.</p>
            <div className="settings-card onboard-perm-card">
              <div className="settings-row">
                <div>
                  <div className="settings-label">Start with Windows</div>
                  <div className="settings-sub">Launch the notch automatically when you sign in</div>
                </div>
                <button
                  type="button"
                  className={`settings-switch ${settings.startWithWindows ? 'on' : ''}`}
                  onClick={() => void patch({ startWithWindows: !settings.startWithWindows })}
                >
                  <span />
                </button>
              </div>
              <div className="settings-row">
                <div>
                  <div className="settings-label">Clipboard History Access</div>
                  <div className="settings-sub">Save copied text, images &amp; files in Clipboard</div>
                </div>
                <button
                  type="button"
                  className={`settings-switch ${settings.importWinClipboard ? 'on' : ''}`}
                  onClick={() => void patch({ importWinClipboard: !settings.importWinClipboard })}
                >
                  <span />
                </button>
              </div>
              <div className="settings-row">
                <div>
                  <div className="settings-label">Hide in Fullscreen</div>
                  <div className="settings-sub">Automatically tuck away during fullscreen games or videos</div>
                </div>
                <button
                  type="button"
                  className={`settings-switch ${settings.hideInFullscreen ? 'on' : ''}`}
                  onClick={() => void patch({ hideInFullscreen: !settings.hideInFullscreen })}
                >
                  <span />
                </button>
              </div>
              <div className="settings-row">
                <div>
                  <div className="settings-label">Eyes Follow Cursor</div>
                  <div className="settings-sub">Allow notch eyes to track pointer movement</div>
                </div>
                <button
                  type="button"
                  className={`settings-switch ${settings.eyesFollowCursor !== false ? 'on' : ''}`}
                  onClick={() => void patch({ eyesFollowCursor: settings.eyesFollowCursor === false })}
                >
                  <span />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="onboard-foot">
        <button
          type="button"
          className="onboard-btn ghost"
          onClick={() => (step === 0 ? void finishOnboarding() : setStep((s) => s - 1))}
        >
          {step === 0 ? 'Skip' : 'Back'}
        </button>
        <button
          type="button"
          className="onboard-btn primary"
          onClick={() => (step < steps.length - 1 ? setStep((s) => s + 1) : void finishOnboarding())}
        >
          {step < steps.length - 1 ? 'Continue' : 'Get Started'}
        </button>
      </div>
    </div>
  );
}
