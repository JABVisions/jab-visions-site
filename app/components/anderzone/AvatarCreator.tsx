"use client";

import { useState } from "react";
import { AVATAR_FRAME_H, AVATAR_FRAME_W, renderAvatarPortrait } from "@/lib/anderzone/art/avatarArt";
import { SIGNAL_COLORS } from "@/lib/anderzone/art/palette";
import {
  ACCESSORIES,
  BOTTOM_STYLES,
  CLOTH_COLORS,
  EYE_STYLES,
  HAIR_COLORS,
  HAIR_STYLES,
  HAT_STYLES,
  SKIN_TONES,
  TOP_STYLES,
  appearanceKey,
  randomAppearance,
  type Appearance,
  type Option,
  type Swatch,
} from "@/lib/anderzone/avatar";
import PixelCanvas from "./PixelCanvas";
import styles from "./anderzone.module.css";

type Props = {
  initial: Appearance;
  playerName: string;
  /** First visit, or editing an existing Ander. */
  mode: "create" | "edit";
  onSave(appearance: Appearance): Promise<void>;
  onCancel?(): void;
};

type TabId = "body" | "hair" | "outfit" | "extras";

const TABS: { id: TabId; label: string }[] = [
  { id: "body", label: "Body" },
  { id: "hair", label: "Hair" },
  { id: "outfit", label: "Outfit" },
  { id: "extras", label: "Extras" },
];

const hex = (color: number) => `#${color.toString(16).padStart(6, "0")}`;

function Choices({ label, options, value, onPick }: { label: string; options: readonly Option[]; value: string; onPick(id: string): void }) {
  return (
    <div className={styles.field} role="group" aria-label={label}>
      <span className={styles.fieldLabel}>{label}</span>
      <div className={styles.chips}>
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            className={`${styles.button} ${styles.small} ${value === option.id ? styles.primary : ""}`}
            aria-pressed={value === option.id}
            onClick={() => onPick(option.id)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function Swatches({ label, swatches, value, onPick }: { label: string; swatches: readonly Swatch[]; value: string; onPick(id: string): void }) {
  return (
    <div className={styles.field} role="group" aria-label={label}>
      <span className={styles.fieldLabel}>{label}</span>
      <div className={styles.chips}>
        {swatches.map((swatch) => (
          <button
            key={swatch.id}
            type="button"
            className={`${styles.swatch} ${value === swatch.id ? styles.selected : ""}`}
            style={{ background: hex(swatch.color) }}
            aria-label={swatch.label}
            aria-pressed={value === swatch.id}
            title={swatch.label}
            onClick={() => onPick(swatch.id)}
          />
        ))}
      </div>
    </div>
  );
}

export default function AvatarCreator({ initial, playerName, mode, onSave, onCancel }: Props) {
  const [look, setLook] = useState<Appearance>(initial);
  const [tab, setTab] = useState<TabId>("body");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (key: keyof Appearance) => (id: string) => setLook((current) => ({ ...current, [key]: id }));

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await onSave(look);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not save your Ander. Try again.");
      setSaving(false);
    }
  };

  return (
    <div className={styles.screen}>
      <div className={`${styles.panel} ${styles.card} ${styles.wide} ${styles.stack}`}>
        <div className={`${styles.row} ${styles.spread}`}>
          <h1 className={`${styles.display} ${styles.modalTitle}`}>{mode === "create" ? "Create your Ander" : "Edit your Ander"}</h1>
          <span className={styles.dim}>{playerName}</span>
        </div>

        <div className={styles.creator}>
          <div className={styles.preview}>
            <PixelCanvas
              render={() => renderAvatarPortrait(look)}
              deps={[appearanceKey(look)]}
              scale={6}
              crop={{ x: 0, y: 0, w: AVATAR_FRAME_W, h: AVATAR_FRAME_H }}
              label="Preview of your Ander"
            />
            <button type="button" className={`${styles.button} ${styles.small}`} onClick={() => setLook(randomAppearance())}>
              Surprise me
            </button>
          </div>

          <div className={styles.options}>
            <div className={styles.tabs} role="tablist" aria-label="Ander options">
              {TABS.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === entry.id}
                  className={`${styles.button} ${styles.small} ${tab === entry.id ? styles.pink : ""}`}
                  onClick={() => setTab(entry.id)}
                >
                  {entry.label}
                </button>
              ))}
            </div>

            {tab === "body" && (
              <>
                <Swatches label="Skin" swatches={SKIN_TONES} value={look.skin} onPick={set("skin")} />
                <Choices label="Eyes" options={EYE_STYLES} value={look.eyes} onPick={set("eyes")} />
                <Swatches label="Antenna signal" swatches={SIGNAL_COLORS} value={look.signal} onPick={set("signal")} />
              </>
            )}
            {tab === "hair" && (
              <>
                <Choices label="Hair style" options={HAIR_STYLES} value={look.hair} onPick={set("hair")} />
                <Swatches label="Hair colour" swatches={HAIR_COLORS} value={look.hairColor} onPick={set("hairColor")} />
              </>
            )}
            {tab === "outfit" && (
              <>
                <Choices label="Top" options={TOP_STYLES} value={look.top} onPick={set("top")} />
                <Swatches label="Top colour" swatches={CLOTH_COLORS} value={look.topColor} onPick={set("topColor")} />
                <Choices label="Bottom" options={BOTTOM_STYLES} value={look.bottom} onPick={set("bottom")} />
                <Swatches label="Bottom colour" swatches={CLOTH_COLORS} value={look.bottomColor} onPick={set("bottomColor")} />
                <Swatches label="Shoes" swatches={CLOTH_COLORS} value={look.shoeColor} onPick={set("shoeColor")} />
              </>
            )}
            {tab === "extras" && (
              <>
                <Choices label="Hat" options={HAT_STYLES} value={look.hat} onPick={set("hat")} />
                {look.hat !== "none" && (
                  <Swatches label="Hat colour" swatches={CLOTH_COLORS} value={look.hatColor} onPick={set("hatColor")} />
                )}
                <Choices label="Accessory" options={ACCESSORIES} value={look.accessory} onPick={set("accessory")} />
                {look.accessory !== "none" && (
                  <Swatches label="Accessory colour" swatches={CLOTH_COLORS} value={look.accessoryColor} onPick={set("accessoryColor")} />
                )}
              </>
            )}
          </div>
        </div>

        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}

        <div className={`${styles.row} ${styles.spread}`}>
          {onCancel ? (
            <button type="button" className={`${styles.button} ${styles.ghost}`} onClick={onCancel} disabled={saving}>
              Cancel
            </button>
          ) : (
            <span />
          )}
          <button type="button" className={`${styles.button} ${styles.primary}`} onClick={save} disabled={saving}>
            {saving ? "Saving..." : mode === "create" ? "Enter Anderzone" : "Save Ander"}
          </button>
        </div>
      </div>
    </div>
  );
}
