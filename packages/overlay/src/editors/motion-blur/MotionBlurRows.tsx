import { SettingRow } from "../progressive-blur/ProgressiveBlurRows.tsx";
import type { PropertyEditorProps } from "../types.ts";
import { MOTION_SETTINGS } from "./motionBlur.ts";

/** A motion blur's rows, in filter's panel (FilterEditor.tsx): how long the streak is, and the way it goes. */
export function MotionBlurRows(props: PropertyEditorProps) {
  return (
    <>
      {MOTION_SETTINGS.map((setting) => (
        <SettingRow key={setting.property} {...props} setting={setting} name="motion blur" />
      ))}
    </>
  );
}
