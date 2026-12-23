// The script is run for its effect: importing it blurs every element whose CSS sets `--progressive-blur`. It exports
// nothing; tools find it at `window.progressiveBlur`.
export {};

declare global {
  interface Window {
    /** Set by the progressive blur script once it runs. */
    progressiveBlur?: {
      version: string;
      types: string[];
      settings: Array<{ name: string; syntax: string; initial: string; label: string }>;
      /** Looks at the page again, after a change the script can't see. */
      refresh(): void;
    };
  }
}
