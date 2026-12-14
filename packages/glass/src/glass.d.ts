// The glass script is run for its effect: importing it makes every element whose CSS sets `--glass: liquid`
// glass. It exports nothing; tools find it at `window.liquidGlass`.
export {};

declare global {
  interface Window {
    /** Set by the glass script once it runs. */
    liquidGlass?: {
      version: string;
      mode: "copy" | "live";
      settings: Array<{ name: string; syntax: string; initial: number; unit?: string; min: number; max: number; step: number; label: string }>;
      /** Takes the copies of what's behind again, after a change the script can't see. */
      refresh(): void;
    };
  }
}
