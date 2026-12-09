"use client";

import { useEffect, useRef, useState } from "react";
import { renderModel } from "@/lib/anderzone/art/models";
import { FURNITURE, FURNITURE_CATEGORIES, furnitureById, type FurnitureCategory } from "@/lib/anderzone/furniture";
import { POD_MAX_ITEMS, type PodItem, type PodLayout } from "@/lib/anderzone/pod";
import PixelCanvas from "./PixelCanvas";
import styles from "./anderzone.module.css";

export type EditorConflict = { version: number; items: PodLayout };

type Props = {
  draft: PodLayout;
  selected: PodItem | null;
  dirty: boolean;
  canUndo: boolean;
  canRedo: boolean;
  saving: boolean;
  error: string | null;
  conflict: EditorConflict | null;
  onAdd(furnitureId: string): void;
  onRotate(): void;
  onDuplicate(): void;
  onRemove(): void;
  onDeselect(): void;
  onUndo(): void;
  onRedo(): void;
  onSave(): void;
  onCancel(): void;
  onKeepMine(): void;
  onTakeTheirs(): void;
  /** Reports the panel's height so the world can keep the pod in view above it. */
  onHeight(pixels: number): void;
};

export default function PodEditor(props: Props) {
  const { draft, selected, dirty, saving, error, conflict } = props;
  const [category, setCategory] = useState<FurnitureCategory>("comfort");
  const [confirmCancel, setConfirmCancel] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { onHeight } = props;

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const report = () => onHeight(node.getBoundingClientRect().height);
    report();
    const observer = new ResizeObserver(report);
    observer.observe(node);
    return () => {
      observer.disconnect();
      onHeight(0);
    };
  }, [onHeight]);

  const full = draft.length >= POD_MAX_ITEMS;
  const selectedDef = selected ? furnitureById(selected.furnitureId) : null;

  return (
    <div ref={ref} className={`${styles.panel} ${styles.editor}`} role="region" aria-label="Build Mode">
      <div className={`${styles.row} ${styles.spread}`}>
        <div className={styles.row}>
          <h2 className={`${styles.display} ${styles.editorTitle}`}>Build Mode</h2>
          <span className={styles.dim}>
            {draft.length}/{POD_MAX_ITEMS} pieces
          </span>
        </div>
        <div className={styles.row}>
          <button type="button" className={`${styles.button} ${styles.small}`} onClick={props.onUndo} disabled={!props.canUndo || saving}>
            Undo
          </button>
          <button type="button" className={`${styles.button} ${styles.small}`} onClick={props.onRedo} disabled={!props.canRedo || saving}>
            Redo
          </button>
          <button
            type="button"
            className={`${styles.button} ${styles.small} ${styles.ghost}`}
            disabled={saving}
            onClick={() => (dirty ? setConfirmCancel(true) : props.onCancel())}
          >
            Cancel
          </button>
          <button type="button" className={`${styles.button} ${styles.small} ${styles.primary}`} onClick={props.onSave} disabled={saving || !dirty}>
            {saving ? "Saving..." : "Save"}
          </button>
        </div>
      </div>

      {confirmCancel && (
        <div className={`${styles.notice} ${styles.row} ${styles.spread}`} role="alertdialog" aria-label="Discard changes?">
          <span>Discard your unsaved changes?</span>
          <span className={styles.row}>
            <button type="button" className={`${styles.button} ${styles.small}`} onClick={() => setConfirmCancel(false)}>
              Keep editing
            </button>
            <button type="button" className={`${styles.button} ${styles.small} ${styles.danger}`} onClick={props.onCancel}>
              Discard
            </button>
          </span>
        </div>
      )}

      {error && (
        <p className={styles.error} role="alert" style={{ margin: 0 }}>
          {error} Your changes are still here. Press Save to try again.
        </p>
      )}

      {conflict && (
        <div className={`${styles.error} ${styles.stack}`} role="alert">
          <span>
            Your Home Pod was changed somewhere else (another tab or device) after you started editing. Nothing has been overwritten.
          </span>
          <span className={styles.row}>
            <button type="button" className={`${styles.button} ${styles.small} ${styles.primary}`} onClick={props.onKeepMine} disabled={saving}>
              Save my version
            </button>
            <button type="button" className={`${styles.button} ${styles.small}`} onClick={props.onTakeTheirs} disabled={saving}>
              Load the other version ({conflict.items.length} pieces)
            </button>
          </span>
        </div>
      )}

      {selected && selectedDef ? (
        <div className={`${styles.row} ${styles.spread}`}>
          <strong>{selectedDef.name}</strong>
          <div className={styles.row}>
            <button type="button" className={`${styles.button} ${styles.small}`} onClick={props.onRotate}>
              Rotate
            </button>
            <button type="button" className={`${styles.button} ${styles.small}`} onClick={props.onDuplicate} disabled={full}>
              Duplicate
            </button>
            <button type="button" className={`${styles.button} ${styles.small} ${styles.danger}`} onClick={props.onRemove}>
              Remove
            </button>
            <button type="button" className={`${styles.button} ${styles.small} ${styles.ghost}`} onClick={props.onDeselect}>
              Done
            </button>
          </div>
        </div>
      ) : (
        <span className={styles.dim}>Tap a piece to select it, then drag it to move. Drag the floor to look around. Pick from the catalog to add something new.</span>
      )}

      <div className={styles.tabs} role="tablist" aria-label="Furniture categories">
        {FURNITURE_CATEGORIES.map((entry) => (
          <button
            key={entry.id}
            type="button"
            role="tab"
            aria-selected={category === entry.id}
            className={`${styles.button} ${styles.small} ${category === entry.id ? styles.pink : ""}`}
            onClick={() => setCategory(entry.id)}
          >
            {entry.label}
          </button>
        ))}
      </div>

      <div className={styles.catalog}>
        {FURNITURE.filter((def) => def.category === category).map((def) => (
          <button
            key={def.id}
            type="button"
            className={`${styles.button} ${styles.catalogItem}`}
            onClick={() => props.onAdd(def.id)}
            disabled={full || saving}
            aria-label={`Add ${def.name}`}
          >
            <span className={styles.catalogArt}>
              <PixelCanvas render={() => renderModel(def.id, 0).buf} deps={[def.id]} scale={def.w + def.d > 2 ? 1 : 2} />
            </span>
            <span>{def.name}</span>
            <span className={styles.dim}>Free</span>
          </button>
        ))}
      </div>
    </div>
  );
}
