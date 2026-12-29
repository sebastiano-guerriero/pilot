// The script is run for its effect: importing it blurs every element whose CSS sets `--motion-blur`. It exports
// nothing; tools find it at `window.motionBlur`.
export {};

declare global {
  interface Window {
    /** Set by the motion blur script once it runs. */
    motionBlur?: {
      version: string;
      settings: Array<{ name: string; syntax: string; initial: string; label: string }>;
      /** Looks at the page again, after a change the script can't see. */
      refresh(): void;
    };
  }
}
